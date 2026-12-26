import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS, type Lang } from '../src/sim/types.ts'
import { LiveCommentary } from '../src/broadcast/analysis.ts'
import { approximateGold, openings, readOpening } from '../src/broadcast/desk-lines.ts'
import { RosterTalk } from '../src/broadcast/roster-talk.ts'
import { Rotation } from '../src/broadcast/rotation.ts'

const languages: Lang[] = ['tw', 'cn', 'en']

test('all three desks cycle their whole set of first sentences with fixed facts', () => {
  const values = {
    a: 'Nova',
    team: 'Blue',
    gap: 500,
    sum: 3000,
    k: 3,
    d: 2,
    s: 1,
    n: 7,
    kills: '3 kills',
    deaths: '2 deaths',
    assists: '1 assist',
    plays: '4 takedowns',
    boss: 'Tyrant',
    tower: 'Blue Mid',
    hp: 37,
    b: 4,
    r: 3,
    goal: 'mid',
    who: 'Nova',
    lane: 'Mid',
    count: 2,
    target: 'tower',
  }
  for (const lang of languages) {
    const picker = new Rotation(82)
    for (const key of Object.keys(openings) as (keyof typeof openings)[]) {
      const pool = openings[key]
      const lines = pool.map(() => readOpening(picker, lang, key, values))
      for (const line of lines) assert.doesNotMatch(line, /undefined|\{.*?\}/)
      const distinct = new Set(lines.map((s) => s.split(/[。！？.!?]/u, 1)[0])).size
      assert.ok(distinct >= (key === 'gold' || key === 'kda' ? 8 : 6), lang + ' ' + key + ' ' + distinct)
      assert.equal(new Set(lines).size, lines.length)
      if (key === 'wave') assert.ok(lines.filter((s) => !s.includes('7')).length >= 6)
      if (key === 'epic' || key === 'siege') assert.ok(lines.every((s) => s.includes('37%')))
    }
  }
})
test('spoken estimates use hundreds and never describe a one-coin lead as zero', () => {
  for (const l of languages) {
    assert.match(approximateGold(l, 1), /不到一百|under a hundred/)
    assert.match(approximateGold(l, 538), /500/)
    assert.match(approximateGold(l, 2950), /3000/)
    assert.match(approximateGold(l, 8151), /8200/)
  }
})
test('roster jokes never mention absent heroes in a duel or after the roster changes', () => {
  const frame = new Game({ mode: 'duel', players: [] }).world
  const talk = new RosterTalk(8)
  for (const id of HERO_IDS) {
    for (const u of frame.roster) u.hero = id
    const seen = new Set<string>()
    for (let i = 0; i < 66; i++) {
      const words = talk.line(frame)
      seen.add(words[0])
      for (const absent of HERO_IDS) {
        if (absent === id) continue
        for (const index of [0, 1, 2] as const) {
          const text = words[index].replaceAll(heroes[id].name[index], '')
          assert.equal(text.includes(heroes[absent].name[index]), false, id + ' ' + text)
        }
      }
    }
    assert.ok([...seen].some((s) => s.includes(heroes[id].name[0])))
    assert.ok(seen.size >= 24)
  }
})
test('pick a Milkmate needs the complete pair, including after a roster change', () => {
  const frame = new Game({ mode: 'duel', players: [] }).world
  const talk = new RosterTalk(42)
  for (const partner of ['egg','soy','tea'] as const) {
    frame.roster[0].hero = 'frog'
    frame.roster[1].hero = partner
    const expectation = '選奶蛙還是' + heroes[partner].name[0]
    const duo = Array.from({ length: 110 }, () => talk.line(frame)[0]).filter(s => s.startsWith('選奶蛙還是'))
    assert(duo.length > 0 && duo.every(s => s.startsWith(expectation)))
    frame.roster[0].hero = 'little'
    for(let i=0; i<90; i++) assert(!talk.line(frame)[0].startsWith('選奶蛙還是'))
  }
})

test('a quiet desk gates small gold changes, keeps fresh KDA and rotates away from stats', () => {
  const frame = new Game({ mode: 'duel', players: [] }).world
  const desk = new LiveCommentary('en', 14)
  const seen = new Set<number>()
  const [blue, red] = frame.roster
  blue.score.earned = 1000
  red.score.earned = 999
  const times = new Map<string, number[]>()
  for (let second = 0; second <= 300; second += 5) {
    frame.time = second
    blue.score.earned += 1
    blue.score.assists++
    const call = desk.update(frame, Math.max(0, second - 5), true, seen)
    if (!call) continue
    const key = call.topic!
    const log = times.get(key) ?? []
    log.push(second)
    times.set(key, log)
  }
  for (const [key, min] of [
    ['kda', 43],
    ['gold', 40],
  ] as const) {
    const hits = times.get(key)!
    assert.ok(hits.length >= 4, key)
    if (key === 'gold') assert.ok(hits[0] >= 40)
    assert.ok(hits.every((t, i) => !i || t - hits[i - 1] >= min))
  }
  assert.ok(times.has('family') && times.has('tempo'))
})
