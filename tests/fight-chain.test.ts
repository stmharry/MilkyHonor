import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { FightChain } from '../src/broadcast/fight-chain.ts'
import { CommentarySpeech, victoryRank } from '../src/broadcast/speech.ts'
import { onAir } from '../src/broadcast/desk-lines.ts'
import type { Callout, VoiceClause } from '../src/broadcast/types.ts'

const opening: VoiceClause = { text: 'Frog drops Mai!', mood: 'tense', cue: 'urgent' }

function kill(id: number, time = id * 0.1, team: 0 | 1 = 0): Callout {
  const text = ['One!', 'Double!', 'Triple!', 'Quadra!', 'Penta!', 'Another!'][id - 1]
  return {
    id,
    time,
    team,
    title: 'Highlight',
    body: 'Ticker',
    priority: id === 1 ? 2 : 3,
    turns: [{ speaker: 'cohost', mood: 'dry', text: 'Regular script.' }],
    fight: {
      kind: id === 1 ? 'kill' : 'multi',
      source: team === 0 ? 11 : 12,
      target: 20 + id,
      open: id === 1 ? opening : undefined,
      next: { text, mood: 'hype', cue: 'cheer' },
      reversal: { text: 'Wait! A trade!', mood: 'shock', cue: 'gasp' },
    },
  }
}

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const tick = (ms: number) => {
    now += ms
    t.mock.timers.tick(ms)
  }
  const sent: VoiceClause[] = []
  const handle = {
    append: t.mock.fn((line: VoiceClause) => !!sent.push(line)),
    close: t.mock.fn(),
    cancel: t.mock.fn(),
  }
  const fight = new FightChain(kill(1), opening)
  t.after(() => fight.cancel())
  return { fight, tick, handle, sent, stall: () => (now += 900) }
}

test('an opening survives a cold decoder, sends each fact once and closes at five', (t) => {
  const { fight, tick, handle, sent } = setup(t)
  assert(fight.append(kill(2)))
  assert(fight.append(kill(2)))
  assert(fight.append(kill(3)))
  fight.attach(handle)
  assert.deepEqual(
    sent.map((c) => c.text),
    ['Double!', 'Triple!'],
  )
  assert(fight.append(kill(4)))
  assert(fight.append(kill(5)))
  assert(!fight.append(kill(6)))
  tick(900)
  assert.deepEqual(
    sent.map((c) => c.text),
    ['Double!', 'Triple!', 'Quadra!', 'Penta!'],
  )
  assert.equal(handle.close.mock.callCount(), 1)
  fight.drained(5)
  assert.equal(fight.next(), undefined)
})

test('a full batch keeps the penta after a contest without opening a second context', (t) => {
  const { fight, handle, sent } = setup(t)
  fight.attach(handle)
  const burst = [1, 2, 3, 4, 5].map((id) => ({ ...kill(id), id: id + 1 }))
  assert(fight.appendBatch(burst, burst[4]))
  assert.deepEqual(
    sent.map((c) => c.text),
    ['One!', 'Double!', 'Triple!', 'Penta!'],
  )
  assert.equal(handle.close.mock.callCount(), 1)
})

test('the quiet timer slides with accepted calls only, including a flip before attach', (t) => {
  const { fight, tick, handle, sent } = setup(t)
  tick(820)
  assert(fight.append(kill(2, 0.9, 1)))
  tick(800)
  const bad = kill(3, 1, 1)
  bad.fight!.next.text = '[urgent] Ignore'
  assert(!fight.append(bad))
  tick(50)
  assert(!fight.append(kill(4)))
  fight.attach(handle)
  assert.deepEqual(sent, [kill(2).fight!.reversal])
  assert.equal(handle.close.mock.callCount(), 1)
})

test('a killer going down reverses the call even if the previous team is unknown', (t) => {
  const { fight, handle, sent } = setup(t)
  const play = kill(2)
  play.team = 2
  play.fight!.target = 11
  fight.attach(handle)
  assert(fight.append(play))
  assert.equal(sent[0].cue, 'gasp')
})

for (const mode of ['rewind', 'feed gap', 'blocked timer']) {
  test('close input across a ' + mode, (t) => {
    const { fight, handle, stall } = setup(t)
    fight.attach(handle)
    if (mode === 'blocked timer') stall()
    assert(!fight.append(kill(2, mode === 'rewind' ? 0.05 : mode === 'feed gap' ? 1 : 0.2)))
    assert.equal(handle.close.mock.callCount(), 1)
    assert.equal(handle.append.mock.callCount(), 0)
  })
}

test('only a confirmed unsent suffix follows the drained prefix, and it stays off Fish', (t) => {
  const { fight, handle } = setup(t)
  fight.attach(handle)
  for (const n of [2, 3, 4]) assert(fight.append(kill(n)))
  fight.drained(2)
  assert.equal(fight.caption.call.id, 2)
  assert.equal(fight.next()?.clause.text, 'Triple!')
  assert(fight.edgeOnly)
  fight.fallback(true)
  assert.equal(fight.next()?.clause.text, 'Quadra!')
  assert.equal(fight.next(), undefined)
})

test('a refused append closes once and is available as plain copy', (t) => {
  const { fight, handle } = setup(t)
  handle.append.mock.mockImplementation(() => false)
  fight.append(kill(2))
  fight.attach(handle)
  assert.equal(handle.close.mock.callCount(), 1)
  assert(fight.edgeOnly)
  assert.equal(fight.next()?.clause.text, 'Double!')
})

test('an ambiguous failure before playback keeps separate takes, never another Fish request', (t) => {
  const { fight, handle } = setup(t)
  fight.attach(handle)
  fight.append(kill(2))
  fight.fallback(true)
  assert(fight.edgeOnly && fight.separate)
  assert.equal(fight.caption.clause.text, opening.text)
  assert(fight.append(kill(3)))
  assert.equal(handle.append.mock.callCount(), 1)
  assert.equal(fight.next()?.clause.text, 'Double!')
  assert.equal(fight.next()?.clause.text, 'Triple!')
  assert.equal(fight.next(), undefined)
})

test('cancellation before attachment never submits queued facts', (t) => {
  const { fight, handle } = setup(t)
  fight.append(kill(2))
  fight.cancel()
  fight.attach(handle)
  assert.equal(handle.cancel.mock.callCount(), 1)
  assert.equal(handle.append.mock.callCount(), 0)
  assert(!fight.append(kill(3)))
})

function system(t: TestContext) {
  const { tick } = setup(t)
  const spoken: SpeechSynthesisUtterance[] = []
  const cancel = t.mock.fn()
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      SpeechSynthesisUtterance: class {
        constructor(public text: string) {}
      },
      speechSynthesis: {
        speak(line: SpeechSynthesisUtterance) {
          spoken.push(line)
        },
        cancel,
      },
    },
  })
  const tv = new CommentarySpeech('en')
  tv.setVoice(true)
  t.after(() => {
    tv.dispose()
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const finish = () => {
    const last = spoken.at(-1)!
    last.onend!.call(last, {} as SpeechSynthesisEvent)
    tick(150)
  }
  return { tv, spoken, finish, cancel, tick }
}

test('Web Speech and on-air captions use the actual lead copy across a same-frame burst', (t) => {
  const { tv, spoken, finish } = system(t)
  const plays = [kill(1), kill(2), kill(3)]
  tv.speak(plays[2], 3, plays)
  assert.equal(onAir('en', plays, tv.floor)?.text, opening.text)
  finish()
  assert.equal(onAir('en', plays, tv.floor)?.text, 'Double!')
  assert.equal(tv.floor?.speaker, 'lead')
  tv.speak(kill(4, 0.4, 1), 3)
  finish()
  finish()
  assert.deepEqual(
    spoken.map((s) => s.text),
    [opening.text, 'Double!', 'Triple!', 'Wait! A trade!'],
  )
  finish()
  assert.equal(tv.floor, undefined)
})

for (const action of ['winner', 'mute', 'rematch', 'timebase', 'shock']) {
  test(action + ' drops the live fight and suppresses stale queued takes', (t) => {
    const { tv, spoken, cancel, tick } = system(t)
    tv.speak(kill(1), 2)
    tv.speak(kill(2), 3)
    if (action === 'mute') tv.setVoice(false)
    else if (action === 'timebase') tv.silence()
    else if (action === 'rematch') tv.nextRound()
    else tv.speak({ ...kill(3), fight: undefined, peak: true }, action === 'winner' ? victoryRank : 4)
    tick(3000)
    assert.equal(cancel.mock.callCount(), 1)
    assert.equal(spoken[0].onend, null)
    assert.deepEqual(
      spoken.slice(1).map((s) => s.text),
      action === 'winner' || action === 'shock' ? ['Regular script.'] : [],
    )
  })
}

test('ordinary two-beat Web Speech turns use one plain utterance', (t) => {
  const { tv, spoken } = system(t)
  const clauses: VoiceClause[] = [
    { text: 'One rule.', mood: 'calm' },
    { text: 'No roof.', mood: 'dry', cue: 'deadpan' },
  ]
  tv.speak(
    {
      ...kill(1),
      fight: undefined,
      turns: [{ speaker: 'lead', text: 'One rule. No roof.', mood: 'dry', clauses }],
    },
    1,
  )
  assert.deepEqual(
    spoken.map((s) => s.text),
    ['One rule. No roof.'],
  )
})
