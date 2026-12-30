import { items } from '../sim/items/catalog.ts'
import { HERO_IDS, MODES } from '../sim/types.ts'
import { isAccountId } from './history.ts'
import type {
  Feat, HistoryList, HistoryPlayer, HistoryRow, Moment, PartyBoard, PartyPlayer, SavedMatch, SavedPlayer,
} from './history.ts'

type Check = (value: unknown) => boolean

// Only own, enumerable data properties belong in a JSON report. In particular,
// never skip holes in an array or accept a required field from its prototype.
function field(obj: object, key: string | number, check: Check) {
  const desc = Object.getOwnPropertyDescriptor(obj, key)
  return !!desc?.enumerable && Object.hasOwn(desc, 'value') && check(desc.value)
}

function shape<T extends object>(schema: Record<keyof T, Check>) {
  const entries = Object.entries<Check>(schema)
  return (v: unknown): v is T => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false
    const proto = Object.getPrototypeOf(v)
    return (proto === Object.prototype || proto === null) && Reflect.ownKeys(v).length === entries.length &&
      entries.every(([key, check]) => field(v, key, check))
  }
}

// Guests and older reports omit the field entirely. Keep both shapes exact.
function participant<T extends { accountId?: string }>(schema: Record<Exclude<keyof T, 'accountId'>, Check>) {
  const guest = shape(schema)
  const signedIn = shape({ ...schema, accountId: isAccountId })
  return (v: unknown): v is T => guest(v) || signedIn(v)
}

function list(check: Check, max: number, min = 0): Check {
  return (v) => {
    if (!Array.isArray(v) || v.length < min || v.length > max) return false
    if (Object.getPrototypeOf(v) !== Array.prototype || Reflect.ownKeys(v).length !== v.length + 1) return false
    for (let i = 0; i < v.length; i++) if (!field(v, i, check)) return false
    return true
  }
}

const oneOf = (values: readonly string[]): Check => (v) => typeof v === 'string' && values.includes(v)
const nullable = (check: Check): Check => (v) => v === null || check(v)
const flag: Check = (v) => typeof v === 'boolean'
const team: Check = (v) => v === 0 || v === 1
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const seconds: Check = (v) => typeof v === 'number' && v >= 0 && v <= 86_400
const timestamp = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= 8_640_000_000_000_000
const endedAt: Check = (v) => timestamp(v) && v > 0
const matchId: Check = (v) => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v)
const lead: Check = (v) => typeof v === 'number' && Number.isSafeInteger(v * 4)
const gold: Check = (v) => typeof v === 'number' && v >= 0 && lead(v)
const item: Check = (v) => typeof v === 'string' && v !== 'empty' && Object.hasOwn(items, v)

// Match the pick name policy in server/validation.ts without importing server code.
const name: Check = (v) => typeof v === 'string' && v.length <= 48 && [...v].length <= 24 &&
  !!v.trim() && !/[<>&\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]/u.test(v) && /[^\p{Cf}\s]/u.test(v)

const identity = { name, hero: oneOf(HERO_IDS) }
const summary = {
  id: matchId, endedAt, mode: oneOf(MODES), seconds, winner: team,
  kills: shape<HistoryRow['kills']>({ blue: count, red: count }),
}
const stats = { kills: count, deaths: count, assists: count, damage: count }
const player = participant<SavedPlayer>({
  ...identity, ...stats, human: flag, team, medal: oneOf(['', 'MVP', 'SVP']),
  taken: count, healed: count, earned: gold, towers: count, items: list(nullable(item), 6, 6),
})
const point = shape<SavedMatch['gold'][number]>({ time: seconds, blue: gold, red: gold, lead })
const milestone = shape<SavedMatch['milestones'][number]>({
  id: Number.isSafeInteger, time: seconds, team, kind: oneOf(['first', 'ace', 'tower', 'tyrant', 'overlord', 'shrine']),
})
const moment = shape<Moment>({
  id: count, time: seconds, team, kind: oneOf(['kill', 'tower', 'tyrant', 'overlord', 'shrine', 'end']),
  actor: nullable(count), victim: nullable(count), first: flag, ace: flag, steal: flag, multi: count,
})
const match = shape<SavedMatch>({
  ...summary, players: list(player, 10, 2), gold: list(point, 512, 1),
  milestones: list(milestone, 256), moments: list(moment, 512),
})

export function isSavedMatch(v: unknown): v is SavedMatch {
  if (!match(v)) return false
  const allowed = (kind: string) => v.mode === 'aram'
    ? kind !== 'tyrant' && kind !== 'overlord'
    : kind !== 'shrine'
  const size = v.mode === 'duel' ? 2 : 10
  const role = (i: number | null) => i === null || i < size
  return v.players.length === size && v.players.filter((p) => p.team === 0).length === size / 2 &&
    v.players.every((p) => p.human || !Object.hasOwn(p, 'accountId')) &&
    v.gold.every((p) => p.time <= v.seconds) && v.milestones.every((p) => allowed(p.kind) && p.time <= v.seconds) &&
    v.moments.every((m) => allowed(m.kind) && m.time <= v.seconds && role(m.actor) && role(m.victim))
}

const featured = shape<HistoryPlayer>({ ...identity, human: flag })
const legacyRow = shape<Omit<HistoryRow, 'svp' | 'duelWinner'>>({ ...summary, mvp: nullable(featured) })
const teamRow = shape<Omit<HistoryRow, 'duelWinner'>>({
  ...summary, mode: oneOf(['classic', 'aram']), mvp: nullable(featured), svp: nullable(featured),
})
const duelRow = shape<Omit<HistoryRow, 'svp'>>({
  ...summary, mode: oneOf(['duel']), mvp: (v) => v === null, duelWinner: featured,
})
const row: Check = (v) => legacyRow(v) || teamRow(v) || duelRow(v)
export const isHistoryList = shape<HistoryList>({ matches: list(row, 200) })

const partyPlayer = participant<PartyPlayer>({
  ...identity, ...stats, games: count, wins: count, mvps: count, svps: count,
  bestKills: count, bestDamage: count, bestMulti: count, pentas: count,
  lastMatch: matchId, killsMatch: matchId, damageMatch: matchId,
})
const feat = participant<Feat>({ ...identity, matchId, at: seconds, endedAt, multi: count })
const board = shape<PartyBoard>({
  since: timestamp, until: timestamp, games: count, players: list(partyPlayer, 2000), feats: list(feat, 100),
})

export function isPartyBoard(v: unknown): v is PartyBoard {
  return board(v) && v.since < v.until
}
