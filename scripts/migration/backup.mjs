import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, unlinkSync, writeSync,
} from 'node:fs'
import { dirname, resolve } from 'node:path'

export class MigrationError extends Error {}
export function check(ok, message = 'Invalid snapshot') {
  if (!ok) throw new MigrationError(message)
}
export const hash = data => createHash('sha256').update(data).digest('hex')

// This function also runs over SSH on the Node host. No project imports, env,
// recursive volume copy, temp files, shell expansion or writes on that host.
async function capture(root, tts, emit) {
  const { createHash } = await import('node:crypto')
  const { constants, lstatSync, openSync, closeSync, fstatSync, readSync, readdirSync } = await import('node:fs')
  const { join } = await import('node:path')
  const sha = value => createHash('sha256').update(value).digest('hex')
  const ensure = ok => { if (!ok) throw Error('Unsafe or changing source') }
  const uid = lstatSync(root).uid
  const inventory = []
  const manifest = []
  let total = 0
  const same = (a, b) => a.ino === b.ino && a.dev === b.dev && a.size === b.size && a.ctimeNs === b.ctimeNs
  function inspect(path, dir, optional = false) {
    const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false })
    if (!stat && optional) {
      inventory.push([path, stat])
      return
    }
    ensure(stat && stat.uid === BigInt(uid) && (stat.mode & 0o7777n) === (dir ? 0o700n : 0o600n))
    ensure(dir ? stat.isDirectory() : stat.isFile() && stat.nlink === 1n)
    inventory.push([path, stat])
    return stat
  }
  async function file(name, max, optional = false) {
    const path = join(root, name)
    const info = inspect(path, false, optional)
    if (!info) return
    const size = Number(info.size)
    total += size
    ensure(size > 0 && size <= max && total <= 256 * 1024 ** 2 && manifest.length < 100_000)
    const bytes = Buffer.alloc(size)
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      ensure(same(info, fstatSync(fd, { bigint: true })))
      for (let offset = 0; offset < size;) {
        const n = readSync(fd, bytes, offset, size - offset, null)
        ensure(n)
        offset += n
      }
      ensure(same(info, fstatSync(fd, { bigint: true })))
    } finally {
      closeSync(fd)
    }
    const header = [name, size, sha(bytes)]
    manifest.push(header)
    await emit(Buffer.from(JSON.stringify(header) + '\n'))
    await emit(bytes)
  }
  inspect(root, true)
  for (const sub of ['accounts', 'accounts/friends', 'accounts/gifts', 'accounts/sessions', ...(tts ? ['tts'] : [])]) {
    const dir = join(root, sub)
    if (!inspect(dir, true, sub !== 'accounts')) continue
    for (const name of readdirSync(dir).sort()) {
      if (sub === 'accounts' && ['friends', 'gifts', 'sessions'].includes(name)) continue
      if (sub === 'tts') {
        ensure(/^[a-f0-9]{64}\.(mp3|opus)$/.test(name))
        await file(sub + '/' + name, 512 * 1024)
      } else if (sub === 'accounts/sessions') {
        ensure(name === 'sessions.bin')
        await file(sub + '/' + name, 8 * 1024 ** 2)
      } else {
        // Includes unfinished .social-* journals and temp files. Never replay
        // recovery on a live volume or infer consent from a partial pair.
        ensure(/^[a-f0-9]{24}\.json$/.test(name))
        await file(sub + '/' + name, sub === 'accounts' ? 65536 : sub.endsWith('friends') ? 4096 : 1024 ** 2)
      }
    }
  }
  if (inspect(join(root, '.local'), true, true) && inspect(join(root, '.local/share'), true, true) &&
      inspect(join(root, '.local/share/milky-honor'), true, true))
    await file('.local/share/milky-honor/matches.json', 48 * 1024 ** 2, true)
  for (const [path, info] of inventory) {
    const now = lstatSync(path, { bigint: true, throwIfNoEntry: false })
    ensure(info ? now && same(info, now) : !now)
  }
  const summary = { version: 1, createdAt: Date.now(), tts, files: manifest.length, bytes: total }
  const sha256 = sha(JSON.stringify([summary, manifest]))
  await emit(Buffer.from(JSON.stringify({ ...summary, sha256 }) + '\n'))
}

// This exact program can also be exercised against a synthetic directory
// with Node alone. The SSH invocation always supplies the literal /data.
export function readerProgram(tts) {
  const code = `await (${capture.toString()})(process.argv[1], ${!!tts}, bytes => new Promise(resolve => process.stdout.write(bytes, resolve)))`
  return `import("data:text/javascript;base64,${Buffer.from(code).toString('base64')}")`
}

function privatePath(path, directory = false) {
  check(path && !path.split('/').includes('..') && process.getuid && constants.O_NOFOLLOW, 'Unsafe path')
  path = resolve(path)
  let dir = directory ? path : dirname(path)
  for (;;) {
    const stat = lstatSync(dir)
    check(stat.isDirectory() && (!(stat.mode & 0o022) || (stat.mode & 0o1000)), 'Unsafe parent')
    if (dir === (directory ? path : dirname(path)))
      check(stat.uid === process.getuid() && (stat.mode & 0o7777) === 0o700, 'Use an owner-only directory (0700)')
    if (dir === dirname(dir)) break
    dir = dirname(dir)
  }
  return path
}

function readExact(fd, info) {
  check(info.isFile() && info.nlink === 1 && info.uid === process.getuid() &&
    (info.mode & 0o7777) === 0o600 && info.size <= 280 * 1024 ** 2, 'Unsafe backup')
  const bytes = readFileSync(fd)
  const end = fstatSync(fd)
  check(end.size === bytes.length && info.ctimeMs === end.ctimeMs && info.size === end.size, 'Backup changed')
  return bytes
}

// Binary frames avoid filesystem extraction altogether. Verify the
// path, size, order, digest and capture metadata, including an absent file.
export function readBackup(file) {
  const path = privatePath(file)
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  let bytes
  try {
    bytes = readExact(fd, fstatSync(fd))
  } finally {
    closeSync(fd)
  }
  let pos = 0, total = 0
  const manifest = []
  const files = new Map()
  while (pos < bytes.length) {
    const end = bytes.indexOf(10, pos)
    check(end > pos && end - pos < 512)
    const header = JSON.parse(bytes.toString('utf8', pos, end))
    pos = end + 1
    if (!Array.isArray(header)) {
      const { version, createdAt, tts, sha256 } = header
      const summary = { version, createdAt, tts, files: files.size, bytes: total }
      check(pos === bytes.length && version === 1 && typeof tts === 'boolean' &&
        Number.isSafeInteger(createdAt) && createdAt > 0 && createdAt <= Date.now() + 60_000 &&
        JSON.stringify(header) === JSON.stringify({ ...summary, sha256 }) &&
        hash(JSON.stringify([summary, manifest])) === sha256, 'Backup checksum failed')
      return { summary: header, files }
    }
    const [name, size, digest] = header
    check(header.length === 3 && typeof name === 'string' && !files.has(name) && files.size < 100_000 &&
      Number.isSafeInteger(size) && size > 0 && size <= 48 * 1024 ** 2 && pos + size <= bytes.length)
    const data = bytes.subarray(pos, pos + size)
    check(hash(data) === digest, 'File checksum failed')
    manifest.push(header)
    files.set(name, data)
    pos += size
    total += size
  }
  throw new MigrationError('Incomplete backup')
}

export async function exportBackup({ source, flyApp, allowFlyRead, tts = false, backup }) {
  check(source ? !flyApp && !allowFlyRead : allowFlyRead && flyApp === 'honor-of-naiwa', 'Choose one authorized source')
  if (source) source = privatePath(source, true)
  const path = privatePath(backup)
  check(!path.startsWith(resolve(import.meta.dirname, '../..') + '/') &&
    !(source && path.startsWith(source + '/')), 'Keep backups outside the project and source')
  const fd = openSync(path, 'wx', 0o600)
  try {
    if (source) {
      await capture(source, tts, bytes => {
        for (let n = 0; n < bytes.length;) n += writeSync(fd, bytes, n, bytes.length - n)
      }).catch(() => { throw new MigrationError('Unsafe or changing source') })
    } else {
      // Only static code and a boolean cross argv. Keep stdout off the terminal.
      const command = `node --input-type=module -e '${readerProgram(tts)}' /data`
      const { status } = spawnSync('flyctl', ['ssh', 'console', '--app', flyApp, '--command', command], {
        stdio: ['ignore', fd, 'ignore'], timeout: 300_000,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, FLY_API_TOKEN: process.env.FLY_API_TOKEN },
      })
      check(status === 0, 'Read-only Fly export failed')
    }
    fsyncSync(fd)
    const snapshot = readBackup(path)
    check(snapshot.files.size && snapshot.summary.tts === tts, 'Empty or incomplete backup')
    const folder = openSync(dirname(path), constants.O_DIRECTORY | constants.O_NOFOLLOW)
    try {
      fsyncSync(folder)
    } finally {
      closeSync(folder)
    }
    return snapshot.summary
  } catch (error) {
    unlinkSync(path)
    throw error
  } finally {
    closeSync(fd)
  }
}
