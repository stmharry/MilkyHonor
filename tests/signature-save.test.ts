import assert from 'node:assert/strict'
import test from 'node:test'
import { decode, defaults, MAX_BYTES, maxHistory, Profile, type Save } from '../src/meta/profile.ts'
import { signatureOf } from '../src/sim/looks.ts'
import { ACCESSORIES, HERO_IDS, RECALLS, SIGNATURES, SKINS } from '../src/sim/types.ts'

const account = () => new Profile({ getItem: () => null, setItem: () => {} }, 'account')
const inventory = [...new Set([...SKINS, ...ACCESSORIES, ...Object.values(SIGNATURES), ...RECALLS])]

test('a full v1 roster, inventory and match history fit the existing save and account limit', (t) => {
  const save: Save = { ...account().save, owned: inventory, stars: 38, coins: 12800 }
  for (const [i, hero] of HERO_IDS.entries()) {
    const gear = defaults(hero)
    const signature = signatureOf(hero)
    save.heroes[hero] = {
      ...gear,
      build: gear.build.reverse(),
      preset: 3,
      skin: i % 2 ? 'firstLight' : 'silverMist',
      ...(signature && { signature }),
      recall: RECALLS[1 + (i % (RECALLS.length - 1))],
      head: 'sprout',
      face: 'pacifier',
      back: 'sticker',
    }
  }
  save.history = Array.from({ length: maxHistory }, (_, i) => ({
    at: 1790000000000 - i * 1800000,
    hero: HERO_IDS[i % HERO_IDS.length],
    mode: 'classic',
    ranked: true,
    won: false,
    seconds: 1280,
    kills: 14,
    deaths: 10,
    assists: 23,
    medal: 'SVP',
    delta: -1,
    protected: false,
    reward: 50,
  }))
  const raw = JSON.stringify(save)
  t.diagnostic(`Full profile uses ${Buffer.byteLength(raw)} of ${MAX_BYTES} bytes`)
  assert.ok(Buffer.byteLength(raw) <= MAX_BYTES)
  assert.deepEqual(decode(raw), save)
  const p = account()
  assert.ok(p.acceptCloud(save))
  assert.equal(p.encode(), raw)
})

test('all signature owners and every universal recall round-trip, with no cross-hero equip', () => {
  const p = account()
  p.managed = true
  assert.ok(p.acceptCloud({ ...p.save, owned: inventory }))
  for (const hero of HERO_IDS) {
    for (const [owner, signature] of Object.entries(SIGNATURES)) {
      const before = p.encode()
      const gear = { ...defaults(hero), signature }
      const raw = JSON.stringify({ ...p.save, heroes: { [hero]: gear } })
      assert.equal(!!decode(raw), owner === hero)
      assert.equal(p.equip(hero, gear), owner === hero)
      if (hero !== owner) assert.equal(p.encode(), before)
    }
    for (const recall of RECALLS) {
      const look = { recall, signature: signatureOf(hero), skin: 'mint', back: 'chain' } as const
      assert.ok(p.equip(hero, look))
      assert.equal(p.loadout(hero).recall ?? 'classic', recall)
      assert.equal(p.loadout(hero).signature, signatureOf(hero))
    }
  }
  assert.deepEqual(decode(p.encode()), p.save)
})

test('unknown, malformed, duplicate, misplaced or unowned items fail the entire save', () => {
  const p = account()
  const gear = { ...defaults('frog'), signature: 'pondSovereign', recall: 'seasonGlory' } as const
  const save = { ...p.save, owned: inventory, heroes: { frog: gear } }
  assert.ok(p.acceptCloud(save))
  const before = p.encode()
  for (const id of ['none', 'unknown', 'constructor', '__proto__', ['starGate'], null, 1, 'neonVortex']) {
    assert.equal(decode(JSON.stringify({ ...save, owned: [...inventory, id] })), undefined)
  }
  for (const id of [gear.signature, gear.recall]) {
    assert.equal(
      decode(JSON.stringify({ ...save, owned: inventory.filter((item) => item !== id) })),
      undefined,
    )
  }
  for (const patch of [
    { skin: 'pondSovereign' },
    { head: 'seasonGlory' },
    { signature: 'classic' },
    { signature: 'seasonGlory' },
    { recall: 'pondSovereign' },
    { recall: 'gold' },
    { accessory: 'exam' },
    { hero: 'frog' },
  ]) {
    const invalid = { ...save, heroes: { frog: { ...gear, ...patch } } }
    assert.equal(decode(JSON.stringify(invalid)), undefined)
    assert.equal(p.acceptCloud(invalid as Save), false)
    assert.equal(p.encode(), before)
  }
})

test('a full outfit can be replaced and cleared without changing the personal build, preset or runes', () => {
  const p = account()
  p.managed = true
  assert.ok(p.acceptCloud({ ...p.save, owned: inventory }))
  const hero = 'mai'
  const look = {
    skin: 'firstLight',
    signature: 'frostByte',
    recall: 'goldenLotus',
    head: 'exam',
    face: 'pixel',
    back: 'wings',
  } as const
  assert.ok(p.equip(hero, look))
  const build = defaults(hero).build.reverse()
  assert.ok(p.prepare(hero, build, ['haste', 'magic', 'guard']))
  assert.ok(p.choosePreset(hero, 2))
  const plan = { build, runes: ['haste', 'magic', 'guard'], preset: 2 }
  assert.deepEqual(p.save.heroes[hero], { ...plan, ...look })
  assert.ok(p.equip(hero, { skin: 'mint', recall: 'neonVortex' }))
  assert.deepEqual(p.save.heroes[hero], { ...plan, skin: 'mint', recall: 'neonVortex' })
  assert.ok(p.equip(hero, {}))
  assert.deepEqual(p.save.heroes[hero], { ...plan, skin: 'classic' })
  const before = p.encode()
  assert.ok(p.equip(hero, { recall: 'classic' }))
  assert.equal(p.encode(), before)
})
