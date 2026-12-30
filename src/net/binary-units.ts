import {
  HERO_IDS,
  LANES,
  RECALLS,
  RUNES,
  SIGNATURES,
  SKINS,
  SLOT_ITEMS,
  SPELLS,
  type Score,
  type Side,
  type Unit,
} from '../sim/types.ts'
import { unit } from '../sim/units.ts'
import { type Reader, type Writer } from './binary-io.ts'
import {
  readBuffs,
  readRecap,
  readState,
  readStats,
  writeBuffs,
  writeRecap,
  writeState,
  writeStats,
} from './binary-fields.ts'
import { scoreFields, type UnitField, type UnitPatch } from './delta.ts'
import { angle, facing } from './projection.ts'
import { augmentIds, itemIds, kinds } from './vocabulary.ts'
import { checkUnit, identifier } from './wire.ts'

// The common mask is one byte for motion alone. Index order is wire ABI.
// Kind, team and hero are immutable for the lifetime of an entity ID.
export const fields = [
  'x',
  'z',
  'dir',
  'hp',
  'attackCd',
  'lastHitAt',
  'lastAttackAt',
  'score',
  'moving',
  'target',
  'mp',
  'state',
  'buffs',
  'cd',
  'gold',
  'xp',
  'lastCastAt',
  'lastSlot',
  'shield',
  'stats',
  'items',
  'expires',
  'level',
  'spellCd',
  'healCd',
  'activeCd',
  'shieldUntil',
  'deadUntil',
  'recallUntil',
  'owner',
  'r',
  'lane',
  'name',
  'bot',
  'spawn',
  'tier',
  'build',
  'runes',
  'spell',
  'head',
  'face',
  'back',
  'skin',
  'signature',
  'recall',
  'recap',
  'statScale',
  'hats',
  'augments',
  'offer',
  'augmentStacks',
  'dualityAttacks',
  'adaptiveStat',
  'rerolls',
] as const satisfies readonly UnitField[]
type Field = (typeof fields)[number]
export const unitLayoutComplete: Exclude<UnitField, Field | 'hero' | 'kind' | 'team'> extends never ? true : never =
  true
const index = new Map(fields.map((k, i) => [k, i]))
const optional = fields.indexOf('head')
const signatures = Object.values(SIGNATURES)
const adaptive = ['ad', 'ap'] as const

function writeList(w: Writer, table: readonly string[], list: readonly string[], max: number) {
  if (!Array.isArray(list) || list.length > max) throw Error('Invalid loadout length')
  w.uint(list.length)
  for (const id of list) w.enum(table, id)
}
function readList<T extends string>(r: Reader, table: readonly T[], max: number) {
  const list: T[] = []
  for (let i = r.uint(max); i; --i) list.push(r.enum(table))
  return list
}

// Most combat values are whole numbers. Preserve thousandths on the
// occasional fractional hit, shield or regeneration correction.
function amount(w: Writer, n: number) {
  w.uint(Number.isInteger(n) ? 2 * n : 2 * Math.round(n * 1000) + 1)
}
function takeAmount(r: Reader) {
  const n = r.uint()
  return n % 2 ? (n - 1) / 2000 : n / 2
}

function writeScore(w: Writer, score: Partial<Score>, full: boolean) {
  let mask = 0
  for (let i = 0; i < scoreFields.length; i++) {
    const k = scoreFields[i]
    if (score[k] !== undefined && (!full || score[k] || k === 'highlights')) mask |= 1 << i
  }
  w.uint(mask)
  for (let bits = mask; bits; bits &= bits - 1) {
    const i = 31 - Math.clz32(bits & -bits)
    const n = score[scoreFields[i]]!
    if (i === 9 && (!Number.isSafeInteger(n) || n > 7 || n < 0)) throw Error('Invalid score highlights')
    if (i === 0 || i === 1 || i === 4 || i === 5) amount(w, n)
    else w.uint(n)
  }
}
function readScore(r: Reader) {
  const score: Partial<Score> = {}
  for (let bits = r.uint((1 << scoreFields.length) - 1); bits; bits &= bits - 1) {
    const i = 31 - Math.clz32(bits & -bits)
    score[scoreFields[i]] = i === 0 || i === 1 || i === 4 || i === 5 ? takeAmount(r) : i === 9 ? r.uint(7) : r.uint()
  }
  return score
}

// Zero clears a timer. Nonzero deadlines are absolute match milliseconds.
function deadline(w: Writer, left: number, now: number) {
  if (!(left >= 0)) throw Error('Invalid cooldown')
  w.uint(left === 0 ? 0 : now + Math.max(1, Math.round(left * 1000)))
}
function remaining(r: Reader, now: number) {
  return Math.max(0, r.uint() - now) / 1000
}
function writeField(w: Writer, u: UnitPatch, key: Field, now: number, full: boolean) {
  switch (key) {
    case 'x':
    case 'z':
      return w.coord(u[key]!)
    case 'dir':
      return w.byte(angle(u.dir!))
    case 'spawn':
      return w.point(u.spawn!)
    case 'hp':
    case 'mp':
    case 'shield':
    case 'r':
      return amount(w, u[key]!)
    case 'lastHitAt':
    case 'lastAttackAt':
    case 'lastCastAt':
      return w.int(now - Math.round(u[key]! * 1000))
    case 'expires':
    case 'recallUntil':
    case 'shieldUntil':
    case 'deadUntil':
      return w.uint(Math.round(u[key]! * 1000))
    case 'attackCd':
    case 'spellCd':
    case 'healCd':
    case 'activeCd':
      return deadline(w, u[key]!, now)
    case 'cd':
      if (u.cd!.length !== 3) throw Error('Invalid cooldown length')
      for (const left of u.cd!) deadline(w, left, now)
      return
    case 'level':
    case 'tier':
    case 'gold':
    case 'xp':
    case 'target':
    case 'owner':
    case 'lastSlot':
    case 'hats':
    case 'rerolls':
    case 'dualityAttacks':
      return w.uint(u[key]!)
    case 'bot':
    case 'moving':
      return w.bool(u[key]!)
    case 'score':
      return writeScore(w, u.score!, full)
    case 'state':
      return writeState(w, u.state!, !full)
    case 'stats':
      return writeStats(w, u.stats!)
    case 'buffs':
      return writeBuffs(w, u.buffs!)
    case 'recap':
      return writeRecap(w, u.recap!)
    case 'name':
      return w.name(u.name!)
    case 'lane':
      return w.enum(LANES, u.lane!)
    case 'spell':
      return w.enum(SPELLS, u.spell!)
    case 'build':
    case 'items':
      return writeList(w, itemIds, u[key]!, 6)
    case 'runes':
      return writeList(w, RUNES, u.runes!, 3)
    case 'head':
    case 'face':
    case 'back':
      return w.enum(SLOT_ITEMS[key], u[key]!)
    case 'skin':
      return w.enum(SKINS, u.skin!)
    case 'signature':
      return w.enum(signatures, u.signature!)
    case 'recall':
      return w.enum(RECALLS, u.recall!)
    case 'statScale':
      for (const n of u.statScale!) w.uint(Math.round(n * 1000))
      return
    case 'augments':
      return writeList(w, augmentIds, u.augments!, 4)
    case 'adaptiveStat':
      return w.enum(adaptive, u.adaptiveStat!)
    case 'augmentStacks': {
      const stacks = Object.entries(u.augmentStacks!)
      w.uint(stacks.length)
      for (const [k, n] of stacks) {
        w.enum(augmentIds, k)
        w.uint(n)
      }
      return
    }
    case 'offer': {
      const hand = u.offer!
      w.uint(hand.level)
      w.uint(Math.round(hand.until * 1000))
      w.uint(hand.roll === undefined ? 0 : hand.roll + 1)
      writeList(w, augmentIds, hand.choices, 3)
      return
    }
  }
}

function readField(r: Reader, key: Field, now: number, full: boolean): UnitPatch[Field] {
  switch (key) {
    case 'x':
    case 'z':
      return r.coord()
    case 'dir':
      return facing(r.byte())
    case 'spawn':
      return r.point()
    case 'hp':
    case 'mp':
    case 'shield':
    case 'r':
      return takeAmount(r)
    case 'expires':
    case 'recallUntil':
    case 'shieldUntil':
    case 'deadUntil':
      return r.uint() / 1000
    case 'lastHitAt':
    case 'lastAttackAt':
    case 'lastCastAt':
      return (now - r.int()) / 1000
    case 'attackCd':
    case 'spellCd':
    case 'healCd':
    case 'activeCd':
      return remaining(r, now)
    case 'cd':
      return [remaining(r, now), remaining(r, now), remaining(r, now)]
    case 'level':
    case 'tier':
    case 'gold':
    case 'xp':
    case 'target':
    case 'owner':
    case 'hats':
    case 'rerolls':
    case 'dualityAttacks':
      return r.uint()
    case 'lastSlot':
      return r.uint(2)
    case 'bot':
    case 'moving':
      return r.bool()
    case 'score':
      return readScore(r)
    case 'state':
      return readState(r, !full)
    case 'stats':
      return readStats(r)
    case 'buffs':
      return readBuffs(r)
    case 'recap':
      return readRecap(r)
    case 'name':
      return r.name()
    case 'lane':
      return r.enum(LANES)
    case 'spell':
      return r.enum(SPELLS)
    case 'build':
    case 'items':
      return readList(r, itemIds, 6)
    case 'runes':
      return readList(r, RUNES, 3)
    case 'head':
    case 'face':
    case 'back':
      return r.enum(SLOT_ITEMS[key])
    case 'skin':
      return r.enum(SKINS)
    case 'signature':
      return r.enum(signatures)
    case 'recall':
      return r.enum(RECALLS)
    case 'statScale':
      return [r.uint() / 1000, r.uint() / 1000]
    case 'augments':
      return readList(r, augmentIds, 4)
    case 'adaptiveStat':
      return r.enum(adaptive)
    case 'augmentStacks': {
      const stacks: NonNullable<Unit['augmentStacks']> = {}
      for (let i = r.uint(4); i; i--) {
        const id = r.enum(augmentIds)
        if (Object.hasOwn(stacks, id)) throw Error('Duplicate augment stack')
        stacks[id] = r.uint()
      }
      return stacks
    }
    case 'offer': {
      const level = r.uint(),
        until = r.uint() / 1000,
        n = r.uint()
      return { level, until, ...(n ? { roll: n - 1 } : {}), choices: readList(r, augmentIds, 3) }
    }
  }
}

const split = 28
const extended = 1 << split
function writeFields(w: Writer, row: UnitPatch, lo: number, hi: number, now: number, full: boolean) {
  w.uint(hi ? lo | extended : lo)
  if (hi) w.uint(hi)
  for (let group = 0; group < (hi ? 2 : 1); group++) {
    for (let bits = group ? hi : lo; bits; bits &= bits - 1) {
      const i = group * split + 31 - Math.clz32(bits & -bits)
      const k = fields[i]
      if (!full && i >= optional) {
        w.bool(row[k] !== null)
        if (row[k] === null) continue
      }
      writeField(w, row, k, now, full)
    }
  }
}
function readFields(r: Reader, row: UnitPatch, now: number, full: boolean) {
  const mask = r.uint(extended * 2 - 1)
  const hi = mask & extended ? r.uint(2 ** (fields.length - split) - 1) : 0
  if ((!full && !mask) || (mask & extended && !hi)) throw Error('Empty patch mask')
  for (let group = 0; group < (hi ? 2 : 1); group++) {
    for (let bits = group ? hi : mask & (extended - 1); bits; bits &= bits - 1) {
      const i = group * split + 31 - Math.clz32(bits & -bits)
      const k = fields[i]
      if (full && k === 'score') Object.assign(row.score!, readScore(r))
      else (row as Record<string, unknown>)[k] = !full && i >= optional && !r.bool() ? null : readField(r, k, now, full)
    }
  }
}
export function writePatch(w: Writer, patch: UnitPatch, now: number) {
  w.uint(patch.id)
  let lo = 0,
    hi = 0
  for (const key in patch) {
    if (key === 'id') continue
    const i = index.get(key as Field)
    if (i === undefined) throw Error('Unknown patch field')
    if (i < split) lo |= 1 << i
    else hi |= 1 << (i - split)
  }
  if (!lo && !hi) throw Error('Empty unit patch')
  writeFields(w, patch, lo, hi, now, false)
}
export function readPatch(r: Reader, now: number): UnitPatch {
  const row = { id: r.uint() }
  if (!identifier(row.id)) throw Error('Invalid patch ID')
  readFields(r, row, now, false)
  return row
}

// Full rows share the ordinary constructor's fixed defaults. No opponent's
// previous row, private state, or match history is needed to decode a spawn.
export function writeUnit(w: Writer, u: Unit, now: number) {
  checkUnit(u)
  w.uint(u.id)
  w.byte(kinds.indexOf(u.kind) + 16 * u.team)
  if (u.hero) w.enum(HERO_IDS, u.hero)
  const base = unit(u.id, u.kind, u.team, { x: 0, z: 0 })
  let lo = 0,
    hi = 0
  for (let i = 0; i < fields.length; i++) {
    const k = fields[i]
    const v = u[k]
    if (v === base[k] || (Array.isArray(v) && !v.length && Array.isArray(base[k]))) continue
    if (k === 'cd' && !u.cd.some(Boolean)) continue
    if ((k === 'state' || k === 'buffs') && !Object.keys(u[k]).length) continue
    if (k === 'score' && !Object.values(u.score).some(Boolean) && u.score.highlights === undefined) continue
    if (i < split) lo |= 1 << i
    else hi |= 1 << (i - split)
  }
  writeFields(w, u, lo, hi, now, true)
}
export function readUnit(r: Reader, now: number) {
  const id = r.uint(),
    code = r.byte()
  const kind = kinds[code & 15]
  if (code >= 48 || !kind || !identifier(id)) throw Error('Invalid unit header')
  const u = unit(id, kind, (code >> 4) as Side, { x: 0, z: 0 })
  if (kind === 'hero' || kind === 'clone') u.hero = r.enum(HERO_IDS)
  readFields(r, u, now, true)
  return checkUnit(u)
}
