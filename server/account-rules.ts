import { createHash } from 'node:crypto'
import {
  advanceCareer, claimMission, freshCareer, isCareer, isMasteryReceipt, rollCareer,
  type Career, type MasteryReceipt, type MissionId,
} from '../src/career.ts'
import { parseHandle } from '../src/handle.ts'
import { isPremium, isReward } from '../src/meta/cosmetics.ts'
import { eligibleRewards, entitled, isChange, isOnlineProgress } from '../src/meta/entitlements.ts'
import { decode, defaults, prices, Profile, type Save } from '../src/meta/profile.ts'
import type { Claim, OnlineProgress, Outcome, Ranked, RankedChange } from '../src/progression.ts'
import { copyLook, lookItems, sameLook, validLook } from '../src/sim/looks.ts'
import { HERO_IDS, LOOK_SLOTS, type HeroId, type Look } from '../src/sim/types.ts'
import { roomCode } from '../src/ui/lobby/address.ts'
import { initialRanked, recoverOnline, settleRanked, validRanked } from './season.ts'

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

export interface AccountRecord extends AccountSnapshot {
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

export function freshAccount(): AccountRecord {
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

export function grantRewards({ profile, ranked, online }: AccountRecord) {
  const before = profile.owned.length
  for (const item of eligibleRewards(ranked, online)) {
    if (!profile.owned.includes(item)) profile.owned.push(item)
  }
  return profile.owned.length !== before
}

export function credit(profile: Save, amount: number) {
  const before = profile.coins
  profile.coins = Math.min(1_000_000_000, before + amount)
  return profile.coins - before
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

export function parseAccount(raw: unknown): AccountRecord {
  const data = raw as AccountRecord
  if (!data?.profile || !uint(data.revision) || !data.revision || !uint(data.updatedAt))
    throw Error('Invalid account snapshot')
  data.profile = validated(data.profile)
  const fields = ['profile', 'revision', 'updatedAt']
  // v2.7 cloud balances and unlocks are already authoritative. No second welcome.
  if (exact(data, fields)) return { ...freshAccount(), ...data }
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

type Refusal = 'conflict' | 'insufficient' | 'limited'
export type AccountReply = AccountSnapshot & Partial<Record<Refusal, boolean>> & { rewardCoins?: number }

// Each attempt works on one detached record. The receipt belongs only to
// that attempt, so a lost race cannot leak a grant into a replay response.
export interface AccountMutation {
  matchKey?: string
  apply(record: AccountRecord, now: number, settled: boolean):
    'commit' | Refusal | { rewardCoins: number } | { settlement: string } | undefined
}

export function applyAccountUpdate(
  record: AccountRecord, now: number, mutation?: AccountMutation, settled = false,
) {
  // Repair old peaks even on a replay or conflict. Reads project today's
  // goals without invalidating an in-flight loadout edit on every new day.
  const granted = grantRewards(record)
  rollCareer(record.career, now)
  const result = mutation?.apply(record, now, settled)
  const changed = granted || result === 'commit' || typeof result === 'object'
  if (changed) {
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
  }
  const reply: AccountReply = snapshot(record)
  if (typeof result === 'string' && result !== 'commit') reply[result] = true
  if (typeof result === 'object' && 'rewardCoins' in result && result.rewardCoins)
    reply.rewardCoins = result.rewardCoins
  const settlement = typeof result === 'object' && 'settlement' in result ? result.settlement : undefined
  return { changed, reply, settlement }
}

export function renameAccount(handle: string): AccountMutation {
  return {
    apply(record) {
      if (record.handle === handle) return
      record.handle = handle
      return 'commit'
    },
  }
}

export function writeProfile(profile: Save, baseRevision: number, legacy: boolean): AccountMutation {
  if (!uint(baseRevision) || typeof legacy !== 'boolean') throw Error('Invalid write')
  const save = validated(profile) // Detach caller-owned arrays before queueing.
  return {
    apply(record) {
      if (record.revision !== baseRevision) return 'conflict'
      if (legacy && !record.revision) record.profile.owned = save.owned.filter((item) => !isPremium(item))
      record.profile = entitled(save, record.profile)
      return 'commit'
    },
  }
}

export function unlockOutfit(hero: HeroId, look: Look, baseRevision: number): AccountMutation {
  if (!uint(baseRevision) || !HERO_IDS.includes(hero) || !validOutfit(look, hero))
    throw Error('Invalid purchase')
  const outfit = copyLook(look)
  outfit.skin ??= 'classic'
  return {
    apply({ revision, profile }) {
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
    },
  }
}

export function claimReward(claim: Claim): AccountMutation {
  const request = structuredClone(claim)
  if (!matchId(request?.id)) throw Error('Invalid claim')
  const key = digest(request.id)
  return {
    matchKey: key,
    apply(record, now, settled) {
      if (!validClaim(request, now)) throw Error('Invalid claim')
      if (settled || record.claims.includes(key) || record.results.includes(key)) return
      const recent = record.received.filter((at) => at > now - hour)
      if (recent.length >= hourlyLimit || recent.some((at) => at > now - 45_000)) return 'limited'
      record.received = [...recent, now]
      record.claims.push(key)
      if (record.claims.length > claimLimit) record.claims.shift()
      return { rewardCoins: credit(record.profile, request.won ? 100 : 50) }
    },
  }
}

export function claimDailyReward(day: number, mission: MissionId): AccountMutation {
  return {
    apply(record, now) {
      const coins = claimMission(record.career, day, mission, now)
      if (coins) return { rewardCoins: credit(record.profile, coins) }
    },
  }
}

// LAN settles in the same queue that marks a game active. A delayed outbox
// must instead supply the originating code, or leave cleanup to clearActive.
export function settleMatch(outcome: Outcome, expectedCode?: string | null): AccountMutation {
  if (expectedCode != null && !roomCode(expectedCode)) throw Error('Invalid match code')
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
  const key = digest(result.id)
  return {
    matchKey: key,
    apply(record, now, settled) {
      if (settled || record.results.includes(key)) return
      record.results.push(key)
      if (record.results.length > resultLimit) record.results.shift()
      // A claim using a known room ID must never suppress the host's ranked result.
      if (!record.claims.includes(key)) credit(record.profile, result.won ? 100 : 50)
      if (result.ranked) {
        const { ranked, change } = settleRanked(record.ranked, result)
        const active = record.ranked.activeMatchCode
        if (active && expectedCode !== undefined && expectedCode !== active) ranked.activeMatchCode = active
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
      return { settlement: key }
    },
  }
}

export function activeMatch(code?: string, clear = false): AccountMutation {
  if ((clear || code !== undefined) && !roomCode(code)) throw Error('Invalid match code')
  return {
    apply({ ranked }) {
      if (clear && ranked.activeMatchCode !== code) return
      const next = clear ? undefined : code
      if (ranked.activeMatchCode === next) return
      if (next === undefined) delete ranked.activeMatchCode
      else ranked.activeMatchCode = next
      return 'commit'
    },
  }
}

export function cooldown(until: number): AccountMutation {
  if (!uint(until)) throw Error('Invalid cooldown')
  return {
    apply({ ranked }) {
      if (ranked.cooldownUntil >= until) return
      ranked.cooldownUntil = until
      return 'commit'
    },
  }
}
