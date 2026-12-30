import { HERO_IDS } from '../sim/types.ts'
import type { DamageCause, DamageRow, DeathRecap, Stats, Status, Unit } from '../sim/types.ts'
import type { Reader, Writer } from './binary-io.ts'
import { kinds, statuses } from './vocabulary.ts'

function scaled(value: number, scale = 1000) {
  if (!Number.isFinite(value)) throw Error('Invalid unit number')
  const result = Math.round(value * scale)
  if (!Number.isSafeInteger(result)) throw Error('Invalid unit number')
  return result || 0
}

function unsigned(value: number) {
  if (value < 0) throw Error('Invalid unit number')
  return scaled(value)
}

function sourceId(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw Error('Invalid unit source')
  return id
}

function keysOf(record: object, limit: number) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw Error('Invalid unit record')
  const proto = Object.getPrototypeOf(record)
  if (proto !== Object.prototype && proto !== null) throw Error('Invalid unit record')
  // Symbol properties (e.g. Longnight's private hit history) stay in the simulation.
  const keys = Object.keys(record)
  if (keys.length > limit) throw Error('Oversized unit record')
  return keys
}

// Property order defines the mask. Keep common base stats in its first two bytes.
const scales = {
  hp: 10,
  mp: 10,
  ad: 1000,
  ap: 1000,
  armor: 1000,
  mr: 1000,
  range: 1000,
  speed: 1000,
  interval: 1000,
  crit: 1000,
  critDamage: 1000,
  regen: 1000,
  haste: 1,
  flatCdr: 1000,
  lifesteal: 1000,
  spellVamp: 1000,
  penetration: 1000,
  magicPen: 1000,
  percentPen: 1000,
  percentMagicPen: 1000,
  tenacity: 1000,
} satisfies Record<keyof Stats, number>
const stats = Object.keys(scales) as (keyof Stats)[]

export function writeStats(w: Writer, s: Stats): void {
  if (!Number.isSafeInteger(s.haste) || s.haste < 0 || s.flatCdr < 0) throw Error('Invalid unit stats')
  let mask = 0
  const values: number[] = []
  for (let i = 0; i < stats.length; i++) {
    const key = stats[i]
    const scale = scales[key]
    const value = s[key]
    if (value === 0) continue
    // A low bit distinguishes a fractional stat from a compact whole number.
    if (Number.isInteger(value)) values[i] = key === 'haste' ? value : 2 * value
    else {
      let n = scaled(value, scale)
      if (key === 'hp' && value > 0 && !n) n = 1
      if (!n) continue
      values[i] = n % scale ? 2 * n + 1 : 2 * (n / scale)
    }
    mask |= 1 << i
  }
  w.uint(mask)
  for (let i = 0; i < stats.length; i++) {
    if (!(mask & (1 << i))) continue
    if (stats[i] === 'haste') w.uint(values[i])
    else w.int(values[i])
  }
}

export function readStats(r: Reader): Stats {
  const mask = r.uint(2 ** stats.length - 1)
  const result = {} as Stats
  for (let i = 0; i < stats.length; i++) {
    const key = stats[i]
    let value = 0
    if (mask & (1 << i)) {
      if (key === 'haste') value = r.uint()
      else {
        const n = r.int()
        value = n % 2 ? (n - 1) / 2 / scales[key] : n / 2
        if (n % 2 && Number.isInteger(value)) throw Error('Invalid unit stat fraction')
      }
      if (!value || (key === 'flatCdr' && value < 0)) throw Error('Invalid unit stats')
    }
    result[key] = value
  }
  return result
}

// One byte per key. Bit 7 selects thousandths, the remaining bits index
// a fixed key or a prefix followed by a positive unit ID.
const stateKeys = [
  'streak',
  'multi',
  'lastKill',
  'lock',
  'heroCombatAt',
  'aramLeftBase',
  'node',
  'angry',
  'offender',
  'ramp',
  'aggro',
  'contested',
  'epic0',
  'epic1',
  'lastSide0',
  'lastSide1',
  'recastUntil0',
  'recastUntil1',
  'recastUntil2',
  'readyAt0',
  'readyAt1',
  'readyAt2',
  // Hero kits
  'frogIdle',
  'frogReady',
  'powderNext',
  'beanRun',
  'sigmaAt',
  'sigmaBeats',
  'dogBites',
  'dogPrey',
  'catNext',
  'catMarked',
  'catWindow',
  'rabbitReady',
  'rabbitDashes',
  'rabbitRelay',
  'roosterCount',
  'fishJet',
  'teaDecoy',
  'littleEcho',
  'eggShell',
  'veilReady',
  'veilInside',
  'veilAmbush',
  'veilBrushCd',
  'bottleDrops',
  'tricksterDose',
  'maiBrush',
  'maiShakeUntil',
  // Equipment, including each spendCast pair
  'shellUses',
  'shellAt',
  'preserveAt',
  'heartAt',
  'doubleAt',
  'echoAt',
  'volt',
  'chinAt',
  'chinCast',
  'lichAt',
  'lichCast',
  'frostgripAt',
  'frostgripCast',
  'runebladeAt',
  'runebladeCast',
  'dawnlightAt',
  'leechplateAt',
  'fermentAt',
  'ovenAt',
  'chaliceAt',
  'fieryAt',
  'longnightAt',
  'siphonFx',
  'cauldronAt',
  'vampbladeAt',
  // Bridge triggers and temporary stacks
  'rabbleAt',
  'aidKitAt',
  'wakeAt',
  'cometAt',
  'phantomHits',
  'chainAt',
  'bunkerAt',
  'frostAt',
  'engineTicks',
  'engineUntil',
  'curseAt',
  'matterAt',
  'evilAt',
  'deftUntil',
  'dualityUntil',
  'symphonyUntil',
  'tapDancerUntil',
  // Snapshot and privacy fixtures
  'chin',
  'privateCounter',
  'hiddenCounter',
  'private',
]
const prefixes = [
  'from',
  'aid',
  'ambush',
  'maskFrom',
  'blazingFrom',
  'blazingLife',
  'slap',
  'soyDose',
  'soyUntil',
  'soyFog',
  'maiMarks',
  'maiUntil',
  'slapTarget',
]
const byKey = new Map(stateKeys.map((key, i) => [key, i]))
const fraction = 0x80
const maxCounters = 128
if (stateKeys.length + prefixes.length > fraction) throw Error('Too many unit state tags')

type Edits = Record<string, number | null>

export function writeState(w: Writer, state: Edits, patch = false): void {
  const keys = keysOf(state, maxCounters)
  w.uint(keys.length)
  for (const key of keys) {
    if (key.length > 32) throw Error('Invalid unit state key')
    let index = byKey.get(key)
    let id = 0
    if (index === undefined) {
      const match = /^([a-zA-Z]+)([1-9]\d{0,15})$/.exec(key)
      const prefix = match ? prefixes.indexOf(match[1]) : -1
      if (!match || prefix < 0) throw Error('Invalid unit state key')
      index = stateKeys.length + prefix
      id = sourceId(Number(match[2]))
    }
    const value = state[key]
    // Exactly zero is always integral. Fractional zero can therefore
    // represent a deletion in an edit list without taxing ordinary updates.
    if (patch && value === null) {
      w.byte(index | fraction)
      if (id) w.uint(id)
      w.byte(0)
      continue
    }
    if (value === null) throw Error('Missing unit counter')
    if (key === 'streak') {
      w.byte(index)
      w.uint(value)
      continue
    }
    let n = value
    if (!Number.isInteger(n)) {
      n = scaled(n)
      if (n % 1000) index |= fraction
      else n /= 1000
    }
    w.byte(index)
    if (id) w.uint(id)
    w.int(n)
  }
}

export function readState(r: Reader): Unit['state']
export function readState(r: Reader, patch: boolean): Edits
export function readState(r: Reader, patch = false): Edits {
  const count = r.uint(maxCounters)
  const state: Edits = {}
  for (let i = 0; i < count; i++) {
    const tag = r.byte()
    const index = tag & 0x7f
    if (index >= stateKeys.length + prefixes.length) throw Error('Invalid unit state key')
    const key = index < stateKeys.length ? stateKeys[index] : prefixes[index - stateKeys.length] + sourceId(r.uint())
    if (Object.hasOwn(state, key)) throw Error('Duplicate unit state key')
    const n = key === 'streak' ? r.uint() : r.int()
    if (patch && !n && tag & fraction) state[key] = null
    else if (tag & fraction) {
      if (key === 'streak' || n % 1000 === 0) throw Error('Invalid unit state fraction')
      state[key] = n / 1000
    } else state[key] = n
  }
  return state
}

export function writeBuffs(w: Writer, buffs: Unit['buffs']): void {
  const keys = keysOf(buffs, statuses.length) as Status[]
  w.uint(keys.length)
  for (const key of keys) {
    w.enum(statuses, key)
    const { source, until, value } = buffs[key]!
    w.uint(sourceId(source))
    // Permanent auras use MAX_SAFE_INTEGER seconds. Reserve zero for them.
    w.uint(until === Number.MAX_SAFE_INTEGER ? 0 : unsigned(until) + 1)
    w.int(scaled(value))
  }
}

export function readBuffs(r: Reader): Unit['buffs'] {
  const count = r.uint(statuses.length)
  const buffs: Unit['buffs'] = {}
  for (let i = 0; i < count; i++) {
    const key = r.enum(statuses)
    if (Object.hasOwn(buffs, key)) throw Error('Duplicate unit buff')
    const source = sourceId(r.uint())
    const deadline = r.uint()
    buffs[key] = { source, until: deadline ? (deadline - 1) / 1000 : Number.MAX_SAFE_INTEGER, value: r.int() / 1000 }
  }
  return buffs
}

const causes = [
  'basic',
  'skill',
  'tower',
  'minion',
  'jungle',
  'item',
  'spell',
] as const satisfies readonly DamageCause[]
const maxRows = 128

export function writeRecap(w: Writer, recap: DeathRecap): void {
  const { at, total, rows } = recap
  if (!Array.isArray(rows) || rows.length > maxRows) throw Error('Invalid unit recap')
  w.uint(unsigned(at))
  w.uint(unsigned(total))
  w.uint(rows.length)
  for (const { source, kind, via, amount, slot, hero } of rows) {
    w.uint(sourceId(source))
    w.enum(kinds, kind)
    w.enum(causes, via)
    w.uint(unsigned(amount))
    if (slot !== undefined && slot !== 0 && slot !== 1 && slot !== 2) throw Error('Invalid unit recap slot')
    w.byte((hero === undefined ? 0 : 4) | (slot === undefined ? 0 : slot + 1))
    if (hero !== undefined) w.enum(HERO_IDS, hero)
  }
}

export function readRecap(r: Reader): DeathRecap {
  const at = r.uint() / 1000
  const total = r.uint() / 1000
  const count = r.uint(maxRows)
  const rows: DamageRow[] = []
  for (let i = 0; i < count; i++) {
    const source = sourceId(r.uint())
    const kind = r.enum(kinds)
    const via = r.enum(causes)
    const row: DamageRow = { source, kind, via, amount: r.uint() / 1000 }
    const flags = r.byte()
    if (flags > 7) throw Error('Invalid unit recap flags')
    if (flags & 4) row.hero = r.enum(HERO_IDS)
    const slot = flags & 3
    if (slot) row.slot = (slot - 1) as 0 | 1 | 2
    rows.push(row)
  }
  return { at, total, rows }
}
