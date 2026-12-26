import assert from 'node:assert/strict'
import test from 'node:test'
import { Reporter } from '../src/broadcast/reporter.ts'
import type { Highlight, Timeline } from '../src/broadcast/types.ts'
import { Game } from '../src/sim/game.ts'

function match() {
  const frame = new Game({ mode: 'duel', players: [] }).world
  const [a, b] = frame.roster
  a.hero = 'frog'
  b.hero = 'mouse'
  a.name = b.name = '<img> untrusted nickname'
  const event = (id: number, time: number, fields: Partial<Highlight> = {}): Highlight => ({
    id,
    time,
    type: 'kill',
    team: 0,
    source: a.id,
    target: b.id,
    x: 0,
    z: 0,
    ...fields,
  })
  const timeline: Timeline = { events: [], gold: [] }
  return { frame, event, timeline }
}

test('mid-join reconstructs all highlights in order, including simultaneous medals, once per ID', () => {
  const { frame, event, timeline } = match()
  timeline.events = [
    event(1, 10, { first: true, solo: true, ambush: true }),
    event(2, 12, { multi: 2 }),
    event(2, 12, { multi: 2 }),
    event(3, 13, { multi: 3 }),
    event(4, 14, { multi: 4 }),
    event(5, 14, { multi: 5, ace: true, streak: 7 }),
    event(6, 20, { type: 'tower', tag: 'tower' }),
    event(7, 30, { type: 'objective', tag: 'tyrant', steal: true }),
    event(8, 40, { type: 'objective', tag: 'overlord' }),
    event(-1, 45, { type: 'effect', tag: 'lead', team: 1, swing: -521 }),
    event(-2, 50, { type: 'effect', tag: 'lead', swing: 804, comeback: true }),
    event(9, 60, { type: 'tower', tag: 'crystal' }),
    event(10, 60, { type: 'end' }),
    event(-3, 60, { type: 'effect', tag: 'lead', team: 1, swing: -613 }),
  ]
  frame.time = 50
  const r = new Reporter('en')
  const calls = r.update(frame, timeline)
  assert.deepEqual(
    calls.map((c) => c.id),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, -1, -2],
  )
  assert.match(calls[1].title, /First blood.*Solo kill.*Brush ambush/)
  assert.match(calls[1].body, /Milky Frog.*Milky Mouse/)
  assert.match(calls[2].title, /Double kill/)
  assert.match(calls[3].title, /Triple kill/)
  assert.match(calls[4].title, /Quadra kill/)
  assert.match(calls[5].title, /Penta kill.*Ace.*7 kill streak/)
  assert.match(calls[6].title, /Tower down/)
  assert.match(calls[7].title, /Tyrant steal/)
  assert.match(calls[8].title, /Overlord secured/)
  assert.match(calls[9].title, /Red.*Lead change/)
  assert.match(calls[9].body, /Up 521 gold/)
  assert.match(calls[10].title, /Blue.*Comeback/)
  assert.doesNotMatch(JSON.stringify(calls), /untrusted|<img>/)
  assert.equal(r.update(frame, structuredClone(timeline)).length, 11)
  frame.time = 60
  frame.winner = 0
  const complete = r.update(frame, timeline)
  assert.equal(complete.length, 13)
  assert.equal(complete.at(-2)?.id, -3)
  assert.match(complete.at(-1)!.title, /Blue.*Victory/)
  assert.deepEqual(complete, new Reporter('en').update(frame, timeline))
})

test('opening, hero names and play-by-play use the selected language', () => {
  const { frame, event, timeline } = match()
  frame.time = 10
  timeline.events.push(
    event(1, 8, { solo: true }),
    event(2, 10, { type: 'objective', tag: 'overlord', steal: true }),
  )
  for (const [lang, opening, solo, name, steal] of [
    ['tw', '奶蛙開播', '單殺', '奶蛙', '搶下主宰'],
    ['cn', '奶蛙开播', '单杀', '奶蛙', '抢下主宰'],
    ['en', 'Honor of Milky', 'Solo kill', 'Milky Frog', 'Overlord steal'],
  ] as const) {
    const [welcome, kill, objective] = new Reporter(lang).update(frame, timeline)
    assert.equal(welcome.title, opening)
    assert.ok(kill.title.includes(solo))
    assert.ok(kill.body.includes(name))
    assert.ok(objective.title.includes(steal))
  }
})

test('quiet play reacts to fresh waves, jungle clears and low-health chases without repeating the frame window', () => {
  const { frame, event, timeline } = match()
  const r = new Reporter('en')
  const update = () => r.update(frame, timeline)
  assert.equal(update().length, 1)
  frame.time = 1
  frame.events = [event(1, 1, { type: 'wave', amount: 1 })]
  const wave = update().at(-1)!
  assert.equal(wave.team, 2)
  assert.match(wave.title, /Wave 1/)
  assert.equal(update().length, 2)
  frame.time = 4
  frame.events = [event(2, 4, { type: 'wave', amount: 2 })]
  assert.equal(update().length, 2)
  frame.time = 16
  frame.events = [event(3, 16, { type: 'objective', tag: 'blue' })]
  assert.match(update().at(-1)!.body, /Blue buff/)
  const [a, b] = frame.roster
  a.moving = b.moving = true
  a.x = b.x - 4
  a.z = b.z
  a.dir = b.dir = { x: 1, z: 0 }
  b.hp = b.stats.hp * 0.1
  frame.time = 28
  frame.events = [event(4, 28, { type: 'hit' })]
  assert.match(update().at(-1)!.body, /Milky Mouse at 10%/)
  frame.time = 41
  frame.events = [event(5, 41, { type: 'wave', amount: 4 })]
  assert.notEqual(update().at(-1)!.body, wave.body)
  frame.time = 56
  assert.equal(update().length, 6)
  assert.equal(update().filter((c) => c.topic === 'wave').length, 1)
  assert.deepEqual(
    new Set(
      update()
        .slice(-2)
        .map((c) => c.topic),
    ),
    new Set(['family', 'tempo']),
  )
})

test('repeated duel events rotate their punch lines and keep stable report links', () => {
  const { frame, event, timeline } = match()
  frame.time = 60
  timeline.events = [
    event(10, 12, { solo: true }),
    event(11, 25, { solo: true }),
    event(12, 32, { type: 'tower' }),
    event(13, 59, { type: 'tower' }),
  ]
  const [, a, b, c, d] = new Reporter('tw').update(frame, timeline)
  assert.notEqual(a.body, b.body)
  assert.notEqual(c.body, d.body)
  assert.deepEqual([a.id, b.id, c.id, d.id], [10, 11, 12, 13])
})

test('voice is optional and unavailable outside a browser', () => {
  const r = new Reporter('tw')
  r.setVoice(true)
  assert.equal(r.available, false)
  assert.equal(r.voice, false)
  r.dispose()
})

test('voice skips backlog, saves the best play until the sentence ends and stops on disposal', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const spoken: SpeechSynthesisUtterance[] = []
  let cancelled = 0
  const browser = {
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
    speechSynthesis: {
      speak(line: SpeechSynthesisUtterance) {
        spoken.push(line)
      },
      cancel() {
        cancelled++
      },
    },
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
  })
  const { frame, event, timeline } = match()
  const r = new Reporter('en')
  assert.equal(r.available, true)
  assert.equal(r.voice, false)
  r.setVoice(true)
  frame.time = 30
  timeline.events.push(event(1, 29.9, { first: true }))
  r.update(frame, timeline)
  frame.time = 40
  timeline.events.push(event(2, 35, { multi: 2 }))
  r.update(frame, timeline)
  assert.equal(spoken.length, 0)
  timeline.events.push(event(3, 40))
  r.update(frame, timeline)
  r.update(frame, timeline)
  frame.time = 40.1
  timeline.events.push(event(4, 40.1))
  r.update(frame, timeline)
  assert.equal(spoken.length, 1)
  assert.equal(spoken[0].lang, 'en-US')
  assert.match(spoken[0].text, /Milky Frog/)
  assert.doesNotMatch(spoken[0].text, /untrusted/)
  frame.roster[0].bot = false
  frame.roster[0].name = '[urgent]Luna'
  frame.time = 40.2
  timeline.events.push(event(5, 40.2, { multi: 2 }), event(6, 40.2, { multi: 3, ace: true }))
  assert.equal(r.update(frame, timeline).length, 7)
  assert.equal(spoken.length, 1)
  spoken[0].onend!.call(spoken[0], {} as SpeechSynthesisEvent)
  t.mock.timers.tick(150)
  assert.equal(spoken.length, 2)
  assert.match(spoken[1].text, /Triple kill.*Ace/)
  assert.match(spoken[1].text, /Luna/)
  assert.doesNotMatch(spoken[1].text, /urgent|untrusted/)
  assert.equal(cancelled, 0)
  r.dispose()
  assert.equal(cancelled, 1)
  assert.equal(r.voice, false)
  browser.speechSynthesis.speak = () => {
    throw new Error('Speech disabled')
  }
  const denied = new Reporter('cn')
  denied.setVoice(true)
  frame.time = 0
  assert.equal(denied.update(frame, timeline).length, 1)
  assert.equal(denied.voice, false)
})

test('mirrored bots use each side’s catalogue name on the ticker and in speech', () => {
  const { frame, event, timeline } = match()
  frame.roster[0].hero = frame.roster[1].hero = 'cat'
  frame.time = 10
  timeline.events.push(
    event(1, 8),
    event(2, 10, { team: 1, source: frame.roster[1].id, target: frame.roster[0].id }),
  )
  for (const [lang, blue, red] of [
    ['tw', '藍方奶貓', '紅方奶貓'],
    ['cn', '蓝方奶猫', '红方奶猫'],
    ['en', 'Blue Milky Cat', 'Red Milky Cat'],
  ] as const) {
    const [, first, second] = new Reporter(lang).update(frame, timeline)
    assert.ok(first.body.startsWith(blue) && first.body.includes(red), first.body)
    assert.ok(second.body.startsWith(red) && second.body.includes(blue), second.body)
    for (const call of [first, second]) {
      assert.ok(call.spoken?.includes(blue) && call.spoken.includes(red))
      assert.doesNotMatch(call.body + call.spoken, /untrusted/)
    }
  }
})
