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
    check(at(68, { type: 'spell', tag: 'flash' }), 'tense', name)
    check(at(70, { type: 'recall' }), 'tense', name)
    a.hp = a.stats.hp * 0.51
    check(at(72, { type: 'spell', tag: 'restore' }), 'tense', name)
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
    check(at(17, { type: 'spell', tag: 'heal' }), 'tense', names[0])
  }
})

test('waves, camps, steals, rally and live objectives speak localized facts without changing event IDs', () => {
  for (const l of languages) {
    const { f, at, check } = booth(l, 'classic')
    const name = tr(l, heroes.frog.name)
    const wave = at(1, { type: 'wave', amount: 7 })
    check(wave, 'calm')
    assert.match(wave!.title, /7/)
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

test('lulls vary their order, keep exact ticker stats and round only the spoken amounts', () => {
  for (const l of languages) {
    const { f, a, b, at, check } = booth(l)
    const lane = laneName(l, 'mid')
    const tower = f.units.find((u) => u.kind === 'tower' && u.team === 1)!
    const minion = { ...a, id: 200, kind: 'melee' as const, x: tower.x, z: tower.z }
    f.units.push(minion, { ...minion, id: 201 }, { ...minion, id: 202, team: b.team })
    Object.assign(a.score, { kills: 2, assists: 3, deaths: 1, earned: 810 })
    b.score.earned = 1200
    const seen = new Set<string>()
    for (let time = 5; time <= 100; time += 5) {
      const call = at(time)!
      seen.add(call.topic!)
      const line = check(call, call.mood!)
      if (call.topic === 'gold') {
        assert.match(call.title, /390/)
        assert.match(line, /1200|400/)
        assert.doesNotMatch(line, /390/)
      } else if (call.topic === 'kda') {
        assert.ok(line.includes(tr(l, heroes.frog.name)))
        assert.match(call.body, /2.*1.*3/)
      } else if (call.topic === 'push') check(call, 'tense', lane, '2')
      else if (call.topic === 'lane') assert.ok(line.includes(lane))
      else if (call.topic === 'family') assert.equal(call.mood, 'playful')
    }
    for (const key of ['push', 'gold', 'kda', 'lane', 'family']) assert.ok(seen.has(key), key)
  }
})

test('Mai’s bite, brush ambush and bath each get the right skill name on TV', () => {
  for (const l of languages) {
    const { a, at, check } = booth(l)
    a.hero = 'mai'
    for (const slot of [0, 1, 2] as const) {
      const call = at(1 + 20 * slot, { type: 'cast', tag: 'mai', slot })
      check(call, slot === 2 ? 'tense' : 'playful', tr(l, heroes.mai.name), tr(l, heroes.mai.skills[slot].name))
    }
  }
})
