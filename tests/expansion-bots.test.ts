import assert from 'node:assert/strict'
import test from 'node:test'
import { Bots } from '../src/sim/bots.ts'
import { botBuild } from '../src/sim/bots/equipment.ts'
import { Game } from '../src/sim/game.ts'
import { items } from '../src/sim/items.ts'
import { validBuild } from '../src/meta/profile.ts'
import { HERO_IDS, LANES, type HeroId, type Lane, type PickConfig } from '../src/sim/types.ts'
import { arenas } from '../src/sim/maps.ts'
import { openingGate } from '../src/sim/rules.ts'
import { MODES, type Difficulty, type Frame, type Mode, type SignalOrder, type Team } from '../src/sim/types.ts'
import { addPlayer, refresh, unit } from '../src/sim/units.ts'

function setup(item: string, mode: Mode = 'classic') {
  const a = arenas[mode]
  function player(id: number, team: Team, offset: number) {
    const hero = id === 1 && item === 'sunbow' ? 'mouse' : 'frog'
    const v = addPlayer(id, { hero, team, lane: 'mid', name: hero, spell: 'flash', bot: true }, a)
    Object.assign(v, { x: a.width / 2 + offset, z: a.height / 2, gold: 0, spellCd: 10, healCd: 10, cd: [10, 10, 10] })
    return v
  }
  const u = player(1, 0, 0), foe = player(2, 1, 2)
  u.items = [item]
  refresh(u, true)
  const f: Frame = {
    mode, time: 30, tick: 600, winner: null, units: [u, foe], roster: [u, foe],
    walls: [], zones: [], shots: [], events: [], kills: [0, 0], runes: [], vanguard: [0, 0], tyrant: [0, 0],
  }
  const bots = new Bots()
  const think = (difficulty: Difficulty = 'normal', order?: SignalOrder) => bots.think(f, a, u, difficulty, order)
  return { a, u, foe, f, think, player }
}

for (const mode of MODES) {
  test(mode + ' uses equipped actives after the gate and respects novice restraint', () => {
    for (const item of ['sunbow', 'bloodrage', 'spring', 'mirror_eye']) {
      for (const difficulty of ['novice', 'easy', 'normal', 'hard'] as const) {
        const { f, u, think } = setup(item, mode)
        if (item === 'spring') u.mp = 0
        f.time = openingGate(mode) - 0.05
        assert.deepEqual(think(difficulty), {})
        f.time = openingGate(mode)
        const before = structuredClone(f)
        const cmd = think(difficulty)
        assert.deepEqual(f, before)
        if (difficulty === 'novice') {
          assert.notEqual(cmd.action?.type, 'active')
          f.time += 1
          assert.notEqual(think(difficulty).action?.type, 'active')
        } else {
          assert.deepEqual(cmd.action, { type: 'active' }, item + ' ' + difficulty)
        }
      }
    }
  })
}

test('Sunbow opens within extended range and helps kite a close pursuer on retreat', () => {
  const { u, foe, think } = setup('sunbow', 'duel')
  foe.x = u.x + u.stats.range + foe.r + 1.9
  assert.notEqual(think().action?.type, 'active')
  foe.x -= 0.2
  assert.equal(think().action?.type, 'active')
  for (const mode of ['classic', 'aram'] as const) {
    const { u, think } = setup('sunbow', mode)
    const cmd = think('hard', { id: 'retreat', at: u, source: 9, until: 35 })
    assert.equal(cmd.action?.type, 'active')
    assert.ok(cmd.go && cmd.go.x < u.x)
  }
})

test('Bloodrage needs an immediate fight away from fountains with HP to spare', () => {
  const { u, foe, think, a } = setup('bloodrage')
  foe.x = u.x + 8
  assert.notEqual(think().action?.type, 'active')
  foe.x = u.x + 1
  assert.notEqual(think('hard', { id: 'retreat', at: u, source: 9, until: 35 }).action?.type, 'active')
  u.hp *= 0.15
  assert.notEqual(think().action?.type, 'active')
  u.hp = u.stats.hp
  for (const base of a.bases) {
    Object.assign(u, base)
    Object.assign(foe, base)
    assert.notEqual(think().action?.type, 'active')
  }
})

test('offensive buffs stay ready when farming or following a gather order past a side fight', () => {
  for (const item of ['sunbow', 'bloodrage']) {
    const { f, u, think } = setup(item)
    const at = { x: u.x - 12, z: u.z }
    assert.deepEqual(think('normal', { id: 'gather', at, source: 9, until: 35 }), { go: at })
    f.units = [u, unit(3, 'melee', 1, u)]
    assert.deepEqual(think().action, { type: 'attack', target: 3 })
  }
})

test('Spring can sustain a teammate without enemies and checks only the actual recipients for low MP', () => {
  const { f, u, player, think } = setup('spring', 'aram')
  u.hp *= 0.75
  const low = player(3, 0, 8), other = player(4, 0, 2)
  low.stats.hp = 2000
  low.hp = 1600
  other.hp = other.stats.hp * 0.9
  other.mp = 0
  const dead = player(5, 0, 1), far = player(6, 0, 8.01)
  dead.hp = 0
  far.hp = 1
  f.units = [{ ...u }, low, other, dead, far, unit(7, 'clone', 0, u)]
  assert.notEqual(think().action?.type, 'active')
  low.mp = 0
  assert.equal(think().action?.type, 'active')
  f.time++
  low.mp = low.stats.mp
  low.hp = 600
  assert.equal(think().action?.type, 'active')
})

test('Spring saves its cooldown during fountain regeneration but can restore a solo laner', () => {
  const { a, u, f, think } = setup('spring', 'duel')
  f.units = [u]
  u.mp = 0
  Object.assign(u, a.bases[0])
  assert.notEqual(think().action?.type, 'active')
  u.x += 12
  assert.equal(think().action?.type, 'active')
})

test('Mirror Eye reacts to visible heroes only, up to 10 m, and forgets them in fog', () => {
  const { f, u, foe, think } = setup('mirror_eye')
  foe.x = u.x + 10.01
  assert.notEqual(think().action?.type, 'active')
  foe.x = u.x + 10
  foe.buffs.stasis = { until: 31, value: 0, source: foe.id }
  assert.notEqual(think().action?.type, 'active')
  delete foe.buffs.stasis
  assert.equal(think().action?.type, 'active')
  f.time++
  f.units = [u, unit(3, 'melee', 1, u)]
  assert.notEqual(think().action?.type, 'active')
})

test('active items respect control, cooldown, utility priority and the shared decision interval', () => {
  const { u, f, think } = setup('mirror_eye')
  for (const control of ['stun', 'root', 'airborne', 'taunt', 'silence', 'stasis'] as const) {
    u.buffs[control] = { until: 31, value: 0, source: 2 }
    assert.notEqual(think().action?.type, 'active', control)
    delete u.buffs[control]
  }
  u.activeCd = 1
  assert.notEqual(think().action?.type, 'active')
  u.activeCd = 0
  u.spell = 'cleanse'
  u.spellCd = 0
  u.buffs.stun = { until: 31, value: 0, source: 2 }
  assert.deepEqual(think().action, { type: 'spell' })
  delete u.buffs.stun
  f.time += 0.2
  assert.notEqual(think().action?.type, 'active')
  f.time += 0.4
  assert.equal(think().action?.type, 'active')
})

test('passive auras and unpurchased plans never provide an active button', () => {
  for (const item of ['polar', 'banner']) {
    const { u, think } = setup(item)
    u.hp *= 0.4
    u.build = ['mirror_eye']
    assert.notEqual(think().action?.type, 'active')
  }
  const { f, u, think } = setup('mirror_eye')
  u.items = []
  u.build = ['mirror_eye']
  assert.equal(think().action?.type, 'attack')
  f.time++
  u.gold = 2000
  assert.deepEqual(think().action, { type: 'buy', item: 'mirror_eye' })
})

test('bots exchange an exhausted shell, respecting price, the team discount and the ARAM shop window', () => {
  for (const mode of MODES) {
    const { f, u, a, think, player } = setup('shell', mode)
    u.gold = items.preserve.price - Math.floor(items.empty.price * .6) - 1
    u.build = ['grip', 'oven', 'heart', 'longnight', 'dawnlight', 'shell']
    u.items = [...u.build.slice(0, 5), 'empty']
    u.state.shellUses = 2
    if (mode === 'aram') {
      assert.notEqual(think().action?.type, 'swap')
      Object.assign(u, a.bases[0])
    }
    assert.deepEqual(think().action, { type: 'sell', index: 5 })
    const ally = player(54, 0, 0)
    ally.hero = 'mouse'
    f.roster.push(ally)
    f.time += 1
    const cmd = think()
    assert.deepEqual(cmd.action, { type: 'swap', index: 5, from: 'empty', item: 'preserve' })
    if (mode === 'aram') assert.deepEqual(cmd.move, { x: 0, z: 0 })
  }
})

test('legacy actives still engage, mitigate or shield wounded teammates', () => {
  assert.equal(setup('horn').think().action?.type, 'active')
  for (const item of ['sky', 'stasis']) {
    const { u, think } = setup(item)
    assert.notEqual(think().action?.type, 'active')
    u.hp *= 0.4
    assert.equal(think().action?.type, 'active')
  }
  const { f, think, player } = setup('bucket')
  const friend = player(3, 0, 7)
  friend.hp *= 0.5
  f.units.push(friend)
  assert.equal(think().action?.type, 'active')
})

const seat = (hero: HeroId, lane: Lane = 'mid', team: Team = 0): PickConfig =>
  ({ hero, lane, team, name: hero, spell: 'flash', bot: true })

test('forced bot assignments keep one boots slot and the correct economy for their actual role', () => {
  for (const hero of HERO_IDS) for (const lane of LANES) for (const mode of MODES) {
    const p = seat(hero, lane)
    const roster = [p, seat('bottle', 'roam', 1), seat('tea', 'mid', 1)]
    const plan = botBuild(p, mode, roster)
    const info = [hero, lane, mode, plan].join(' ')
    const groups = plan.map(id => items[id].group)
    assert.equal(plan.length, new Set(plan).size, info)
    assert.ok(validBuild(plan), info)
    assert.ok(groups.includes('boots'), info)
    assert.equal(groups.includes('jungle'), mode === 'classic' && lane === 'jungle', info)
    if (mode !== 'aram') assert.equal(groups.includes('support'), mode === 'classic' && lane === 'roam', info)
  }
})

test('bots choose a plan using public opponents and lane, without replacing explicit loadouts', () => {
  const gear = (hero: HeroId, lane: Lane, foes: HeroId[], mode: Mode = 'classic') => {
    const p = seat(hero, lane)
    return botBuild(p, mode, [p, ...foes.map(id => seat(id, 'mid', 1))])
  }
  assert.equal(gear('trickster', 'roam', ['tea'])[0], 'mirror_eye')
  assert.equal(gear('trickster', 'roam', ['frog'])[0], 'banner')
  assert.equal(gear('bottle', 'roam', ['rooster', 'mouse', 'fish'])[0], 'spring')
  assert.equal(gear('bottle', 'roam', ['frog'], 'aram')[0], 'spring')
  assert.ok(gear('little', 'mid', ['bottle']).includes('venom'))
  assert.ok(gear('mouse', 'farm', ['bottle']).includes('punish'))
  const players = [
    seat('fish', 'jungle'), seat('trickster', 'mid'),
    { ...seat('sigma', 'jungle', 1), build: ['stasis'] },
    { ...seat('rooster', 'mid', 1), bot: false, build: ['shadow'] },
  ]
  const g = new Game({ mode: 'classic', players })
  const [fish, trickster, bot, human] = g.world.roster
  assert.equal(fish.build[0], 'runeblade')
  assert.ok(trickster.build.every(id => items[id].group !== 'support'))
  assert.deepEqual(bot.build, ['stasis'])
  g.setBot(human.id, true)
  assert.deepEqual(human.build, ['shadow'])
})
