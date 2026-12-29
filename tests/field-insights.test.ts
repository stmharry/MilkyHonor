import assert from 'node:assert/strict'
import test from 'node:test'
import { FieldInsights } from '../src/broadcast/field-insights.ts'
import type { Callout } from '../src/broadcast/types.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { tr } from '../src/i18n.ts'
import { augments } from '../src/sim/augments.ts'
import { items } from '../src/sim/items/catalog.ts'
import type { Frame, GameEvent, Lang, Mode } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

const languages = ['tw', 'en', 'cn'] as const
const origin = { x: 0, z: 0 }

function desk(mode: Mode = 'classic', lang: Lang = 'en', seed = 0) {
  const booth = new FieldInsights(lang, seed)
  const a = unit(1, 'hero', 0, origin)
  const b = unit(2, 'hero', 1, origin)
  a.hero = 'frog'
  a.name = '[shout]Kai<script>'
  b.hero = 'bean'
  b.name = 'Sam'
  const f: Frame = {
    mode,
    time: 100,
    tick: 2000,
    winner: null,
    units: [a, b],
    roster: [a, b],
    events: [],
    kills: [0, 0],
    zones: [],
    walls: [],
    shots: [],
    runes: [],
    tyrant: [0, 0],
    vanguard: [0, 0],
  }
  const ids = new Set<number>()
  function at(
    time: number,
    quiet = 3,
    open = true,
    style: Parameters<FieldInsights['update']>[1] = 'balanced',
  ) {
    f.time = time
    f.tick = Math.round(time * 20)
    const call = booth.update(f, style, open, quiet)
    if (call) {
      assert.ok(
        Number.isSafeInteger(call.id) && call.id < -100000 && call.id > Number.MIN_SAFE_INTEGER + 100000,
      )
      assert.ok(!ids.has(call.id))
      ids.add(call.id)
      assert.equal(call.time, time)
      assert.ok(call.title && call.body && call.spoken)
      assert.equal(plainLine(call.spoken), call.spoken)
      assert.doesNotMatch(call.body + call.spoken, /undefined|script|shout|NaN/)
      assert.ok(call.priority === 0 || call.priority === 1)
      assert.ok(['calm', 'analytic', 'dry', 'somber'].includes(call.mood!))
    }
    return call
  }
  function effect(tag: string, id = 1, time = f.time): GameEvent {
    return { ...origin, id, time, type: 'effect', tag, source: a.id, target: 0, team: 0 }
  }
  function advance(seconds: number) {
    for (let i = 0; i < seconds; i++) assert.equal(at(f.time + 1), undefined)
  }
  return { a, b, f, at, advance, effect }
}

function check(call: Callout | undefined, topic: string, ...facts: string[]) {
  assert.equal(call?.topic, topic)
  for (const fact of facts) assert.ok(call!.spoken!.includes(fact), call!.spoken)
}

test('only rising live bounties air, with sanitized mirror names and a capped public bonus', () => {
  for (const l of languages) {
    const { a, b, at, advance } = desk('duel', l)
    b.hero = a.hero
    a.state.streak = 2
    at(100)
    for (const [streak, bonus] of [
      [3, 120],
      [4, 160],
      [5, 200],
    ]) {
      a.state.streak = streak
      const time = 101 + (streak - 3) * 11
      const call = at(time)
      check(call, 'bounty', 'Kai', String(bonus))
      assert.ok(call!.title.includes('+' + bonus))
      assert.ok(call!.spoken!.includes(l === 'tw' ? '藍方' : l === 'cn' ? '蓝方' : 'Blue'))
      advance(10)
    }
    a.state.streak++
    assert.equal(at(134), undefined)
    a.hp = 0
    assert.equal(at(135), undefined)
  }
})

test('a live price can follow the kill, but never survives death, expiry or a gap', () => {
  for (const scenario of ['live', 'dead', 'gap', 'late']) {
    const { a, f, at, effect, advance } = desk()
    at(100)
    f.events = [{ ...effect('', 1, 101), type: 'kill', target: 2 }]
    a.state.streak = 3
    assert.equal(at(101, 0, false), undefined)
    assert.equal(at(102, 1), undefined)
    if (scenario === 'dead') a.hp = 0
    if (scenario === 'gap') assert.equal(at(110), undefined)
    if (scenario === 'late') for (let t = 103; t <= 106; t++) assert.equal(at(t, 0, false), undefined)
    const call = at(f.time + 1)
    if (scenario === 'live') check(call, 'bounty', '120')
    else assert.equal(call, undefined)
    advance(5)
  }
})

test('a takedown leaves at most one update and reports the current hat count', () => {
  const { a, f, at, effect, advance } = desk('aram')
  a.hats = 22
  a.augments = ['hatter']
  at(100)
  f.events = [{ ...effect('', 1, 101), type: 'kill', target: 2 }]
  a.hats++
  a.state.streak = 3
  assert.equal(at(101, 0, false), undefined)
  a.hats++
  assert.equal(at(102, 1), undefined)
  check(at(103, 2), 'hats', '24', '22')
  advance(10)
  // The count is still above the display cap, but no new hat milestone.
  f.events.push({ ...effect('', 2, 114), type: 'kill', target: 2 })
  a.hats++
  a.state.streak++
  assert.equal(at(114, 0, false), undefined)
  check(at(116, 2), 'bounty', '160')
})

test('ARAM choices are public picks only, with actual stacked counts past the render limit', () => {
  for (const l of languages) {
    for (const card of ['colossus', 'micro', 'hatter', 'comet'] as const) {
      const { a, f, at, advance, effect } = desk('aram', l)
      Object.defineProperty(a, 'offer', {
        get() {
          throw Error('private hand')
        },
      })
      a.augments = ['goose']
      at(100)
      f.events = [effect('augment-hatter')]
      assert.equal(at(101), undefined)
      a.augments.push(card)
      check(at(102), 'augment', 'Kai', tr(l, augments[card].name))
      advance(10)
      a.hats = 11
      check(at(113), 'hats', '11')
      advance(10)
      a.hats = 24
      check(at(124), 'hats', '24')
      a.hats++
      advance(12)
    }
  }
  for (const mode of ['classic', 'duel'] as const) {
    const { a, at } = desk(mode)
    at(100)
    a.hats = 23
    a.augments = ['hatter']
    assert.equal(at(101), undefined)
  }
})

test('Prismatic calls explain the chosen card briefly without reading the hand or rerolls', () => {
  for (const l of languages) {
    for (const [card, detail] of [
      ['tapDancer', tr(l, ['移速', 'feet', '移速'])],
      ['symphony', tr(l, ['十二層', 'twelve stacks', '十二层'])],
      ['curse', tr(l, ['三層', 'Three curse stacks', '三层'])],
      ['conduit', tr(l, ['每燒', 'burn tick', '每烧'])],
      ['goliath', '45%'],
      ['gauntlet', '155%'],
      ['glassCannon', '28%'],
      ['drawSword', '2.4'],
      ['dashing', tr(l, ['一秒半', 'second and a half', '一秒半'])],
    ] as const) {
      const { a, at } = desk('aram', l)
      for (const key of ['offer', 'rerolls'])
        Object.defineProperty(a, key, { get: () => assert.fail('private draft') })
      at(100)
      a.augments = [card]
      const call = at(101, 3, true, 'analyst')!
      check(call, 'augment', 'Kai', tr(l, augments[card].name), detail)
      assert.ok(call.spoken!.length > call.body.length && call.spoken!.length <= 130)
      assert.equal(call.mood, 'analytic')
    }
    const { a, at } = desk('aram', l)
    at(100)
    a.augments = ['glassCannon']
    const dry = at(101, 3, true, 'deadpan')
    check(dry, 'augment', tr(l, ['保險', 'warranty', '保险']))
    assert.equal(dry?.mood, 'dry')
  }
})

test('haste picks explain their timing in all three languages and have distinct deadpan calls', () => {
  for (const l of languages) {
    for (const [card, ...facts] of [
      ['overclock', '40', tr(l, ['各少等一秒', 'second off the first two', '各少等一秒'])],
      ['mysticPunch', '1.25', tr(l, ['三招', 'all three skills', '三招'])],
      ['eureka', tr(l, ['4 點', '4 points of ability power', '4 点']), '1'],
      ['windup', '2', tr(l, ['敵方英雄', 'enemy hero', '敌方英雄'])],
      ['axiomSurge', '60', '10', tr(l, ['助攻', 'assists', '助攻'])],
    ] as const) {
      const lines = new Set<string>()
      for (const style of ['analyst', 'deadpan'] as const) {
        const { a, at } = desk('aram', l)
        for (const key of ['offer', 'rerolls'])
          Object.defineProperty(a, key, { get: () => assert.fail('private draft') })
        at(100)
        a.augments = [card]
        const call = at(101, 3, true, style)!
        check(call, 'augment', 'Kai', tr(l, augments[card].name))
        if (style === 'analyst') check(call, 'augment', ...facts)
        assert.doesNotMatch(call.spoken!, /18%/)
        assert.ok(call.spoken!.length > call.body.length && call.spoken!.length <= 130)
        lines.add(call.spoken!)
      }
      assert.equal(lines.size, 2)
    }
  }
})

test('Windup announces actual public hits and twice that much permanent Skill Haste', () => {
  for (const l of languages) {
    const { a, at, advance } = desk('aram', l)
    a.augments = ['windup']
    a.augmentStacks = { windup: 9 }
    at(100)
    const name = tr(l, augments.windup.name)
    const haste = tr(l, ['技能急速', 'Skill Haste', '技能急速'])
    a.augmentStacks.windup = 10
    check(at(101), 'stacks', name, '10', '20', haste)
    advance(11)
    a.augmentStacks.windup = 27
    check(at(113), 'stacks', name, '27', '54', haste)
    a.augmentStacks.windup++
    advance(13)
  }
})

test('public milestones use the current total, including jumps, and share the pick cooldown', () => {
  for (const l of languages) {
    const { a, b, at, advance } = desk('aram', l)
    a.augments = ['evil']
    a.augmentStacks = { evil: 8 }
    at(100)
    a.augmentStacks.evil = 9
    assert.equal(at(101), undefined)
    a.augmentStacks.evil = 27
    check(at(102), 'stacks', 'Kai', tr(l, augments.evil.name), '27', '81')
    advance(8)
    b.augments = ['symphony']
    assert.equal(at(111), undefined)
    b.augmentStacks = { symphony: 11 }
    assert.equal(at(112), undefined)
    b.augmentStacks.symphony = 12
    check(at(114), 'stacks', 'Sam', tr(l, augments.symphony.name), '12%')
    delete b.augmentStacks
    advance(13)
    b.augmentStacks = { symphony: 12 }
    assert.equal(at(128), undefined)
    a.augmentStacks.evil = 50
    check(at(129), 'stacks', 'Kai', '50', '150')
  }
})

test('late, busy and dead frames consume stack crossings without replaying expired buffs', () => {
  const { a, b, at, advance, f } = desk('aram')
  a.augments = ['deft', 'duality']
  a.augmentStacks = { deft: 10 }
  assert.equal(at(100), undefined)
  a.augmentStacks = {}
  assert.equal(at(101), undefined)
  a.augmentStacks.deft = 10
  assert.equal(at(102), undefined)
  a.augmentStacks.duality = 10
  assert.equal(at(103, 0, false), undefined)
  a.augmentStacks = { duality: 25 }
  assert.equal(at(120), undefined)
  a.augmentStacks = {}
  advance(13)
  a.augmentStacks.duality = 26
  assert.equal(at(134), undefined)
  b.augments = ['evil']
  b.hp = 0
  b.augmentStacks = { evil: 10 }
  assert.equal(at(135), undefined)
  b.hp = 100
  b.augmentStacks.evil = 11
  assert.equal(at(136), undefined)
  b.augmentStacks = { deft: 10 }
  assert.equal(at(137), undefined)
  f.winner = 1
  b.augmentStacks.evil = 25
  assert.equal(at(138), undefined)
})

test('takedown and siege stacks can follow the play once, using the current public loadout', () => {
  for (const card of ['vitality', 'siege'] as const) {
    const { a, at, f, effect, advance } = desk('aram')
    a.augments = [card]
    at(100)
    f.events = [{ ...effect('', 1, 101), type: card === 'siege' ? 'tower' : 'kill' }]
    a.augmentStacks = { [card]: card === 'siege' ? 2 : 5 }
    assert.equal(at(101, 0, false), undefined)
    if (card === 'vitality') a.augmentStacks.vitality = 6
    assert.equal(at(102, 1), undefined)
    check(at(103), 'stacks', tr('en', augments[card].name), card === 'siege' ? '24' : '540')
    advance(13)
  }
  const { a, at, f, effect } = desk('aram')
  a.augments = ['scoped']
  at(100)
  f.events = [{ ...effect('', 1, 101), type: 'kill' }]
  a.augmentStacks = { scoped: 5 }
  assert.equal(at(101, 0, false), undefined)
  a.hp = 0
  assert.equal(at(103), undefined)
})

test('only ARAM announces earned stacks and a fresh pick wins a simultaneous crossing', () => {
  for (const mode of ['classic', 'duel', 'aram'] as const) {
    const { a, b, at, advance } = desk(mode)
    a.augments = ['deft']
    at(100)
    a.augmentStacks = { deft: 10 }
    b.augments = ['goliath']
    const call = at(101)
    if (mode === 'aram') check(call, 'augment', 'Sam', tr('en', augments.goliath.name))
    else assert.equal(call, undefined)
    advance(8)
    b.augments.push('evil')
    b.augmentStacks = { evil: 10 }
    assert.equal(at(110), undefined)
    advance(5)
    b.augmentStacks.evil = 11
    assert.equal(at(116), undefined)
  }
})

test('first completed offensive gear ignores components, boots, resale and another completed item', () => {
  for (const l of languages) {
    const { a, at, advance } = desk('classic', l)
    at(100)
    a.items = ['treads', 'cleaver', 'timer', 'oven']
    assert.equal(at(101), undefined)
    a.items = ['treads', 'axe', 'oven']
    check(at(102), 'gear', tr(l, items.axe.name), '47')
    a.items = []
    advance(34)
    a.items = ['cap']
    assert.equal(at(137), undefined)
    a.items.push('venom')
    check(at(138), 'wounds', tr(l, items.venom.name), '2.5')
  }
  const { a, at } = desk()
  at(100)
  a.items = ['punish']
  check(at(101), 'wounds', 'Direct hits', '40%')
})

test('save calls require a fresh, matching public effect and stasis must be low health', () => {
  for (const l of languages) {
    for (const tag of ['item-preserve', 'item-shell', 'item-stasis']) {
      const { a, f, at, effect, advance } = desk('aram', l)
      a.items = ['shell', 'preserve', 'stasis']
      at(100)
      a.buffs.invulnerable = { source: a.id, until: 104, value: 1 }
      f.events = [effect('item-stasis')]
      assert.equal(at(100.1), undefined)
      a.hp = 120
      f.events.push({ ...effect(tag, 2), type: 'buy' }, effect('egg-shell', 3))
      assert.equal(at(100.2), undefined)
      f.events.push(effect(tag, 4))
      a.hats = 23
      check(at(100.3), 'save', 'Kai')
      assert.equal(at(100.3), undefined)
      advance(8)
      a.hp = 0
      f.events.push(effect(tag, 5))
      assert.equal(at(109), undefined)
    }
  }
})

test('catch-up and paused frames establish a silent baseline and consume old effects', () => {
  const { a, f, at, effect, advance } = desk('aram')
  a.augments = ['colossus']
  a.state.streak = 4
  a.hats = 23
  a.items = ['axe']
  f.events = [effect('item-shell')]
  assert.equal(at(100, 90), undefined)
  advance(3)
  a.augments.push('hatter')
  a.items.push('venom')
  f.events.push(effect('item-preserve', 2))
  assert.equal(at(104, 0, false), undefined)
  advance(10)
  a.hats = 30
  a.state.streak++
  f.events.push(effect('item-shell', 3, 150))
  assert.equal(at(150, 20), undefined)
  advance(10)
  f.winner = 0
  f.events.push(effect('item-shell', 4))
  assert.equal(at(161), undefined)
})

test('quiet windows use actual unique leaders, Classic timers and undefended waves', () => {
  for (const [seed, metric, label] of [
    [0, 'lastHits', 'last hits'],
    [1, 'damage', 'hero damage'],
    [2, 'earned', 'gold earned'],
  ] as const) {
    const { a, b, at, advance } = desk('duel', 'en', seed)
    a.score[metric] = b.score[metric] = 1000
    at(100)
    advance(6)
    assert.equal(at(107, 20), undefined)
    b.score[metric] = 1250
    const call = at(108, 20, true, 'analyst')
    check(call, 'quiet', 'Sam', '1250', '250', label)
    assert.equal(call?.team, 1)
    assert.equal(call?.mood, 'analytic')
    for (let t = 109; t < 150; t++) assert.equal(at(t, 20), undefined)
  }
  for (const mode of ['classic', 'aram', 'duel'] as const) {
    const { b, f, at, advance } = desk(mode)
    const boss = unit(3, 'tyrant', 2, origin)
    boss.hp = 0
    boss.deadUntil = 120
    f.units.push(boss)
    at(100)
    advance(6)
    if (mode === 'classic') {
      check(at(107, 9), 'quiet', 'Tyrant', '13')
      continue
    }
    const tower = unit(4, 'tower', 1, origin, 'clash')
    f.units.push(tower, ...[5, 6, 7].map((id) => unit(id, 'melee', 0, origin)))
    assert.equal(at(107, 9), undefined)
    b.x = 15
    const call = at(108, 9)
    check(call, 'pressure', 'Blue', '3')
    assert.doesNotMatch(call!.spoken!, /Clash|Tyrant/)
    assert.equal(call?.team, 0)
  }
})

test('copy varies with seed and style while remaining reproducible', () => {
  function sample(seed: number, style: 'analyst' | 'deadpan' | 'balanced') {
    const { a, at } = desk('aram', 'tw', seed)
    at(100)
    a.augments = ['micro']
    return at(101, 4, true, style)!
  }
  assert.deepEqual(sample(37, 'balanced'), sample(37, 'balanced'))
  assert.equal(sample(37, 'deadpan').mood, 'dry')
  assert.notEqual(sample(37, 'deadpan').spoken, sample(37, 'analyst').spoken)
  assert.ok(new Set([1, 2, 3, 4, 5].map((seed) => sample(seed, 'balanced').spoken)).size > 1)
})
