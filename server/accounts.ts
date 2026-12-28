import { createHash, randomUUID } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { lstat, mkdir, open, readdir, rename, unlink } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { handleKey, parseHandle, type HandleAvailability, type HandleClaim } from '../src/handle.ts'
import { entitled, isChange } from '../src/meta/entitlements.ts'
import { decode, defaults, MAX_BYTES, prices, Profile, type Save } from '../src/meta/profile.ts'
import type { Claim, Ladder, Outcome, Ranked, RankedChange } from '../src/progression.ts'
import { copyLook, lookItems, sameLook, validLook } from '../src/sim/looks.ts'
import { HERO_IDS, SLOTS, type HeroId, type Look } from '../src/sim/types.ts'
import { initialRanked, ladder, settleRanked, validRanked } from './season.ts'

export interface AccountSnapshot {
  profile: Save | null
  revision: number
  updatedAt: number
  handle?: string
  ranked?: Ranked
  welcomeGranted?: boolean
  lastRanked?: RankedChange
}

interface AccountRecord extends AccountSnapshot {
  profile: Save
  ranked: Ranked
  welcomeGranted: true
  claims: string[]
  received: number[]
  results: string[]
  player?: { name: string; avatar: HeroId }
}

const hour = 3_600_000
const hourlyLimit = 12
// Cover the full seven-day claim window plus skew, even at the hourly cap.
// Fixed-size digests keep the ledger within the existing 64 KiB file limit.
const claimLimit = 2048
const resultLimit = 128
const digest = (id: string) => createHash('sha256').update(id).digest('base64url').slice(0, 20)
const matchId = (id: string) => typeof id === 'string' && /^[a-zA-Z0-9_-]{16,64}$/.test(id)
const exact = (data: object, keys: string[]) =>
  Object.keys(data).length === keys.length && keys.every((key) => Object.hasOwn(data, key))

export function validClaim(value: unknown, now: number): value is Claim {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const c = value as Claim
  return (
    exact(c, ['id', 'at', 'seconds', 'mode', 'hero', 'won']) &&
    matchId(c.id) &&
    uint(c.at) &&
    c.at >= now - 7 * 24 * hour &&
    c.at <= now + 300_000 &&
    Number.isInteger(c.seconds) &&
    c.seconds >= 15 &&
    c.seconds <= 5400 &&
    (c.mode === 'duel' || c.mode === 'classic' || c.mode === 'aram') &&
    HERO_IDS.includes(c.hero) &&
    typeof c.won === 'boolean'
  )
}

function fresh(): AccountRecord {
  // Never use an ambient browser cache to seed a server account.
  const profile = new Profile({ getItem: () => null, setItem: () => {} }).save
  return {
    profile: { ...profile, coins: profile.coins + 300 },
    revision: 0,
    updatedAt: 0,
    ranked: initialRanked(),
    welcomeGranted: true,
    claims: [],
    received: [],
    results: [],
  }
}

// Always project explicitly, including replays, conflicts and refusals.
function snapshot(record: AccountRecord): AccountSnapshot {
  const { revision, updatedAt, profile, handle, ranked, welcomeGranted, lastRanked } = record
  if (!revision) return { profile: null, revision, updatedAt }
  return {
    profile,
    revision,
    updatedAt,
    ranked,
    welcomeGranted,
    ...(handle && { handle }),
    ...(lastRanked && { lastRanked }),
  }
}

function credit(profile: Save, won: boolean) {
  const before = profile.coins
  profile.coins = Math.min(1_000_000_000, before + (won ? 100 : 50))
  return profile.coins - before
}

// One authoritative host. Only name changes need the directory queue.
// All account reads and writes still use their own file queue.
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

function validLedger(ids: string[], limit: number) {
  return (
    Array.isArray(ids) &&
    ids.length <= limit &&
    ids.every((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{20}$/.test(id))
  )
}

function parse(bytes: Buffer): AccountRecord {
  let data: AccountRecord
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    // A JSON parser error can include part of the private record.
    throw Error('Invalid account file')
  }
  if (!data?.profile || !uint(data.revision) || !data.revision || !uint(data.updatedAt))
    throw Error('Invalid account snapshot')
  data.profile = validated(data.profile)
  const fields = ['profile', 'revision', 'updatedAt']
  // v2.7 cloud balances and unlocks are already authoritative. No second welcome.
  if (exact(data, fields)) return { ...fresh(), ...data }
  const { handle, player, lastRanked, received, ranked } = data
  if (
    !exact(data, [
      ...fields,
      'ranked',
      'welcomeGranted',
      'claims',
      'received',
      'results',
      ...(handle ? ['handle'] : []),
      ...(player ? ['player'] : []),
      ...(lastRanked ? ['lastRanked'] : []),
    ]) ||
    (handle !== undefined && (!handle || parseHandle(handle) !== handle)) ||
    data.welcomeGranted !== true ||
    !validRanked(ranked) ||
    !validLedger(data.claims, claimLimit) ||
    !validLedger(data.results, resultLimit) ||
    !Array.isArray(received) ||
    received.length > hourlyLimit ||
    !received.every(uint) ||
    !!lastRanked !== !!player ||
    (lastRanked &&
      (!isChange(lastRanked) || !exact(lastRanked, ['id', 'delta', 'protected', 'afk', 'bonus']))) ||
    (player &&
      (!exact(player, ['name', 'avatar']) ||
        typeof player.name !== 'string' ||
        [...player.name].length > 24 ||
        !HERO_IDS.includes(player.avatar)))
  )
    throw Error('Invalid account snapshot')
  return data
}

async function load(file: string): Promise<{ record: AccountRecord; info?: Stats }> {
  await directory(dirname(file))
  const info = await inspect(file)
  if (!info) return { record: fresh() }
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
    return { record: parse(bytes), info }
  } finally {
    await handle.close()
  }
}

async function replace(file: string, before: Stats | undefined, record: AccountRecord) {
  const bytes = JSON.stringify(record)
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
}

async function syncDirectory(dir: string) {
  if (process.platform === 'win32') return
  const folder = await open(dir, constants.O_DIRECTORY | noFollow)
  try {
    await folder.sync()
  } finally {
    await folder.close()
  }
}

type HandleListener = (id: string, handle: string) => void

class DirectoryState {
  ready?: Promise<void>
  handles = new Map<string, string>()
  owners = new Map<string, string>()
  listeners = new Set<HandleListener>()
  handleVersion = 0
  boardVersion = 0
  pendingRename?: { id: string; handle: string }

  async finishRename(dir: string) {
    if (!this.pendingRename) return
    const { id, handle } = this.pendingRename
    // A failed directory sync leaves the new file visible. Keep both names
    // reserved until a retry confirms durability, then notify observers once.
    const key = handleKey(handle)
    this.owners.set(key, id)
    await syncDirectory(dir)
    this.pendingRename = undefined
    const previous = this.handles.get(id)
    const oldKey = previous && handleKey(previous)
    if (oldKey && oldKey !== key) this.owners.delete(oldKey)
    this.handles.set(id, handle)
    this.handleVersion++
    this.boardVersion++
    for (const listener of [...this.listeners]) {
      try {
        void Promise.resolve(listener(id, handle)).catch(() => {})
      } catch {
        // An observer cannot undo a durable claim or skip the next observer.
      }
    }
  }
}

const directories = new Map<string, DirectoryState>()

export class Accounts {
  private readonly dir: string
  private readonly state: DirectoryState
  private board?: { version: number; until: number; entries: ReturnType<Accounts['readStandings']> }
  constructor(
    dir: string,
    private readonly now: () => number = Date.now,
  ) {
    this.dir = resolve(dir)
    this.state = directories.get(this.dir) ?? new DirectoryState()
    directories.set(this.dir, this.state)
  }

  private file(id: string) {
    if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id)) throw Error('Invalid account ID')
    return join(this.dir, id + '.json')
  }

  private async accountIds() {
    await directory(this.dir)
    return (await readdir(this.dir))
      .filter((name) => /^[0-9a-f]{24}\.json$/.test(name))
      .sort()
      .map((name) => name.slice(0, -5))
  }

  private async hydrate() {
    const handles = new Map<string, string>()
    const owners = new Map<string, string>()
    // Never offer a name from an incomplete scan. Only publish a complete index.
    for (const id of await this.accountIds()) {
      const file = this.file(id)
      const { record } = await serialized(file, () => load(file))
      if (!record.handle) continue
      const key = handleKey(record.handle)
      if (owners.has(key)) throw Error('Duplicate account handle')
      handles.set(id, record.handle)
      owners.set(key, id)
    }
    this.state.handles = handles
    this.state.owners = owners
  }

  ready(): Promise<void> {
    this.state.ready ??= this.hydrate().catch((error) => {
      this.state.ready = undefined
      throw error
    })
    return this.state.ready
  }

  handleFor(id: string): string | undefined {
    return this.state.handles.get(id)
  }

  get handleVersion(): number {
    return this.state.handleVersion
  }

  subscribeHandles(fn: HandleListener): () => void {
    this.state.listeners.add(fn)
    return () => this.state.listeners.delete(fn)
  }

  async checkHandle(id: string, value: unknown): Promise<HandleAvailability> {
    this.file(id)
    const handle = parseHandle(value)
    if (!handle) return { valid: false, available: false, reason: 'invalid' }
    await this.ready()
    const owner = this.state.owners.get(handleKey(handle))
    return owner && owner !== id
      ? { valid: true, available: false, reason: 'taken' }
      : { valid: true, available: true }
  }

  async claimHandle(id: string, value: unknown): Promise<HandleClaim> {
    this.file(id)
    const handle = parseHandle(value)
    if (!handle) return { error: 'invalid' }
    await this.ready()
    return serialized<HandleClaim>(this.dir, async () => {
      if (this.state.pendingRename) await this.state.finishRename(this.dir)
      const owner = this.state.owners.get(handleKey(handle))
      if (owner && owner !== id) return { error: 'taken' }
      await this.update(id, (record) => {
        if (record.handle === handle) return
        record.handle = handle
        return 'commit'
      })
      return { handle }
    })
  }

  async read(id: string): Promise<AccountSnapshot> {
    const file = this.file(id)
    return serialized(file, async () => snapshot((await load(file)).record))
  }

  private update(
    id: string,
    apply: (
      record: AccountRecord,
      now: number,
    ) => 'commit' | 'conflict' | 'insufficient' | 'limited' | undefined,
  ) {
    const file = this.file(id)
    return serialized(file, async () => {
      const { record, info } = await load(file)
      const now = this.now()
      const previous = record.lastRanked?.id
      const previousHandle = record.handle
      const result = apply(record, now)
      if (result !== 'commit') return { ...snapshot(record), ...(result && { [result]: true }) }
      record.revision++
      record.updatedAt = now
      if (record.handle && record.player) record.player.name = record.handle
      if (!uint(record.revision) || !uint(now) || !validRanked(record.ranked))
        throw Error('Invalid account metadata')
      await replace(file, info, record)
      if (record.handle && record.handle !== previousHandle) {
        this.state.pendingRename = { id, handle: record.handle }
        await this.state.finishRename(this.dir)
      } else {
        await syncDirectory(this.dir)
        if (record.lastRanked?.id !== previous) this.state.boardVersion++
      }
      return snapshot(record)
    })
  }

  async write(
    id: string,
    profile: Save,
    baseRevision: number,
    legacy = false,
  ): Promise<AccountSnapshot & { conflict?: boolean }> {
    if (!uint(baseRevision) || typeof legacy !== 'boolean') throw Error('Invalid write')
    const save = validated(profile) // Detach caller-owned arrays before queueing.
    return this.update(id, (record) => {
      if (record.revision !== baseRevision) return 'conflict'
      if (legacy && !record.revision) record.profile.owned = save.owned
      record.profile = entitled(save, record.profile)
      return 'commit'
    })
  }

  async unlock(
    id: string,
    hero: HeroId,
    look: Look,
    baseRevision: number,
  ): Promise<AccountSnapshot & { conflict?: boolean; insufficient?: boolean }> {
    if (
      !uint(baseRevision) ||
      !HERO_IDS.includes(hero) ||
      !validLook(look) ||
      Object.keys(look).some((key) => !['skin', ...SLOTS].includes(key))
    )
      throw Error('Invalid purchase')
    const outfit = copyLook(look)
    outfit.skin ??= 'classic'
    return this.update(id, ({ revision, profile }) => {
      if (revision !== baseRevision) return 'conflict'
      const missing = lookItems(outfit).filter((item) => !profile.owned.includes(item))
      const cost = missing.reduce((sum, item) => sum + prices[item], 0)
      if (cost > profile.coins) return 'insufficient'
      const previous = profile.heroes[hero]
      if (previous && sameLook(previous, outfit)) return
      const gear = (profile.heroes[hero] ??= defaults(hero))
      for (const slot of SLOTS) delete gear[slot]
      Object.assign(gear, outfit)
      profile.coins -= cost
      profile.owned.push(...missing)
      return 'commit'
    })
  }

  async claim(
    id: string,
    claim: Claim,
  ): Promise<AccountSnapshot & { limited?: boolean; rewardCoins?: number }> {
    const request = structuredClone(claim)
    let rewardCoins = 0
    const result = await this.update(id, (record, now) => {
      if (!validClaim(request, now)) throw Error('Invalid claim')
      const key = digest(request.id)
      if (record.claims.includes(key) || record.results.includes(key)) return
      const recent = record.received.filter((at) => at > now - hour)
      if (recent.length >= hourlyLimit || recent.some((at) => at > now - 45_000)) return 'limited'
      record.received = [...recent, now]
      record.claims.push(key)
      if (record.claims.length > claimLimit) record.claims.shift()
      rewardCoins = credit(record.profile, request.won)
      return 'commit'
    })
    return rewardCoins ? { ...result, rewardCoins } : result
  }

  async settle(id: string, outcome: Outcome): Promise<AccountSnapshot> {
    const result = { ...outcome }
    if (
      !matchId(result.id) ||
      !HERO_IDS.includes(result.hero) ||
      typeof result.name !== 'string' ||
      [...result.name].length > 24 ||
      typeof result.won !== 'boolean' ||
      typeof result.ranked !== 'boolean' ||
      typeof result.afk !== 'boolean' ||
      typeof result.underdog !== 'boolean' ||
      !['', 'MVP', 'SVP'].includes(result.medal) ||
      !Number.isFinite(result.opponentMmr) ||
      result.opponentMmr < 0 ||
      result.opponentMmr > 5000
    )
      throw Error('Invalid outcome')
    return this.update(id, (record) => {
      const key = digest(result.id)
      if (record.results.includes(key)) return
      record.results.push(key)
      if (record.results.length > resultLimit) record.results.shift()
      // A claim using a known room ID must never suppress the host's ranked result.
      if (!record.claims.includes(key)) credit(record.profile, result.won)
      if (result.ranked) {
        const { ranked, change } = settleRanked(record.ranked, result)
        record.ranked = ranked
        record.lastRanked = change
        record.player = { name: result.name, avatar: result.hero }
      }
      return 'commit'
    })
  }

  async setActive(id: string, code?: string): Promise<AccountSnapshot> {
    if (code !== undefined && (typeof code !== 'string' || !/^\d{4}$/.test(code)))
      throw Error('Invalid match code')
    return this.update(id, ({ ranked }) => {
      if (ranked.activeMatchCode === code) return
      if (code === undefined) delete ranked.activeMatchCode
      else ranked.activeMatchCode = code
      return 'commit'
    })
  }

  async penalize(id: string, until: number): Promise<AccountSnapshot> {
    if (!uint(until)) throw Error('Invalid cooldown')
    return this.update(id, ({ ranked }) => {
      if (ranked.cooldownUntil >= until) return
      ranked.cooldownUntil = until
      return 'commit'
    })
  }

  private async readStandings() {
    const entries = []
    for (const id of await this.accountIds()) {
      const file = this.file(id)
      // Isolate corrupt or inaccessible records without rewriting them.
      const stored = await serialized(file, () => load(file)).catch(() => undefined)
      if (!stored?.record.player) continue
      const { handle, player, ranked } = stored.record
      entries.push({ id, ranked, avatar: player.avatar, name: handle ?? player.name })
    }
    return entries
  }

  async leaderboard(self?: string): Promise<Ladder> {
    // A burst of viewers shares one directory read. Only the input rows
    // are cached. A caller's personal placement is projected per response.
    const now = this.now()
    const version = this.state.boardVersion
    if (!this.board || version !== this.board.version || now >= this.board.until) {
      const board = { version, entries: this.readStandings(), until: Infinity }
      this.board = board
      void board.entries.then(
        () => {
          board.until = this.now() + 5_000
        },
        () => {
          if (this.board === board) this.board = undefined
        },
      )
    }
    return ladder(await this.board.entries, self)
  }
}
