import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'

const compress = promisify(gzip)
const limit = 3 * 1024 * 1024

// Restrict compression to public immutable client code. Range probes,
// media, player-specific responses and room traffic keep their native bytes.
export function acceptsGzip(header: string | undefined) {
  if (!header) return false
  let any = false
  for (const token of header.split(',')) {
    const match = /^\s*(gzip|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/i.exec(token)
    if (!match) continue
    const enabled = match[2] === undefined || Number(match[2]) > 0
    if (match[1] !== '*') return enabled
    any = enabled
  }
  return any
}

// One in-flight compression serves simultaneous game starts. Count source
// bytes on admission so a burst of misses cannot overfill the retained cache.
export class StaticCache {
  private bytes = 0
  private files = new Map<string, { size: number; value: Promise<Buffer> }>()

  get(path: string, size: number, validator: string) {
    const key = path + ':' + validator
    const hit = this.files.get(key)
    if (hit) return hit.value
    while (this.files.size && (this.bytes + size > limit || this.files.size >= 64)) {
      const oldest = this.files.keys().next().value!
      this.bytes -= this.files.get(oldest)!.size
      this.files.delete(oldest)
    }
    const value = readFile(path).then((data) => compress(data, { level: 6 }))
    this.files.set(key, { size, value })
    this.bytes += size
    value.catch(() => {
      if (this.files.get(key)?.value !== value) return
      this.bytes -= size
      this.files.delete(key)
    })
    return value
  }
}
