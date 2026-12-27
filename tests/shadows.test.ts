import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { BattleShadows, Surface } from '../src/view/surface.ts'
import { garden } from '../src/view/terrain/garden.ts'

test('battle shadows refresh every frame across auto, battery, warm-up and the shared gallery', () => {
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
      render() {
        assert.equal(shadowMap.autoUpdate, false)
        assert.equal(shadowMap.type, T.PCFShadowMap)
        assert.equal(surface.gl.toneMapping, T.ACESFilmicToneMapping)
        assert.equal(shadowMap.enabled, sun.castShadow)
        frames.push(shadowMap.needsUpdate ? sun.shadow.mapSize.width : 0)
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
  }
  draw()
  draw()
  draw()
  draw(true)
  draw()
  surface.width = 390
  surface.height = 844
  draw()
  draw()
  surface.quality('battery')
  draw()
  assert.equal(sun.castShadow, false)
  surface.quality('auto')
  draw()
  let released = false
  sun.shadow.map = new T.WebGLRenderTarget(2048, 2048)
  sun.shadow.map.addEventListener('dispose', () => {
    released = true
  })
  for (let i = 0; i < 360 && surface.tier === 0; i++) surface.sample(1 / 20, 51)
  assert.equal(surface.tier, 1)
  surface.width = 1280
  surface.height = 720
  draw()
  assert.ok(released)
  assert.equal(sun.shadow.map, null)
  draw()
  surface.width = 390
  surface.quality('detail')
  draw()
  draw()
  assert.deepEqual(frames, [2048, 2048, 2048, 0, 16, 2048, 2048, 2048, 0, 2048, 1024, 1024, 2048, 2048])
  // Fixed tiers warm just one program variant. Every auto batch must warm
  // both variants even if the player joins while the GPU is already busy.
  draw(true)
  surface.quality('battery')
  draw(true)
  surface.quality('auto')
  for (let i = 0; i < 6; i++) surface.sample(0.6, 5)
  assert.equal(surface.tier, 2)
  draw(true)
  draw()
  assert.deepEqual(frames.slice(-5), [16, 0, 0, 16, 0])
  surface.gl.render = () => {
    throw new Error('interrupted render')
  }
  assert.throws(() => draw(), /interrupted render/)
  assert.deepEqual(shadowMap, original)
  assert.equal(surface.gl.toneMapping, T.NoToneMapping)
  assert.equal(surface.gl.toneMappingExposure, 1.05)
  sun.shadow.dispose()
})

test('garden cells cast and receive shadows, then restore full detail after battery mode', () => {
  const art = garden({ value: 0 })
  art.banner(4, 4, 1, 1)
  art.grass({ x: 5, z: 5, r: 1 })
  art.tuft(5, 0, 5, 1, true)
  art.lily(25, 5, 1, true)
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
  assert.equal(g.drawRange.start, 0)
  const west = g.drawRange.count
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
