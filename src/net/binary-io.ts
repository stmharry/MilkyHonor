import type { Vec } from '../sim/types.ts'

export const MAX_PACKET = 1 << 20
const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** Little-endian fixed coordinates and canonical base-128 integers. No platform
 * endianness, implicit 32-bit truncation or reads outside a WebSocket view. */
export class Writer {
  private data: Uint8Array<ArrayBuffer>
  private pos = 0
  constructor(capacity = 128) {
    this.data = new Uint8Array(capacity)
  }
  private reserve(n: number) {
    const size = this.pos + n
    if (size > MAX_PACKET) throw Error('Oversized packet')
    const next = new Uint8Array(Math.min(MAX_PACKET, Math.max(size, 32, this.data.length * 2)))
    next.set(this.data)
    this.data = next
  }
  byte(n: number) {
    if ((n & 255) !== n) throw Error('Invalid byte')
    if (this.pos === this.data.length) this.reserve(1)
    this.data[this.pos++] = n
  }
  uint(n: number) {
    if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid unsigned integer')
    while (n >= 128) {
      this.byte(128 | (n & 127))
      n = Math.floor(n / 128)
    }
    this.byte(n)
  }
  int(n: number) {
    if (!Number.isInteger(n)) throw Error('Invalid signed integer')
    this.uint(n < 0 ? -2 * n - 1 : 2 * n)
  }
  bool(b: boolean) {
    if (typeof b !== 'boolean') throw Error('Invalid flag')
    this.byte(b ? 1 : 0)
  }
  coord(value: number) {
    if (!(Math.abs(value) <= 256)) throw Error('Invalid coordinate')
    const n = Math.round(value * 100)
    this.byte(n & 255)
    this.byte((n >> 8) & 255)
  }
  point(v: Vec) {
    this.coord(v.x)
    this.coord(v.z)
  }
  enum(table: readonly string[], s: string) {
    const index = table.indexOf(s)
    if (index < 0) throw Error('Unknown wire value: ' + s)
    this.byte(index)
  }
  name(value: string) {
    if (typeof value !== 'string' || value.length > 96 || /\p{Cs}/u.test(value)) throw Error('Invalid name')
    const bytes = utf8.encode(value)
    if (bytes.length > 96) throw Error('Long name')
    this.byte(bytes.length)
    this.bytes(bytes)
  }
  bytes(bytes: Uint8Array) {
    if (this.pos + bytes.length > this.data.length) this.reserve(bytes.length)
    this.data.set(bytes, this.pos)
    this.pos += bytes.length
  }
  finish(): Uint8Array<ArrayBuffer> {
    return this.data.subarray(0, this.pos)
  }
}

export class Reader {
  private data: Uint8Array
  private pos = 0
  constructor(bytes: Uint8Array | ArrayBuffer) {
    if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) throw Error('Expected binary packet')
    if (bytes.byteLength > MAX_PACKET) throw Error('Oversized packet')
    this.data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  }
  get remaining() {
    return this.data.length - this.pos
  }
  byte(): number {
    if (this.pos >= this.data.length) throw Error('Truncated packet')
    return this.data[this.pos++]
  }
  uint(max = Number.MAX_SAFE_INTEGER): number {
    let b = this.byte()
    let value = b & 127
    for (let place = 128; b >= 128; place *= 128) {
      if (place > Number.MAX_SAFE_INTEGER) throw Error('Long varint')
      b = this.byte()
      if (!b) throw Error('Noncanonical varint')
      value += (b & 127) * place
    }
    if (value > max || !Number.isSafeInteger(value)) throw Error('Integer out of range')
    return value
  }
  int() {
    const n = this.uint()
    return n % 2 ? -(n + 1) / 2 : n / 2
  }
  bool() {
    const n = this.byte()
    if (n > 1) throw Error('Invalid flag')
    return n === 1
  }
  coord() {
    const n = ((this.byte() | (this.byte() << 8)) << 16) >> 16
    if (Math.abs(n) > 25600) throw Error('Invalid coordinate')
    return n / 100
  }
  point(): Vec {
    return { x: this.coord(), z: this.coord() }
  }
  enum<T extends string>(table: readonly T[]): T {
    const index = this.byte()
    if (index >= table.length) throw Error('Invalid enumeration')
    return table[index]
  }
  name() {
    const n = this.uint(96)
    if (n > this.remaining) throw Error('Truncated name')
    const bytes = this.data.subarray(this.pos, this.pos + n)
    this.pos += n
    return decoder.decode(bytes)
  }
  done() {
    if (this.remaining) throw Error('Trailing packet bytes')
  }
}
