import { randomUUID } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { decode, MAX_BYTES, type Save } from '../src/meta/profile.ts'

export interface AccountSnapshot {
  profile: Save | null
  revision: number
  updatedAt: number
}

// One authoritative host. Share the queue across Accounts instances, but
// never make a different player wait for another account's disk sync.
const pending = new Map<string, Promise<void>>()
function serialized<T>(file: string, job: () => Promise<T>) {
  const result = (pending.get(file) ?? Promise.resolve()).then(job)
  const clear = () => {
    if (pending.get(file) === done) pending.delete(file)
  }
  const done = result.then(clear, clear)
  pending.set(file, done)
  return result
}

const noFollow = constants.O_NOFOLLOW | constants.O_NONBLOCK
const uint = (n: number) => Number.isSafeInteger(n) && n >= 0
const privateMode = (info: Stats, mode: number) =>
  process.platform === 'win32' || (info.uid === process.getuid?.() && (info.mode & 0o7777) === mode)

async function inspect(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

// Check each ancestor before creating children. Never chmod a configured
// shared directory or follow a link into somebody else's storage.
async function directory(path: string, root = path): Promise<void> {
  const parent = dirname(path)
  if (parent !== path) await directory(parent, root)
  let info = await inspect(path)
  if (!info) {
    try {
      await mkdir(path, { mode: 0o700 })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    info = await lstat(path)
  }
  if (!info.isDirectory() || (path === root && !privateMode(info, 0o700)))
    throw Error('Unsafe account directory')
}

function unchanged(before: Stats | undefined, after: Stats | undefined) {
  if (!before || !after) return before === after
  return (
    after.isFile() &&
    after.nlink === 1 &&
    privateMode(after, 0o600) &&
    before.dev === after.dev &&
    before.ino === after.ino &&
    before.size === after.size &&
    before.ctimeMs === after.ctimeMs &&
    before.mtimeMs === after.mtimeMs
  )
}

function validated(profile: Save): Save {
  const save = decode(JSON.stringify(profile))
  if (!save) throw Error('Invalid account profile')
  return save
}

function parse(bytes: Buffer): AccountSnapshot {
  let data: AccountSnapshot | null
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    // A JSON parser error can include part of the private record.
    throw Error('Invalid account file')
  }
  if (
    !data?.profile ||
    Object.keys(data).length !== 3 ||
    !uint(data.revision) ||
    data.revision === 0 ||
    !uint(data.updatedAt)
  )
    throw Error('Invalid account snapshot')
  return { profile: validated(data.profile), revision: data.revision, updatedAt: data.updatedAt }
}

async function load(file: string): Promise<{ snapshot: AccountSnapshot; info?: Stats }> {
  await directory(dirname(file))
  const info = await inspect(file)
  if (!info) return { snapshot: { profile: null, revision: 0, updatedAt: 0 } }
  if (!info.isFile() || info.nlink !== 1 || !privateMode(info, 0o600) || info.size > MAX_BYTES)
    throw Error('Unsafe account file')
  const handle = await open(file, constants.O_RDONLY | noFollow)
  try {
    if (!unchanged(info, await handle.stat())) throw Error('Account file changed')
    const bytes = Buffer.alloc(info.size)
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, null)
      if (!bytesRead) throw Error('Incomplete account file')
      offset += bytesRead
    }
    if (!unchanged(info, await handle.stat())) throw Error('Account file changed')
    return { snapshot: parse(bytes), info }
  } finally {
    await handle.close()
  }
}

async function commit(file: string, before: Stats | undefined, snapshot: AccountSnapshot) {
  const bytes = JSON.stringify(snapshot)
  if (Buffer.byteLength(bytes) > MAX_BYTES) throw Error('Account snapshot too large')
  const dir = dirname(file)
  await directory(dir)
  const temp = join(dir, '.' + randomUUID() + '.tmp')
  const handle = await open(temp, 'wx', 0o600)
  try {
    try {
      if (!privateMode(await handle.stat(), 0o600)) throw Error('Unsafe account permissions')
      await handle.writeFile(bytes)
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (!unchanged(before, await inspect(file))) throw Error('Account file changed')
    await rename(temp, file)
  } catch (error) {
    await unlink(temp).catch(() => {})
    throw error
  }
  if (process.platform === 'win32') return
  const folder = await open(dir, constants.O_DIRECTORY | noFollow)
  try {
    await folder.sync()
  } finally {
    await folder.close()
  }
}

export class Accounts {
  private readonly dir: string
  constructor(
    dir: string,
    private readonly now: () => number = Date.now,
  ) {
    this.dir = resolve(dir)
  }

  private file(id: string) {
    if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id)) throw Error('Invalid account ID')
    return join(this.dir, id + '.json')
  }

  async read(id: string): Promise<AccountSnapshot> {
    const file = this.file(id)
    return serialized(file, async () => (await load(file)).snapshot)
  }

  async write(
    id: string,
    profile: Save,
    baseRevision: number,
  ): Promise<AccountSnapshot & { conflict?: boolean }> {
    const file = this.file(id)
    if (!uint(baseRevision)) throw Error('Invalid base revision')
    const save = validated(profile) // Detach caller-owned arrays before queueing.
    return serialized(file, async () => {
      const { snapshot, info } = await load(file)
      if (snapshot.revision !== baseRevision) return { ...snapshot, conflict: true }
      const revision = baseRevision + 1
      const updatedAt = this.now()
      if (!uint(revision) || !uint(updatedAt)) throw Error('Invalid account metadata')
      const next = { profile: save, revision, updatedAt }
      await commit(file, info, next)
      return next
    })
  }
}
