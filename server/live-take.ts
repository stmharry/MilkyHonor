import { createHash } from 'node:crypto'
import {
  MAX_PACKETS,
  PACKET_BYTES,
  SAMPLES_PER_PACKET,
  validOpusPacket,
} from '../src/broadcast/live-packet.ts'

export const opusKey = (key: string) => 'opus:v1:' + key

// One versioned, fixed-stride record. Bind the checksum to the cache key so a
// file copied under another name cannot speak in the wrong voice. No text,
// token or provider identity is written into the record.
const header = 8
const checksum = 32
const magic = 0x4d484f31 // MHO1

function validSkip(value: number) {
  return Number.isInteger(value) && value >= 0 && value < SAMPLES_PER_PACKET
}

export function packTake(key: string, preSkip: number, packets: readonly Buffer[]) {
  const length = header + packets.length * PACKET_BYTES
  const record = Buffer.alloc(length + checksum)
  record.writeUInt32BE(magic)
  record.writeUInt16BE(preSkip, 4)
  record.writeUInt16BE(packets.length, 6)
  let offset = header
  for (const packet of packets) offset += packet.copy(record, offset)
  createHash('sha256').update(key).update(record.subarray(0, length)).digest().copy(record, length)
  return record
}

export function validTake(key: string, record: Buffer) {
  if (
    record.length < header + checksum ||
    record.readUInt32BE() !== magic ||
    !validSkip(record.readUInt16BE(4))
  )
    return false
  const count = record.readUInt16BE(6)
  const length = header + count * PACKET_BYTES
  if (!count || count > MAX_PACKETS || length + checksum !== record.length) return false
  const digest = createHash('sha256').update(key).update(record.subarray(0, length)).digest()
  if (!record.subarray(length).equals(digest)) return false
  for (let at = header; at < length; at += PACKET_BYTES) {
    if (!validOpusPacket(record.subarray(at, at + PACKET_BYTES))) return false
  }
  return true
}

export interface Listener {
  start(voice: string, preSkip: number, cached: boolean): void
  packet(bytes: Buffer): void
}

export function replay(record: Buffer, voice: string, sink: Listener, signal: AbortSignal) {
  sink.start(voice, record.readUInt16BE(4), true)
  for (let at = header; at < record.length - checksum; at += PACKET_BYTES) {
    signal.throwIfAborted()
    sink.packet(record.subarray(at, at + PACKET_BYTES))
  }
}

// A viewer can leave without interrupting other TVs. A late viewer receives
// the full prefix synchronously before the next provider message can arrive.
export class LiveTake {
  private readonly upstream = new AbortController()
  private readonly listeners = new Map<Listener, (reason?: unknown) => void>()
  private readonly packets: Buffer[] = []
  private preSkip = -1

  constructor(readonly voice: string) {}

  get signal() {
    return this.upstream.signal
  }

  subscribe(signal: AbortSignal, sink: Listener) {
    return new Promise<void>((resolve, reject) => {
      signal.throwIfAborted()
      const leave = (reason?: unknown) => {
        signal.removeEventListener('abort', cancel)
        if (!this.listeners.delete(sink)) return
        if (reason !== undefined) reject(reason)
        else resolve()
        if (!this.listeners.size) this.upstream.abort()
      }
      const cancel = () => leave(signal.reason)
      this.listeners.set(sink, leave)
      signal.addEventListener('abort', cancel, { once: true })
      if (this.packets.length) {
        try {
          sink.start(this.voice, this.preSkip, false)
          for (const packet of this.packets) {
            signal.throwIfAborted()
            sink.packet(packet)
          }
        } catch (err) {
          leave(err)
        }
      }
    })
  }

  append(packet: Buffer, preSkip: number) {
    this.signal.throwIfAborted()
    if (
      this.packets.length >= MAX_PACKETS ||
      !validSkip(preSkip) ||
      !validOpusPacket(packet) ||
      (this.packets.length && this.preSkip !== preSkip)
    )
      throw Error('Invalid Opus stream')
    this.preSkip = preSkip
    this.packets.push(packet)
    for (const [sink, leave] of this.listeners) {
      try {
        if (this.packets.length === 1) sink.start(this.voice, preSkip, false)
        if (this.listeners.has(sink)) sink.packet(packet)
      } catch (err) {
        leave(err)
      }
    }
  }

  cached(record: Buffer) {
    for (const [sink, leave] of this.listeners) {
      try {
        replay(record, this.voice, sink, this.signal)
        leave()
      } catch (err) {
        leave(err)
      }
    }
  }

  finish(reason?: unknown) {
    for (const leave of this.listeners.values()) leave(reason)
  }

  record(key: string) {
    if (!this.packets.length) throw Error('Empty Opus stream')
    return packTake(key, this.preSkip, this.packets)
  }
}
