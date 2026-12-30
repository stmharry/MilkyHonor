import { LOOK_SLOTS } from '../sim/types.ts'
import type { Frame, HeroId, Input, Mode, PickConfig, Score, Stats, Unit } from '../sim/types.ts'
import type { Room, PartyRules } from './api.ts'
import type { Delay, Timeline } from '../broadcast/types.ts'
import type { QueueCommand, QueueReply } from './queue-types.ts'
import { checkEvents, checkHeader, checkQueueReply, checkRoom, checkRoster, checkUnit, identifier, serial } from './wire.ts'

// v17 requires 2.15.5 or newer. Stickers and auto-emote preferences share the input sequence.
export const VERSION = 17
export type Command =
  | QueueCommand
  | { type: 'spectate'; code?: string; delay?: Delay }
  | { type: 'create'; mode: Mode; pick: PickConfig; difficulty?: PartyRules['difficulty'] }
  | { type: 'battlefield'; mode: Mode }
  | { type: 'join'; code: string; pick: PickConfig }
  | { type: 'resume'; code: string; token: string }
  | { type: 'pick'; pick: PickConfig }
  | { type: 'aram'; current:HeroId; hero?:HeroId }
  | { type: 'ban'; hero: HeroId }
  | { type: 'rules'; rules: PartyRules }
  | { type: 'draft'; turn:number; hero:HeroId; pick?: PickConfig }
  | { type: 'rematch' | 'swap' | 'leave' }
  | { type: 'boost'; enabled: boolean }
  | { type: 'ping'; nonce:number }
  // Only opt in after an advertised offer.
  | { type: 'ready'; ready: boolean; warmup?: true }
  | { type: 'start'; warmup?: true }
  | { type: 'loaded'; round: number }
  // Standalone signals, stickers and auto-emote preferences use the same acknowledgement.
  | { type: 'input'; seq: number; input: Input }

export type Failure =
  | 'invalid'
  | 'version'
  | 'not-found'
  | 'full'
  | 'started'
  | 'taken'
  | 'banned'
  | 'host'
  | 'not-ready'
  | 'rate'
  | 'expired'
  | 'offline'
export type BroadcastReply =
  | { type: 'watch'; delay: Delay; auto: boolean; room?: Room }
  | { type: 'broadcast'; code: string; frame: Frame; timeline: Timeline }
  | { type: 'broadcast-delta'; code: string; delta: Delta; add?: Timeline }
export type Reply =
  | QueueReply
  | BroadcastReply
  | { type: 'hello'; ttsToken?: string }
  | { type: 'room'; room: Room; key: string; token?: string; warmup?: true }
  | { type: 'error'; code: Failure }
  | { type: 'frame'; ack: number; frame: Frame; id: number }
  | { type: 'delta'; ack: number; delta: Delta }
  | { type: 'alive' }
  | { type: 'pong'; nonce:number }

// Deltas order values by bit index. New or newly revealed units use mask -1.
// A positive mask carries only fields that actually changed. Rare fields
// follow in one optional object. A number reuses an unchanged row. Omission
// from a collection always forgets it, including on a transition into fog.
export const collections = ['units', 'roster', 'walls', 'zones', 'shots', 'events'] as const
type Collection = (typeof collections)[number]
type Patch = [id: number, mask: number, ...values: unknown[]]
export type Change<T extends { id: number }> = T | number | Patch
export type Delta = Omit<Frame, Collection> & { base: number } & {
  [K in Collection]: Change<Frame[K][number]>[]
}

export const frequent = [
  'x',
  'z',
  'hp',
  'mp',
  'dir',
  'attackCd',
  'cd',
  'moving',
  'target',
  'gold',
  'spellCd',
  'healCd',
  'lastHitAt',
  'lastAttackAt',
  'lastCastAt',
  'score',
  'state',
  'buffs',
  'shield',
  'activeCd',
  'xp',
  'end',
  'augmentStacks',
  'stats',
] as const
export const unitColumns = [
  'x',
  'z',
  'kind',
  'team',
  'lane',
  'name',
  'r',
  'bot',
  'dir',
  'moving',
  'spawn',
  'tier',
  'stats',
  'hp',
  'mp',
  'shield',
  'shieldUntil',
  'deadUntil',
  'level',
  'xp',
  'gold',
  'items',
  'build',
  'runes',
  'score',
  'spell',
  'cd',
  'spellCd',
  'healCd',
  'activeCd',
  'attackCd',
  'recallUntil',
  'lastHitAt',
  'lastAttackAt',
  'lastCastAt',
  'lastSlot',
  'target',
  'owner',
  'expires',
  'buffs',
  'state',
  'hero',
  ...LOOK_SLOTS,
  'recap',
  'statScale',
  'hats',
  'augments',
  'offer',
  'augmentStacks',
  'dualityAttacks',
  'adaptiveStat',
  'rerolls',
] as const satisfies readonly Exclude<keyof Unit, 'id' | 'dummy'>[]
// The practice marker is local-only. All networked fields must be present
// in the baseline before patches can use them.
export const unitLayoutComplete: Exclude<keyof Unit, 'id' | 'dummy' | (typeof unitColumns)[number]> extends never
  ? true
  : never = true

// Keep the fixed numeric fields positional. Optional highlights follow the nine score fields.
const stats = [
  'hp',
  'mp',
  'ad',
  'ap',
  'armor',
  'mr',
  'range',
  'speed',
  'interval',
  'crit',
  'critDamage',
  'haste',
  'lifesteal',
  'spellVamp',
  'penetration',
  'magicPen',
  'percentPen',
  'percentMagicPen',
  'tenacity',
  'regen',
  'flatCdr',
] as const satisfies readonly (keyof Stats)[]
export const statsLayoutComplete: Exclude<keyof Stats, (typeof stats)[number]> extends never ? true : never = true
const score = [
  'kills',
  'deaths',
  'assists',
  'damage',
  'taken',
  'towers',
  'earned',
  'healed',
  'lastHits',
] as const satisfies readonly (keyof Score)[]
const coords = ['x', 'z']
const layouts = new Map<string, readonly string[]>([
  ['score', score],
  ['stats', stats],
  ['dir', coords],
  ['spawn', coords],
  ['end', coords],
])

export function packField(key: string, value: unknown): unknown {
  const keys = layouts.get(key)
  if (!keys || !value) return value
  const source = value as Record<string, number>
  const row = keys.map((k) => source[k])
  if (keys === score && source.highlights !== undefined) row.push(source.highlights)
  return row
}

function unpackField(key: string, value: unknown): unknown {
  const keys = layouts.get(key)
  if (!keys || !Array.isArray(value)) return value
  const out: Record<string, number> = {}
  for (let i = 0; i < keys.length; i++) out[keys[i]] = value[i]
  if (keys === score && value.length > score.length) {
    const flags = value[score.length]
    if (!serial(flags) || flags > 7) throw Error('Invalid score highlights')
    out.highlights = flags
  }
  return out
}

export function packUnit(unit: Unit): Patch {
  const row: Patch = [unit.id, -1]
  for (const key of unitColumns) row.push(packField(key, unit[key]))
  return row
}

function unpackUnit(row: Patch): Unit {
  if (!Array.isArray(row) || row[1] !== -1 || row.length !== unitColumns.length + 2) throw Error('Invalid packed unit')
  const unit: Record<string, unknown> = { id: row[0] }
  for (let i = 0; i < unitColumns.length; i++) {
    const value = row[2 + i]
    if (value != null) unit[unitColumns[i]] = unpackField(unitColumns[i], value)
  }
  return checkUnit(unit as unknown as Unit)
}

function apply<T extends { id: number }>(previous: T[], changes: Change<T>[], unit = false, visible?: Map<number, T>): T[] {
  if (!Array.isArray(changes)) throw Error('Invalid collection')
  if (!changes.length) return []
  const byId = new Map<number, T>()
  for (const row of previous) byId.set(row.id, row)
  return changes.map((change) => {
    if (typeof change === 'number') {
      // Visible scoreboard rows always alias the current visible unit.
      const row = visible?.get(change) ?? byId.get(change)
      if (!row) throw new Error('Unknown entity')
      return row
    }
    if (!Array.isArray(change)) {
      if (!identifier(change.id)) throw Error('Invalid entity')
      if (unit) checkUnit(change as unknown as Unit)
      return change
    }
    const [id, mask] = change
    if (unit && mask === -1) return unpackUnit(change) as unknown as T
    if (!serial(mask) || mask >= 1 << frequent.length) throw Error('Invalid patch mask')
    const prev = byId.get(id)
    if (!prev) throw new Error('Unknown baseline')
    const row = { ...prev } as Record<string, unknown>
    let j = 2
    for (let bits = mask; bits; bits &= bits - 1) {
      const index = 31 - Math.clz32(bits & -bits)
      row[frequent[index]] = unpackField(frequent[index], change[j++])
    }
    if (j > change.length || change.length > j + 1) throw Error('Invalid patch length')
    if (j < change.length) {
      const extra = change[j] as Record<string, unknown>
      if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw Error('Invalid patch')
      for (const key in extra) {
        if (key === 'id' || key === '__proto__' || key === 'constructor' || key === 'prototype')
          throw Error('Invalid patch field')
        row[key] = extra[key]
      }
    }
    if (unit) checkUnit(row as unknown as Unit)
    return row as T
  })
}

export function expand(previous: Frame, delta: Delta): Frame {
  const { base, units, roster, walls, zones, shots, events, ...rest } = delta
  if (base !== previous.tick) throw new Error('Missing baseline')
  checkHeader(rest)
  if (rest.mode !== previous.mode || rest.tick < base) throw Error('Wrong match')
  const next = apply(previous.units, units, true)
  const visible = new Map<number, Unit>()
  for (const u of next) visible.set(u.id, u)
  if (next.length !== visible.size) throw Error('Duplicate unit ID')
  const scores = apply(previous.roster, roster, true, visible)
  checkRoster(scores)
  return {
    ...rest,
    units: next,
    roster: scores,
    walls: apply(previous.walls, walls),
    zones: apply(previous.zones, zones),
    shots: apply(previous.shots, shots),
    events: checkEvents(apply(previous.events, events), scores, rest.time, visible),
  }
}

// Keep the UI, match logic and observer API on ordinary Frame objects. Only
// the WebSocket boundary knows the packed layout of a fresh baseline.
export function encodeReply(reply: Reply): string {
  if (reply.type !== 'frame' && reply.type !== 'broadcast') return JSON.stringify(reply)
  const frame = reply.frame
  const seen = new Set(frame.units.map((u) => u.id))
  return JSON.stringify({
    ...reply,
    frame: {
      ...frame,
      units: frame.units.map(packUnit),
      roster: frame.roster.map((u) => (seen.has(u.id) ? u.id : packUnit(u))),
    },
  })
}

export function decodeReply(data: string): Reply {
  const reply = JSON.parse(data)
  if (typeof reply?.type !== 'string') throw Error('Invalid reply type')
  if (reply.type.startsWith('queue:')) checkQueueReply(reply)
  if (reply.type === 'hello') {
    const token = reply.ttsToken
    return typeof token === 'string' && /^[A-Za-z0-9_-]{32}$/.test(token)
      ? { type: 'hello', ttsToken: token }
      : { type: 'hello' }
  }
  if (reply.type === 'room' || (reply.type === 'watch' && reply.room !== undefined)) checkRoom(reply.room)
  if ((reply.type === 'frame' || reply.type === 'delta') && !serial(reply.ack)) throw Error('Invalid acknowledgement')
  if (reply.type === 'frame' && !identifier(reply.id)) throw Error('Invalid seat')
  if (reply.type === 'frame' || reply.type === 'broadcast') {
    const f = reply.frame
    checkHeader(f)
    const unitById = new Map<number, Unit>()
    f.units = f.units.map((row: Patch) => {
      const u = unpackUnit(row)
      unitById.set(u.id, u)
      return u
    })
    if (unitById.size !== f.units.length) throw Error('Duplicate unit ID')
    f.roster = f.roster.map((row: Patch | number) => {
      if (typeof row !== 'number') return unpackUnit(row)
      const u = unitById.get(row)
      if (!u) throw Error('Unknown scoreboard reference')
      return u
    })
    checkRoster(f.roster)
    checkEvents(f.events, f.roster, f.time, unitById)
  }
  return reply
}
