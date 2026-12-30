import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { BattleShadows, Surface } from '../src/view/surface.ts'
import { garden } from '../src/view/terrain/garden.ts'
import { TerrainShadows } from '../src/view/terrain/shadows.ts'
import { aimSun } from '../src/view/sunlight.ts'

test('warm-up links with the battle sun and restores the shared renderer before the promise resolves', async () => {
  const scene = new T.Scene()
  const camera = new T.Camera()
  const sun = new T.DirectionalLight()
  const shadows = new BattleShadows()
  const shadowMap = { enabled: false, type: T.BasicShadowMap }
  const gl = {
    shadowMap,
    toneMapping: T.NoToneMapping,
    compileAsync(target: T.Scene, view: T.Camera) {
      assert.equal(target, scene)
      assert.equal(view, camera)
      assert.equal(sun.castShadow, true)
      assert.equal(gl.toneMapping, T.ACESFilmicToneMapping)
      assert.deepEqual(shadowMap, { enabled: true, type: T.PCFShadowMap })
      return Promise.resolve(scene)
    },
  }
  const ready = shadows.prepare(gl as unknown as T.WebGLRenderer, sun, scene, camera)
  assert.equal(sun.castShadow, false)
  assert.equal(gl.toneMapping, T.NoToneMapping)
  assert.deepEqual(shadowMap, { enabled: false, type: T.BasicShadowMap })
  assert.equal(await ready, scene)
})

test('Auto alternates depth, Detail and warm-up refresh every time, Battery skips the pass', () => {
  const shadows = new BattleShadows()
  const scene = new T.Scene(),
    camera = new T.Camera(),
    sun = new T.DirectionalLight()
  const original = { enabled: false, type: T.BasicShadowMap, autoUpdate: true, needsUpdate: false }
  const shadowMap = { ...original }
  const frames: number[] = []
  const surface: Surface = Object.assign(Object.create(Surface.prototype), {
    gl: {
      shadowMap,
      toneMapping: T.NoToneMapping,
      toneMappingExposure: 1.05,
      compile() {},
      initRenderTarget(target: T.WebGLRenderTarget) {
        assert.equal(target.width, 1)
        assert.equal(target.depthTexture?.compareFunction, T.LessEqualCompare)
      },
      render() {
        assert.equal(shadowMap.autoUpdate, false)
        assert.equal(shadowMap.type, T.PCFShadowMap)
        assert.equal(surface.gl.toneMapping, T.ACESFilmicToneMapping)
        assert.ok(shadowMap.enabled && sun.castShadow)
        frames.push(shadowMap.needsUpdate ? sun.shadow.mapSize.width : 0)
        if (shadowMap.needsUpdate) {
          const size = sun.shadow.mapSize.width
          sun.shadow.map ??= new T.WebGLRenderTarget(size, size)
          sun.shadow.map.setSize(size, size)
        }
      },
    },
    setting: 'auto',
    width: 844,
    height: 390,
    low: false,
    size() {},
  })
  function draw(staging = false) {
    shadows.render(surface, sun, scene, camera, staging)
    assert.deepEqual(shadowMap, original)
    assert.equal(surface.gl.toneMapping, T.NoToneMapping)
    assert.equal(surface.gl.toneMappingExposure, 1.05)
    return sun.shadow.map
  }
  draw()
  draw()
  draw()
  draw(true)
  draw()
  surface.width = 390
  surface.height = 844
  sun.shadow.camera.right = 16
  draw()
  draw()
  sun.shadow.dispose()
  sun.shadow.map = null
  surface.quality('battery')
  assert.equal(draw()?.width, 1)
  assert.ok(sun.castShadow)
  for (const x of [-90, 0, 112]) assert.ok(new T.Vector3(x, 0, -x).applyMatrix4(sun.shadow.matrix).x > 1)
  surface.quality('auto')
  draw()
  let released = false
  sun.shadow.dispose()
  sun.shadow.map = new T.WebGLRenderTarget(1024, 1024)
  const previous = sun.shadow.map
  sun.shadow.map.addEventListener('dispose', () => {
    released = true
  })
  for (let i = 0; i < 360 && surface.tier === 0; i++) surface.sample(1 / 20, 51)
  assert.equal(surface.tier, 1)
  surface.width = 1280
  surface.height = 720
  draw()
  assert.equal(released, true) // Three reallocates storage on resize, retaining the target.
  assert.equal(sun.shadow.map, previous)
  draw()
  surface.width = 390
  surface.quality('detail')
  draw()
  draw()
  assert.deepEqual(frames, [1024, 0, 1024, 16, 1024, 1024, 0, 0, 1024, 768, 0, 2048, 2048])
  // All settings stage the same program and retain the target on a drop.
  draw(true)
  surface.quality('battery')
  draw(true)
  surface.quality('auto')
  for (let i = 0; i < 6; i++) surface.sample(0.6, 5)
  assert.equal(surface.tier, 2)
  draw(true)
  draw()
  assert.deepEqual(frames.slice(-4), [16, 16, 16, 0])
  surface.gl.render = () => {
    throw new Error('interrupted render')
  }
  assert.throws(() => draw(), /interrupted render/)
  assert.deepEqual(shadowMap, original)
  assert.equal(surface.gl.toneMapping, T.NoToneMapping)
  assert.equal(surface.gl.toneMappingExposure, 1.05)
  sun.shadow.dispose()
  assert.ok(released)
})

test('Auto never reuses a stale crop across a fast pan, zoom, vision change or failed draw', () => {
  const pass = new BattleShadows()
  const sun = new T.DirectionalLight()
  sun.shadow.map = new T.WebGLRenderTarget(1024, 1024)
  const scene = new T.Scene(),
    camera = new T.Camera()
  const shadowMap = { needsUpdate: false }
  let crop = 0,
    writes = 0,
    interrupt = false
  const landscape = {
    update(size: number) {
      crop++
      assert.equal(size, 1024)
    },
  }
  const surface = {
    adaptive: true,
    tier: 0,
    detail: false,
    gl: {
      shadowMap,
      render() {
        if (interrupt) throw Error('interrupted')
        if (shadowMap.needsUpdate) writes++
      },
    },
  } as unknown as Surface
  function draw(expected: number, ...ids: number[]) {
    for (const id of ids) pass.caster(id)
    pass.render(surface, sun, scene, camera, false, landscape)
    assert.equal(writes, expected)
    assert.equal(crop, expected)
  }
  // A steady 60-frame sequence must write moving depth exactly 30 times.
  for (let i = 0; i < 60; i++) draw(1 + Math.floor(i / 2), 7, 8)
  writes = crop = 0
  draw(1, 7, 8)
  sun.target.position.x += 0.12
  draw(1, 7, 8)
  draw(2, 7, 8)
  sun.target.position.z += 2
  draw(3, 7, 8)
  sun.shadow.camera.top += 1
  draw(4, 7, 8)
  draw(5, 7, 9)
  draw(6, 7)
  draw(7)
  draw(8, 7)
  pass.invalidate()
  draw(9, 7)
  interrupt = true
  assert.throws(() => draw(9, 7), /interrupted/)
  interrupt = false
  draw(10, 7)
  sun.shadow.dispose()
})

test('garden cells cast and receive shadows, then restore full detail after battery mode', () => {
  const art = garden({ value: 0 })
  art.banner(4, 6, 1, 1)
  art.grass({ x: 5, z: 7, r: 1 })
  art.tuft(5, 0, 7, 1, true)
  art.lily(25, 7, 1, true)
  art.banner(4, 34, 1, 1)
  const root = new T.Group()
  const scenery = art.finish(root)
  assert.equal(root.children.length, 2)
  const [mixed, south] = root.children as T.Mesh[]
  assert.equal(mixed.castShadow, true)
  assert.equal(mixed.receiveShadow, true)
  const g = mixed.geometry
  const camera = new T.OrthographicCamera(-6, 6, 6, -6, 1, 100)
  const pan = (x: number, z: number, low = false) => {
    camera.position.set(x, 40, z)
    camera.up.set(0, 0, -1)
    camera.lookAt(x, 0, z)
    scenery.detail(low, camera)
  }
  pan(5, 5, true)
  assert.equal(south.visible, false)
  assert.ok(mixed.visible)
  assert.equal(g.drawRange.start, g.groups[0].start)
  const west = g.drawRange.start + g.drawRange.count
  assert.ok(west > 0 && west < g.attributes.position.count)
  assert.deepEqual(mixed.material, [scenery.material])
  assert.ok(g.groups[0].count > 0 && g.groups[0].count < west)
  assert.ok(root.children.every((cell) => cell.castShadow && cell.receiveShadow))
  assert.ok(mixed.customDepthMaterial instanceof T.MeshDepthMaterial)
  pan(25, 5)
  assert.equal(mixed.material, scenery.material)
  assert.equal(g.drawRange.start, west)
  assert.equal(g.drawRange.start + g.drawRange.count, g.attributes.position.count)
  pan(4, 34)
  assert.equal(mixed.visible, false)
  assert.equal(south.visible, true)
  camera.left = -22
  camera.right = 22
  camera.updateProjectionMatrix()
  pan(15, 5)
  assert.equal(g.drawRange.start, 0)
  assert.equal(g.drawRange.count, g.attributes.position.count)
  g.dispose()
  south.geometry.dispose()
  scenery.material.dispose()
})

test('low-tier loading primes distinct depth programs without writing to the sun or leaving renderer state', () => {
  const art = garden({ value: 0 })
  art.banner(17, 7, 1, 1)
  art.banner(33, 42, 0, 1)
  const root = new T.Group()
  const scenery = art.finish(root)
  const sun = new T.DirectionalLight()
  const original = new T.WebGLRenderTarget(13, 8)
  const state = { enabled: false, type: T.BasicShadowMap, autoUpdate: true, needsUpdate: true }
  let current = original
  const draws: T.WebGLRenderTarget[] = []
  let releases = 0
  const renderer = {
    domElement: new EventTarget(),
    shadowMap: { ...state },
    getRenderTarget: () => current,
    setRenderTarget(target: T.WebGLRenderTarget) {
      current = target
    },
    render(scene: T.Scene) {
      assert.equal(current.width, 1)
      assert.equal(current.height, 1)
      draws.push(current)
      if (draws.length === 1) {
        assert.equal(current.depthTexture?.name, 'Terrain sun depth')
        return
      }
      current.addEventListener('dispose', () => releases++)
      assert.deepEqual(this.shadowMap, {
        enabled: true,
        type: T.PCFShadowMap,
        autoUpdate: false,
        needsUpdate: false,
      })
      const materials = scene.children.filter((o): o is T.Mesh => o instanceof T.Mesh).map((o) => o.material)
      assert.equal(materials.length, 2) // wind, crop
      assert.equal(new Set(materials).size, materials.length)
      assert.ok(materials.every((m) => m instanceof T.MeshDepthMaterial))
      throw new Error('interrupted warm-up')
    },
  }
  const shadows = new TerrainShadows(renderer as unknown as T.WebGLRenderer, scenery, root, sun)
  const children = [...root.children]
  assert.throws(() => shadows.warm(), /interrupted warm-up/)
  assert.equal(draws.length, 2)
  assert.notEqual(draws[0], draws[1])
  assert.equal(releases, 1)
  assert.equal(current, original)
  assert.deepEqual(renderer.shadowMap, state)
  assert.deepEqual(root.children, children)
  assert.equal(sun.shadow.map, null)
  shadows.dispose()
  for (const strip of scenery.strips) strip.mesh.geometry.dispose()
  scenery.material.dispose()
  original.dispose()
  sun.shadow.dispose()
})

test('a moving sun crops exactly the same texels and depths until a new view is needed', () => {
  const art = garden({ value: 0 })
  art.banner(17, 7, 1, 1)
  art.grass({ x: 18, z: 9, r: 1 })
  const root = new T.Group()
  const scenery = art.finish(root)
  const board = { target: new T.WebGLRenderTarget(), size: 0 }
  const original = board.target
  const canvas = new EventTarget()
  let passes = 0
  const old = new T.OrthographicCamera()
  const renderer = {
    domElement: canvas,
    getRenderTarget: () => board.target,
    setRenderTarget: (target: T.WebGLRenderTarget) => {
      board.target = target
    },
    render(land: T.Scene, camera: T.OrthographicCamera) {
      assert.notEqual(board.target, original)
      board.size = board.target.width
      assert(land.children.some((mesh) => mesh.visible))
      old.copy(camera)
      passes++
    },
  }
  const sun = new T.DirectionalLight()
  const shadows = new TerrainShadows(renderer as unknown as T.WebGLRenderer, scenery, root, sun)
  const fill = root.getObjectByName('Terrain shadow crop') as T.Mesh
  assert(fill.layers.test(sun.shadow.camera.layers))
  assert(!fill.layers.test(new T.Camera().layers))
  const uniforms: Record<string, T.IUniform> = {}
  fill.customDepthMaterial!.onBeforeCompile(
    { uniforms } as T.WebGLProgramParametersWithUniforms,
    renderer as unknown as T.WebGLRenderer,
  )
  const camera = new T.OrthographicCamera(-19, 19, 11, -11, 0.1, 120)
  const sample = (x: number, z: number, detail = false, half = 19) => {
    const size = detail ? 2048 : 1024
    aimSun(sun, x, z, half, 11, 0, detail)
    camera.position.set(x, 55, z + 28)
    camera.lookAt(x, 0, z)
    scenery.detail(false, camera)
    sun.updateMatrixWorld()
    sun.target.updateMatrixWorld()
    sun.shadow.updateMatrices(sun)
    shadows.update(size)
    assert.equal(board.target, original)
    assert.equal(board.size, size * 1.25)
    const shift = uniforms.crop.value as T.Vector3
    // Verify the crop in metres and normalized depth, including the sign
    // of the depth correction for eastward and westward camera travel.
    const p = new T.Vector3(16, 1.9, 8)
    const cached = p.clone().project(old).addScalar(1).multiplyScalar(0.5)
    const current = p.clone().project(sun.shadow.camera).addScalar(1).multiplyScalar(0.5)
    assert.ok(Math.abs(cached.x * board.size - current.x * size - shift.x) < 1e-8)
    assert.ok(Math.abs(cached.y * board.size - current.y * size - shift.y) < 1e-8)
    assert.ok(Math.abs(cached.z - current.z + shift.z) < 1e-8)
  }
  sample(17, 7)
  sample(17, 7)
  sample(18.3, 8)
  sample(15.2, 6.34)
  assert.equal(passes, 1)
  sample(27, 10)
  assert.equal(passes, 2)
  sample(27, 10, true)
  sample(27.3, 10.25, true)
  assert.equal(passes, 3)
  sample(27, 10, true, 36)
  assert.equal(passes, 4)
  canvas.dispatchEvent(new Event('webglcontextlost'))
  sample(27, 10, true, 36)
  assert.equal(passes, 5)
  shadows.dispose()
  assert.equal(root.getObjectByName('Terrain shadow crop'), undefined)
  for (const strip of scenery.strips) strip.mesh.geometry.dispose()
  scenery.material.dispose()
  original.dispose()
  sun.shadow.dispose()
})

test('a whole terrain triangle is drawn in exactly one of the moving and rigid shadow passes', () => {
  const art = garden({ value: 0 })
  art.banner(4, 6, 0, 1)
  art.tuft(8, 0, 6, 1, true)
  art.falls(3, 7, 5.6, 5)
  const root = new T.Group()
  const scenery = art.finish(root)
  const depth = new T.MeshDepthMaterial()
  let totalFixed = 0,
    totalLive = 0
  for (const strip of scenery.strips) {
    const { rigid, moving } = strip.shadows(depth)
    const { position, motion } = strip.mesh.geometry.attributes
    const visited = new Uint8Array(position.count)
    for (const row of [rigid, moving]) {
      if (!row) continue
      const geo = row.mesh.geometry
      assert.equal(geo.attributes.position, position)
      const index = geo.index!
      for (const block of row.blocks) {
        for (let i = block.start; i < block.end; i += 3) {
          const first = index.getX(i)
          assert.equal(first % 3, 0)
          assert.equal(index.getX(i + 1), first + 1)
          assert.equal(index.getX(i + 2), first + 2)
          assert.equal(
            row === moving,
            Math.max(motion.getX(first), motion.getX(first + 1), motion.getX(first + 2)) > 0,
          )
          for (let j = 0; j < 3; j++) visited[first + j]++
          if (row === moving) totalLive++
          else totalFixed++
        }
      }
      geo.dispose()
    }
    assert.ok(visited.every((n) => n === 1))
    strip.mesh.geometry.dispose()
  }
  assert.ok(totalFixed && totalLive)
  depth.dispose()
  scenery.material.dispose()
})
