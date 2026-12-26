import assert from 'node:assert/strict'
import test from 'node:test'
import { tr } from '../src/i18n.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import type { Highlight, Timeline } from '../src/broadcast/types.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { items } from '../src/sim/items/catalog.ts'
import type { GameEvent, Lang, Mode, Unit } from '../src/sim/types.ts'

function booth(lang: Lang = 'en', mode: Mode = 'duel') {
  const f = new Game({ mode, players: [] }).world
  const timeline: Timeline = { events: [], gold: [] }
  const a = f.roster[0]
  const b = f.roster.find((u) => u.team === 1)!
  a.hero = 'frog'
  b.hero = 'mouse'
  for (const u of f.units) u.name = '<script>untrusted'
  const spoken: { id: number; rank: number; text: string }[] = []
  const speech = new CommentarySpeech(lang)
  speech.speak = (call, rank) => spoken.push({ id: call.id, rank, text: call.title + call.body })
  const r = new Reporter(lang, speech)
  let id = 0
  function event(time: number, type: GameEvent['type'], fields: Partial<Highlight> = {}): Highlight {
    return { id: ++id, time, type, team: a.team, source: a.id, target: b.id, x: 0, z: 0, ...fields }
  }
  function at(time: number, ...events: GameEvent[]) {
    f.time = time
    f.events = [...f.events.filter((e) => e.time > time - 2.4), ...events]
    return r.update(f, timeline)
  }
  return { f, a, b, timeline, event, at, spoken }
}

const languages = ['tw', 'cn', 'en'] as const

test('10 Hz lull has a five-second cadence, unique family lines and no duplicate calls or pin collisions', () => {
  for (const l of languages) {
    const { at, spoken, timeline, event } = booth(l)
    const calls = at(0)
    for (let tick = 1; tick <= 1200; tick++) {
      at(tick / 10)
      at(tick / 10)
    }
    assert.equal(calls.length, 25)
    assert.equal(spoken.length, 25)
    assert.equal(new Set(calls.map((c) => c.body)).size, 25)
    assert.deepEqual(
      calls.map((c) => c.time),
      Array.from({ length: 25 }, (_, i) => i * 5),
    )
    timeline.events.push(event(121, 'effect', { tag: 'lead', id: -1, swing: 900 }))
    at(121)
    assert.equal(new Set(calls.map((c) => c.id)).size, calls.length)
    assert.equal(calls.at(-1)?.id, -1)
  }
})

test('fresh ultimates beat ambient events, expire once, and have a 12-second category cooldown', () => {
  for (const l of languages) {
    const { at, event, spoken } = booth(l)
    const calls = at(0)
    const cast = event(1, 'cast', { tag: 'frog', slot: 2 })
    at(1, cast, event(1, 'wave', { amount: 1 }))
    assert.equal(calls.at(-1)?.id, cast.id)
    assert.ok(calls[1].body.includes(tr(l, heroes.frog.skills[2].name)))
    assert.ok(calls[1].body.includes(tr(l, heroes.frog.name)))
    at(1.1)
    at(4, event(4, 'cast', { tag: 'frog', slot: 2 }))
    assert.equal(calls.length, 2)
    at(6)
    at(10, event(10, 'cast', { tag: 'frog', slot: 2 }))
    assert.equal(calls.length, 3)
    at(13, event(13, 'cast', { tag: 'frog', slot: 2 }))
    assert.equal(calls.at(-1)!.title, calls[1].title)
    assert.notEqual(calls.at(-1)!.body, calls[1].body)
    assert.equal(spoken.length, 4)
  }
})

test('only completed tier-three purchases use the localized catalogue, never sales, parts, boots or raw input', () => {
  for (const l of languages) {
    const { at, f, a, event, spoken } = booth(l)
    const calls = at(0)
    at(
      1,
      ...['knife', 'cleaver', 'grip', '__proto__', '<script>untrusted'].map((tag) =>
        event(1, 'buy', { tag, amount: 1 }),
      ),
      event(1, 'buy', { tag: 'axe', amount: -1 }),
      event(1, 'cast', { tag: 'frog', slot: 1 }),
      event(1, 'cast', { tag: '<script>untrusted', slot: 2 }),
    )
    assert.equal(calls.length, 1)
    at(2, event(2, 'buy', { tag: 'axe', amount: 1 }))
    assert.ok(calls[1].body.includes(tr(l, items.axe.name)))
    assert.ok(calls[1].body.includes(tr(l, heroes.frog.name)))
    a.hero = '<script>untrusted' as Unit['hero']
    const tower = f.units.find((u) => u.kind === 'tower')!
    tower.lane = '<script>untrusted' as Unit['lane']
    tower.hp = tower.stats.hp * 0.35
    at(5)
    at(8, event(8, 'cast', { tag: 'mouse', slot: 2 }))
    assert.ok(calls.at(-1)!.body.includes(tr(l, heroes.mouse.skills[2].name)))
    assert.doesNotMatch(JSON.stringify({ calls, spoken }), /untrusted|<script>|__proto__|undefined/)
  }
})

test('fight calls need local, two-way hero damage and distinguish duels, skirmishes and teamfights', () => {
  for (const count of [2, 3, 4]) {
    const { at, a, b, f, event } = booth('en', 'classic')
    const c = f.roster[1]
    const d = f.roster.filter((u) => u.team === 1)[1]
    for (const u of [a, b, c, d]) Object.assign(u, { x: 10, z: 10 })
    const hit = (time: number, source: Unit, target: Unit) =>
      event(time, 'hit', { source: source.id, team: source.team, target: target.id })
    const calls = at(0)
    at(1, hit(1, a, b), hit(1, a, b), hit(1, a, b))
    assert.equal(calls.length, 1)
    at(1.1, hit(1.1, b, a), ...(count >= 3 ? [hit(1.1, c, b)] : []), ...(count >= 4 ? [hit(1.1, d, a)] : []))
    assert.match(calls[1].title, count === 2 ? /Duel/ : count === 3 ? /Skirmish/ : /Teamfight/)
    if (count > 2) assert.ok(calls[1].body.includes(String(count)))
  }
  const { at, a, b, f, event } = booth('en', 'classic')
  const c = f.roster[1]
  c.x = a.x + 50
  b.x = a.x
  b.z = a.z
  assert.equal(
    at(
      1,
      event(1, 'hit', { source: c.id }),
      event(1, 'hit', { source: b.id, target: a.id, team: 1 }),
      event(1, 'hit'),
    ).length,
    1,
  )
})

test('tower siege needs a real threshold crossing and keeps 45 and 20 percent distinct', () => {
  const { at, f } = booth()
  const tower = f.units.find((u) => u.kind === 'tower')!
  const calls = at(0)
  tower.hp = tower.stats.hp * 0.45
  at(1)
  assert.match(calls[1].title, /Mid siege/)
  assert.match(calls[1].body, /45%/)
  at(1.1)
  tower.hp = tower.stats.hp * 0.2
  at(4)
  assert.equal(calls.length, 3)
  assert.match(calls[2].body, /20%/)
  tower.hp = 0
  assert.equal(at(6).length, 3)
  const joined = booth()
  joined.f.units.find((u) => u.kind === 'tower')!.hp = 1
  assert.equal(joined.at(100).length, 1)
  assert.equal(joined.spoken.length, 0)
})

test('clutch spells and recall are health gated, and chase tracks movement under 30%', () => {
  const { at, event, a, b } = booth()
  const calls = at(0)
  at(1, event(1, 'spell', { tag: 'flash' }), event(1, 'spell', { tag: 'heal' }), event(1, 'recall'))
  assert.equal(calls.length, 1)
  a.hp = a.stats.hp * 0.29
  at(2, event(2, 'spell', { tag: 'flash' }))
  assert.match(calls[1].title, /Clutch flash/)
  a.hp = a.stats.hp * 0.51
  at(5, event(5, 'spell', { tag: 'restore' }))
  assert.match(calls[2].title, /Clutch heal/)
  a.hp = a.stats.hp * 0.09
  at(8, event(8, 'recall'))
  assert.match(calls[3].title, /recall/)
  a.x = b.x - 4
  a.z = b.z
  a.dir = b.dir = { x: 1, z: 0 }
  a.moving = b.moving = true
  b.hp = b.stats.hp * 0.3
  at(11, event(11, 'hit'))
  assert.equal(calls.length, 4)
  b.hp = b.stats.hp * 0.29
  at(12, event(12, 'hit'))
  assert.match(calls[4].body, /Milky Mouse at 29%/)
  at(17, event(17, 'spell', { tag: 'heal' }))
  assert.match(calls[5].title, /Clutch heal/)
})

test('stats rotate with lane pressure, roster talk, tower counts and live objectives', () => {
  const { at, event, a, b, f } = booth('en', 'classic')
  const calls = at(0)
  a.score.earned = 1010
  b.score.earned = 1200
  a.gold = 2000
  Object.assign(a.score, { kills: 3, deaths: 1, assists: 2 })
  const tower = f.units.find((u) => u.kind === 'tower' && u.lane === 'farm' && u.team === 1)!
  for (const id of [200, 201]) f.units.push({ ...a, id, kind: 'melee', x: tower.x, z: tower.z })
  const boss = f.units.find((u) => u.kind === 'tyrant')!
  boss.hp = boss.stats.hp * 0.25
  for (let time = 5; time <= 120; time += 5) {
    at(time)
    if (time === 15) at(18, event(18, 'hit', { target: boss.id }))
  }
  function find(topic: string) {
    const call = calls.find((c) => c.topic === topic)
    assert.ok(call, topic)
    return call
  }
  const gold = find('gold')
  assert.ok(gold.time >= 40)
  assert.match(gold.title, /Red leads by 190 gold/)
  assert.match(gold.body, /Milky Mouse.*1200/)
  assert.doesNotMatch(gold.spoken!, /190/)
  assert.match(find('kda').title, /Milky Frog KDA/)
  assert.match(find('kda').body, /3 kills, 1 death, 2 assists/)
  assert.match(find('push').title, /Blue Farm push/)
  assert.match(find('epic').title, /Tyrant under attack/)
  assert.match(find('epic').body, /25%/)
  assert.match(find('family').title, /Family spotlight/)
  assert.match(find('tempo').title, /Towers standing|River watch/)
})

test('every headline is eligible for interruptions, with ace and victory winning simultaneous speech', () => {
  const { timeline, event, at, spoken, f } = booth()
  const calls = at(0)
  let time = 1
  for (const fields of [
    { first: true },
    { multi: 2 },
    { multi: 3 },
    { multi: 4 },
    { multi: 5 },
    { ace: true },
    { steal: true, tag: 'overlord' },
  ]) {
    const play = event(time, 'steal' in fields ? 'objective' : 'kill', fields)
    timeline.events.push(play)
    at(time, event(time, 'cast', { slot: 2, tag: 'frog' }))
    assert.equal(spoken.at(-1)?.id, play.id)
    assert.ok(spoken.at(-1)!.rank >= 3)
    time++
  }
  timeline.events.push(event(time, 'kill', { ace: true }), event(time, 'kill', { multi: 2 }))
  at(time++)
  assert.equal(spoken.at(-1)?.rank, 4)
  const win = event(time, 'end')
  timeline.events.push(win, event(time, 'effect', { tag: 'lead', id: -1, swing: 1000 }))
  f.winner = 0
  at(time)
  assert.equal(spoken.at(-1)?.rank, 5)
  assert.equal(calls.at(-1)?.id, win.id)
  assert.equal(calls.at(-2)?.id, -1)
})

test('each highlight, wave and camp pool rotates through six localized lines before repeating', () => {
  const categories: Partial<GameEvent>[] = [
    {},
    { first: true },
    { multi: 2 },
    { multi: 3 },
    { multi: 4 },
    { multi: 5, ace: true },
    { ambush: true, solo: true },
    { solo: true },
    { type: 'tower' },
    { type: 'wave', amount: 1 },
    { type: 'objective', tag: 'blue' },
  ]
  for (const lang of languages) {
    const { at, timeline, event } = booth(lang)
    const calls = at(0)
    let time = 0
    for (const fields of categories) {
      const start = calls.length
      for (let i = 0; i < 6; i++) {
        time += fields.type === 'wave' ? 55 : 13
        const play = event(time, 'kill', fields)
        if (play.type === 'kill' || play.type === 'tower') timeline.events.push(play)
        at(time, play)
        assert.equal(calls.at(-1)?.id, play.id)
      }
      const lines = calls.slice(start).map((c) => c.body)
      assert.equal(new Set(lines).size, 6, lang + JSON.stringify(fields))
      for (const line of lines) {
        if (lang === 'en') assert.doesNotMatch(line, /\p{Script=Han}/u)
        else assert.match(line, /\p{Script=Han}/u)
      }
    }
  }
})

test('a human ultimate after the opening wave interrupts ambience, never a fresh kill headline', () => {
  for (const mode of ['classic', 'duel'] as const) {
    for (const bot of [true, false]) {
      const { a, event, at, spoken } = booth('tw', mode)
      a.name = '[quiet] 胖虎'
      a.bot = bot
      const calls = at(0)
      const wave = mode === 'duel' ? 3 : 4
      at(wave, event(wave, 'wave', { amount: 1 }))
      assert.equal(calls.at(-1)?.topic, 'wave')
      at(4.3, event(4.2, 'cast', { tag: 'frog', slot: 2 }))
      assert.equal(calls.at(-1)?.topic, bot ? 'wave' : 'ultimate')
      if (!bot) assert.match(spoken.at(-1)!.text, /胖虎的奶蛙/)
    }
    const { a, event, at, timeline } = booth('tw', mode)
    a.bot = false
    const calls = at(0)
    const kill = event(4, 'kill', { first: true })
    timeline.events.push(kill)
    at(4, kill)
    at(4.3, event(4.2, 'cast', { tag: 'frog', slot: 2 }))
    assert.equal(calls.at(-1)?.id, kill.id)
  }
})
