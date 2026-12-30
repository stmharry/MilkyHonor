import { createHash, randomUUID } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { lstat, mkdir, open, readdir, rename, unlink, type FileHandle } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

const clipName = /^[0-9a-f]{64}\.(?:mp3|opus)$/
const maxClip = 512 * 1024 // Both speech providers reject larger responses.
const pending = new Map<string, Promise<void>>()
// A hit changes the file mtime without changing the directory mtime. Let the
// most recent store reuse its index and clock, even for back-to-back hits.
const recent = new Map<string, { time: number }>()

function filename(key: string) {
  const extension = key.startsWith('opus:') ? '.opus' : '.mp3'
  return createHash('sha256').update(key).digest('hex') + extension
}

async function inspect(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

function unchanged(before: Stats, after: Stats) {
  return (
    after.isFile() &&
    after.nlink === 1 &&
    after.dev === before.dev &&
    after.ino === before.ino &&
    after.size === before.size &&
    after.mtimeMs === before.mtimeMs &&
    after.ctimeMs === before.ctimeMs
  )
}

// Check parents before creating anything so even a missing cache below a
// symlink cannot redirect writes. Only the cache directory is private to us.
async function directory(path: string, create: boolean) {
  const parent = dirname(path)
  if (parent !== path) await directory(parent, create)
  let info = await inspect(path)
  if (!info && create) {
    await mkdir(path, { mode: 0o700 })
    info = await lstat(path)
  }
  if (!info?.isDirectory()) throw Error('Unavailable clip directory')
  return info
}

export class ClipStore {
  private entries = new Map<string, number>()
  private size = 0
  private indexed?: number
  private clock = { time: 0 }
  private touching = new Set<string>()

  constructor(
    private root: string,
    private limit = 2000,
    private capacity = 128 * 1024 * 1024,
  ) {
    this.root = resolve(root)
  }

  // Serialize replacement, invalidation and eviction, including when two
  // SpeechCache instances share a directory. Disk failures are cache misses.
  private run<T>(job: () => Promise<T>): Promise<T | undefined> {
    const result = (pending.get(this.root) ?? Promise.resolve())
      .then(() => {
        const previous = recent.get(this.root)
        if (previous !== this.clock) {
          this.indexed = undefined
          this.clock.time = Math.max(this.clock.time, previous?.time ?? 0)
          recent.set(this.root, this.clock)
          if (recent.size > 32) recent.delete(recent.keys().next().value!)
        }
        return job()
      })
      .catch(() => undefined)
    const done = result.then(() => {
      if (pending.get(this.root) === done) pending.delete(this.root)
    })
    pending.set(this.root, done)
    return result
  }

  private forget(name: string) {
    this.size -= this.entries.get(name) ?? 0
    this.entries.delete(name)
  }

  private remember(name: string, size: number) {
    this.forget(name)
    this.entries.set(name, size)
    this.size += size
  }

  // Distinguish hits in the same millisecond when rebuilding LRU on restart.
  private async stamp(file: FileHandle) {
    this.clock.time = Math.max(Date.now(), this.clock.time + 0.01)
    await file.utimes(this.clock.time / 1000, this.clock.time / 1000)
  }

  private async access(name: string, valid?: (bytes: Buffer) => boolean, snapshot = false) {
    await directory(this.root, false)
    const path = join(this.root, name)
    const info = await inspect(path)
    if (!info?.isFile() || info.nlink !== 1) return
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const opened = await file.stat()
      if (!unchanged(info, opened)) return
      const { size } = opened
      let bytes: Buffer | undefined
      if (valid) {
        if (size <= Math.min(maxClip, this.capacity)) {
          bytes = Buffer.alloc(size)
          let offset = 0
          while (offset < size) {
            const { bytesRead } = await file.read(bytes, offset, size - offset, offset)
            if (!bytesRead) return
            offset += bytesRead
          }
          if (!unchanged(opened, await file.stat())) return
        }
        const accepted = bytes && valid(bytes)
        // Validation may outlive the directory entry we opened.
        if (!unchanged(opened, await lstat(path))) return
        if (snapshot) return accepted ? bytes : undefined
        if (!accepted) {
          await unlink(path)
          this.forget(name)
          return
        }
      }
      await this.stamp(file).catch(() => {})
      if (this.indexed !== undefined) this.remember(name, size)
      return bytes
    } finally {
      await file.close()
    }
  }

  // Probe metadata only. Leave validation and LRU promotion to read().
  async has(key: string): Promise<boolean> {
    try {
      await directory(this.root, false)
      const info = await inspect(join(this.root, filename(key)))
      if (!info?.isFile() || info.nlink !== 1) return false
      return info.size > 0 && info.size <= Math.min(maxClip, this.capacity)
    } catch {
      return false
    }
  }

  // Immutable snapshots can race an atomic replacement safely. Never put
  // a latency-sensitive read behind a directory scan, write or LRU update.
  async snapshot(key: string, valid: (bytes: Buffer) => boolean) {
    const bytes = await this.access(filename(key), valid, true).catch(() => undefined)
    if (bytes) this.touch(key)
    return bytes
  }

  read(key: string, valid: (bytes: Buffer) => boolean): Promise<Buffer | undefined> {
    return this.run(() => this.access(filename(key), valid))
  }

  touch(key: string): void {
    const name = filename(key)
    if (this.touching.has(name) || this.touching.size >= 64) return
    this.touching.add(name)
    void this.run(() => this.access(name)).finally(() => this.touching.delete(name))
  }

  private async scan() {
    const clips = []
    for (const name of await readdir(this.root)) {
      if (!clipName.test(name)) continue
      const info = await inspect(join(this.root, name))
      if (info?.isFile() && info.nlink === 1) clips.push({ name, size: info.size, time: info.mtimeMs })
    }
    this.entries.clear()
    this.size = 0
    for (const { name, size, time } of clips.sort((a, b) => a.time - b.time)) {
      this.remember(name, size)
      this.clock.time = Math.max(this.clock.time, time)
    }
  }

  async write(key: string, bytes: Buffer): Promise<void> {
    if (this.limit < 1 || bytes.length > Math.min(maxClip, this.capacity)) return
    await this.run(async () => {
      const dir = await directory(this.root, true)
      if (dir.mtimeMs !== this.indexed) await this.scan()
      const name = filename(key)
      const path = join(this.root, name)
      const existing = await inspect(path)
      if (existing && (!existing.isFile() || existing.nlink !== 1)) return

      this.indexed = undefined
      const temp = join(this.root, '.' + randomUUID() + '.tmp')
      const file = await open(temp, 'wx', 0o600)
      try {
        try {
          await file.writeFile(bytes)
          await this.stamp(file)
        } finally {
          await file.close()
        }
        await rename(temp, path)
      } catch (error) {
        await unlink(temp)
        throw error
      }
      this.remember(name, bytes.length)
      while (this.entries.size > this.limit || this.size > this.capacity) {
        const oldest = this.entries.keys().next().value!
        await unlink(join(this.root, oldest))
        this.forget(oldest)
      }
      // Include our own renames and evictions in the directory timestamp.
      this.indexed = (await lstat(this.root)).mtimeMs
    })
  }
}
