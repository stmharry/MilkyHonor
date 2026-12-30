import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
import { runInNewContext } from 'node:vm'
import { LiveOutput } from '../src/broadcast/live-output.ts'

const source = readFileSync(new URL('../public/assets/booth-pcm-v1.js', import.meta.url), 'utf8')
const config = {
  codec: 'opus',
  sampleRate: 48000,
  numberOfChannels: 1,
  description: Uint8Array.from(Buffer.from('OpusHead\x01\x01\0\0\x80\xbb\0\0\0\0\0', 'latin1')),
}
const packet = new Uint8Array(90)
const channel = {} as AudioNode

// Monotonic PCM makes a duplicated, dropped or incorrectly interpolated frame visible.
class Frame {
  sampleRate = 48000
  numberOfChannels = 1
  closed = false
  constructor(
    public first: number,
    public numberOfFrames = 960,
  ) {}
  copyTo(out: Float32Array, options: AudioDataCopyToOptions) {
    assert.equal(options.planeIndex, 0)
    assert.equal(options.format, 'f32-planar')
    for (let i = 0; i < out.length; i++) out[i] = this.first + options.frameOffset! + i
  }
  close() {
    this.closed = true
  }
}

interface Processor {
  port: { onmessage: (event: { data: unknown }) => void }
  process(inputs: never[], outputs: Float32Array[][]): boolean
}

function device(t: TestContext, sampleRate = 48000) {
  let currentFrame = 0
  const modules: string[] = []
  const decoders: Decoder[] = []
  const nodes: Worklet[] = []
  const audio = Object.assign(new EventTarget(), {
    sampleRate,
    state: 'running',
    audioWorklet: {
      async addModule(url: URL) {
        modules.push(url.href)
      },
    },
  })
  Object.defineProperty(audio, 'currentTime', { get: () => currentFrame / sampleRate })
  const context = audio as unknown as AudioContext
  class Chunk {
    constructor(public init: EncodedAudioChunkInit) {}
  }
  class Decoder {
    static async isConfigSupported(options: AudioDecoderConfig) {
      assert.deepEqual(options, config)
      return { supported: true }
    }
    chunks: EncodedAudioChunkInit[] = []
    auto = true
    closed = false
    constructor(public init: AudioDecoderInit) {
      decoders.push(this)
    }
    configure(options: AudioDecoderConfig) {
      assert.deepEqual(options, config)
    }
    decode(chunk: Chunk) {
      this.chunks.push(chunk.init)
      if (this.auto) this.emit(new Frame((this.chunks.length - 1) * 960))
    }
    emit(frame: Frame) {
      this.init.output(frame as unknown as AudioData)
      assert(frame.closed)
    }
    async flush() {}
    close() {
      this.closed = true
    }
  }
  class Worklet {
    target?: AudioNode
    disconnected = false
    closed = false
    messages: unknown[] = []
    processor!: Processor
    onprocessorerror?: () => void
    port = {
      onmessage: null as ((event: { data: unknown }) => void) | null,
      postMessage: (data: unknown, transfer: ArrayBuffer[] = []) =>
        this.processor.port.onmessage({ data: structuredClone(data, { transfer }) }),
      close: () => (this.closed = true),
    }
    constructor(_: AudioContext, name: string, options: AudioWorkletNodeOptions) {
      assert.equal(options.numberOfInputs, 0)
      assert.deepEqual(options.outputChannelCount, [1])
      const postMessage = (data: unknown) => {
        this.messages.push(data)
        this.port.onmessage?.({ data })
      }
      // Execute the shipped processor and transfer real buffers without a browser or hardware.
      runInNewContext(source, {
        Float32Array,
        sampleRate,
        get currentFrame() {
          return currentFrame
        },
        AudioWorkletProcessor: class {
          port = { postMessage }
        },
        registerProcessor: (id: string, Type: new (options: AudioWorkletNodeOptions) => Processor) => {
          assert.equal(id, name)
          this.processor = new Type(options)
        },
      })
      nodes.push(this)
    }
    connect(to: AudioNode) {
      this.target = to
    }
    disconnect() {
      this.disconnected = true
    }
    render(frames: number) {
      const out = new Float32Array(frames)
      for (let offset = 0; offset < frames; offset += 128) {
        const block = out.subarray(offset, offset + 128)
        const active = this.processor.process([], [[block]])
        currentFrame += block.length
        if (!active) break
      }
      return out
    }
  }
  const document = { baseURI: 'https://example.test/MilkyHonor/?tv=1' }
  const window = {
    AudioDecoder: Decoder,
    EncodedAudioChunk: Chunk,
    AudioWorkletNode: Worklet,
    AudioData: Frame,
  }
  Object.defineProperties(globalThis, {
    document: { value: document, configurable: true },
    window: { value: window, configurable: true },
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'window')
    assert(decoders.every((decoder) => decoder.closed), 'all decoders closed')
    assert(
      nodes.every((node) => node.closed && node.disconnected && !node.port.onmessage),
      'all worklets released',
    )
  })
  const take = (skip = 312) => {
    const cancel = t.mock.fn()
    const ended = t.mock.fn()
    const output = new LiveOutput(context, skip, cancel)
    const send = (count: number) => {
      for (let i = 0; i < count; i++) output.packet(packet)
    }
    return { output, cancel, ended, send, decoder: decoders.at(-1)!, node: nodes.at(-1)! }
  }
  return { take, window, document, context, modules, audio, nodes }
}

test('raw Opus and the static worklet are probed once per context for Pages and LAN', async (t) => {
  const { context, window, modules, document } = device(t)
  const probe = t.mock.method(window.AudioDecoder, 'isConfigSupported')
  const results = await Promise.all([LiveOutput.prepare(context), LiveOutput.prepare(context)])
  assert.deepEqual(results, [true, true])
  assert.equal(probe.mock.callCount(), 1)
  assert.deepEqual(modules, ['https://example.test/MilkyHonor/assets/booth-pcm-v1.js'])
  document.baseURI = 'https://example.test/'
  assert(await LiveOutput.prepare({ ...context }))
  assert.equal(modules[1], 'https://example.test/assets/booth-pcm-v1.js')
  assert.equal(await LiveOutput.prepare({ ...context, audioWorklet: undefined! }), false)
  assert.equal(await LiveOutput.prepare({ ...context, state: 'closed' }), false)
  probe.mock.mockImplementationOnce(async () => ({ supported: false }))
  assert.equal(await LiveOutput.prepare({ ...context }), false)
  assert.equal(modules.length, 2)
  t.mock.method(context.audioWorklet, 'addModule', async () => {
    throw Error()
  })
  assert.equal(await LiveOutput.prepare({ ...context }), false)
})

test('a stalled worklet probe times out once per context', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { context } = device(t)
  const load = t.mock.method(context.audioWorklet, 'addModule', () => new Promise<void>(() => {}))
  const result = LiveOutput.prepare(context)
  const settled = t.mock.fn()
  void result.then(settled)
  t.mock.timers.tick(949)
  await Promise.resolve()
  assert.equal(settled.mock.callCount(), 0)
  t.mock.timers.tick(1)
  assert.equal(await result, false)
  assert.equal(await LiveOutput.prepare(context), false)
  assert.equal(load.mock.callCount(), 1)
})

test('ready counts one decoded packet after pre-skip, seal waits for flush and end waits for drain', async (t) => {
  const { output, node, decoder, send, ended, cancel } = device(t).take()
  const sealed = (output.onSealed = t.mock.fn(() => {}))
  const ready = t.mock.fn()
  void output.ready.then(ready)
  decoder.auto = false
  send(3)
  assert.deepEqual(
    decoder.chunks.map(({ type, timestamp, duration }) => [type, timestamp, duration]),
    [
      ['key', 0, 20000],
      ['key', 20000, 20000],
      ['key', 40000, 20000],
    ],
  )
  decoder.emit(new Frame(0, 200))
  decoder.emit(new Frame(200, 759))
  await Promise.resolve()
  assert.equal(ready.mock.callCount(), 0)
  assert.equal(output.bufferedSamples, 647)
  decoder.emit(new Frame(959, 1))
  await output.ready
  assert.equal(ready.mock.callCount(), 1)
  assert.equal(output.bufferedSamples, 648)
  assert.equal(output.playLength, Infinity)
  assert.equal(node.target, undefined)
  output.start(channel, 13 / 48000, ended)
  assert.equal(node.target, channel)
  const first = node.render(14)
  assert(first.slice(0, 13).every((v) => !v))
  assert.equal(first[13], 312)
  decoder.emit(new Frame(960, 1920))
  output.finish()
  assert.equal(output.duration, Infinity)
  await Promise.resolve()
  assert(decoder.closed)
  assert.equal(output.duration, 2568 / 48000)
  assert.equal(sealed.mock.callCount(), 1)
  assert(node.render(2566).every((v, i) => v === 313 + i))
  assert.equal(ended.mock.callCount(), 0)
  assert.deepEqual(node.render(3), Float32Array.of(2879, 0, 0))
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(cancel.mock.callCount(), 0)
  assert.equal(output.bufferedSamples, 0)
  assert.equal(output.playedSamples, 2568)
  assert(node.closed && node.disconnected)
})

test('a scheduled start or empty packet boundary alone does not trigger conservative buffering', async (t) => {
  const { take, context } = device(t)
  for (const skip of [0, 312, 959]) {
    const { output, send, node, ended } = take(skip)
    send(1)
    await output.ready
    output.start(channel, context.currentTime + 256 / 48000, ended)
    assert(node.render(256).every((v) => !v))
    assert.equal(output.playedSamples, 0)
    assert.equal(output.bufferedSamples, 960 - skip)
    assert(node.render(960 - skip).every((v, i) => v === skip + i))
    assert.equal(output.playedSamples, 960 - skip)
    output.finish()
    await Promise.resolve()
    node.render(128)
    assert.equal(ended.mock.callCount(), 1)
    assert(!node.messages.includes('starved'))
  }
})

for (const rate of [44100, 96000]) {
  test(`short clean EOF converts to ${rate} Hz with exact drain and no padded packet`, async (t) => {
    const { output, node, send, ended } = device(t, rate).take()
    send(1)
    output.finish()
    await output.ready
    assert.equal(output.duration, 648 / 48000)
    output.start(channel, 0, ended)
    const frames = Math.ceil((648 * rate) / 48000)
    const out = node.render(frames - 1)
    assert(out.every((v, i) => Math.abs(v - Math.min(959, 312 + (i * 48000) / rate)) < 0.0001))
    assert.equal(ended.mock.callCount(), 0)
    assert(node.render(1)[0] > 958)
    assert.equal(ended.mock.callCount(), 1)
    assert.equal(output.playedSamples, 648)
  })
}

test('a burst waits compressed at the high watermark and refills safely across ring wraps', async (t) => {
  const { output, node, decoder, send, ended } = device(t, 44100).take(0)
  send(360)
  output.finish()
  await output.ready
  assert.equal(decoder.chunks.length, 150)
  assert.equal(output.bufferedSamples, 3 * 48000)
  await output.lengthKnown
  assert.equal(output.playLength, 7.2)
  assert.equal(output.remainingSamples, 360 * 960)
  assert.equal(output.duration, Infinity)
  output.start(channel, 0, ended)
  const first = node.render(229320)
  assert(first.every((v, i) => Math.abs(v - (i * 48000) / 44100) < 0.01))
  await Promise.resolve()
  assert.equal(output.duration, 7.2)
  assert.equal(decoder.chunks.length, 360)
  assert.equal(ended.mock.callCount(), 0)
  const rest = node.render(2 * 44100)
  assert(rest.every((v, i) => Math.abs(v - (249600 + (i * 48000) / 44100)) < 0.02))
  assert.equal(ended.mock.callCount(), 1)
})

test('underrun resumes on the same worklet after two full packets or seal without losing PCM', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { take, nodes } = device(t)
  const { output, node, send, ended } = take()
  send(1)
  await output.ready
  output.start(channel, 0, ended)
  assert.equal(node.render(648)[647], 959)
  assert(node.render(512).every((v) => !v))
  assert.equal(output.playedSamples, 648)
  assert.equal(output.bufferedSamples, 0)
  send(1)
  t.mock.timers.tick(30_000)
  assert(node.render(512).every((v) => !v))
  assert.equal(node.messages.filter((v) => v === 'starved').length, 1)
  assert.equal(output.playedSamples, 648)
  assert.equal(output.bufferedSamples, 960)
  send(1)
  assert(node.render(1920).every((v, i) => v === 960 + i))
  assert.equal(output.playedSamples, 2568)
  node.render(128)
  assert.equal(ended.mock.callCount(), 0)
  send(1)
  output.finish()
  await Promise.resolve()
  assert(node.render(960).every((v, i) => v === 2880 + i))
  assert.equal(output.playedSamples, 3528)
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(nodes.length, 1)
})

test('only a starved context starts later takes at two packets minus their own pre-skip', async (t) => {
  const { take, context } = device(t)
  const first = take()
  first.send(1)
  await first.output.ready
  first.output.start(channel, 0, first.ended)
  first.node.render(768)
  first.output.stop()
  first.node.render(128)
  assert.equal(first.ended.mock.callCount(), 1)

  const next = take(120)
  next.send(1)
  await Promise.resolve()
  assert.throws(() => next.output.start(channel, context.currentTime, next.ended))
  next.send(1)
  await next.output.ready
  assert.equal(next.output.bufferedSamples, 1800)
  next.output.start(channel, context.currentTime, next.ended)
  assert.equal(next.node.render(1)[0], 120)
  next.output.finish()
  await Promise.resolve()
  next.node.render(1799)
  assert.equal(next.ended.mock.callCount(), 1)

  const short = take()
  short.send(1)
  assert.throws(() => short.output.start(channel, context.currentTime, short.ended))
  short.output.finish()
  await short.output.ready
  short.output.start(channel, context.currentTime, short.ended)
  assert.equal(short.node.render(648)[647], 959)
  assert.equal(short.ended.mock.callCount(), 1)

  const other = device(t).take()
  other.send(1)
  await other.output.ready
  other.output.stop()
})

test('the v1 worklet sends legacy clients only numeric progress and ended during starvation', (t) => {
  const { window, context } = device(t)
  const node = new window.AudioWorkletNode(context, 'booth-pcm-v1', {
    numberOfInputs: 0,
    outputChannelCount: [1],
    processorOptions: { capacity: 144000, prebuffer: 1920 },
  })
  node.port.postMessage(new Float32Array(1920).fill(1))
  node.port.postMessage({ start: 0 })
  assert.equal(node.render(2048)[1919], 1)
  assert.equal(node.messages.at(-1), 1920)
  assert(node.messages.every((v) => typeof v === 'number'))
  node.port.postMessage('seal')
  node.render(128)
  assert.equal(node.messages.at(-1), 'ended')
  node.port.close()
  node.disconnect()
})

test('cancellation during flush rejects even a late await and leaves the next voice alone', async (t) => {
  const { take } = device(t)
  const first = take()
  const stale = first.node.port.onmessage!
  const sealed = t.mock.fn(() => {})
  first.output.onSealed = sealed
  first.decoder.auto = false
  first.send(1)
  first.output.finish()
  first.output.stop()
  first.output.stop()
  const next = take()
  next.send(3)
  await next.output.ready
  next.output.start(channel, 0, next.ended)
  await assert.rejects(first.output.ready)
  first.decoder.emit(new Frame(960))
  first.decoder.init.error(new DOMException())
  stale({ data: 'ended' })
  assert.equal(first.cancel.mock.callCount(), 1)
  assert.equal(sealed.mock.callCount(), 0)
  assert(first.decoder.closed && first.node.closed && first.node.disconnected)
  assert.equal(next.ended.mock.callCount(), 0)
  assert.equal(next.node.render(1)[0], 312)
  next.output.finish()
  await Promise.resolve()
  next.node.render(2567)
  assert.equal(next.ended.mock.callCount(), 1)
})

test('empty, failed, broken decoder and processor takes release before playback', async (t) => {
  const { take } = device(t)
  for (const cause of ['empty', 'network', 'flush', 'format', 'processor', 'closed after ready']) {
    const { output, decoder, node, cancel, send } = take()
    if (cause === 'empty') output.finish()
    if (cause === 'network') output.fail()
    if (cause === 'flush') {
      decoder.auto = false
      send(1)
      t.mock.method(decoder, 'flush', async () => {
        throw Error()
      })
      output.finish()
    }
    if (cause === 'format') {
      decoder.auto = false
      send(1)
      decoder.emit(Object.assign(new Frame(0), { numberOfChannels: 2 }))
    }
    if (cause === 'processor') node.onprocessorerror!()
    if (cause === 'closed after ready') {
      send(3)
      await output.ready
      output.fail()
      assert.throws(() => output.start(channel, 0, () => {}))
    } else await assert.rejects(output.ready)
    assert(decoder.closed && node.closed && node.disconnected, cause)
    assert.equal(cancel.mock.callCount(), 1, cause)
  }
})

test('the 75 s packet cap also bounds the compressed queue while suspended', async (t) => {
  const { take, audio } = device(t)
  audio.state = 'suspended'
  const { output, node, decoder, send, cancel } = take()
  send(3750)
  await output.ready
  assert.equal(decoder.chunks.length, 150)
  assert.equal(cancel.mock.callCount(), 0)
  send(1)
  assert.equal(cancel.mock.callCount(), 1)
  assert(decoder.closed && node.disconnected)
  assert.equal(output.bufferedSamples, 0)
})

test('a decoder error during speech aborts upstream now and ends after 15 ms of fading', async (t) => {
  const { output, node, decoder, send, cancel, ended } = device(t).take()
  send(3)
  await output.ready
  output.start(channel, 0, ended)
  node.render(128)
  decoder.init.error(new DOMException())
  output.fail()
  send(2)
  assert.equal(cancel.mock.callCount(), 1)
  assert.equal(decoder.chunks.length, 3)
  assert(decoder.closed)
  const fade = node.render(719)
  assert.equal(fade[0], 440)
  assert.equal(fade[360], 400)
  assert.equal(ended.mock.callCount(), 0)
  const tail = node.render(2)
  assert(tail[0] > 0 && tail[0] < 2)
  assert.equal(tail[1], 0)
  assert.equal(ended.mock.callCount(), 1)
  assert(node.closed && node.disconnected)
})

test('a peak interruption keeps the original voice until the scheduled audio frame', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { take, context } = device(t, 44100)
  const { output, node, decoder, send, ended, cancel } = take()
  send(40)
  await output.ready
  output.start(channel, 0, ended)
  node.render(320)
  output.stop(context.currentTime + 0.4)
  assert(decoder.closed)
  assert.equal(cancel.mock.callCount(), 1)
  t.mock.timers.tick(1000)
  assert(node.render(17639).every((v) => v > 0))
  assert.equal(ended.mock.callCount(), 0)
  assert(node.render(1)[0] > 0)
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(output.playedSamples, Math.floor(((320 + 17640) * 48000) / 44100))
  assert.equal(output.bufferedSamples, 0)
  assert(node.closed && node.disconnected)
})

test('an interruption while rebuffering aborts upstream and fades the single packet already queued', async (t) => {
  const { take, context } = device(t)
  const { output, node, decoder, send, ended, cancel } = take()
  send(1)
  await output.ready
  output.start(channel, 0, ended)
  node.render(768)
  send(1)
  assert(node.render(128).every((v) => !v))
  output.stop(context.currentTime + 0.35)
  assert(decoder.closed)
  assert.equal(cancel.mock.callCount(), 1)
  send(2)
  assert.equal(output.bufferedSamples, 960)
  const tail = node.render(959)
  assert.equal(tail[0], 960)
  assert.equal(tail[600], 780)
  assert.equal(ended.mock.callCount(), 0)
  assert(node.render(1)[0] > 0)
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(output.playedSamples, 1608)
  assert.equal(cancel.mock.callCount(), 1)
})

test('silence shortens a pending peak interruption to one 15 ms fade', async (t) => {
  const { take, context } = device(t)
  const { output, node, send, ended, cancel } = take()
  send(35)
  await output.ready
  output.start(channel, 0, ended)
  node.render(128)
  output.stop(context.currentTime + 0.4)
  node.render(128)
  output.stop()
  assert.equal(cancel.mock.callCount(), 1)
  assert(node.render(719).every((value) => value > 0))
  assert.equal(ended.mock.callCount(), 0)
  assert(node.render(1)[0] > 0)
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(output.playedSamples, 256 + 720)
})

test('a failed take with less than 15 ms left fades within its available samples', async (t) => {
  const { output, node, send, ended } = device(t).take()
  send(3)
  await output.ready
  output.start(channel, 0, ended)
  node.render(2368)
  output.fail()
  const tail = node.render(201)
  assert.equal(tail[0], 2680)
  assert.equal(tail[100], 1390)
  assert.equal(tail[200], 0)
  assert.equal(ended.mock.callCount(), 1)
})

test('a stopped clock cannot strand a cancelling source or repeat its end callback', async (t) => {
  const { take, audio } = device(t)
  const { output, node, send, ended, cancel } = take()
  send(3)
  await output.ready
  output.start(channel, 0, ended)
  const stale = node.port.onmessage!
  output.stop()
  audio.state = 'suspended'
  audio.dispatchEvent(new Event('statechange'))
  assert(node.closed && node.disconnected)
  stale({ data: 'ended' })
  assert.equal(ended.mock.callCount(), 1)
  assert.equal(cancel.mock.callCount(), 1)
})
