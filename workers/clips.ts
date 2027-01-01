import { Buffer } from 'node:buffer'
import { clipFilename, maxClipBytes, type ClipStorage } from '../server/clip-storage.ts'
import { validFishMp3 } from '../server/fish-mp3.ts'
import { validTake } from '../server/live-take.ts'
import { accountHost } from '../src/account-types.ts'

// Outside the public asset allowlist. Only the hashed R2 path enters the URL.
const cacheRoot = accountHost + '/.mh-cache/'
type Validator = (bytes: Buffer) => boolean

function objectKey(key: string) {
  return 'tts/' + clipFilename(key)
}

function fits(size: number) {
  return Number.isSafeInteger(size) && size > 0 && size <= maxClipBytes
}

function clipCache() {
  // Workers adds default to the DOM CacheStorage interface. Node may have neither.
  const storage: CacheStorage & { default?: Cache } = globalThis.caches
  return storage?.default
}

async function readClip(body: ReadableStream<Uint8Array>, size: number, valid: Validator) {
  if (!fits(size)) {
    await body.cancel()
    return
  }
  const bytes: Buffer = Buffer.alloc(size)
  let offset = 0
  const reader = body.getReader()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value.byteLength > size - offset) {
      await reader.cancel()
      return
    }
    bytes.set(value, offset)
    offset += value.byteLength
  }
  if (offset === size && valid(bytes)) return bytes
}

async function readCached(path: string, valid: Validator) {
  try {
    const hit = await clipCache()?.match(new Request(cacheRoot + path))
    if (!hit?.body) return
    const length = hit.headers.get('Content-Length')
    const size = hit.status === 200 && length && /^\d+$/.test(length) ? Number(length) : 0
    return await readClip(hit.body, size, valid)
  } catch {
    // A failed lookup, stream or validation is a miss. R2 may still have the clip.
    return undefined
  }
}

export class R2ClipStore implements ClipStorage {
  constructor(
    private readonly bucket: R2Bucket,
    private readonly ctx?: { waitUntil(p: Promise<unknown>): void },
  ) {}

  private warm(path: string, bytes: Buffer) {
    try {
      const cache = clipCache()
      if (!cache) return
      const response = new Response(new Uint8Array(bytes), {
        headers: {
          'Cache-Control': 'max-age=31536000, immutable',
          'Content-Length': String(bytes.length),
          'Content-Type': 'application/octet-stream',
        },
      })
      const write = cache.put(new Request(cacheRoot + path), response).catch(() => {})
      this.ctx?.waitUntil(write)
    } catch {
      // Cache availability must never change a successful R2 result.
    }
  }

  async has(key: string) {
    try {
      const path = objectKey(key)
      // SpeechCache probes the other Fish format before buying a new take.
      const valid: Validator = path.endsWith('.opus') ? (bytes) => validTake(key, bytes) : validFishMp3
      if (await readCached(path, valid)) return true
      const object = await this.bucket.head(path)
      return !!object && fits(object.size)
    } catch {
      return false
    }
  }

  async snapshot(key: string, valid: Validator): Promise<Buffer | undefined> {
    try {
      const path = objectKey(key)
      const hit = await readCached(path, valid)
      if (hit) return hit
      const object = await this.bucket.get(path)
      if (!object) return
      const bytes = await readClip(object.body, object.size, valid)
      if (bytes) this.warm(path, bytes)
      return bytes
    } catch {
      return undefined
    }
  }

  read(key: string, valid: Validator) {
    // A delete after failed validation could race a valid replacement.
    return this.snapshot(key, valid)
  }

  // R2 has no filesystem LRU to promote on a memory hit.
  touch(_key: string): void {}

  async write(key: string, bytes: Buffer) {
    // SpeechCache validates provider audio before offering it for storage.
    if (!fits(bytes.length)) return
    try {
      const path = objectKey(key)
      await this.bucket.put(path, bytes)
      this.warm(path, bytes)
    } catch {
      // Storage is optional. A failed cache write must not retry synthesis.
    }
  }
}
