import { createHash, randomUUID } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { lstat, mkdir, open, readdir, rename, unlink } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { MAX_BYTES } from '../src/meta/profile.ts'

const noFollow = constants.O_NOFOLLOW | constants.O_NONBLOCK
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
export async function directory(path: string, root = path): Promise<void> {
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

function parseJson(bytes: Buffer): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    // A JSON parser error can include part of the private record.
    throw Error('Invalid account file')
  }
}

export async function loadPrivate(file: string, maxBytes: number) {
  await directory(dirname(file))
  const info = await inspect(file)
  if (!info) return
  if (!info.isFile() || info.nlink !== 1 || !privateMode(info, 0o600) || info.size > maxBytes)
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
    return { data: parseJson(bytes), info, hash: digest(bytes) }
  } finally {
    await handle.close()
  }
}

export async function replace(
  file: string,
  before: Stats | undefined,
  record: unknown,
  maxBytes = MAX_BYTES,
) {
  const bytes = JSON.stringify(record)
  if (Buffer.byteLength(bytes) > maxBytes) throw Error('Account snapshot too large')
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
}

export async function syncDirectory(dir: string) {
  if (process.platform === 'win32') return
  const folder = await open(dir, constants.O_DIRECTORY | noFollow)
  try {
    await folder.sync()
  } finally {
    await folder.close()
  }
}

const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')
export const mailBytes = 1024 * 1024
export const friendBytes = 4096
export type Change = { file: string; info?: Stats; value: unknown }
type Intent = { path: string; before: string | null; after: string }
const markerBytes = 2048
const marker = /^\.social-([0-9a-f-]{36})\.json$/
const isDigest = (s: unknown) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)

function limit(path: string) {
  if (!/^(?:(?:friends|gifts)\/)?[0-9a-f]{24}\.json$/.test(path)) throw Error('Invalid transaction file')
  return path.startsWith('friends/') ? friendBytes : path.startsWith('gifts/') ? mailBytes : MAX_BYTES
}

// One authoritative process per data directory. Reserve all data and fsync
// every stage *before* publishing a small redo marker. Readers take the same
// sorted file locks as writers. No client can observe half a committed pair.
export class AccountFiles {
  private boot?: Promise<void>
  private failed = new Set<string>()
  constructor(private dir: string) {}

  private async recover() {
    await directory(this.dir)
    for (const name of await readdir(this.dir)) {
      if (!marker.test(name)) continue
      const file = join(this.dir, name)
      const raw = await loadPrivate(file, markerBytes)
      if (!raw || !Array.isArray(raw.data)) throw Error('Invalid account transaction')
      await this.finish(file, raw.data)
    }
  }

  async ready(ids: string[] = []) {
    this.boot ??= this.recover().catch((err) => {
      this.boot = undefined
      throw err
    })
    await this.boot
    if (ids.some((id) => this.failed.has(id))) throw Error('Account recovery needed')
  }

  private async finish(journal: string, changes: Intent[]) {
    if (
      changes.length < 2 ||
      changes.length > 4 ||
      new Set(changes.map((entry) => entry?.path)).size !== changes.length
    )
      throw Error('Invalid transaction files')
    const moves: { file: string; tmp: string; before?: Stats; after: Stats }[] = []
    const dirs = new Set<string>()
    for (const [i, intent] of changes.entries()) {
      if (
        !intent ||
        typeof intent.path !== 'string' ||
        !isDigest(intent.after) ||
        (intent.before !== null && !isDigest(intent.before))
      )
        throw Error('Invalid account transaction')
      const size = limit(intent.path)
      const file = join(this.dir, intent.path)
      dirs.add(dirname(file))
      const tmp = journal + '.' + i + '.tmp'
      const current = await loadPrivate(file, size)
      const staged = await loadPrivate(tmp, size)
      if (!staged && current?.hash === intent.after) continue // Already installed before restart.
      if (staged?.hash !== intent.after || (current?.hash ?? null) !== intent.before)
        throw Error('Account changed during recovery')
      moves.push({ file, tmp, before: current?.info, after: staged.info })
    }
    for (const { file, tmp, before, after } of moves) {
      if (!unchanged(before, await inspect(file)) || !unchanged(after, await inspect(tmp)))
        throw Error('Account file changed')
      await rename(tmp, file)
    }
    for (const dir of dirs) await syncDirectory(dir)
    await syncDirectory(this.dir)
    await unlink(journal)
    await syncDirectory(this.dir)
  }

  async commit(changes: Change[]) {
    if (!changes.length) return
    if (changes.length > 4 || new Set(changes.map((c) => c.file)).size !== changes.length)
      throw Error('Invalid account transaction')
    await directory(this.dir)
    if (changes.length === 1) {
      const [{ file, info, value }] = changes
      await replace(file, info, value, limit(relative(this.dir, file).replaceAll('\\', '/')))
      await syncDirectory(dirname(file))
      if (dirname(file) !== this.dir) await syncDirectory(this.dir)
      return
    }
    const journal = join(this.dir, '.social-' + randomUUID() + '.json')
    const records: Intent[] = []
    const temps: string[] = []
    try {
      for (const [i, change] of changes.entries()) {
        const path = relative(this.dir, change.file).replaceAll('\\', '/')
        const size = limit(path)
        const current = await loadPrivate(change.file, size)
        if (!unchanged(change.info, current?.info)) throw Error('Account file changed')
        const tmp = journal + '.' + i + '.tmp'
        await replace(tmp, undefined, change.value, size)
        temps.push(tmp)
        records.push({ path, before: current?.hash ?? null, after: digest(JSON.stringify(change.value)) })
      }
      await syncDirectory(this.dir)
      await replace(journal, undefined, records, markerBytes)
    } catch (err) {
      for (const file of temps) await unlink(file).catch(() => {})
      throw err
    }
    try {
      await syncDirectory(this.dir)
      await this.finish(journal, records)
    } catch (err) {
      // A durable marker must never be undone or overwritten. Fence just its
      // accounts until the host restarts and replays the staged files.
      for (const { path } of records) this.failed.add(path.slice(-29, -5))
      throw err
    }
  }
}
