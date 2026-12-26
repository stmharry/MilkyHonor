import assert from 'node:assert/strict'
import test from 'node:test'
import { LiveCommentary, laneName, side } from '../src/broadcast/analysis.ts'
import type { Callout, Mood } from '../src/broadcast/types.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { tr, tx } from '../src/i18n.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { items } from '../src/sim/items/catalog.ts'
import type { GameEvent, Lang, Mode, Unit } from '../src/sim/types.ts'

const languages = ['tw', 'cn', 'en'] as const

function booth(lang: Lang, mode: Mode = 'duel') {
  const live = new LiveCommentary(lang, 42)
  const f = new Game({ mode, players: [], seed: 17 }).world
  const a = f.roster[0]
  const b = f.roster.find((u) => u.team === 1)!
  a.hero = 'frog'
  b.hero = 'mouse'
  for (const u of f.units) u.name = '[untrusted]<script>'
  const seen = new Set<number>()
  let last = 0
  let id = 0
  function at(time: number, ...events: (Partial<GameEvent> & Pick<GameEvent, 'type'>)[]) {
    f.time = time
    f.events = events.map((e) => ({
      id: ++id,
      time,
      team: a.team,
      source: a.id,
      target: b.id,
      x: 0,
      z: 0,
      ...e,
    }))
    const call = live.update(f, last, true, seen)
    if (call) {
      assert.ok(!seen.has(call.id))
      seen.add(call.id)
      last = call.time
      if (events.length) assert.equal(call.id, id)
    }
    return call
  }
  function check(call: Callout | undefined, mood: Mood, ...facts: string[]) {
    assert.ok(call?.spoken)
    assert.doesNotMatch(call.title + call.body, /untrusted|__proto__|undefined|<script>/)
    assert.equal(call.mood, mood)
    assert.equal(plainLine(call.spoken), call.spoken)
    assert.doesNotMatch(call.spoken, /untrusted|__proto__|undefined| · /)
    if (lang === 'en') assert.doesNotMatch(call.spoken, /\p{Script=Han}/u)
    else assert.match(call.spoken, /\p{Script=Han}/u)
    for (const fact of facts) assert.ok(call.spoken.includes(fact), call.spoken)
    return call.spoken
  }
  at(0)
  return { f, a, b, at, check }
}

test('field voice rotates copied ultimates, names catalogue gear and keeps the clutch threshold', () => {
  for (const l of languages) {
    const { a, at, check } = booth(l)
    const name = tr(l, heroes.frog.name)
    const skill = tr(l, heroes.mouse.skills[2].name)
    const casts = new Set<string>()
    for (let i = 0; i < 6; i++) {
      const call = at(1 + 12 * i, { type: 'cast', tag: 'mouse', slot: 2 })
      casts.add(check(call, 'tense', name, skill))
    }
    assert.equal(casts.size, 6)
    check(at(64, { type: 'buy', tag: 'axe', amount: 1 }), 'playful', name, tr(l, items.axe.name))
    a.hp = a.stats.hp * 0.3
    assert.equal(at(67, { type: 'spell', tag: 'flash' }, { type: 'recall' }), undefined)
    a.hp = a.stats.hp * 0.29
    check(at(68, { type: 'spell', tag: 'flash' }), 'shock', name)
    check(at(70, { type: 'recall' }), 'shock', name)
    a.hp = a.stats.hp * 0.51
    check(at(72, { type: 'spell', tag: 'restore' }), 'shock', name)
    a.hero = '<script>' as Unit['hero']
    check(at(75, { type: 'cast', tag: 'mouse', slot: 2 }), 'tense', side(l, a.team), skill)
  }
})

test('chases, duels and group fights distinguish mirror picks and count actual participants', () => {
  for (const l of languages) {
    const { f, a, b, at, check } = booth(l, 'classic')
    b.hero = a.hero
    const names = ([0, 1] as const).map(
      (team) => side(l, team) + (l === 'en' ? ' ' : '') + tr(l, heroes.frog.name),
    )
    const c = f.roster[1]
    for (const u of [a, b, c]) Object.assign(u, { x: 10, z: 10, moving: true, dir: { x: 1, z: 0 } })
    b.x += 3
    b.hp = b.stats.hp * 0.25
    const hit = { type: 'hit' } as const
    const back = { ...hit, source: b.id, team: b.team, target: a.id }
    check(at(1, hit), 'tense', ...names, '25%')
    b.hp = b.stats.hp
    check(at(3, hit, back, hit, back), 'tense', ...names)
    check(at(15, { ...hit, source: c.id }, back, hit), 'tense', ...names, '3')
    c.hp = c.stats.hp * 0.51
    check(at(17, { type: 'spell', tag: 'heal' }), 'shock', names[0])
  }
})

test('waves, camps, steals, rally and live objectives speak localized facts without changing event IDs', () => {
  for (const l of languages) {
    const { f, at, check } = booth(l, 'classic')
    const name = tr(l, heroes.frog.name)
    check(at(1, { type: 'wave', amount: 7 }), 'calm', '7')
    check(at(6, { type: 'objective', tag: 'blue' }), 'playful', name, tx(l, '藍增益', 'blue buff', '蓝增益'))
    const steal = check(
      at(18, { type: 'objective', tag: 'boar', steal: true }),
      'playful',
      name,
      tx(l, '奶豬', 'Milk Boar', '奶猪'),
    )
    assert.match(steal, /steal|stolen|搶|抢|偷/i)
    check(at(23, { type: 'rune', tag: 'rally' }), 'tense', name, tx(l, '先鋒', 'rally', '先锋'))
    const tower = f.units.find((u) => u.kind === 'tower')!
    tower.hp = tower.stats.hp * 0.2
    check(at(25), 'tense', side(l, tower.team), laneName(l, tower.lane), '20%')
    const boss = f.units.find((u) => u.kind === 'tyrant')!
    boss.hp = boss.stats.hp * 0.25
    check(at(27, { type: 'hit', target: boss.id }), 'tense', tx(l, '暴君', 'Tyrant'), '25%')
  }
})

test('lulls give pressure and stats priority over a lane read, then return to family banter', () => {
  for (const l of languages) {
    const { f, a, b, at, check } = booth(l)
    const lane = laneName(l, 'mid')
    const tower = f.units.find((u) => u.kind === 'tower' && u.team === 1)!
    const minion = { ...a, id: 200, kind: 'melee' as const, x: tower.x, z: tower.z }
    const other = { ...minion, id: 201 }
    f.units.push(minion, other)
    check(at(5), 'tense', lane, '2')
    other.team = b.team
    Object.assign(a.score, { kills: 2, assists: 3, deaths: 1, earned: 810 })
    b.score.earned = 1200
    check(at(10), 'calm', tr(l, heroes.mouse.name), '1200', '390')
    check(at(15), 'calm', tr(l, heroes.frog.name), '2', '3', '1')
    check(at(20), 'calm', lane)
    check(at(25), 'playful')
    other.hp = 0
    check(at(35), 'playful')
  }
})
