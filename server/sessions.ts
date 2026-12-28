import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  type Stats,
} from 'node:fs'
import { open, rename, unlink } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { validUser, type AccountUser } from '../src/account-types.ts'

const lifetime = 30 * 24 * 60 * 60_000
const maxSessions = 4096
const maxBytes = 8 * 1024 * 1024
const noFollow = constants.O_NOFOLLOW | constants.O_NONBLOCK
const pending = new Map<string, Promise<void>>()

interface Session {
  expires: number
  user: AccountUser
}

function identity({ id, name, picture }: AccountUser): AccountUser {
  if (!validUser({ id, name, picture })) throw Error('Invalid session identity')
  return { id, name, picture }
}

function privateEntry(info: Stats, mode: number) {
  return process.platform === 'win32' || (info.uid === process.getuid?.() && (info.mode & 0o777) === mode)
}

function prepare(dir: string, create: boolean) {
  const parents = []
  for (let path = dir; path !== dirname(path); path = dirname(path)) parents.push(path)
  for (const path of parents.reverse()) {
    let info = lstatSync(path, { throwIfNoEntry: false })
    if (!info && create) {
      mkdirSync(path, { mode: 0o700 })
      info = lstatSync(path)
    }
    if (!info?.isDirectory() || ((path === dir || path === dirname(dir)) && !privateEntry(info, 0o700)))
      throw Error('Unsafe session directory')
  }
}

function inspect(file: string) {
  const info = lstatSync(file, { throwIfNoEntry: false })
  if (!info) return
  if (!info.isFile() || info.nlink !== 1 || !privateEntry(info, 0o600) || info.size > maxBytes)
    throw Error('Unsafe session file')
  return info
}

function read(file: string, info: Stats) {
  const fd = openSync(file, constants.O_RDONLY | noFollow)
  try {
    const opened = fstatSync(fd)
    if (info.dev !== opened.dev || info.ino !== opened.ino) throw Error('Session file changed')
    const bytes = Buffer.alloc(info.size)
    for (let offset = 0; offset < bytes.length;) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, null)
      if (!count) throw Error('Incomplete session file')
      offset += count
    }
    return bytes
  } finally {
    closeSync(fd)
  }
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

// The host caches the authenticated snapshot. A replacement or permission
// change invalidates it, including when another instance handles logout.
export class Sessions {
  private readonly dir: string
  private readonly file: string
  private records = new Map<string, Session>()
  private disk?: Stats

  constructor(
    dir: string,
    private readonly secret: string,
    private readonly now: () => number = Date.now,
  ) {
    if (!secret.trim()) throw Error('Missing session secret')
    this.dir = resolve(dir, 'sessions')
    this.file = join(this.dir, 'sessions.bin')
    try {
      this.refresh(true)
    } catch {
      // An unavailable account volume must not prevent guest play.
    }
  }

  private refresh(create = false) {
    prepare(this.dir, create)
    const info = inspect(this.file)
    const prev = this.disk
    if (
      info &&
      prev &&
      info.ino === prev.ino &&
      info.dev === prev.dev &&
      info.ctimeMs === prev.ctimeMs &&
      info.size === prev.size &&
      info.mtimeMs === prev.mtimeMs
    )
      return
    this.records.clear()
    this.disk = undefined
    if (!info) return
    const bytes = read(this.file, info)
    this.disk = info
    if (bytes.length < 32) return
    const body = bytes.subarray(32)
    if (!timingSafeEqual(bytes.subarray(0, 32), this.mac('store', body))) return
    const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
    if (!Array.isArray(rows) || rows.length > maxSessions) return
    const records = new Map<string, Session>()
    const now = this.now()
    for (const { key, expires, user } of rows) {
      if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key) || !Number.isSafeInteger(expires)) continue
      if (expires > now && expires <= now + lifetime) records.set(key, { expires, user: identity(user) })
    }
    this.records = records
  }

  private mac(domain: 'token' | 'store', value: string | Buffer) {
    return createHmac('sha256', this.secret)
      .update('session-v1:' + domain + ':')
      .update(value)
      .digest()
  }

  private verify(token: string | undefined) {
    if (!token || token.length !== 87 || !/^[\w-]{43}\.[\w-]{43}$/.test(token)) return
    const expected = this.mac('token', token.slice(0, 43)).toString('base64url')
    if (timingSafeEqual(Buffer.from(token.slice(44)), Buffer.from(expected))) return digest(token)
  }

  lookup(token: string | undefined): AccountUser | undefined {
    const key = this.verify(token)
    if (!key) return
    try {
      this.refresh()
    } catch {
      return
    }
    const session = this.records.get(key)
    const now = this.now()
    if (session && session.expires > now && session.expires <= now + lifetime) return { ...session.user }
  }

  async issue(user: AccountUser): Promise<string> {
    const safe = identity(user)
    const nonce = randomBytes(32).toString('base64url')
    const token = nonce + '.' + this.mac('token', nonce).toString('base64url')
    await this.update(digest(token), safe)
    return token
  }

  async revoke(token: string): Promise<void> {
    const key = this.verify(token)
    if (key) await this.update(key)
  }

  private update(key: string, user?: AccountUser) {
    const job = (pending.get(this.file) ?? Promise.resolve()).then(async () => {
      this.refresh(true)
      if (!user) {
        const session = this.records.get(key)
        if (!session) return
        // Deny immediately even if writing fails. Keep the entry for a retry.
        session.expires = 0
      }
      const now = this.now()
      const next = new Map(this.records)
      for (const [id, session] of next) if (session.expires <= now) next.delete(id)
      if (user) {
        if (next.size >= maxSessions) next.delete(next.keys().next().value!)
        next.set(key, { user, expires: now + lifetime })
      }
      await this.save(next)
    })
    const done = job
      .catch(() => {})
      .then(() => {
        if (pending.get(this.file) === done) pending.delete(this.file)
      })
    pending.set(this.file, done)
    return job
  }

  private async save(next: Map<string, Session>) {
    const body = Buffer.from(JSON.stringify(Array.from(next, ([key, session]) => ({ key, ...session }))))
    if (body.length + 32 > maxBytes) throw Error('Session store full')
    const temp = join(this.dir, '.sessions.tmp')
    await unlink(temp).catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
    const file = await open(temp, 'wx', 0o600)
    try {
      try {
        await file.writeFile(Buffer.concat([this.mac('store', body), body]))
        await file.sync()
      } finally {
        await file.close()
      }
      await rename(temp, this.file)
      this.disk = inspect(this.file)
      this.records = next
    } catch (error) {
      await unlink(temp).catch(() => {})
      throw error
    }
    if (process.platform !== 'win32') {
      const dir = await open(this.dir, constants.O_DIRECTORY | noFollow)
      try {
        await dir.sync()
      } finally {
        await dir.close()
      }
    }
  }
}
