import { createHash } from 'node:crypto'
import type { Stats } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { COIN_GIFT, DAILY_CLAIMS, DAILY_GIFTS, giftable, type SocialAction, type SocialReply } from '../src/social.ts'
import { accountId, deliver, mailbox, parseSocial, Relationships, trimHistory } from './social.ts'
import type { LivePresence } from './presence.ts'
import { AccountFiles, directory, loadPrivate, replace, syncDirectory, type Change } from './account-files.ts'
import {
  advanceCareer, claimMission, freshCareer, isCareer, isMasteryReceipt, masteryLevel, rollCareer,
  type Career, type MasteryLevel, type MasteryReceipt, type MissionId,
} from '../src/career.ts'
import { handleKey, parseHandle, type HandleAvailability, type HandleClaim } from '../src/handle.ts'
import { isPremium, isReward, type Cosmetic } from '../src/meta/cosmetics.ts'
import { eligibleRewards, entitled, isChange, isOnlineProgress } from '../src/meta/entitlements.ts'
import { decode, defaults, MAX_BYTES, prices, Profile, type Save } from '../src/meta/profile.ts'
import type { Claim, Ladder, OnlineProgress, Outcome, Ranked, RankedChange } from '../src/progression.ts'
import { copyLook, lookItems, sameLook, validLook } from '../src/sim/looks.ts'
import { HERO_IDS, LOOK_SLOTS, type HeroId, type Look } from '../src/sim/types.ts'
import { initialRanked, ladder, recoverOnline, settleRanked, validRanked } from './season.ts'

export interface AccountSnapshot {
  profile: Save | null
  revision: number
  updatedAt: number
  handle?: string
  ranked?: Ranked
  online?: OnlineProgress
  welcomeGranted?: boolean
  lastRanked?: RankedChange
  career?: Career
  lastMastery?: MasteryReceipt
}

interface AccountRecord extends AccountSnapshot {
  profile: Save
  ranked: Ranked
  online: OnlineProgress
  career: Career
  welcomeGranted: true
  claims: string[]
  received: number[]
  results: string[]
  player?: { name: string; avatar: HeroId }
}

const uint = (n: number) => Number.isSafeInteger(n) && n >= 0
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

const slots = new Set<string>(LOOK_SLOTS)
export function validOutfit(look: unknown, hero: HeroId): look is Look {
  return validLook(look, hero) && Object.keys(look).every((key) => slots.has(key))
}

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
    online: { matches: 0, wins: 0 },
    welcomeGranted: true,
    career: freshCareer(0),
    claims: [],
    received: [],
    results: [],
  }
}

// Always project explicitly, including replays, conflicts and refusals.
function snapshot(record: AccountRecord): AccountSnapshot {
  const { revision, updatedAt, profile, handle, ranked, online, welcomeGranted, lastRanked } = record
  if (!revision) return { profile: null, revision, updatedAt }
  return {
    profile,
    revision,
    updatedAt,
    ranked,
    online,
    welcomeGranted,
    ...(handle && { handle }),
    ...(lastRanked && { lastRanked }),
    career: record.career,
    ...(record.lastMastery && { lastMastery: record.lastMastery }),
  }
}

function grantRewards({ profile, ranked, online }: AccountRecord) {
  const before = profile.owned.length
  for (const item of eligibleRewards(ranked, online)) {
    if (!profile.owned.includes(item)) profile.owned.push(item)
  }
  return profile.owned.length !== before
}

function credit(profile: Save, amount: number) {
  const before = profile.coins
  profile.coins = Math.min(1_000_000_000, before + amount)
  return profile.coins - before
}

// Reserve every participant before yielding, in canonical account order.
// A purchase, rename or settlement shares the same queue as the wallet it
// changes. Disjoint gifts can commit concurrently without nested locks.
const pending = new Map<string, Promise<void>>()
function serialized<T>(files: string | string[], job: () => Promise<T>) {
  const keys = [...new Set(typeof files === 'string' ? [files] : files)].sort()
  const result = Promise.all(keys.map(file => pending.get(file))).then(job)
  const clear = () => {
    for (const file of keys) if (pending.get(file) === done) pending.delete(file)
  }
  const done = result.then(clear, clear)
  for (const file of keys) pending.set(file, done)
  return result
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

function parse(raw: unknown): AccountRecord {
  const data = raw as AccountRecord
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
      ...(data.online !== undefined ? ['online'] : []),
      ...(data.career !== undefined ? ['career'] : []),
      ...(data.lastMastery !== undefined ? ['lastMastery'] : []),
      ...(handle ? ['handle'] : []),
      ...(player ? ['player'] : []),
      ...(lastRanked ? ['lastRanked'] : []),
    ]) ||
    (handle !== undefined && (!handle || parseHandle(handle) !== handle)) ||
    data.welcomeGranted !== true ||
    (data.career !== undefined && !isCareer(data.career)) ||
    (data.lastMastery !== undefined && !isMasteryReceipt(data.lastMastery, data.career)) ||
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
  data.career ??= freshCareer(0)
  if (data.online === undefined) {
    const results = new Set(data.results)
    if (lastRanked?.afk) results.delete(digest(lastRanked.id))
    data.online = recoverOnline(ranked, results.size, lastRanked)
  }
  if (!isOnlineProgress(data.online)) throw Error('Invalid account progress')
  return data
}

async function load(file: string): Promise<{ record: AccountRecord; info?: Stats }> {
  const stored = await loadPrivate(file, MAX_BYTES)
  return stored ? { record: parse(stored.data), info: stored.info } : { record: fresh() }
}

type HandleListener = (id: string, handle: string) => void

class DirectoryState {
  readonly files: AccountFiles
  readonly graph: Relationships
  constructor(dir: string) {
    this.files = new AccountFiles(dir)
    this.graph = new Relationships(dir, this.files)
  }
  readonly cards = new Map<string, { revision: number; stars: number; items: Cosmetic[] }>()
  ready?: Promise<void>
  handles = new Map<string, string>()
  owners = new Map<string, string>()
  // The socket loop never reads files. Keep only the permanent, account-only
  // subset and update it in the same per-file queue as the wallet.
  wardrobe = new Map<string, readonly Cosmetic[]>()
  tiers = new Map<string, Partial<Record<HeroId, MasteryLevel>>>()
  indexPublic(id: string, { profile, career, ranked, revision }: AccountRecord) {
    this.cards.set(id, { stars: ranked.stars, items: profile.owned.filter(giftable), revision })
    const levels: Partial<Record<HeroId, MasteryLevel>> = {}
    for (const hero of HERO_IDS) {
      const xp = career.mastery[hero]
      if (xp !== undefined) levels[hero] = masteryLevel(xp)
    }
    if (Object.keys(levels).length) this.tiers.set(id, levels)
    else this.tiers.delete(id)
    const unlocked = profile.owned.filter(isPremium)
    if (unlocked.length) this.wardrobe.set(id, unlocked)
    else this.wardrobe.delete(id)
  }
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
    this.state = directories.get(this.dir) ?? new DirectoryState(this.dir)
    directories.set(this.dir, this.state)
  }

  private file(id: string, subdir = '') {
    if (!accountId(id)) throw Error('Invalid account ID')
    return join(this.dir, subdir, id + '.json')
  }

  private async accountIds() {
    await this.state.files.ready()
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
      const record = await serialized(file, async () => {
        const { record } = await load(file)
        this.state.indexPublic(id, record)
        return record
      })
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

  private async socialReady() {
    await this.ready()
    await this.state.graph.start()
  }

  // Only used on the host for post-match suggestions. A sent request
  // suppresses a second button, but never makes a public friend card.
  async friends(id: string): Promise<string[]> {
    const file = this.file(id)
    await this.socialReady()
    return serialized(file, async () => {
      await this.state.files.ready([id])
      return this.state.graph.consent(id)
    })
  }

  async setFriend(id: string, other: string, add: boolean): Promise<boolean> {
    if (!accountId(id) || !accountId(other) || id === other || typeof add !== 'boolean') return false
    await this.socialReady()
    return serialized([this.file(id), this.file(other)], async () => {
      await this.state.files.ready([id, other])
      if (add && (!this.handleFor(id) || !this.handleFor(other))) return false
      const error = await this.state.graph.change(id, other, add ? 'request' : 'forget')
      return !error || error === 'already_pending' || error === 'already_friends'
    })
  }

  async social(id: string, raw?: SocialAction, live?: LivePresence): Promise<SocialReply> {
    const file = this.file(id)
    const action = parseSocial(raw)
    if (raw !== undefined && !action) return { ok: false, error: 'invalid' }
    await this.socialReady()
    const { graph, files, owners, cards } = this.state
    const key = action && 'name' in action && handleKey(action.name)
    const other = key && owners.get(key)
    const ids = other ? [id, other] : [id]
    return serialized<SocialReply>(other ? [file, this.file(other)] : file, async () => {
      await files.ready(ids)
      const handle = (key: string) => this.handleFor(key)
      const me = handle(id)
      if (!me) return { ok: false, error: 'handle_required' }
      if (key && (!other || owners.get(key) !== other || handleKey(handle(other) ?? '') !== key)) {
        // Only the rate-limited friend request flow should distinguish an
        // unclaimed nickname from a player outside the caller's friend list.
        const privateAction = action && ['invite', 'owned', 'gift', 'coins', 'remove'].includes(action.kind)
        return { ok: false, error: privateAction ? 'not_friends' : 'not_found' }
      }
      if (other === id) return { ok: false, error: 'self' }
      live?.pulse(id)
      const now = this.now()
      if (!uint(now)) throw Error('Invalid account clock')
      await directory(this.dir)
      const inbox = await mailbox(this.dir, id, now)
      const mail = inbox.value
      const extra: Omit<Extract<SocialReply, { ok: true }>, 'ok' | 'state'> = {}
      if (action && other) {
        switch (action.kind) {
          case 'request': case 'accept': case 'decline': case 'cancel': case 'remove': {
            const error = await graph.change(id, other, action.kind)
            if (error) return { ok: false, error }
            if (action.kind === 'remove') live?.remove(id, other)
            break
          }
          case 'owned': case 'invite': case 'gift': case 'coins': {
            if (!graph.mutual(id, other)) return { ok: false, error: 'not_friends' }
            await graph.check(id, other)
            if (action.kind === 'owned') extra.owned = [...(cards.get(other)?.items ?? [])]
            else if (action.kind === 'invite') {
              const error = live ? live.invite(id, other, action.target, action.code) : 'no_room'
              if (error) return { ok: false, error }
            } else {
              const target = await mailbox(this.dir, other, now)
              const error = deliver(inbox, target, me, handle(other)!, other, action, now)
              if (error) return { ok: false, error }
              if (action.kind === 'coins') await files.commit([inbox, target])
              else {
                const payer = await this.wallet(id, now)
                const receiver = await this.wallet(other, now)
                const cost = prices[action.item]
                if (receiver.value.profile.owned.includes(action.item)) return { ok: false, error: 'owned' }
                if (payer.value.profile.coins < cost) return { ok: false, error: 'insufficient' }
                payer.value.profile.coins -= cost
                receiver.value.profile.owned.push(action.item)
                await files.commit([payer, receiver, inbox, target])
                this.state.indexPublic(id, payer.value)
                this.state.indexPublic(other, receiver.value)
              }
            }
            break
          }
        }
      } else if (action?.kind === 'claim' || action?.kind === 'claimAll') {
        const wanted = new Set(action.kind === 'claim' ? [action.id] : action.ids)
        const coins = mail.received.filter(g => g.kind === 'coins' && !g.opened && wanted.has(g.id))
        // Keep any excess envelopes unopened for tomorrow, even on a retry.
        const count = Math.min(coins.length, DAILY_CLAIMS - mail.claims)
        if (count) {
          const wallet = await this.wallet(id, now)
          const amount = COIN_GIFT * count
          if (credit(wallet.value.profile, amount) !== amount) return { ok: false, error: 'limit_reached' }
          for (const gift of coins.slice(0, count)) gift.opened = true
          mail.claims += count
          trimHistory(mail)
          await files.commit([wallet, inbox])
          this.state.indexPublic(id, wallet.value)
        }
        extra.claimed = count
      } else if (action?.kind === 'open') {
        const gift = mail.received.find(g => g.id === action.id && g.kind === 'cosmetic')
        if (!gift) return { ok: false, error: 'not_found' }
        if (!gift.opened) {
          gift.opened = true
          trimHistory(mail)
          await files.commit([inbox])
        }
      } else if (action?.kind === 'dismiss') live?.dismiss(id, action.id)

      const { friends, incoming, outgoing } = graph.list(id)
      if (action?.kind === 'join') {
        const invite = live?.resolve(id, action.id, friends, handle)
        if (!invite) return { ok: false, error: 'expired' }
        extra.invite = invite
      }
      const names = (ids: string[]) => ids.flatMap(friend => handle(friend) ?? []).sort()
      if (action?.kind === 'owners') extra.owners = names([...friends].filter(friend =>
        cards.get(friend)?.items.includes(action.item)))
      const sentTo = new Set(mail.targets)
      return {
        ok: true, ...extra,
        state: {
          revision: cards.get(id)!.revision,
          friends: [...friends].flatMap(friend => {
            const name = handle(friend)
            return name ? [{
              name, stars: cards.get(friend)?.stars ?? 0, status: live?.status(friend) ?? 'offline',
              dailySent: sentTo.has(friend),
            }] : []
          }),
          incoming: names(incoming), outgoing: names(outgoing), received: mail.received, sent: mail.sent,
          giftsLeft: DAILY_GIFTS - mail.paid, claimsLeft: DAILY_CLAIMS - mail.claims,
          invites: live?.inbox(id, friends, handle) ?? [], destination: live?.destination(id) ?? null,
        },
      }
    })
  }

  // Stage a wallet change under the same locks as account.update. Do not
  // publish an index, advance a live balance or release locks until commit.
  private async wallet(id: string, now: number): Promise<Change & { value: AccountRecord }> {
    const file = this.file(id)
    const { record, info } = await load(file)
    if (!info || !record.handle || record.handle !== this.handleFor(id) || !uint(record.revision + 1))
      throw Error('Invalid gift account')
    grantRewards(record)
    rollCareer(record.career, now)
    record.revision++
    record.updatedAt = now
    return { file, info, value: record }
  }

  masteryFor(id: string, hero: HeroId): MasteryLevel {
    return this.state.tiers.get(id)?.[hero] ?? 1
  }

  wardrobeFor(id: string) {
    return this.state.wardrobe.get(id)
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
    return this.update(id)
  }

  private update(
    id: string,
    apply?: (
      record: AccountRecord,
      now: number,
    ) => 'commit' | 'conflict' | 'insufficient' | 'limited' | undefined,
  ) {
    const file = this.file(id)
    return serialized(file, async () => {
      await this.state.files.ready([id])
      const { record, info } = await load(file)
      // Repair old peaks inside the same file queue as purchases. Even a
      // replay or conflict must return a durable, fully granted snapshot.
      const granted = grantRewards(record)
      // Reads project today's empty goals without forcing a profile write
      // or invalidating an in-flight loadout edit. Earnings persist the day.
      const now = this.now()
      rollCareer(record.career, now)
      if (!apply && !granted) return snapshot(record)
      const previous = record.lastRanked?.id
      const previousHandle = record.handle
      const result = apply?.(record, now)
      const refusal = result && result !== 'commit' && { [result]: true }
      if (result !== 'commit' && !granted) return { ...snapshot(record), ...refusal }
      record.revision++
      record.updatedAt = now
      if (record.handle && record.player) record.player.name = record.handle
      if (
        !uint(record.revision) ||
        !uint(now) ||
        !validRanked(record.ranked) ||
        !isOnlineProgress(record.online) ||
        !isCareer(record.career) ||
        (record.lastMastery !== undefined && !isMasteryReceipt(record.lastMastery, record.career))
      )
        throw Error('Invalid account metadata')
      await replace(file, info, record)
      this.state.indexPublic(id, record)
      if (record.handle && record.handle !== previousHandle) {
        this.state.pendingRename = { id, handle: record.handle }
        await this.state.finishRename(this.dir)
      } else {
        await syncDirectory(this.dir)
        if (record.lastRanked?.id !== previous) this.state.boardVersion++
      }
      return { ...snapshot(record), ...refusal }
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
      if (legacy && !record.revision) record.profile.owned = save.owned.filter((item) => !isPremium(item))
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
    if (!uint(baseRevision) || !HERO_IDS.includes(hero) || !validOutfit(look, hero))
      throw Error('Invalid purchase')
    const outfit = copyLook(look)
    outfit.skin ??= 'classic'
    return this.update(id, ({ revision, profile }) => {
      if (revision !== baseRevision) return 'conflict'
      const missing = lookItems(outfit).filter((item) => !profile.owned.includes(item))
      if (missing.some(isReward)) return 'insufficient'
      const cost = missing.reduce((sum, item) => sum + prices[item], 0)
      if (cost > profile.coins) return 'insufficient'
      const previous = profile.heroes[hero]
      if (previous && sameLook(previous, outfit)) return
      const gear = (profile.heroes[hero] ??= defaults(hero))
      for (const slot of LOOK_SLOTS) delete gear[slot]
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
      rewardCoins = credit(record.profile, request.won ? 100 : 50)
      return 'commit'
    })
    return rewardCoins ? { ...result, rewardCoins } : result
  }

  async claimDaily(
    id: string, day: number, mission: MissionId,
  ): Promise<AccountSnapshot & { rewardCoins?: number }> {
    let rewardCoins = 0
    const snapshot = await this.update(id, (record, now) => {
      const coins = claimMission(record.career, day, mission, now)
      if (!coins) return
      rewardCoins = credit(record.profile, coins)
      return 'commit'
    })
    return rewardCoins ? { ...snapshot, rewardCoins } : snapshot
  }

  async settle(id: string, outcome: Outcome): Promise<AccountSnapshot> {
    const result = { ...outcome }
    if (
      !matchId(result.id) ||
      (result.mode !== undefined && !['duel', 'classic', 'aram'].includes(result.mode)) ||
      [result.takedowns, result.damage, result.towers].some((n) => n !== undefined && !uint(n)) ||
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
    return this.update(id, (record, now) => {
      const key = digest(result.id)
      if (record.results.includes(key)) return
      record.results.push(key)
      if (record.results.length > resultLimit) record.results.shift()
      // A claim using a known room ID must never suppress the host's ranked result.
      if (!record.claims.includes(key)) credit(record.profile, result.won ? 100 : 50)
      if (result.ranked) {
        const { ranked, change } = settleRanked(record.ranked, result)
        record.ranked = ranked
        record.lastRanked = change
        record.player = { name: result.name, avatar: result.hero }
      }
      if (!result.afk) {
        const gain = advanceCareer(record.career, {
          ...result, mode: result.mode ?? 'classic', takedowns: result.takedowns ?? 0,
          damage: result.damage ?? 0, towers: result.towers ?? 0,
        }, now)
        gain.firstWin = credit(record.profile, gain.firstWin)
        record.lastMastery = { id: result.id, ...gain }
        record.online.matches++
        if (result.won) record.online.wins++
        grantRewards(record)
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
      const stored = await serialized(file, async () => {
        await this.state.files.ready([id])
        return load(file)
      }).catch(() => undefined)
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
