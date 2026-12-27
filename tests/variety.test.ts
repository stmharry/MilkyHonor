import assert from 'node:assert/strict'
import test from 'node:test'
import { Tape } from '../server/tape.ts'
import { LiveCommentary } from '../src/broadcast/analysis.ts'
import * as copy from '../src/broadcast/banter.ts'
import { styleOf } from '../src/broadcast/copy/pool.ts'
import { photoFinish, Rivalries } from '../src/broadcast/drama.ts'
import { Reporter } from '../src/broadcast/reporter.ts'
import { Rotation } from '../src/broadcast/rotation.ts'
import { CommentarySpeech } from '../src/broadcast/speech.ts'
import { Delivery, signatures, scriptSalt } from '../src/broadcast/variety.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import { tr } from '../src/i18n.ts'
import { decodeReply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS, type GameEvent } from '../src/sim/types.ts'

test('every reaction pool mixes four styles without repeats until exhaustion or across the shuffle break', () => {
  const { camps, multiKills, ...rest } = copy
  const pools = [...Object.values(rest), ...multiKills]
  for (const pool of pools) {
    const labels = pool.map(styleOf)
    for (const [style, fraction] of Object.entries({ hype: 0.35, tactics: 0.25, roast: 0.2, banter: 0.2 })) {
      assert.ok(
        Math.abs(labels.filter((l) => l === style).length / pool.length - fraction) < 0.055,
        style + ' ' + pool[0][0],
      )
    }
    const rotation = new Rotation(817)
    const picks = Array.from({ length: pool.length * 2 }, () => rotation.pick(pool, scriptSalt(pool)))
    assert.equal(new Set(picks.slice(0, pool.length)).size, pool.length)
    assert.equal(new Set(picks.slice(pool.length)).size, pool.length)
    assert.notEqual(picks[pool.length - 1], picks[pool.length])
  }
  assert.equal(new Set(pools.map(scriptSalt)).size, pools.length)
})

for (const l of ['en', 'tw', 'cn'] as const) {
  test(l + ' delivers hero-specific commentary with distinct casts, kill and ultimate rotations', () => {
    for (const hero of HERO_IDS) {
      const lines = signatures[hero]
      const delivery = new Delivery(l, 73)
      for (const [kind, rate] of [
        ['skill', 1],
        ['kill', 3],
        ['ultimate', 2],
      ] as const) {
        const expected = lines[kind].map((w) => tr(l, w))
        const heard = Array.from({ length: rate * expected.length }, () =>
          delivery.signature(hero, kind),
        ).filter(Boolean)
        assert.ok(expected.length >= 6)
        assert.equal(new Set(heard).size, expected.length)
        assert.deepEqual(heard.sort(), expected.sort())
        for (const line of expected) assert.equal(plainLine(line), line)
      }
      const frame = new Game({ mode: 'duel', players: [] }).world
      const u = frame.roster[0]
      Object.assign(u, { hero, bot: false, name: 'Jo' })
      const live = new LiveCommentary(l, 241)
      const event: GameEvent = {
        type: 'cast',
        id: 1,
        team: u.team,
        source: u.id,
        target: 0,
        time: 0,
        x: 0,
        z: 0,
        slot: lines.slot ? 0 : 1,
        tag: hero,
      }
      live.update(frame, 0, true, new Set())
      frame.time = 0.1
      // Both of Mai's basic skills have a signature. Test the ambush on a
      // separate desk so its call does not suppress the bite on cooldown.
      if (hero === 'mai') {
        const desk = new LiveCommentary(l, 241)
        desk.update({ ...frame, time: 0 }, 0, true, new Set())
        const ambush = desk.update({ ...frame, events: [event] }, 0, true, new Set())
        assert.ok(ambush?.spoken?.includes(tr(l, heroes.mai.skills[1].name)))
      } else {
        frame.events = [event]
        assert.equal(live.update(frame, 0, true, new Set()), undefined, hero + ' unrelated basic skill')
      }
      frame.events.push({ ...event, id: 2, slot: lines.slot, time: 0.1 })
      frame.time = 0.2
      const cue = live.update(frame, 0, true, new Set())
      assert.ok(cue?.spoken, hero)
      for (const text of [cue.body, cue.spoken]) {
        assert.ok(text.includes('Jo') && text.includes(tr(l, heroes[hero].skills[lines.slot].name)), text)
        assert.ok(
          lines.skill.some((w) => text.includes(tr(l, w))),
          text,
        )
      }
      frame.time = 1.5
      frame.events.push({ ...event, id: 3, slot: 2, time: 0.2 })
      assert.equal(live.update(frame, 0, true, new Set()), undefined, hero + ' stale cast')
    }
  })
}

test('revenge is spent once, human rivalries use the seats at the time of the kill', () => {
  const f = new Game({ mode: 'classic', players: [] }).world
  const a = f.roster[0],
    b = f.roster.find((u) => u.team !== a.team)!
  const r = new Rivalries()
  const e: GameEvent = { type: 'kill', source: a.id, target: b.id, team: a.team, id: 2, time: 1, x: 0, z: 0 }
  assert.deepEqual(r.note(f, e), { together: false, count: 0, payback: false })
  assert.deepEqual(r.note(f, { ...e, source: b.id, target: a.id, rivalry: true }), {
    together: true,
    count: 1,
    payback: true,
  })
  assert.equal(r.note(f, { ...e, source: b.id, target: a.id }).payback, false)
  r.note(f, { ...e, source: 0, target: a.id })
  assert.equal(r.note(f, e).payback, false)
  a.bot = b.bot = false
  assert.equal(r.note(f, { ...e, rivalry: false }).together, false)
  assert.equal(r.note(f, e).together, true)
})

test('shutdown, 4 and 6 streaks, a base tower and a late close score get confirmed calls', () => {
  const f = new Game({ mode: 'classic', players: [] }).world
  const a = f.roster[0],
    b = f.roster.find((u) => u.team !== a.team)!
  const speaker = new CommentarySpeech('en')
  speaker.speak = () => {}
  const reporter = new Reporter('en', speaker, 471)
  const events: GameEvent[] = []
  reporter.update(f, { events, gold: [] })
  function play(partial: Partial<GameEvent>) {
    f.time += 3
    events.push({
      type: 'kill',
      source: a.id,
      target: b.id,
      team: a.team,
      id: events.length + 1,
      time: f.time,
      x: 0,
      z: 0,
      ...partial,
    })
    const cue = reporter.update(f, { events, gold: [] }).at(-1)!
    assert.equal(plainLine(cue.spoken!), cue.spoken)
    return cue
  }
  const four = play({ streak: 4, shutdown: 3, flawless: true, rivalry: true })
  assert.match(four.title, /Shutdown at 3 kills.*Unstoppable.*Deathless.*Head-to-head.*4 kill streak/)
  assert.ok(four.spoken?.includes('Shutdown'))
  const six = play({ streak: 6, flawless: false })
  assert.match(six.title, /Godlike.*6 kill streak/)
  assert.doesNotMatch(six.title, /Deathless/)
  const tower = f.units.find((u) => u.kind === 'tower' && u.tier === 3 && u.team === b.team)!
  assert.match(play({ type: 'tower', target: tower.id }).title, /Base exposed/)
  assert.equal(photoFinish('en', f, 0), undefined)
  f.time = 240
  f.kills = [7, 4]
  assert.equal(photoFinish('en', f, 401), undefined)
  assert.match(photoFinish('en', f, 400)?.body ?? '', /400 gold/)
  f.kills = [7, 6]
  assert.match(photoFinish('en', f, 4310)?.body ?? '', /7 to 6/)
})

test('the same match replays one seed to every viewer, new matches reshuffle', () => {
  const f = new Game({ mode: 'duel', players: [] }).world
  function get(tape: Tape) {
    tape.capture(f, 0)
    const packet = decodeReply(tape.packet('1245', tape.last!, -1))
    assert.ok(packet.type === 'broadcast')
    return packet.timeline.seed
  }
  const tape = new Tape()
  const seed = get(tape)
  assert.ok(seed && seed > 0)
  assert.equal(get(tape), seed)
  assert.ok([new Tape(), new Tape()].some((t) => get(t) !== seed))
})
