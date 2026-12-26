import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HERO_IDS, type Frame, type GameEvent, type Shot } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { ActionAudio } from '../src/view/action-audio.ts'
import type { Options } from '../src/view/hybrid.ts'
import { heroes, items, signals, spells } from '../src/view/sound-routes.ts'

function scene() {
  const me = unit(1, 'hero', 0, { x: 10, z: 10 }),
    foe = unit(2, 'hero', 1, { x: 14, z: 10 })
  me.hero = 'frog'
  foe.hero = 'fish'
  foe.stats.range = 7
  const f = { time: 2, units: [me, foe], events: [], shots: [] } as unknown as Frame
  let id = 0
  const event = (type: GameEvent['type'], tag?: string, fields?: Partial<GameEvent>): GameEvent => ({
    type,
    tag,
    id: ++id,
    team: 0,
    source: 1,
    target: 2,
    x: 10,
    z: 10,
    time: f.time,
    ...fields,
  })
  const shot = (tag: string, fields?: Partial<Shot>): Shot => ({
    id: ++id,
    tag,
    team: 0,
    source: 1,
    target: 2,
    x: 12,
    z: 10,
    speed: 21,
    end: { x: 14, z: 10 },
    ...fields,
  })
  const log: { key: string; options: Options }[] = []
  const impacts: { damage: number; crit: boolean; count: number; at: Options }[] = []
  const kills: [number, boolean, boolean][] = []
  const mix = {
    voices: 0,
    play(key: string, options: Options = {}) {
      log.push({ key, options })
      return true
    },
    impact(damage: number, crit: boolean, count: number, at: Options = {}) {
      impacts.push({ damage, crit, count, at })
      return true
    },
    takedown(m = 1, a = true, wipe = false) {
      kills.push([m, a, wipe])
      return true
    },
  }
  const audio = new ActionAudio()
  const pan = ({ x }: { x: number }) => {
    assert(x >= 0)
    return (x - 10) / 10
  }
  const run = (events: GameEvent[], shots: Shot[] = [], hidden: GameEvent[] = []) => {
    f.events = [...hidden, ...events]
    audio.update(mix, f, me, events, shots, pan)
  }
  const keys = () => log.map((x) => x.key)
  return { audio, f, me, foe, log, mix, pan, impacts, kills, event, shot, run, keys }
}

test('every hero and slot uses the supplied launch, including Little casting another hero’s skill', () => {
  const { event, run, me, log, keys } = scene()
  me.hero = 'little'
  for (const hero of HERO_IDS) {
    for (const slot of [0, 1, 2] as const) {
      log.length = 0
      run([event('cast', hero, { slot })])
      assert.deepEqual(
        keys(),
        heroes[hero].skills[slot].map((l) => l.cue),
        hero + ' ' + slot,
      )
    }
    log.length = 0
    run([event('attack', hero)])
    assert.deepEqual(
      keys(),
      heroes[hero].basic.map((l) => l.cue),
    )
  }
  log.length = 0
  run([
    event('cast', 'frog', { slot: 9 as 0 }),
    event('effect', 'frog-toString'),
    event('effect', 'item-constructor'),
    event('spell', '__proto__'),
  ])
  assert.deepEqual(keys(), [])
})

test('each item channel, summoner and team signal triggers only its declared layers', () => {
  for (const [id, v] of Object.entries(items)) {
    const { event, run, keys } = scene()
    const hit = event('hit', 'item-' + id),
      fx = event('effect', 'item-' + id)
    run([hit, fx, fx, hit])
    assert.deepEqual(
      keys(),
      v.layers.map((l) => l.cue),
      id,
    )
  }
  for (const [tag, layers] of Object.entries(spells)) {
    const { run, event, keys } = scene()
    run([event('spell', tag)])
    assert.deepEqual(
      keys(),
      layers.map((l) => l.cue),
      tag,
    )
  }
  for (const [tag, key] of Object.entries(signals)) {
    const { run, event, keys, log } = scene()
    run([event('signal', tag, { x: 15 }), event('signal', tag, { team: 1 })])
    assert.deepEqual(keys(), [key])
    assert.equal(log[0].options.pan, tag === 'beacon' ? 0.5 : 0)
  }
})

test('predicted cast confirmations cover only their own first effects and adjacent heals and shields', () => {
  const { event, run, keys, f } = scene()
  run(
    [
      event('effect', 'frog-jab'),
      event('effect', 'fish-arrow'),
      event('heal', undefined, { amount: 200 }),
      event('shield'),
    ],
    [],
    [
      event('cast', 'frog', { slot: 0 }),
      event('cast', 'fish', { slot: 0 }),
      event('effect', 'item-bucket'),
      event('spell', 'restore'),
    ],
  )
  assert.deepEqual(keys(), [])
  f.time += 0.15
  run([
    event('effect', 'frog-jab'),
    event('effect', 'fish-arrow', { radius: 0.32 }),
    event('effect', 'veil-cross'),
    event('cast', 'cat', { slot: 0 }),
  ])
  assert.deepEqual(keys(), ['jab', 'shot', 'snip', 'slash'])
  f.time += 0.15
  run([event('effect', 'frog-cross'), event('effect', 'trickster-pop'), event('effect', 'trickster-pop')])
  assert.deepEqual(keys().slice(-3), ['bonk', 'pop', 'puff'])
})

test('only the highest multi per killer survives a simultaneous wipe and a death ends a combo', () => {
  const { event, run, kills, impacts, f } = scene()
  run([
    event('hit', 'frog', { amount: 90 }),
    event('hit', 'frog', { amount: 270 }),
    event('hit', 'frog', { amount: 80, crit: true }),
  ])
  assert.equal(impacts[0].damage, 80)
  assert(impacts[0].crit)
  for (let i = 0; i < 6; i++) {
    f.time += 0.3
    run([
      event('hit', 'frog', { amount: 75 }),
      event('hit', 'item-volt', { amount: 800 }),
      event('hit', 'red'),
    ])
  }
  assert.deepEqual(
    impacts.map((c) => c.count),
    [1, 2, 3, 4, 5, 6, 6],
  )
  f.time += 0.1
  run([
    event('kill', undefined, { multi: 2, ace: true }),
    event('kill', undefined, { multi: 4, target: 5 }),
    event('kill', undefined, { source: 3, team: 1, target: 6 }),
  ])
  assert.deepEqual(kills, [
    [4, true, true],
    [1, false, false],
  ])
  f.time += 0.1
  run([event('hit', 'frog')])
  f.time += 0.2
  run([event('hit', 'frog', { target: 0 })])
  f.time += 0.2
  run([event('hit', 'frog', { target: 0 })])
  f.time += 1.2
  run([event('hit', 'frog')])
  assert.deepEqual(
    impacts.slice(-4).map((c) => c.count),
    [1, 1, 1, 1],
  )
})

test('projection follows shot source and impact positions, never a hidden scoreboard entry', () => {
  const { log, run, event, shot, keys, impacts, f } = scene()
  f.roster = [...f.units, { ...f.units[1], id: 9, x: -1, z: -1 }]
  run(
    [
      event('attack', 'fish', { source: 2, target: 1 }),
      event('hit', 'fish', { source: 2, target: 1, x: 8 }),
      event('effect', 'soy-splash', { source: 9, x: 44, z: 44 }),
      event('objective', 'overlord', { source: 9, x: -1, z: -1, steal: true }),
      event('signal', 'beacon', { x: -1, z: -1 }),
    ],
    [shot('fish', { source: 2, target: 1 }), shot('mouse', { source: 9, x: 9, target: 1 })],
  )
  assert.deepEqual(keys(), ['collapse', 'rally', 'marker', 'plop', 'coins'])
  assert.deepEqual(
    log.map((x) => x.options.pan),
    [0, 0, 0, 0.4, -0.1],
  )
  assert.equal(impacts[0].at.pan, -0.2)
  f.time += 0.3
  run([
    event('attack', 'clone', { source: 9, target: 5 }),
    event('buy', 'sky', { source: 2, target: 2 }),
    event('buy', 'knife', { amount: -1 }),
  ])
  assert.deepEqual(keys().slice(-3), ['back', 'coins', 'tea'])
  assert(log.at(-1)!.options.gain! < 0.35)
})

test('rapid attacks rise in pitch and reset between bursts or seats', () => {
  const { audio, log, run, event, shot, f } = scene()
  for (const d of [0, 0.15, 0.15, 0.55]) {
    f.time += d
    run([event('effect', 'cat-snow')], [shot('rabbit-express')])
  }
  const rates = (name: string) =>
    log.filter((e) => e.key === name).map((e) => Number(e.options.rate!.toFixed(3)))
  assert.deepEqual(rates('shot'), [1.15, 1.22, 1.29, 1.15])
  assert.deepEqual(rates('slash'), [1.18, 1.215, 1.251, 1.18])
  audio.reset()
  f.time += 0.15
  run([], [shot('rabbit-express')])
  assert.equal(rates('shot').at(-1), 1.15)
})

test('aura and chain spam stays below the rate gates and does not increment hit combos', () => {
  const { event, run, keys, f, impacts } = scene()
  for (let i = 0; i < 20; i++) {
    f.time = i * 0.05
    run([
      event('effect', 'item-volt'),
      event('hit', 'item-oven'),
      event('hit', 'item-frostspear'),
      event('hit', 'trickster-poison'),
      event('hit', 'soy-cauldron'),
      event('hit', 'soy-fog'),
      event('heal', undefined, { amount: 48 }),
      event('heal', undefined, { amount: 75 }),
      event('shield'),
      event('shield'),
    ])
  }
  assert.equal(impacts.length, 0)
  const count = (key: string) => keys().filter((k) => k === key).length
  assert.equal(count('zap'), 5)
  assert.equal(count('sizzle'), 2)
  assert.equal(count('boil'), 1)
  assert.equal(count('heal'), 3)
  assert.equal(count('ward'), 4)
  assert.equal(count('ice'), 20)
})
