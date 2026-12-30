// A deterministic camera walk over the actual renderer and arena data.
// Imported only by the local browser harness in map-review.mjs.
import { outfits } from '../src/meta/cosmetics.ts'
import { Game } from '../src/sim/game.ts'
import { settle, unit } from '../src/sim/units.ts'
import { Battle } from '../src/view/battle.ts'
import { Surface } from '../src/view/surface.ts'

import { moments, moment } from './field-moments.mjs'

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
// Keep close views and edge-of-map checks separate from the historical
// 21-camera tour so existing before/after sets keep identical framing.
const vistas = {
  classic: [
    ['crossing', 57, 55, 12],
    ['canopy', 21, 97, 13],
    ['headwaters', 56, 0, 25],
    ['east-bank', 104, 6, 24],
    ['amphitheatre', 77, 77, 13],
    ['temple', 34, 35, 13],
  ],
  aram: [
    ['west-stairs', 0, 16, 26],
    ['east-stairs', 94, 16, 26],
    ['colonnade', 41, 2, 29],
    ['sea-of-clouds', 49, 31, 38],
    ['roof', 0, 16, 12],
    ['deck', 29, 16, 12],
  ],
  duel: [
    ['lotus', 4, 15, 12],
    ['eastern-lagoon', 59, 15, 25],
    ['islands', 6, 10, 27],
    ['cascade', 25, 0, 21],
    ['sun-stone', 32, 15, 12],
  ],
}
// Additional stress checkpoints are separate from the paired camera tour.
// Stack a decoy with each Tea ultimate, all seven outfits, sixty soldiers
// across five classes, two area spells and (on the bridge) a wall of hats.
const sieges = {
  classic: [
    ['siege', 13, 99, 'siege'],
    ['pit', 78, 78, 'siege'],
    ['river-siege', 56, 56, 'siege'],
    ['echo', 56, 56, 'siege'],
  ],
  aram: [
    ['siege', 15, 16, 'siege'],
    ['echo', 15, 16, 'siege'],
  ],
  duel: [],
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
// Count the text that is actually painted. Ten tall stacks can stop at the
// mesh limit, but every public badge must still display the owned quantity.
const counter = []
const fillText = CanvasRenderingContext2D.prototype.fillText
CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
  if (this.canvas.id === 'field-ink' && /^×\d+$/.test(text)) counter.push(Number(text.slice(1)))
  return fillText.call(this, text, ...args)
}
let bins = {},
  trianglesByBatch = {}
// Count target changes, not just casters. A camera over water can have no
// solid silhouette, but a reused shadow would still smear after a pan.
let shadowWrites = 0,
  terrainWrites = 0
const target = gl.setRenderTarget
gl.setRenderTarget = function (texture, ...args) {
  if (texture && texture === battle?.sun.shadow.map) shadowWrites++
  if (texture?.depthTexture?.name === 'Terrain sun depth') terrainWrites++
  return target.call(this, texture, ...args)
}
const submit = gl.renderBufferDirect
gl.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
  const calls = this.info.render.calls
  const triangles = this.info.render.triangles
  submit.call(this, camera, scene, geometry, material, object, group)
  const count = this.info.render.calls - calls
  if (!count) return
  const real = Array.isArray(object.material) ? object.material[group.materialIndex] : object.material
  if (real?.isMaterial && !materials.has(real)) {
    materials.add(real)
    real.addEventListener('dispose', release)
  }
  const key = (material.isMeshDepthMaterial ? 'shadow.' : 'scene.') + classify(object)
  bins[key] = (bins[key] || 0) + count
  trianglesByBatch[key] = (trianglesByBatch[key] || 0) + this.info.render.triangles - triangles
}

function classify(object) {
  if (object.name === 'Terrain shadow crop') return 'crop'
  if (object.name?.startsWith('mirage-')) return 'mirage'
  if (object.name === 'field-accessories') return 'wardrobe'
  if (object.name?.startsWith('wave-')) return 'waves'
  if (object.isSkinnedMesh) return object.parent?.name || 'rig'
  if (object.geometry?.attributes?.motion) return 'garden'
  if (object.isInstancedMesh) return object.name?.startsWith('cappa-') ? 'hats' : 'instanced'
  return object.material.map ? 'floor' : 'other'
}

const gpu = gl.getContext()
const pixel = new Uint8Array(4)
function check() {
  gpu.readPixels(0, 0, 1, 1, gpu.RGBA, gpu.UNSIGNED_BYTE, pixel)
  if (gpu.isContextLost() || gpu.getError() !== gpu.NO_ERROR) throw Error('WebGL failed during the tour')
}
let game, battle
const angle = 1 / 60
let actions = false
function begin(mode, quality, stress, live, scenic) {
  actions = live
  if (battle) throw Error('Unreleased arena')
  surface.quality(quality === 'medium' ? 'auto' : quality)
  if (quality === 'medium') {
    for (let i = 0; i < 160; i++) surface.sample(1 / 52, 3.6)
    if (surface.tier !== 1) throw Error('Auto did not settle on its shadowed middle tier')
  }
  game = new Game({ mode, players: [], seed: 186 })
  battle = new Battle(surface, game.arena, 0, 'tw')
  return (scenic ? vistas[mode] : live ? moments[mode] : stress ? sieges[mode] : views[mode]).map(
    ([name]) => name,
  )
}
function render(name, span = 0) {
  const { mode } = game.arena
  if (actions) {
    const { frame, me, x, z } = moment(battle, mode, name)
    return capture(name, mode, x, z, surface.height / battle.ppm, () => battle.draw(frame, me, 0))
  }
  const stops = views[mode].concat(sieges[mode], vistas[mode])
  const index = stops.findIndex((row) => row[0] === name)
  const [, x, z, action] = stops[index]
  const frame = structuredClone(game.world)
  frame.time = 180 + index * 5
  frame.tick = frame.time * 20
  const view = {
    focus: { x, z },
    span: span || (typeof action === 'number' ? action : action === 'wide' ? 26 : 17.5),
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
  if (action === 'fight' || action === 'crowns' || action === 'siege') {
    for (const [i, u] of roster.entries()) {
      if (name === 'echo') {
        u.hero = ['frog', 'powder', 'tea', 'little', 'fish'][i % 5]
        u.skin = u.team === 1 ? 'peach' : 'mint'
      }
      if (action === 'siege') Object.assign(u, outfits[i % outfits.length].look)
      const side = u.team ? 1 : -1
      const hats =
        action === 'crowns' || (action === 'siege' && mode === 'aram')
          ? 50
          : mode === 'aram'
            ? [1, 3, 5, 2, 4, 3, 2, 5, 1, 4][i]
            : 0
      add(u, side * (2 + (i % 3) * 1.88), 0.75 + 2.28 * ((i % 5) - 2), hats)
    }
    const waves = action === 'siege' ? 6 : 1
    for (let i = 0; i < 10 * waves; i++) {
      const team = Number(i % 10 >= 5)
      const line = Math.floor(i / 10)
      const kind = line === 1 ? 'vanguard' : ['melee', 'melee', 'ranged', 'siege', 'super'][i % 5]
      const m = unit(1000 + i, kind, team, { x, z })
      settle(m, frame)
      add(m, (team ? 1 : -1) * (0.92 + line * 1.26), ((i % 5) - 2) * 1.92)
    }
    if (action === 'siege') {
      for (const team of [0, 1]) {
        const tea = roster[team * 5 + 2]
        tea.hero = 'tea'
        const side = team ? 1 : -1
        for (let j = 0; j < 4; j++) {
          const clone = {
            ...tea,
            id: 900 + team * 4 + j,
            owner: tea.id,
            kind: 'clone',
            expires: frame.time + 1.3,
          }
          add(clone, side * 2.2, j * 2 - 2)
        }
        // Little can copy Tea's last cast, reset, then copy it twice more.
        if (name === 'echo') {
          const little = roster[team * 5 + 3]
          for (let i = 0; i < 9; i++) {
            add(
              {
                ...little,
                kind: 'clone',
                id: 920 + 9 * team + i,
                owner: little.id,
                expires: frame.time + 1,
              },
              side * (1.5 + 2.1 * Math.floor(i / 3)),
              ((i % 3) - 1) * 2.4,
            )
          }
        }
      }
    }
    if (action === 'fight' || action === 'siege') {
      for (const team of [0, 1]) {
        const side = team ? 1 : -1
        frame.zones.push({
          id: 800 + team,
          team,
          source: roster[team * 5].id,
          tag: team ? 'frog-skyfall' : 'soy-cauldron',
          x: x + 4 * side,
          z,
          r: 3,
          start: frame.time - 0.21,
          until: frame.time + 1,
        })
      }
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
  return capture(name, mode, x, z, view.span, () => battle.spectate(frame, angle, view))
}
function capture(name, mode, x, z, span, renderFrame) {
  // Include a fresh shadow frame as well as an unchanged view.
  const draws = []
  for (let i = 0; i < 3; i++) {
    bins = {}
    trianglesByBatch = {}
    shadowWrites = terrainWrites = 0
    counter.length = 0
    gl.info.reset()
    renderFrame()
    draws.push({
      bins,
      trianglesByBatch,
      shadowWrites,
      terrainWrites,
      shadow: battle.sun.shadow.map?.width ?? 0,
      height: battle.sun.shadow.map?.height ?? 0,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
    })
  }
  check()
  const ink = document.getElementById('field-ink')
  const paving = battle.terrain.root.children.find((node) => node.material?.defines?.CLASSIC_PAVING)?.material.map.image
  return {
    name,
    mode,
    x,
    z,
    span,
    draws,
    density: gl.getPixelRatio(),
    paving: paving && [paving.width, paving.height],
    buffer: [gpu.drawingBufferWidth, gpu.drawingBufferHeight],
    ink: [ink.width, ink.height],
    visible: battle.labels.length,
    hats: counter.slice(),
    ...gl.info.memory,
  }
}
// Compare a reused crop, after panning in light space, with all of the
// original terrain casting directly. Freeze the poses, wind and effects.
function compareShadow() {
  const { sun, terrain, landscape, scene, camera, shadows } = battle
  const size = sun.shadow.map.width
  const draw = () => {
    // Force both sides of the comparison to rasterize the chosen casters.
    shadows.invalidate?.()
    shadows.render(surface, sun, scene, camera)
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gpu
    const out = new Uint8Array(w * h * 4)
    gpu.readPixels(0, 0, w, h, gpu.RGBA, gpu.UNSIGNED_BYTE, out)
    check()
    return out
  }
  const { position, target } = sun
  const centre = position.clone()
  const focus = target.position.clone()
  const view = sun.shadow.camera
  const offset = centre
    .clone()
    .set(0, 0, 0)
    .addScaledVector(centre.clone().setFromMatrixColumn(view.matrixWorld, 0), view.right / 8)
    .addScaledVector(centre.clone().setFromMatrixColumn(view.matrixWorld, 1), -view.top / 16)
    .addScaledVector(centre.clone().setFromMatrixColumn(view.matrixWorld, 2), 1.25)
  position.add(offset)
  target.position.add(offset)
  landscape.invalidate()
  landscape.update(size)
  position.copy(centre)
  target.position.copy(focus)
  terrainWrites = 0
  landscape.update(size)
  if (terrainWrites) throw Error('A small pan invalidated the static shadow')
  const cached = draw()
  const { strips, ridges = [], trimInstances, frustum } = terrain.scenery
  const saved = [...strips, ...ridges].map(({ mesh }) => [mesh, mesh.visible, { ...mesh.geometry.drawRange }])
  landscape.live.visible = false
  trimInstances?.()
  for (const [mesh] of saved) {
    mesh.visible = mesh.castShadow = true
    mesh.geometry.setDrawRange(0, Infinity)
  }
  const direct = draw()
  for (const [mesh, visible, range] of saved) {
    mesh.castShadow = false
    mesh.visible = visible
    mesh.geometry.setDrawRange(range.start, range.count)
  }
  trimInstances?.(frustum)
  landscape.live.visible = true
  draw()
  let sum = 0,
    changed = 0,
    peak = 0
  for (let i = 0; i < direct.length; i += 4) {
    let worst = 0
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(cached[i + c] - direct[i + c])
      sum += d
      worst = Math.max(worst, d)
    }
    if (worst > 8) changed++
    peak = Math.max(peak, worst)
  }
  return { mean: sum / (direct.length * 0.75), fraction: changed / (direct.length / 4), peak }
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
  compareShadow,
  close,
  stop: () => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }))
    return { ...gl.info.memory }
  },
}
