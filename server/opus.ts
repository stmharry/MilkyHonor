import { Application, createEncoder, Signal } from 'libopus-wasm'
import {
  MAX_PACKETS,
  PACKET_BYTES,
  SAMPLES_PER_PACKET,
  validOpusPacket,
} from '../src/broadcast/live-packet.ts'

const frameSize = 480 // 20 ms at 24 kHz
const frameBytes = frameSize * 2

export async function createOpus(emit: (packet: Buffer) => void) {
  // WASM consumes little-endian signed PCM directly. Keep partial samples
  // across reads, even when a chunk ends halfway through a sample.
  const frame = new Uint8Array(frameBytes)
  const encoder = await createEncoder({
    application: Application.Audio,
    signal: Signal.Voice,
    sampleRate: 24_000,
    channels: 1,
    frameSize,
    bitrate: 36_000,
    vbr: false,
  })
  let lookahead: number
  try {
    lookahead = encoder.getLookahead()
  } catch (error) {
    encoder.free()
    throw error
  }
  const delayBytes = lookahead * 2
  const maxBytes = MAX_PACKETS * frameBytes - delayBytes
  let total = 0
  let closed = false

  function dispose() {
    if (closed) return
    closed = true
    encoder.free()
  }

  function encode() {
    const packet = encoder.encode(frame, { maxPacketBytes: PACKET_BYTES })
    if (!validOpusPacket(packet)) throw Error('Invalid Opus packet')
    emit(Buffer.from(packet.buffer, packet.byteOffset, packet.byteLength))
  }

  function write(pcm: Uint8Array) {
    if (closed) throw Error('Opus encoder closed')
    try {
      if (total + pcm.length > maxBytes) throw RangeError('Opus packet limit exceeded')
      let offset = 0
      while (offset < pcm.length) {
        const used = total % frameBytes
        const size = Math.min(frameBytes - used, pcm.length - offset)
        frame.set(pcm.subarray(offset, offset + size), used)
        offset += size
        total += size
        if (used + size === frameBytes) encode()
      }
    } catch (error) {
      dispose()
      throw error
    }
  }

  function finish() {
    if (closed) throw Error('Opus encoder closed')
    try {
      if (!total || total % 2) throw Error('Empty or truncated PCM')
      // Flush the codec delay even if the source ended on a frame boundary.
      let used = total % frameBytes
      for (let left = used + delayBytes; left > 0; left -= frameBytes) {
        frame.fill(0, used)
        encode()
        used = 0
      }
    } finally {
      dispose()
    }
  }

  return { preSkip: lookahead * (SAMPLES_PER_PACKET / frameSize), write, finish, dispose }
}
