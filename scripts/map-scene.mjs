// A deterministic camera walk over the actual renderer and arena data.
// Imported only by the local browser harness in map-review.mjs.
import { Game } from '../src/sim/game.ts'
import { settle, unit } from '../src/sim/units.ts'
import { Battle } from '../src/view/battle.ts'
import { Surface } from '../src/view/surface.ts'

const views = {
  classic: [
    ['mid', 46, 66, 'lane'],
    ['river', 56, 56],
    ['tyrant', 78, 78],
    ['overlord', 34, 34],
    ['blue', 27, 56],
    ['red', 56, 85],
    ['base', 9, 102, 'spawn'],
    ['falls', 56, 1],
    ['passage', 31, 43, 'fog'],
    ['teamfight', 56, 56, 'fight'],
  ],
  aram: [
    ['sun', 48, 16],
    ['gate', 10, 16, 'spawn'],
    ['shrine', 41, 11.5],
    ['tower', 31, 16, 'lane'],
    ['gorge', 48, 23, 'wide'],
    ['hats', 48, 16, 'fight'],
    ['crowns', 48, 16, 'crowns'],
  ],
  duel: [
    ['rally', 32, 15, 'lane'],
    ['sanctuary', 8, 15, 'spawn'],
    ['lagoon', 25, 7],
    ['tower', 46, 16, 'damage'],
  ],
}
document.getElementById('loading').hidden = true
document.body.dataset.page = 'battle'
const surface = new Surface(document.getElementById('scene'))
const { gl } = surface
gl.info.autoReset = false

// Inspect actual draw submissions, including the shadow pass. This hook
// is for scene inspection only. Timing trials use the uninstrumented renderer.
const materials = new Set()
const release = (e) => materials.delete(e.target)
let bins = {}
const submit = gl.renderBufferDirect
gl.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
  const calls = this.info.render.calls
  submit.call(this, camera, scene, geometry, material, object, group)
  const count = this.info.render.calls - calls
  if (!count) return
  const real = object.material
  if (real?.isMaterial && !materials.has(real)) {
    materials.add(real)
    real.addEventListener('dispose', release)
  }
  const key =
    (material.isMeshDepthMaterial ? 'shadow.' : 'scene.') +
    (object.isSkinnedMesh
      ? object.parent?.name || 'rig'
      : object.geometry?.attributes?.motion
        ? 'garden'
        : object.isInstancedMesh
          ? object.name?.startsWith('cappa-')
            ? 'hats'
            : 'instanced'
          : object.material.map
            ? 'floor'
            : 'other')
  bins[key] = (bins[key] || 0) + count
}

const gpu = gl.getContext()
const pixel = new Uint8Array(4)
function check() {
  gpu.readPixels(0, 0, 1, 1, gpu.RGBA, gpu.UNSIGNED_BYTE, pixel)
  if (gpu.isContextLost() || gpu.getError() !== gpu.NO_ERROR) throw Error('WebGL failed during the tour')
}
let game, battle
const angle = 1 / 60
function begin(mode, quality) {
  if (battle) throw Error('Unreleased arena')
  surface.quality(quality)
  game = new Game({ mode, players: [], seed: 186 })
  battle = new Battle(surface, game.arena, 0, 'tw')
  return views[mode].map(([name]) => name)
}
function render(name) {
  const { mode } = game.arena
  const index = views[mode].findIndex((row) => row[0] === name)
  const [, x, z, action] = views[mode][index]
  const frame = structuredClone(game.world)
  frame.time = 180 + index * 5
  frame.tick = frame.time * 20
  const view = {
    focus: { x, z },
    span: action === 'wide' ? 26 : 17.5,
    vision: action === 'fog' ? 0 : 'full',
  }
  const { roster } = frame
  frame.units = frame.units.filter((u) => !u.hero)
  for (const u of frame.units) {
    if (u.kind === 'tyrant' || u.kind === 'overlord') u.hp = u.stats.hp
    if (u.kind === 'tower' && action === 'damage') u.hp = Math.round(u.stats.hp * 0.16)
  }
  const add = (u, dx, dz, hats = 0) => {
    Object.assign(u, {
      x: x + dx,
      z: z + dz,
      dir: { x: u.team ? -1 : 1, z: 0.4 },
      hp: Math.ceil(u.stats.hp * (0.95 - 0.1 * (u.id % 5))),
    })
    if (hats) u.hats = hats
    frame.units.push(u)
  }
  if (action === 'fight' || action === 'crowns') {
    for (const [i, u] of roster.entries()) {
      const side = u.team ? 1 : -1
      const hats = action === 'crowns' ? 50 : mode === 'aram' ? [1, 3, 5, 2, 4, 3, 2, 5, 1, 4][i] : 0
      add(u, side * (2 + (i % 3) * 1.88), 0.75 + 2.28 * ((i % 5) - 2), hats)
    }
    for (let i = 0; i < 10; i++) {
      const team = Number(i >= 5)
      const m = unit(1000 + i, ['melee', 'melee', 'ranged', 'siege', 'super'][i % 5], team, { x, z })
      settle(m, frame)
      add(m, team ? 0.92 : -0.92, ((i % 5) - 2) * 1.92)
    }
    frame.events = roster.slice(0, 5).map((u, i) => ({
      id: 100 + i,
      type: i === 2 ? 'heal' : 'hit',
      time: frame.time - 0.14,
      x: u.x,
      z: u.z,
      source: roster[5].id,
      target: u.id,
      team: 1,
      amount: 142 + i * 37,
    }))
  } else if (action === 'lane') {
    add(roster[0], mode === 'aram' ? -2.9 : -3.5, 1.5)
    add(
      roster.find((u) => u.team === 1),
      3.1,
      -1.6,
    )
  } else if (action === 'fog') {
    add(roster[0], -4, 0.6)
    frame.units = frame.units.filter((u) => u.team === 0)
  } else if (action === 'spawn') {
    add(roster[0], 2.7, 2.7)
  }
  // Include a fresh shadow frame as well as an unchanged view.
  const draws = []
  for (let i = 0; i < 3; i++) {
    bins = {}
    gl.info.reset()
    battle.spectate(frame, angle, view)
    draws.push({ bins, calls: gl.info.render.calls, triangles: gl.info.render.triangles })
  }
  check()
  return { name, mode, x, z, draws, visible: battle.labels.length, ...gl.info.memory }
}
function close() {
  battle.dispose()
  check()
  battle = game = undefined
  return {
    ...gl.info.memory,
    materials: materials.size,
    overlays: document.querySelectorAll('#field-ink').length,
  }
}
window.tour = {
  begin,
  render,
  close,
  stop: () => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }))
    return { ...gl.info.memory }
  },
}
