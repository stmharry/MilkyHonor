import { decode, encode } from '@msgpack/msgpack'
import WebSocket from 'ws'
import type { VoiceClause } from '../src/broadcast/voice-line.ts'
import { FishBudgetExceeded } from './fish-budget.ts'
import { createOpus } from './opus.ts'

const endpoint = 'wss://api.fish.audio/v1/tts/live'
const sampleRate = 24_000
const maxPayload = 256 * 1024
const maxWire = 4 * 1024 * 1024 // Includes MessagePack fields outside the audio.
const limits = {
  maxStrLength: 1024,
  maxBinLength: maxPayload,
  maxArrayLength: 0,
  maxMapLength: 16,
  maxExtLength: 0,
}

// Keep the status for host diagnostics without retaining the response or its body.
export class FishResponseError extends Error {
  constructor(readonly status: number) {
    super('Speech unavailable')
  }
}

export interface FishSocket {
  on(event: 'open' | 'close' | 'error', listener: () => void): void
  on(
    event: 'unexpected-response',
    listener: (request: unknown, response: { statusCode?: number }) => void,
  ): void
  on(event: 'message', listener: (data: unknown, binary: boolean) => void): void
  send(data: Uint8Array, callback: (error?: Error) => void): void
  terminate(): void
}

export type ConnectFish = (url: string, options: WebSocket.ClientOptions) => FishSocket
export const connectFish: ConnectFish = (url, options) => new WebSocket(url, options)

function rejected(status: unknown) {
  return typeof status === 'number' && Number.isInteger(status) && status >= 300 && status <= 599
    ? new FishResponseError(status)
    : Error('Speech unavailable')
}

// Fish permits a fresh StartEvent after a successful FinishEvent. Reuse at
// most two clean connections per account (lead and analyst), never open one
// speculatively and never let an idle connection own a synthesis listener.
export class FishSessions {
  private idle = new Map<WebSocket, () => void>()

  take() {
    for (const [socket, detach] of this.idle) {
      detach()
      if (socket.readyState === WebSocket.OPEN) return socket
      socket.on('error', () => {})
    }
  }

  keep(socket: WebSocket) {
    if (this.idle.size === 2 || socket.readyState !== WebSocket.OPEN) {
      socket.on('error', () => {})
      return socket.close(1000)
    }
    const detach = () => {
      this.idle.delete(socket)
      clearTimeout(timer)
      socket.off('message', discard).off('error', discard).off('close', detach)
    }
    const discard = () => {
      detach()
      socket.on('error', () => {})
      socket.terminate()
    }
    const timer = setTimeout(() => socket.close(1000), 45_000)
    timer.unref()
    this.idle.set(socket, detach)
    socket.on('message', discard).on('error', discard).on('close', detach)
  }

  close() {
    for (const [socket, detach] of this.idle) {
      detach()
      socket.on('error', () => {})
      socket.close(1000)
    }
  }
}

// Only the transport can consume clauses or count upstream text events.
const input = Symbol('input')

class FishInput {
  readonly pending: VoiceClause[] = []
  claimed = false
  closed = false
  sent = 0
  drain?: () => void

  discard() {
    this.closed = true
    this.pending.length = 0
    this.drain = undefined
  }
}

export class FishFeed {
  readonly [input] = new FishInput()

  get sent() {
    return this[input].sent
  }

  append(clause: VoiceClause): boolean {
    const state = this[input]
    if (state.closed) return false
    state.pending.push(clause)
    state.drain?.()
    // A ready transport can already have refused this clause on budget.
    return !state.closed
  }

  close() {
    const state = this[input]
    if (state.closed) return
    state.closed = true
    state.drain?.()
  }
}

export function streamFish(
  connect: ConnectFish,
  headers: Record<string, string>,
  settings: object,
  dispatch: () => string,
  signal: AbortSignal,
  emit: (packet: Buffer, preSkip: number) => void,
  sessions: FishSessions,
  steering?: { feed: FishFeed; dispatch: (clause: VoiceClause) => string },
): Promise<void> {
  const state = steering?.feed[input] ?? new FishInput()
  // Never let a second context consume the queue or reuse its sent count.
  if (state.claimed) return Promise.reject(Error('Speech unavailable'))
  state.claimed = true
  let encoder: Awaited<ReturnType<typeof createOpus>> | undefined
  return new Promise<void>((resolve, reject) => {
    let reused: WebSocket | undefined
    let socket: FishSocket
    try {
      signal.throwIfAborted()
      reused = sessions.take()
      socket =
        reused ?? connect(endpoint, { headers, followRedirects: false, perMessageDeflate: false, maxPayload })
    } catch {
      state.discard()
      return reject(Error('Speech unavailable'))
    }
    let open = !!reused
    let draining = false
    let stopped = false
    let done = false
    let messages = 0
    let received = 0
    let bytes = 0
    let packets = 0

    function end(error?: Error) {
      if (done) return
      done = true
      state.discard()
      signal.removeEventListener('abort', fail)
      if (!error && socket instanceof WebSocket) {
        socket.off('open', opened).off('message', receive).off('unexpected-response', refused)
        socket.off('error', fail).off('close', fail)
        sessions.keep(socket)
      } else socket.terminate()
      if (error) reject(error)
      else resolve()
    }
    function fail() {
      end(Error('Speech unavailable'))
    }
    function send(message: object) {
      socket.send(encode(message, { ignoreUndefined: true }), (error) => {
        if (error) fail()
      })
    }
    function sendText(text: string) {
      if (done) return
      send({ event: 'text', text })
      state.sent++
      if (steering && !done) send({ event: 'flush' })
    }
    // Establish the connection while the encoder initializes. A handshake
    // failure or cancellation before text dispatch does not spend a call.
    function drain() {
      if (!open || !encoder || done || stopped || draining) return
      if (socket instanceof WebSocket && socket.readyState !== WebSocket.OPEN) return fail()
      draining = true
      try {
        if (!state.sent) {
          send({
            event: 'start',
            request: { ...settings, text: '', format: 'pcm', sample_rate: sampleRate, latency: 'low' },
          })
          if (done) return
          sendText(dispatch())
        }
        while (steering && state.pending.length && !done) {
          let text: string
          try {
            text = steering.dispatch(state.pending.shift()!)
          } catch (error) {
            // Keep the paid prefix audible and report exactly where it ends.
            if (!(error instanceof FishBudgetExceeded)) throw error
            state.discard()
            break
          }
          sendText(text)
        }
        if (!done && (!steering || state.closed)) {
          stopped = true
          send({ event: 'stop' })
        }
      } catch (error) {
        if (error instanceof Error) end(error)
        else fail()
      } finally {
        draining = false
      }
    }

    // Terminating during CONNECTING also emits an asynchronous error.
    socket.on('error', fail)
    socket.on('close', fail)
    socket.on('unexpected-response', refused)
    socket.on('open', opened)
    socket.on('message', receive)
    function refused(_: unknown, response: { statusCode?: number }) {
      end(rejected(response.statusCode))
    }
    function opened() {
      open = true
      drain()
    }
    function receive(data: unknown, binary: boolean) {
      if (done) return
      if (!binary || !(data instanceof Uint8Array) || data.length > maxPayload) return fail()
      received += data.length
      if (received > maxWire || ++messages > 4096) return fail()
      try {
        const message = decode(data, limits) as Record<string, unknown>
        if (message.event === 'error' || (message.event === 'finish' && message.reason !== 'stop'))
          return end(rejected(message.status ?? message.status_code ?? message.code))
        if (!state.sent || !encoder) return fail()
        if (message.event === 'audio') {
          const pcm = message.audio
          if (!(pcm instanceof Uint8Array) || !pcm.length) return fail()
          bytes += pcm.length
          encoder.write(pcm) // The encoder enforces the shared 75 s cap, including lookahead.
          return
        }
        // A flush never completes the context or resets the PCM encoder.
        if (message.event !== 'finish' || !stopped || !bytes || bytes % 2) return fail()
        encoder.finish()
        if (!packets) return fail()
        end()
      } catch {
        fail()
      }
    }
    state.drain = drain
    signal.addEventListener('abort', fail, { once: true })
    if (signal.aborted) return fail()
    createOpus((packet) => {
      if (done || !encoder) throw Error()
      emit(packet, encoder.preSkip)
      packets++
    })
      .then((codec) => {
        if (done) return codec.dispose()
        encoder = codec
        drain()
      })
      .catch(fail)
  }).finally(() => encoder?.dispose())
}
