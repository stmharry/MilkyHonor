// Bundled only into the loopback regression page. Independent simulation
// snapshots share one prepared Classic field and its actual WebGL resources.
import { Mesh } from 'three'
import { Game, STEP } from '../src/sim/game.ts'
import { LANES, RECALLS, SIGNATURES, type Frame, type PickConfig, type Slot } from '../src/sim/types.ts'
import { Battle } from '../src/view/battle.ts'
import { signaturePaints } from '../src/view/effects/style.ts'
import { Surface } from '../src/view/surface.ts'

const passive = {
  frog: 'frog-chin',
  dog: 'dog-bite',
  mai: 'mai-cotton',
  cat: 'cat-backstab',
  veil: 'veil-tear',
  sigma: 'sigma-beat',
}
type Hero = keyof typeof passive
const heroes = Object.keys(passive) as Hero[]
const players: PickConfig[] = heroes.map((hero, i) => ({
  hero,
  name: hero,
  spell: 'flash',
  lane: LANES[i % 5],
  team: i < 5 ? 0 : 1,
  signature: SIGNATURES[hero],
  recall: RECALLS[i] ?? 'classic',
}))
const slots = ['Q', 'E', 'R'] as const
type Cue = (typeof slots)[number] | 'passive' | 'channel' | 'arrival'
const cases = heroes.flatMap((hero, i) => {
  const cues: Cue[] = [...slots, 'passive']
  if (i < RECALLS.length) cues.push('channel', 'arrival')
  return cues.map((cue) => ({ hero, cue }))
})

function seek(f: Frame, time: number) {
  f.time = time
  f.tick = Math.round(time / STEP)
}

function setup(hero: Hero) {
  const game = new Game({ mode: 'classic', players, seed: 55 })
  const { world, arena } = game
  const u = world.roster[heroes.indexOf(hero)]
  const target = world.roster.find((v) => v.team !== u.team)!
  // Leave the fountain clear for arrivals. Face away for Cat's backstab.
  for (const v of world.roster) if (!v.team) Object.assign(v, { x: 30 + v.id, z: 78 })
  Object.assign(u, { x: arena.width / 2 - 1, z: arena.height / 2, dir: { x: 1, z: 0 } })
  Object.assign(target, { x: u.x + 1.8, z: u.z, dir: { x: 1, z: 0 } })
  return { game, world, u, target }
}

function scenario(hero: Hero, cue: Cue, time: number) {
  const { game, world, u, target } = setup(hero)
  seek(world, time)
  const slot = slots.findIndex((s) => s === cue)
  if (cue === 'channel' || cue === 'arrival') {
    game.input(u.id, { action: { type: 'recall' } })
    if (!(u.recallUntil > time)) throw Error('Recall rejected')
    if (cue === 'channel') seek(world, (time + u.recallUntil) / 2)
    else {
      seek(world, u.recallUntil)
      game.orders.tick(u)
      seek(world, world.time + 0.15)
    }
  } else {
    if (cue === 'passive') {
      // Prime just the prerequisite stacks, then let each kit emit the cue.
      if (hero === 'frog') u.state.frogReady = 1
      if (hero === 'veil') u.state.veilAmbush = 1
      if (hero === 'dog') Object.assign(u.state, { dogPrey: target.id, dogBites: 2 })
      if (hero === 'sigma') Object.assign(u.state, { sigmaAt: time - 1, sigmaBeats: 2 })
      if (hero === 'mai') {
        target.state['maiMarks' + u.id] = 2
        target.state['maiUntil' + u.id] = time + 1
      }
      game.combat.attack(u, target)
    } else {
      game.input(u.id, {
        action: { type: 'skill', slot: slot as Slot, target: target.id, aim: { x: target.x, z: target.z } },
      })
    }
    seek(world, time + 0.1)
  }
  const f = game.view(0)
  const source = f.units.find((v) => v.id === u.id)!
  const me = source.team ? f.units.find((v) => v.id === target.id)! : source
  const event = f.events.find(
    (e) =>
      e.source === source.id &&
      (cue === 'passive'
        ? e.type === 'effect' && e.tag === passive[hero]
        : cue === 'arrival'
          ? e.type === 'respawn' && e.tag === 'return'
          : e.type === 'cast' && e.slot === slot),
  )
  if (cue !== 'channel' && !event) throw Error(hero + ' missing ' + cue)
  return { f, source, me, event }
}

// Count only active, nontransparent Ink indices. A rig, stale buffer tail,
// attack flash or adjacent hit cannot substitute for the event under test.
function colors(mesh: Mesh) {
  const { index, drawRange, attributes } = mesh.geometry
  const c = attributes.color
  const result = new Map<string, number>()
  for (let i = 0; i < drawRange.count; i++) {
    const j = index!.getX(i)
    if (c.getW(j) <= 0.01) continue
    const key = [c.getX(j), c.getY(j), c.getZ(j)].join(',')
    result.set(key, (result.get(key) ?? 0) + 1)
  }
  return result
}

async function prepare() {
  document.getElementById('loading')!.hidden = true
  document.body.dataset.page = 'battle'
  const surface = new Surface(document.querySelector<HTMLCanvasElement>('#scene')!)
  surface.quality('detail')
  const gl = surface.gl.getContext()
  const counts = { createProgram: 0, compileShader: 0, createBuffer: 0, createTexture: 0 }
  const methods = Object.keys(counts) as (keyof typeof counts)[]
  for (const key of methods) {
    Object.assign(gl, {
      [key]: new Proxy(gl[key], {
        apply(method, receiver, args) {
          counts[key]++
          return Reflect.apply(method, receiver, args)
        },
      }),
    })
  }
  const pixel = new Uint8Array(4)
  const fence = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  const { game, world, u } = setup('frog')
  const battle = new Battle(surface, game.arena, 0, 'en')
  await battle.prepare(game.view(0))
  await document.fonts.ready
  // First field paints at the two camera stops, without an action.
  seek(world, 9)
  battle.peek = game.arena.bases[0]
  battle.draw(game.view(0), u, 1 / 60)
  battle.peek = null
  battle.draw(game.view(0), u, 1 / 60)
  fence()
  const warm = { ...counts }
  const ink = battle['scene'].getObjectByName('Spellwork')
  if (!(ink instanceof Mesh)) throw Error('Missing field Ink')
  let painted = false
  ink.onAfterRender = () => {
    painted = true
  }
  const effects = battle['effects']
  const recalls = { channel: new Set<string>(), arrival: new Set<string>() }

  const draw = (i: number) => {
    const { hero, cue } = cases[i]
    const recall = cue === 'channel' || cue === 'arrival'
    // Compare recalls at the same match time as well as the same progress.
    const { f, me, source, event } = scenario(hero, cue, recall ? 10 : 12 + 5 * i)
    const name = (recall ? (source.recall ?? 'classic') : hero) + '-' + cue
    if (source.signature !== SIGNATURES[hero]) throw Error(name + ' lost signature')
    if (recall && (source.recall ?? 'classic') !== RECALLS[heroes.indexOf(hero)])
      throw Error(name + ' lost recall')
    // Include the short startup flash in allocation checks before capturing
    // the sustained channel without it.
    if (cue === 'channel') {
      const startFrame = { ...f }
      seek(startFrame, f.events.find((e) => e.type === 'recall')!.time + 0.1)
      battle.draw(startFrame, me, 1 / 60)
      fence()
    }
    painted = false
    const start = performance.now()
    battle.draw(f, me, 1 / 60)
    const submissionMs = performance.now() - start
    fence()
    const fencedMs = performance.now() - start
    if (gl.isContextLost() || !painted) throw Error(name + ' lost field')
    const actual = colors(ink)
    // CPU-only replay at exactly the submitted timestamp. Subtract everything
    // except this event (or the sustained channel), keeping other cues intact.
    const events = f.events
    if (event) f.events = events.filter((e) => e !== event)
    else source.recallUntil = 0
    effects.update(f, me, 0, surface.low)
    const background = colors(ink)
    const added = [...actual]
      .map(([key, n]) => [key, n - (background.get(key) ?? 0)] as const)
      .filter(([, n]) => n > 0)
    if (!added.length) throw Error(name + ' emitted no Ink')
    let indices = 0
    if (recall) {
      const palette = JSON.stringify(added.sort())
      if (recalls[cue].has(palette)) throw Error(name + ' duplicates another recall')
      recalls[cue].add(palette)
      indices = added.reduce((sum, [, n]) => sum + n, 0)
    } else {
      const { base, accent } = signaturePaints[source.signature]
      const keys = [base, accent].map((c) => c.toArray().map(Math.fround).join(','))
      // The identical event without the equipped signature must lose its tint.
      f.events = events
      delete source.signature
      effects.update(f, me, 0, surface.low)
      const plain = colors(ink)
      for (const [key, n] of added)
        if (keys.includes(key) && actual.get(key)! > (plain.get(key) ?? 0)) indices += n
      if (!indices) throw Error(name + ' has no signature-colored event Ink')
    }
    for (const k of methods) if (counts[k] !== warm[k]) throw Error(name + ' triggered ' + k)
    return { name, indices, submissionMs, fencedMs }
  }
  function stop() {
    const firstUse = Object.fromEntries(methods.map((k) => [k, counts[k] - warm[k]]))
    battle.dispose()
    surface.dispose()
    return firstUse
  }
  Object.assign(window, { draw, stopField: stop })
  return { cases: cases.length, warm }
}
Object.assign(window, { prepareField: prepare })
