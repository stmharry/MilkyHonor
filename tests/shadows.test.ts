import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { BattleShadows, Surface } from '../src/view/surface.ts'
import { garden } from '../src/view/terrain/garden.ts'

test('battle shadows alternate on auto, refresh on change and restore shared renderer flags', () => {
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
      render() {
        assert.equal(shadowMap.autoUpdate, false)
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
  function draw(force = false) {
    shadows.render(surface, sun, scene, camera, force)
    assert.deepEqual(shadowMap, original)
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
  sun.shadow.map = new T.WebGLRenderTarget(512, 512)
  sun.shadow.map.addEventListener('dispose', () => {
    released = true
  })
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
  assert.deepEqual(frames, [512, 0, 512, 512, 0, 512, 0, 0, 512, 1024, 0, 1024, 1024])
  surface.gl.render = () => {
    throw new Error('interrupted render')
  }
  assert.throws(() => draw(), /interrupted render/)
  assert.deepEqual(shadowMap, original)
  sun.shadow.dispose()
})

test('garden cells exclude cover from shadow draws and restore both colour detail ranges', () => {
  const art = garden({ value: 0 })
  art.banner(4, 4, 1, 1)
  art.grass({ x: 5, z: 5, r: 1 })
  art.tuft(5, 0, 5, 1, true)
  art.lily(25, 5, 1, true)
  const root = new T.Group()
  const scenery = art.finish(root)
  assert.equal(root.children.length, 2)
  const [mixed, lily] = root.children as T.Mesh[]
  assert.equal(lily.castShadow, false)
  assert.equal(mixed.castShadow, true)
  const g = mixed.geometry
  const shadowCount = () => {
    const before = g.drawRange.count
    Reflect.apply(mixed.onBeforeShadow, mixed, [])
    const count = g.drawRange.count
    Reflect.apply(mixed.onAfterShadow, mixed, [])
    assert.equal(g.drawRange.count, before)
    return count
  }
  const solid = shadowCount()
  assert.ok(solid > 0 && solid < g.attributes.position.count)
  scenery.detail(true)
  assert.ok(g.drawRange.count > solid && g.drawRange.count < g.attributes.position.count)
  assert.equal(shadowCount(), solid)
  scenery.detail(false)
  assert.equal(g.drawRange.count, Infinity)
  g.dispose()
  lily.geometry.dispose()
  scenery.material.dispose()
})
