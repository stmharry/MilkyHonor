import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { voiceURLs } from '../src/art/voices.ts'
import type { Frame, GameEvent, Unit } from '../src/sim/types.ts'
import { HeroVoices } from '../src/view/hero-voices.ts'

const me = { id: 1, hero: 'frog', kind: 'hero' } as Unit
const rival = { id: 2, hero: 'cat', kind: 'hero' } as Unit
const clips = [...voiceURLs('frog', 'ultimate'), ...voiceURLs('frog', 'kill')]
const frame = (time: number, ...events: GameEvent[]) =>
  ({ tick: time * 20, time, winner: null, events, roster: [me, rival] }) as Frame
const cast: GameEvent = { id: 1, type: 'cast', slot: 2, source: 1, team: 0, target: 0, x: 0, z: 0, time: 1 }

function setup(t: TestContext) {
  const requests: string[] = [], started: string[] = [], signals: AbortSignal[] = []
  const audio = {
    state: 'running',
    currentTime: 0,
    decodeAudioData: async (bytes: ArrayBuffer) => new TextDecoder().decode(bytes),
    createBufferSource: () => ({
      buffer: '',
      connect() {},
      disconnect() {},
      stop() {},
      start() { started.push(this.buffer) },
    }),
  }
  const bus = { context: audio as unknown as AudioContext, master: {} as GainNode }
  const voices = new HeroVoices(() => bus)
  const fetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    requests.push(String(url))
    signals.push(init!.signal!)
    return new Response(String(url))
  }
  voices.setEnabled(true)
  t.after(() => {
    voices.dispose()
    globalThis.fetch = fetch
  })
  return { audio, voices, started, requests, signals }
}

test('launch and a live cast share an unfinished decode, warming all five local combat takes', async (t) => {
  assert.equal(clips.length, 5)
  const { audio, voices, requests, started } = setup(t)
  let release!: () => void
  const wait = new Promise<void>((resolve) => { release = resolve })
  const decode = audio.decodeAudioData
  audio.decodeAudioData = async (bytes) => {
    await wait
    return decode(bytes)
  }
  voices.preload('frog')
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  assert.deepEqual(requests, clips)
  assert.equal(started.length, 0)
  voices.update(frame(1, cast), me)
  release()
  await flush()
  assert.deepEqual(requests, clips)
  assert.deepEqual(started, [clips[0]])
  assert.deepEqual([...voices['cache'].keys()].sort(), [...clips].sort())
  voices.reset()
  voices.preload('frog')
  await flush()
  assert.deepEqual(requests, clips)
})

test('first available frame warms silently after unlock and unmute without replaying old events', async (t) => {
  const { voices, audio, requests, started } = setup(t)
  audio.state = 'suspended'
  voices.preload('frog')
  voices.update(frame(0), me)
  await flush()
  voices.setEnabled(false)
  audio.state = 'running'
  voices.preload('frog')
  voices.update(frame(1, cast), me)
  await flush()
  assert.equal(requests.length, 0)
  voices.setEnabled(true)
  voices.update(frame(1.05, cast), me)
  await flush()
  assert.deepEqual(requests, clips)
  assert.equal(voices['cache'].size, 5)
  assert.equal(started.length, 0)
})

test('failed warmups stay quiet until a new cue retries the missing clip', async (t) => {
  const { voices, audio, requests, started } = setup(t)
  const decode = audio.decodeAudioData
  audio.decodeAudioData = async () => { throw Error('unavailable') }
  voices.update(frame(0), me)
  await flush()
  audio.decodeAudioData = decode
  voices.update(frame(0.5), me)
  await flush()
  assert.deepEqual(requests, clips)
  assert.equal(voices['cache'].size, 0)
  voices.update(frame(1, cast), me)
  await flush()
  assert.deepEqual(started, [clips[0]])
  assert.deepEqual(requests, [...clips, clips[0]])
})

for (const action of ['mute', 'reset', 'winner', 'gap', 'dispose']) {
  test(action + ' cancels warm and live consumers through a late decode', async (t) => {
    const { voices, audio, signals, started } = setup(t)
    let release!: () => void
    const wait = new Promise<void>((resolve) => { release = resolve })
    const decode = audio.decodeAudioData
    audio.decodeAudioData = async (bytes) => {
      await wait
      return decode(bytes)
    }
    voices.preload('frog')
    voices.update(frame(0), me)
    voices.update(frame(1, cast), me)
    await flush()
    if (action === 'mute') voices.setEnabled(false)
    if (action === 'reset') voices.reset()
    if (action === 'winner') voices.update({ ...frame(2), winner: 1 }, me)
    if (action === 'gap') voices.update(frame(4, cast), me)
    if (action === 'dispose') voices.dispose()
    assert.equal(signals.length, 5)
    assert.ok(signals.every((s) => s.aborted))
    release()
    await flush()
    assert.equal(started.length, 0)
    assert.equal(voices['cache'].size, 0)
  })
}
