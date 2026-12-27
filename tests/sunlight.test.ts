import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { Game } from '../src/sim/game.ts'
import { unit } from '../src/sim/units.ts'
import { Brush } from '../src/view/terrain/grove.ts'
import { enamelBody, highSky, inCover } from '../src/view/sunlight.ts'
import { TurretResponse } from '../src/view/turret-response.ts'

test('brush shading follows the observer, attacks, reveal and current sight, even between ticks', () => {
  for (const team of [0, 1] as const) {
    const game = new Game({ mode: 'duel', players: [] })
    const { world, arena } = game
    world.time = 18
    const patch = arena.brush[0]
    const u = unit(90, 'hero', team, patch)
    const enemy = unit(91, 'hero', team ? 0 : 1, { x: patch.x + 5, z: patch.z })
    world.units = [u, enemy]
    const covered = () => inCover(arena, world, u, team)
    assert(covered())
    assert(inCover(arena, world, u, 'full'))
    assert(!inCover(arena, world, u, team ? 0 : 1))
    u.lastAttackAt = 17.01
    assert(!covered())
    u.lastAttackAt = 17
    assert(covered())
    u.buffs.reveal = { source: enemy.id, until: 18.2, value: 1 }
    assert(!covered())
    world.time = 18.2
    assert(covered())
    enemy.x = patch.x + 1
    assert(!covered())
    world.units.pop()
    // A roster row can survive fog. No effect can use that row's position.
    world.roster = [u, enemy]
    assert(covered())
    u.hp = 0
    assert(!covered())
    u.hp = 500
    u.x = 32
    u.z = 15
    assert(!covered())
  }
})

test('grass points away from a passing hero and forgets the bend on the first hidden or dead frame', () => {
  const grass = new Brush()
  const root = grass.patch({ x: 5, z: 9, r: 2 })
  root(4.65, 9)
  root(5.35, 9)
  const { texture, update } = grass.finish()
  const u = unit(100, 'hero', 1, { x: 5, z: 9 })
  const data = texture.image.data
  assert(data instanceof Uint8Array)
  update([u])
  assert(data[0] < 128 && data[4] > 128 && data[2] > 0 && data[6] > 0)
  const version = texture.version
  update([])
  assert(texture.version > version)
  assert(data.every((v) => v === 0))
  update([u])
  u.hp = 0
  update([u])
  assert(data.every((v) => v === 0))
  texture.dispose()
})

test('each battle coat has a separate concealment uniform, one program and the original rig shader', () => {
  const geometry = new T.BufferGeometry()
  const bodies = [0, 1].map(() => {
    const material = new T.MeshStandardMaterial()
    material.onBeforeCompile = (shader) => {
      shader.uniforms.rigPose = { value: 1 }
    }
    const coat = enamelBody(new T.SkinnedMesh(geometry, material))
    const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
    material.onBeforeCompile(shader, {} as T.WebGLRenderer)
    assert.equal(shader.uniforms.rigPose.value, 1)
    assert.equal(shader.uniforms.leafShade, coat)
    assert(material.transparent)
    assert.match(shader.fragmentShader, /diffuseColor\.a\*=1\.-leafShade\*\.28/)
    return { material, coat }
  })
  bodies[1].coat.value = 1
  assert.equal(bodies[0].coat.value, 0)
  assert.equal(bodies[0].material.customProgramCacheKey(), bodies[1].material.customProgramCacheKey())
  for (const b of bodies) b.material.dispose()
  geometry.dispose()
  const sky = highSky()
  assert(sky.image.data instanceof Uint16Array)
  const samples = Array.from(sky.image.data, T.DataUtils.fromHalfFloat)
  assert(samples.every((value) => Number.isFinite(value) && value >= 0))
  assert(samples.some((value) => value > 3))
  sky.dispose()
})

test('tower lock switches from escort to player, clears on lost sight and rebuilds after a TV rewind', () => {
  const { arena, world } = new Game({ mode: 'classic', players: [] })
  const scene = new T.Scene()
  const response = new TurretResponse(scene, arena)
  const tower = unit(10, 'tower', 1, { x: 11, z: 11 })
  const me = unit(11, 'hero', 0, { x: 14, z: 11 })
  const escort = unit(12, 'melee', 0, { x: 12, z: 11 })
  tower.stats.range = 8
  const ring = scene.getObjectByName('Tower reach') as T.Mesh<T.InstancedBufferGeometry>
  const ray = scene.getObjectByName('Lotus lock')!
  const light = scene.getObjectByName('Lotus light') as T.Mesh<T.InstancedBufferGeometry>
  const rock = scene.getObjectByName('Shattered lotus plinths')!
  const smoke = scene.getObjectByName('Drifting ash and cinders')!
  const mark = () => ring.geometry.getAttribute('circle').getW(0)
  world.units = [tower, me, escort]
  tower.target = escort.id
  response.update(world, me, false)
  assert(ring.visible && !ray.visible)
  assert.equal(mark(), -1)
  assert.equal(light.geometry.instanceCount, 2)
  assert(light.visible)
  tower.target = me.id
  response.update(world, me, false)
  assert(ray.visible)
  assert.equal(mark(), 1)
  response.update(world, undefined, false)
  assert(ray.visible && !ring.visible)
  world.units = [tower]
  world.roster = [me]
  response.update(world, me, false)
  assert(!ray.visible && !ring.visible)
  tower.hp = 0
  response.update(world, undefined, true)
  assert(rock.visible && smoke.visible)
  assert(!light.visible)
  assert.equal(light.geometry.instanceCount, 0)
  tower.hp = 1
  response.update(world, undefined, false)
  assert(!rock.visible && !smoke.visible)
  assert(light.visible)
  response.update(world, undefined, true)
  assert.equal(light.geometry.instanceCount, 1)
  world.winner = 0
  response.update(world, undefined, false)
  assert(!light.visible)
  response.dispose()
  assert.equal(scene.children.length, 0)
})
