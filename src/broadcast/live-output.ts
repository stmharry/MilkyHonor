import { MAX_PACKETS, SAMPLES_PER_PACKET as packetSamples } from './live-packet.ts'

const rate = 48000
const rebuffer = 2 * packetSamples
const highWater = 3 * rate
const lowWater = 2 * rate
// Some WebKit builds report support for headerless Opus but reject the
// first packet. Supply the mono OpusHead out of band. Its pre-skip is zero
// because output() trims the host's exact lookahead once on every engine.
const config: AudioDecoderConfig = {
  codec: 'opus',
  sampleRate: rate,
  numberOfChannels: 1,
  description: new Uint8Array([
    0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, // OpusHead
    1, 1, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0, // v1, mono, 0 trim, 48 kHz, unity, family 0
  ]),
}
const prepared = new WeakMap<AudioContext, Promise<boolean>>()
const starved = new WeakSet<AudioContext>()

async function loadWorklet(audio: AudioContext) {
  try {
    if (
      typeof window.AudioDecoder !== 'function' ||
      typeof window.EncodedAudioChunk !== 'function' ||
      typeof window.AudioDecoder.prototype.configure !== 'function' ||
      typeof window.AudioDecoder.prototype.decode !== 'function' ||
      typeof window.AudioDecoder.prototype.flush !== 'function' ||
      typeof window.AudioDecoder.prototype.close !== 'function' ||
      typeof window.AudioData?.prototype.copyTo !== 'function' ||
      typeof window.AudioData.prototype.close !== 'function' ||
      typeof window.AudioWorkletNode !== 'function' ||
      typeof audio.audioWorklet?.addModule !== 'function' ||
      !(await window.AudioDecoder.isConfigSupported(config)).supported
    )
      return false
    await audio.audioWorklet.addModule(new URL('./assets/booth-pcm-v1.js', document.baseURI))
    return audio.state !== 'closed'
  } catch {
    return false
  }
}

/** A single raw Opus take. The context remembers whether one packet was too little. */
export class LiveOutput {
  static prepare(audio: AudioContext): Promise<boolean> {
    if (audio.state === 'closed') return Promise.resolve(false)
    let result = prepared.get(audio)
    if (!result) {
      result = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), 950)
        void loadWorklet(audio).then((ok) => {
          clearTimeout(timer)
          resolve(ok)
        })
      })
      prepared.set(audio, result)
    }
    return result
  }

  private settle?: (error?: Error) => void
  readonly ready = new Promise<void>((resolve, reject) => {
    this.settle = (error) => {
      this.settle = undefined
      if (error) reject(error)
      else resolve()
    }
  })
  onSealed?: () => void
  private sized!: () => void
  // Legacy sizing signal. Playback only needs ready, even for an open-ended take.
  readonly lengthKnown = new Promise<void>((resolve) => {
    this.sized = resolve
  })
  private node?: AudioWorkletNode
  private decoder?: AudioDecoder
  private pending: EncodedAudioChunk[] = []
  private packets = 0
  private readonly prebuffer: number
  private submitted: number
  private decoded = 0
  private played = 0
  private eof = false
  private sealed = false
  private stopping = false
  private released = false
  private startTime = Infinity
  private ended?: () => void

  constructor(
    private audio: AudioContext,
    private preSkip: number,
    private cancelUpstream: () => void,
  ) {
    // Cancellation can race the caller attaching its first await.
    void this.ready.catch(() => {})
    // Only the opening packet loses codec lookahead. Recovery uses two full packets.
    this.prebuffer = (starved.has(audio) ? rebuffer : packetSamples) - preSkip
    this.submitted = -preSkip
    try {
      if (
        !Number.isSafeInteger(preSkip) ||
        preSkip < 0 ||
        preSkip >= packetSamples ||
        audio.state === 'closed'
      )
        throw Error()
      const node = (this.node = new window.AudioWorkletNode(audio, 'booth-pcm-v1', {
        numberOfInputs: 0,
        outputChannelCount: [1],
        processorOptions: { capacity: highWater, prebuffer: this.prebuffer, rebuffer },
      }))
      node.port.onmessage = ({ data }) => {
        if (this.released) return
        if (data === 'ended') return this.release()
        if (data === 'starved') {
          starved.add(audio)
          return
        }
        this.played = data
        if (this.pending.length && this.submitted - this.played <= lowWater) this.pump()
      }
      node.onprocessorerror = node.port.onmessageerror = () => this.release()
      audio.addEventListener?.('statechange', this.stateChanged)
      this.decoder = new window.AudioDecoder({
        output: (data) => this.output(data),
        error: () => {
          if (this.decoder) this.fail()
        },
      })
      this.decoder.configure(config)
    } catch {
      this.fail()
    }
  }

  get duration() {
    return this.sealed ? this.decoded / rate : Infinity
  }

  // The server's final packet count also sizes a long, prefetched reply
  // whose decoder is waiting for ring space until playback begins.
  get playLength() {
    return this.eof ? (this.submitted + this.pending.length * packetSamples) / rate : Infinity
  }

  get remainingSamples() {
    return this.released ? 0 : this.submitted + this.pending.length * packetSamples - this.played
  }

  // Worklet progress in 48 kHz source samples. Silence during a stall does not count.
  get playedSamples() {
    return this.played
  }

  get bufferedSamples() {
    return this.released ? 0 : this.decoded - this.played
  }

  packet(bytes: Uint8Array) {
    if (!this.decoder || this.eof) return
    if (this.packets === MAX_PACKETS) return this.fail()
    try {
      const chunk = new window.EncodedAudioChunk({
        type: 'key',
        timestamp: this.packets++ * 20000,
        duration: 20000,
        data: bytes,
      })
      this.pending.push(chunk)
      if (this.pending.length === 1) this.pump()
    } catch {
      this.fail()
    }
  }

  finish() {
    if (!this.decoder || this.eof) return
    this.eof = true
    this.sized()
    this.pump()
  }

  // Reserve ring space before decode, including both codec and port queues.
  // A fast download or a suspended context only accumulates compressed data.
  private pump() {
    const decoder = this.decoder
    if (!decoder) return
    try {
      while (this.pending.length && this.submitted + packetSamples - this.played <= highWater) {
        this.submitted += packetSamples
        decoder.decode(this.pending.shift()!)
      }
      if (!this.eof || this.pending.length) return
      void decoder
        .flush()
        .then(() => {
          if (this.decoder !== decoder) return
          if (!this.decoded || this.decoded !== this.submitted) return this.fail()
          this.closeDecoder()
          this.node!.port.postMessage('seal')
          this.sealed = true
          this.settle?.()
          this.onSealed?.()
        })
        .catch(() => this.fail())
    } catch {
      this.fail()
    }
  }

  private output(data: AudioData) {
    try {
      if (!this.decoder) return
      if (data.sampleRate !== rate || data.numberOfChannels !== 1) return this.fail()
      const offset = Math.min(data.numberOfFrames, this.preSkip)
      this.preSkip -= offset
      const count = data.numberOfFrames - offset
      if (!count) return
      if (this.decoded + count > this.submitted) return this.fail()
      const pcm = new Float32Array(count)
      data.copyTo(pcm, { planeIndex: 0, frameOffset: offset, format: 'f32-planar' })
      this.node!.port.postMessage(pcm, [pcm.buffer])
      this.decoded += count
      if (this.decoded >= this.prebuffer) this.settle?.()
    } catch {
      this.fail()
    } finally {
      data.close()
    }
  }

  start(to: AudioNode, when: number, ended: () => void) {
    if (!this.node || this.ended || this.settle || this.stopping) throw Error('Unavailable live take')
    try {
      if (!Number.isFinite(when) || this.audio.state === 'closed') throw Error('Invalid start')
      this.node.connect(to)
      this.node.port.postMessage({ start: when })
      this.startTime = when
      this.ended = ended
    } catch (error) {
      this.release()
      throw error
    }
  }

  fail() {
    this.stop()
  }

  stop(at?: number) {
    if (this.released || (this.stopping && at !== undefined)) return
    if (!this.stopping) {
      this.stopping = true
      this.cancel()
    }
    if (this.audio.state !== 'running' || this.startTime > this.audio.currentTime) return this.release()
    try {
      this.node!.port.postMessage({ stop: at !== undefined && at > this.audio.currentTime ? at : undefined })
    } catch {
      this.release()
    }
  }

  private stateChanged = () => {
    if (this.audio.state === 'closed' || (this.stopping && this.audio.state !== 'running')) this.release()
  }

  private closeDecoder() {
    const decoder = this.decoder
    this.decoder = undefined
    try {
      if (decoder && decoder.state !== 'closed') decoder.close()
    } catch {
      /* A codec error can close the decoder first. */
    }
  }

  private cancel() {
    this.pending.length = 0
    this.closeDecoder()
    try {
      this.cancelUpstream()
    } catch {
      /* The reader may already have closed. */
    }
  }

  private release() {
    if (this.released) return
    this.released = true
    this.sized()
    this.settle?.(Error('Live take unavailable'))
    if (!this.stopping && !this.sealed) this.cancel()
    this.audio.removeEventListener?.('statechange', this.stateChanged)
    this.onSealed = undefined
    const node = this.node
    this.node = undefined
    if (node) {
      node.onprocessorerror = node.port.onmessage = node.port.onmessageerror = null
      try {
        node.port.postMessage('dispose')
      } catch {
        /* The processor may already have exited. */
      }
      node.port.close()
      try {
        node.disconnect()
      } catch {
        /* The context may already be closed. */
      }
    }
    const ended = this.ended
    this.ended = undefined
    ended?.()
  }
}
