import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  readBuffs,
  readRecap,
  readState,
  readStats,
  writeBuffs,
  writeRecap,
  writeState,
  writeStats,
} from '../src/net/binary-fields.ts'
import { Reader, Writer } from '../src/net/binary-io.ts'
import { statuses } from '../src/net/vocabulary.ts'
import type { DamageCause, DamageRow, DeathRecap, Kind, Stats, Unit } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

function encode<T>(write: (w: Writer, value: T) => void, value: T) {
  const w = new Writer()
  write(w, value)
  return w.finish()
}

function decode<T>(read: (r: Reader) => T, bytes: Uint8Array) {
  const r = new Reader(bytes)
  const value = read(r)
  r.done()
  return value
}

// Duplicate the first entry of a one-element record, keeping the packet well framed.
function duplicate(bytes: Uint8Array) {
  assert.equal(bytes[0], 1)
  return Uint8Array.of(2, ...bytes.subarray(1), ...bytes.subarray(1))
}

const base = unit(1, 'melee', 0, { x: 0, z: 0 }).stats

test('stats omit zeros, keep whole values compact and quantize each position independently', () => {
  const empty = Object.fromEntries(Object.keys(base).map((k) => [k, 0])) as unknown as Stats
  assert.deepEqual(encode(writeStats, empty), Uint8Array.of(0))
  assert.deepEqual(decode(readStats, Uint8Array.of(0)), empty)
  const bytes = encode(writeStats, base)
  assert.ok(bytes.length <= 18)
  assert.deepEqual(decode(readStats, bytes), base)
  const full: Stats = {
    ...base,
    hp: 1234.56,
    mp: 400.04,
    ap: 153.7026,
    speed: 7.1234,
    interval: 0.6489,
    crit: 0.12,
    haste: 200_000,
    flatCdr: 0.5,
    lifesteal: 0.14,
    spellVamp: 0.071,
    penetration: 20,
    magicPen: 15,
    percentPen: 0.35,
    percentMagicPen: 0.4,
    tenacity: 0.2,
  }
  const rounded = { ...full, hp: 1234.6, mp: 400, ap: 153.703, speed: 7.123, interval: 0.649 }
  const packed = encode(writeStats, full)
  assert.deepEqual(decode(readStats, packed), rounded)
  assert.deepEqual(encode(writeStats, rounded), packed)
  assert.equal(decode(readStats, encode(writeStats, { ...base, hp: 0.002 })).hp, 0.1)
})

test('stats reject invalid haste and flat cooldown before rounding, omitted fields and malformed masks', () => {
  for (const haste of [-1, 0.0001, '8', null, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => encode(writeStats, { ...base, haste } as Stats))
  for (const flatCdr of [-0.0001, '0.5', undefined, null, Infinity])
    assert.throws(() => encode(writeStats, { ...base, flatCdr } as Stats))
  assert.throws(() => encode(writeStats, { ...base, ad: NaN }))
  const w = new Writer()
  w.uint(2 ** Object.keys(base).length)
  assert.throws(() => readStats(new Reader(w.finish())))
  assert.throws(() => readStats(new Reader(Uint8Array.of(1, 0)))) // explicit zero
  assert.throws(() => readStats(new Reader(Uint8Array.of(1)))) // missing HP
  const bad = new Writer()
  bad.uint(1 << 13) // flatCdr
  bad.int(-2)
  assert.throws(() => readStats(new Reader(bad.finish())))
})

test('unit state covers kit aliases, equipment and bridge timers, plus per-source counters', () => {
  const state: Unit['state'] = {
    streak: 0,
    multi: 1,
    lastKill: 42.5,
    lock: 0,
    heroCombatAt: 3.55,
    aramLeftBase: 1,
    node: -1,
    angry: 9.4,
    offender: 1,
    ramp: 0,
    aggro: 3,
    contested: 5,
    epic0: 10,
    epic1: 5.1,
    lastSide0: 8,
    lastSide1: 10,
    frogIdle: 0.05,
    frogReady: 1,
    powderNext: 4,
    beanRun: 0.85,
    sigmaAt: 12,
    sigmaBeats: 2,
    dogBites: 1,
    dogPrey: 234,
    catNext: 8,
    catMarked: 1,
    catWindow: 12.6,
    rabbitReady: 8,
    rabbitDashes: 3,
    rabbitRelay: 1,
    roosterCount: 2,
    fishJet: 8,
    teaDecoy: 642,
    littleEcho: 4,
    eggShell: 16,
    veilReady: 3,
    veilInside: 1,
    veilAmbush: 0,
    veilBrushCd: 5.2,
    bottleDrops: 1,
    tricksterDose: 3,
    maiBrush: -1.9,
    maiShakeUntil: 5.6,
    shellUses: 1,
    volt: 2,
    siphonFx: 4.65,
    engineTicks: 239,
    phantomHits: 2,
    chin: 3,
    privateCounter: 19,
    hiddenCounter: 17,
    private: 8,
    slapTarget8: 23,
  }
  for (const slot of [0, 1, 2]) {
    state['readyAt' + slot] = 22.221
    state['recastUntil' + slot] = 20
  }
  for (const item of ['chin', 'lich', 'frostgrip', 'runeblade']) state[item + 'Cast'] = 2
  for (const key of [
    'chin',
    'lich',
    'frostgrip',
    'runeblade',
    'shell',
    'preserve',
    'heart',
    'double',
    'echo',
    'dawnlight',
    'leechplate',
    'ferment',
    'oven',
    'chalice',
    'fiery',
    'longnight',
    'cauldron',
    'vampblade',
    'rabble',
    'aidKit',
    'wake',
    'comet',
    'chain',
    'bunker',
    'frost',
    'curse',
    'matter',
    'evil',
  ])
    state[key + 'At'] = 9.125
  for (const key of ['engine', 'deft', 'duality', 'symphony', 'tapDancer']) state[key + 'Until'] = 8.5
  for (const prefix of [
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
  ]) {
    state[prefix + 1] = 1
    state[prefix + 937] = 4.025
  }
  const bytes = encode(writeState, state)
  assert.deepEqual(decode(readState, bytes), state)
  assert.equal(encode(writeState, { frogReady: 1 }).length, 3)
  assert.equal(encode(writeState, { maskFrom3: 1 }).length, 4)
})

test('state normalizes to thousandths, keeps zero keys and excludes symbol-backed history', () => {
  const counters = { frogIdle: 1.9999, beanRun: 0.1236, maiBrush: -0.2002, lock: 0 }
  const state = { ...counters, [Symbol('longnight')]: [{ at: 3, fraction: 0.1 }] }
  const bytes = encode(writeState, state)
  assert.deepEqual(bytes, encode(writeState, { frogIdle: 2, beanRun: 0.124, maiBrush: -0.2, lock: 0 }))
  assert.deepEqual(decode(readState, bytes), { frogIdle: 2, beanRun: 0.124, maiBrush: -0.2, lock: 0 })
})

test('state keys are bounded, canonical and unique on the wire', () => {
  for (const key of [
    '__proto__',
    'constructor',
    'toString',
    'unknown',
    'from',
    'from0',
    'aid01',
    'aid-1',
    'maskFrom1.0',
    'slap1x',
    'from9007199254740992',
    'from' + '1'.repeat(100),
    'readyAt3',
    'lastSide2',
  ])
    assert.throws(() => encode(writeState, { [key]: 1 }), key)
  for (const value of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => encode(writeState, { streak: value }))
  assert.throws(() => encode(writeState, { node: NaN }))
  assert.throws(() => encode(writeState, Object.create({ lock: 1 })))
  const huge = Object.fromEntries(Array.from({ length: 129 }, (_, i) => ['from' + (i + 1), 1]))
  assert.throws(() => encode(writeState, huge))
  for (const key of ['lock', 'from3']) {
    const repeated = duplicate(encode(writeState, { [key]: 1 }))
    assert.throws(() => readState(new Reader(repeated)), /Duplicate/)
  }
  const zero = encode(writeState, { from3: 1 })
  zero[2] = 0
  assert.throws(() => readState(new Reader(zero)))
  assert.throws(() => readState(new Reader(Uint8Array.of(1, 127, 0))))
  assert.throws(() => readState(new Reader(Uint8Array.of(1, 128, 1)))) // fractional streak
  assert.throws(() => readState(new Reader(Uint8Array.of(129, 1))))
})

test('buff deadlines use absolute milliseconds with a separate permanent aura marker', () => {
  const buffs: Unit['buffs'] = {}
  for (const key of statuses) buffs[key] = { source: 8, until: 48.125, value: 1 }
  buffs.polar = { source: 1, until: Number.MAX_SAFE_INTEGER, value: 1 }
  buffs.stun = { source: 9, until: 0, value: 0 }
  buffs.slow = { source: 221, until: 7.1236, value: 0.3333 }
  assert.deepEqual(decode(readBuffs, encode(writeBuffs, buffs)), {
    ...buffs,
    slow: { source: 221, until: 7.124, value: 0.333 },
  })
  const buff = buffs.slow
  for (const patch of [{ source: 0 }, { source: 1.5 }, { until: -0.0001 }, { until: Infinity }, { value: NaN }])
    assert.throws(() => encode(writeBuffs, { slow: { ...buff, ...patch } }))
  assert.throws(() => encode(writeBuffs, Object.fromEntries([['__proto__', buff]])))
  const repeated = duplicate(encode(writeBuffs, { slow: buff }))
  assert.throws(() => readBuffs(new Reader(repeated)), /Duplicate/)
  assert.throws(() => readBuffs(new Reader(Uint8Array.of(statuses.length + 1))))
  assert.throws(() => readBuffs(new Reader(Uint8Array.of(1, 255, 1, 1, 0))))
})

test('every damage cause has an enum entry, including rows without a hero or skill slot', () => {
  const examples = {
    basic: 'hero',
    skill: 'hero',
    tower: 'tower',
    minion: 'melee',
    jungle: 'boar',
    item: 'hero',
    spell: 'hero',
  } satisfies Record<DamageCause, Kind>
  const rows = (Object.keys(examples) as DamageCause[]).map((via, i): DamageRow => {
    const kind = examples[via]
    const row: DamageRow = { kind, via, source: i + 1, amount: 1 }
    if (kind === 'hero') row.hero = 'frog'
    return row
  })
  const recap = { at: 0, total: rows.length, rows }
  assert.deepEqual(decode(readRecap, encode(writeRecap, recap)), recap)
})

test('damage recaps retain row order, distinct slots, source IDs and fractional loss', () => {
  const hit = { source: 2, kind: 'hero', hero: 'mouse', via: 'skill', amount: 5.125 } as const
  const recap: DeathRecap = {
    at: 31.2001,
    total: 145.6249,
    rows: [
      { source: 47, kind: 'tower', via: 'tower', amount: 130.25 },
      { ...hit, slot: 2 },
      { ...hit, slot: 0 },
      { ...hit, slot: 1, amount: 5.1254 },
    ],
  }
  const bytes = encode(writeRecap, recap)
  assert.deepEqual(decode(readRecap, bytes), {
    at: 31.2,
    total: 145.625,
    rows: [recap.rows[0], { ...hit, slot: 2 }, { ...hit, slot: 0 }, { ...hit, slot: 1 }],
  })
  for (let i = 0; i < bytes.length; i++) assert.throws(() => readRecap(new Reader(bytes.subarray(0, i))))
  for (const patch of [{ source: 0 }, { amount: -1 }, { kind: 'bad' }, { hero: 'bad' }, { via: 'bad' }, { slot: 3 }])
    assert.throws(() => encode(writeRecap, { ...recap, rows: [{ ...hit, ...patch } as DamageRow] }))
  assert.throws(() => encode(writeRecap, { ...recap, rows: Array(129).fill(hit) }))
  assert.throws(() => readRecap(new Reader(Uint8Array.of(0, 0, 129, 1))))
  const invalid = encode(writeRecap, { ...recap, rows: [recap.rows[0]] })
  invalid[invalid.length - 1] = 8
  assert.throws(() => readRecap(new Reader(invalid)))
})
