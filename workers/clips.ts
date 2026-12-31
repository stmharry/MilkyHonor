import { Buffer } from 'node:buffer'
import { clipFilename, maxClipBytes, type ClipStorage } from '../server/clip-storage.ts'

function objectKey(key: string) {
  return 'tts/' + clipFilename(key)
}

function fits(size: number) {
  return Number.isSafeInteger(size) && size > 0 && size <= maxClipBytes
}

export class R2ClipStore implements ClipStorage {
  constructor(private readonly bucket: R2Bucket) {}

  async has(key: string) {
    try {
      const object = await this.bucket.head(objectKey(key))
      return !!object && fits(object.size)
    } catch {
      return false
    }
  }

  async snapshot(key: string, valid: (bytes: Buffer) => boolean): Promise<Buffer | undefined> {
    try {
      const object = await this.bucket.get(objectKey(key))
      if (!object) return
      const { body, size } = object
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
    } catch {
      return undefined
    }
  }

  read(key: string, valid: (bytes: Buffer) => boolean) {
    // A delete after failed validation could race a valid replacement.
    return this.snapshot(key, valid)
  }

  // R2 has no filesystem LRU to promote on a memory hit.
  touch(_key: string): void {}

  async write(key: string, bytes: Buffer) {
    // SpeechCache validates provider audio before offering it for storage.
    if (!fits(bytes.length)) return
    try {
      await this.bucket.put(objectKey(key), bytes)
    } catch {
      // Storage is optional. A failed cache write must not retry synthesis.
    }
  }
}
