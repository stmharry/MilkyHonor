import { speechToken } from '../room-code.ts'
import { VERSION, type Command, type Reply } from './protocol.ts'
import { type Delta } from './delta.ts'
import { MAX_PACKET, Reader, Writer } from './binary-io.ts'
import { readInput, writeInput } from './binary-input.ts'
import { readTimeline, writeTimeline } from './binary-events.ts'
import { readDelta, readFrame, writeDelta, writeFrame } from './binary-frame.ts'
import { checkMatchUpdate, checkQueueReply, checkRoom, identifier, validCode } from './wire.ts'

type Bytes = Uint8Array<ArrayBuffer>
export type Packet = string | Bytes
type Received = string | Uint8Array | ArrayBuffer
export const Opcode = { input: 1, ping: 2, pong: 3, frame: 4, delta: 5, broadcast: 6, 'broadcast-delta': 7 } as const
type BinaryReply = Extract<Reply, { type: keyof typeof Opcode }>
type BinaryCommand = Extract<Command, { type: keyof typeof Opcode }>
export class VersionMismatch extends Error {}

const utf8 = new TextEncoder()
function control(data: string, max: number) {
  if (data.length > max || (data.length > max / 3 && utf8.encode(data).length > max))
    throw Error('Large control packet')
  const value = JSON.parse(data)
  if (typeof value?.type !== 'string' || Object.hasOwn(Opcode, value.type)) throw Error('Invalid control message')
  return value
}
function start(w: Writer, type: keyof typeof Opcode) {
  w.byte(Opcode[type])
  w.byte(VERSION)
}
function opcode(r: Reader) {
  const op = r.byte()
  if (r.byte() !== VERSION) throw new VersionMismatch()
  return op
}
export function encodeCommand(c: BinaryCommand): Bytes
export function encodeCommand(c: Exclude<Command, BinaryCommand>): string
export function encodeCommand(c: Command): Packet
export function encodeCommand(c: Command): Packet {
  if (c.type !== 'input' && c.type !== 'ping') return JSON.stringify({ ...c, v: VERSION })
  const w = new Writer(16)
  start(w, c.type)
  if (c.type === 'ping') w.uint(c.nonce)
  else {
    if (!identifier(c.seq)) throw Error('Invalid input sequence')
    w.uint(c.seq)
    writeInput(w, c.input)
  }
  return w.finish()
}

// Decode framing only. The host applies the same domain, rate, seat and
// round validation to both packet types before dispatch.
export function decodeCommand(data: Received): Command & { v: number } {
  if (typeof data === 'string') {
    const value = control(data, 4096)
    if (value.v !== VERSION) throw new VersionMismatch()
    return value
  }
  if (data.byteLength > 4096) throw Error('Oversized command')
  const r = new Reader(data)
  const op = opcode(r)
  if (op === Opcode.ping) {
    const nonce = r.uint()
    r.done()
    return { v: VERSION, type: 'ping', nonce }
  }
  if (op !== Opcode.input) throw Error('Invalid command opcode')
  const seq = r.uint()
  if (!seq) throw Error('Invalid input sequence')
  const input = readInput(r)
  r.done()
  return { v: VERSION, type: 'input', seq, input }
}

// One body per team per tick. Each send owns its bytes until the transport
// drains, so a later seat can never overwrite an earlier acknowledgement.
export function deltaBody(delta: Delta) {
  const w = new Writer()
  writeDelta(w, delta)
  return w.finish()
}
export function withAck(body: Uint8Array, ack: number) {
  const w = new Writer(body.length + 10)
  start(w, 'delta')
  w.uint(ack)
  w.bytes(body)
  return w.finish()
}

// Protocol 19 reserves 0..9999 for four-digit rooms. The first unused value
// introduces a length-prefixed ASCII code so longer numeric codes retain zeros.
const extendedRoom = 10_000
const numericRoom = /^[0-9]{4}$/
function writeRoomCode(w: Writer, code: string) {
  if (!validCode(code)) throw Error('Invalid room code')
  if (numericRoom.test(code)) return w.uint(Number(code))
  w.uint(extendedRoom)
  w.uint(code.length)
  for (let i = 0; i < code.length; i++) w.byte(code.charCodeAt(i))
}
function readRoomCode(r: Reader) {
  const value = r.uint(extendedRoom)
  if (value !== extendedRoom) return String(value).padStart(4, '0')
  let code = ''
  for (let n = r.uint(6); n; n--) code += String.fromCharCode(r.byte())
  if (!validCode(code) || numericRoom.test(code)) throw Error('Invalid room code')
  return code
}

export function encodeReply(reply: BinaryReply): Bytes
export function encodeReply(reply: Exclude<Reply, BinaryReply>): string
export function encodeReply(reply: Reply): Packet
export function encodeReply(reply: Reply): Packet {
  if (
    reply.type !== 'frame' &&
    reply.type !== 'delta' &&
    reply.type !== 'broadcast' &&
    reply.type !== 'broadcast-delta' &&
    reply.type !== 'pong'
  )
    return JSON.stringify(reply)
  const w = new Writer(
    reply.type === 'pong' ? 10 : reply.type === 'delta' || reply.type === 'broadcast-delta' ? 128 : 4096,
  )
  start(w, reply.type)
  switch (reply.type) {
    case 'pong':
      w.uint(reply.nonce)
      break
    case 'frame':
      w.uint(reply.ack)
      w.uint(reply.id)
      writeFrame(w, reply.frame)
      break
    case 'delta':
      w.uint(reply.ack)
      writeDelta(w, reply.delta)
      break
    case 'broadcast':
    case 'broadcast-delta':
      writeRoomCode(w, reply.code)
      if (reply.type === 'broadcast') {
        writeFrame(w, reply.frame)
        writeTimeline(w, reply.timeline)
      } else {
        writeDelta(w, reply.delta)
        w.bool(!!reply.add)
        if (reply.add) writeTimeline(w, reply.add)
      }
  }
  return w.finish()
}
function readPacket(r: Reader): BinaryReply {
  const op = opcode(r)
  switch (op) {
    case Opcode.pong:
      return { type: 'pong', nonce: r.uint() }
    case Opcode.frame: {
      const ack = r.uint(),
        id = r.uint()
      if (!id) throw Error('Invalid seat')
      return { type: 'frame', ack, id, frame: readFrame(r) }
    }
    case Opcode.delta:
      return { type: 'delta', ack: r.uint(), delta: readDelta(r) }
    case Opcode.broadcast:
    case Opcode['broadcast-delta']: {
      const code = readRoomCode(r)
      if (op === Opcode.broadcast) return { type: 'broadcast', code, frame: readFrame(r), timeline: readTimeline(r) }
      const delta = readDelta(r)
      return { type: 'broadcast-delta', code, delta, ...(r.bool() ? { add: readTimeline(r) } : {}) }
    }
    default:
      throw Error('Invalid reply opcode')
  }
}
export function decodeReply(data: Received): Reply {
  if (typeof data !== 'string') {
    const r = new Reader(data)
    const reply = readPacket(r)
    r.done()
    return reply
  }
  const reply = control(data, MAX_PACKET)
  if (reply.type.startsWith('queue:')) checkQueueReply(reply)
  else if (reply.type === 'team' || reply.type === 'honors') checkMatchUpdate(reply)
  else if (reply.type === 'kicked' || reply.type === 'nudge') {
    if (Object.keys(reply).length !== 1) throw Error('Invalid lobby notice')
  }
  else if (reply.type === 'hello') {
    const token = reply.ttsToken
    return speechToken(token) ? { type: 'hello', ttsToken: token } : { type: 'hello' }
  } else if (reply.type === 'room' || reply.type === 'watch') {
    if (reply.type === 'room' || reply.room !== undefined) checkRoom(reply.room)
  } else if (reply.type !== 'error' && reply.type !== 'alive') throw Error('Unknown control reply')
  return reply
}
