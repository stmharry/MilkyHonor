import { randomUUID } from 'node:crypto'
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  type Stats,
} from 'node:fs'
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SavedMatch } from '../src/broadcast/history.ts'
import { isSavedMatch } from '../src/broadcast/history-valid.ts'

const limit = 200
const maxBytes = 48 * 1024 * 1024 // Room for 200 reports with full timelines.
const noFollow = constants.O_NOFOLLOW | constants.O_NONBLOCK
const defaultHistory = () => resolve(homedir(), '.local/share/milky-honor/matches.json')
class HistoryPermissions extends Error {}

function storageWarning(action: 'loaded' | 'saved', error: unknown) {
  const hint = error instanceof HistoryPermissions ? '. Set the history directory to owner-only mode 0700.' : ''
  console.warn('Match history could not be ' + action + hint)
}

function newest(matches: SavedMatch[]) {
  const seen = new Set<string>()
  const rows: SavedMatch[] = []
  for (const match of matches.sort((a, b) => b.endedAt - a.endedAt)) {
    if (seen.has(match.id)) continue
    seen.add(match.id)
    rows.push(match)
    if (rows.length === limit) break
  }
  return Object.freeze(rows)
}

// Keep validated snapshots immutable through the deferred write and future reads.
function freeze(value: unknown) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
}

function directories(file: string) {
  // Both server/history.ts and the bundled dist-server/server.mjs live one
  // directory below the project root.
  for (const root of [resolve(import.meta.dirname, '..'), resolve(process.env.DIST || 'dist')]) {
    const path = relative(root, file)
    if (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep))
      throw Error('Unsafe history location')
  }
  const dirs = []
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) dirs.push(dir)
  if (!dirs.length) throw Error('Missing history directory')
  return dirs.reverse()
}

function checkDirectory(info: Stats, dir: string, file: string) {
  if (!info.isDirectory()) throw Error('Unsafe history directory')
  if (dir !== dirname(file) || process.platform === 'win32' || (info.mode & 0o777) === 0o700) return
  // Restores and manual setup can leave the default folder world-readable.
  // Only remove permissions on our own folder. Never change a parent, a
  // custom shared directory or a path replaced between inspection and open.
  if (file !== defaultHistory() || info.uid !== process.getuid?.() || (info.mode & 0o700) !== 0o700)
    throw new HistoryPermissions()
  const fd = openSync(dir, constants.O_DIRECTORY | noFollow)
  try {
    const opened = fstatSync(fd)
    if (opened.dev !== info.dev || opened.ino !== info.ino || opened.uid !== info.uid || opened.mode !== info.mode)
      throw new HistoryPermissions()
    fchmodSync(fd, 0o700)
  } finally {
    closeSync(fd)
  }
}

async function syncDirectory(dir: string) {
  if (process.platform === 'win32') return
  const handle = await open(dir, constants.O_DIRECTORY | noFollow)
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function inspect(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

async function prepare(file: string) {
  for (const dir of directories(file)) {
    let info = await inspect(dir)
    if (!info) {
      await mkdir(dir, { mode: 0o700 })
      await syncDirectory(dirname(dir))
      info = await lstat(dir)
    }
    checkDirectory(info, dir, file)
  }
}

function sameFile(info: Stats, expected?: Stats) {
  return (
    expected !== undefined &&
    info.isFile() &&
    info.nlink === 1 &&
    info.dev === expected.dev &&
    info.ino === expected.ino &&
    info.size === expected.size &&
    info.mtimeMs === expected.mtimeMs
  )
}

// Bound even a file growing during startup. Invalid UTF-8 must not silently
// turn into a different player's name.
function read(fd: number, size: number) {
  if (size > maxBytes) return
  const bytes = Buffer.alloc(size)
  for (let offset = 0; offset < size; ) {
    const count = readSync(fd, bytes, offset, size - offset, null)
    if (!count) throw Error('Incomplete history read')
    offset += count
  }
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (data?.version === 1 && Array.isArray(data.matches) && Object.keys(data).length === 2)
      return data.matches as unknown[]
  } catch {
    // Preserve the original before the next successful save.
  }
}

export class MatchHistory {
  private readonly file: string | null
  private rows: readonly SavedMatch[] = Object.freeze([])
  private disk?: Stats
  private damaged = false
  private dirty = false
  private writing?: Promise<void>

  constructor(file: string | null = defaultHistory()) {
    this.file = file === null ? null : resolve(file)
    if (this.file === null) return
    try {
      this.load(this.file)
    } catch (error) {
      // An inaccessible file is not evidence of corruption. Never replace an
      // existing file unless we successfully inspected it.
      storageWarning('loaded', error)
    }
  }

  private load(file: string) {
    for (const dir of directories(file)) {
      const info = lstatSync(dir, { throwIfNoEntry: false })
      if (!info) return
      checkDirectory(info, dir, file)
    }
    const info = lstatSync(file, { throwIfNoEntry: false })
    if (!info) return
    if (!info.isFile() || info.nlink !== 1) throw Error('Unsafe history file')
    const fd = openSync(file, constants.O_RDONLY | noFollow)
    try {
      if (!sameFile(fstatSync(fd), info)) throw Error('History changed')
      if (process.platform !== 'win32' && (info.mode & 0o777) !== 0o600) fchmodSync(fd, 0o600)
      const records = read(fd, info.size)
      const valid = records?.filter(isSavedMatch) ?? []
      this.rows = newest(valid)
      freeze(this.rows)
      this.damaged = records?.length !== valid.length
      this.disk = info
      if (this.damaged) console.warn('Damaged match history will be preserved on save')
    } finally {
      closeSync(fd)
    }
  }

  get matches(): readonly SavedMatch[] {
    return this.rows
  }

  add(match: SavedMatch): void {
    if (!isSavedMatch(match) || this.rows.some((row) => row.id === match.id)) return
    const snapshot = structuredClone(match)
    freeze(snapshot)
    this.rows = newest([snapshot, ...this.rows])
    if (this.file === null) return
    this.dirty = true
    // Attach a handler even when no caller ever awaits flush().
    if (!this.writing) void this.flush().catch(() => {})
  }

  flush(): Promise<void> {
    if (this.writing) return this.writing
    if (!this.dirty || this.file === null) return Promise.resolve()
    this.writing = this.drain(this.file)
    return this.writing
  }

  private async drain(file: string) {
    // Coalesce synchronous bursts and retain at most one pending snapshot
    // while a previous version is being committed.
    await Promise.resolve()
    try {
      while (this.dirty) {
        this.dirty = false
        try {
          await this.save(file, this.rows)
        } catch (error) {
          // A newer snapshot includes the failed one. Try it once before
          // reporting failure and waiting for another add or explicit retry.
          if (this.dirty) continue
          this.dirty = true
          storageWarning('saved', error)
          throw Error('Match history could not be saved')
        }
      }
    } finally {
      this.writing = undefined
    }
  }

  private async save(file: string, matches: readonly SavedMatch[]) {
    const bytes = JSON.stringify({ version: 1, matches })
    if (Buffer.byteLength(bytes) > maxBytes) throw Error('History too large')
    await prepare(file)
    const dir = dirname(file)
    const temp = join(dir, '.' + randomUUID() + '.tmp')
    const handle = await open(temp, 'wx', 0o600)
    try {
      let next: Stats
      try {
        await handle.writeFile(bytes)
        await handle.sync()
        next = await handle.stat()
      } finally {
        await handle.close()
      }
      const current = await inspect(file)
      if (current) {
        if (!sameFile(current, this.disk)) throw Error('History changed')
        if (this.damaged) {
          await rename(file, file + '.corrupt-' + randomUUID())
          await syncDirectory(dir)
        }
      }
      await rename(temp, file)
      this.disk = next
      this.damaged = false
      await syncDirectory(dir)
    } catch (error) {
      await unlink(temp).catch(() => {})
      throw error
    }
  }
}
