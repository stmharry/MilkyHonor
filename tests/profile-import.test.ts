import assert from 'node:assert/strict'
import test from 'node:test'
import { decode, defaults, MAX_BYTES, prices, Profile, SAVE_KEY } from '../src/meta/profile.ts'
import { ACCESSORIES, SKINS, SLOT_ITEMS, type Look } from '../src/sim/types.ts'

function storage(raw: string | null = null, expectedKey = SAVE_KEY) {
  return {
    getItem(key: string) {
      assert.equal(key, expectedKey)
      return raw
    },
    setItem(key: string, value: string) {
      assert.equal(key, expectedKey)
      raw = value
    },
  }
}

test('v1 backups preserve optional selections and write compact JSON', () => {
  const source = new Profile(storage())
  assert.ok(source.equip('frog', { skin: 'classic', back: 'frame' }))
  assert.ok(source.choosePreset('frog', 1))
  const store = storage()
  const profile = new Profile(store)
  assert.ok(profile.restore(JSON.stringify(source.save, null, 2)))
  assert.equal(store.getItem(SAVE_KEY), source.encode())
  assert.deepEqual(new Profile(store).save, source.save)
  assert.ok(profile.restore(new Profile(storage()).encode()))
})

test('all original accessories migrate on load and import, with only the new slots exported', () => {
  const legacy = {
    exam: 'head', boba: 'head', shades: 'face', pacifier: 'face',
    frame: 'back', chain: 'back', sticker: 'back',
  }
  const save = {
    ...new Profile(storage()).save,
    coins: 905, stars: 36, protection: 70, owned: ['classic', 'mint', ...Object.keys(legacy)],
    history: [{
      at: 1700000000000, hero: 'frog', mode: 'classic', ranked: true, won: true, seconds: 128,
      kills: 5, deaths: 1, assists: 3, medal: 'MVP', delta: 1, protected: false, reward: 100,
    }],
  }
  const gear = {
    skin: 'mint', build: defaults('frog').build.reverse(), runes: ['guard', 'speed', 'force'], preset: 2,
  }
  for (const [accessory, slot] of Object.entries(legacy)) {
    const raw = JSON.stringify({ ...save, heroes: { frog: { ...gear, accessory } } })
    const expected = { ...save, heroes: { frog: { ...gear, [slot]: accessory } } }
    const loaded = new Profile(storage(raw))
    assert.deepEqual(loaded.save, expected)
    assert.deepEqual(JSON.parse(loaded.encode()), expected)
    const store = storage()
    const imported = new Profile(store)
    assert.ok(imported.restore(raw))
    assert.deepEqual(JSON.parse(store.getItem(SAVE_KEY)!), expected)
    assert.deepEqual(new Profile(store).save, expected)
  }
})

test('every owned coating and accessory survives a three-slot account save and reload', () => {
  const store = storage(null, 'account')
  const profile = new Profile(store, 'account')
  assert.ok(profile.acceptCloud({ ...profile.save, owned: [...SKINS, ...ACCESSORIES] }))
  const { head, face, back } = SLOT_ITEMS
  for (const [i, skin] of SKINS.entries()) {
    const look = { skin, head: head[i % head.length], face: face[i % face.length], back: back[i % back.length] }
    assert.equal(profile.cost(look), 0)
    assert.ok(profile.equip('frog', look))
    assert.deepEqual(new Profile(store, 'account').loadout('frog'), { ...defaults('frog'), ...look })
  }
})

test('invalid slots, locked pieces and ambiguous legacy entries never replace a working save', () => {
  const store = storage()
  const profile = new Profile(store)
  assert.ok(profile.equip('frog', { back: 'frame' }))
  const before = profile.encode()
  const gear = defaults('dog')
  const owned = [...SKINS, ...ACCESSORIES]
  const full = { skin: 'gold', head: 'crown', face: 'shades', back: 'chain' }
  const reject = (patch: object, unlocks = owned) => {
    const raw = JSON.stringify({
      ...profile.save, owned: unlocks,
      heroes: { frog: { ...defaults('frog'), accessory: 'frame' }, dog: { ...gear, ...patch } },
    })
    assert.equal(decode(raw), undefined, raw)
    assert.equal(profile.restore(raw), false)
    assert.equal(profile.encode(), before)
    assert.equal(store.getItem(SAVE_KEY), before)
    const badStore = storage(raw)
    assert.equal(new Profile(badStore).status, 'corrupt')
    assert.equal(badStore.getItem(SAVE_KEY), raw)
  }
  for (const item of Object.values(full)) reject(full, owned.filter((id) => id !== item))
  reject({ accessory: 'exam' }, owned.filter((id) => id !== 'exam'))
  for (const patch of [
    { accessory: 'exam', head: 'exam' }, { accessory: 'exam', face: 'shades' },
    { accessory: 'exam', back: 'frame' }, { accessory: 'crown' }, { accessory: 'mint' },
    { skin: undefined }, { skin: 'exam' }, { head: 'shades' }, { face: 'chain' }, { back: 'exam' },
    { head: 'crown', face: 'crown' }, { head: 'gold' }, { back: 'none' },
  ]) reject(patch)
  for (const key of ['skin', 'head', 'face', 'back', 'accessory', 'signature', 'recall']) {
    for (const value of [null, 0, false, [], {}, '', '__proto__', 'constructor', 'toString']) reject({ [key]: value })
  }
})

test('outfits spend once for missing pieces, preserve the active plan and clear removed slots', () => {
  const store = storage()
  const profile = new Profile(store)
  assert.ok(profile.prepare('frog', defaults('frog').build.reverse(), ['magic', 'guard', 'speed']))
  assert.ok(profile.choosePreset('frog', 2))
  const gear = structuredClone(profile.save.heroes.frog!)
  const look = { skin: 'gold', head: 'crown', face: 'shades', back: 'chain' } as const
  const cost = prices.gold + prices.crown + prices.chain
  assert.equal(profile.cost(look), cost + prices.shades)
  const funded = (coins: number) => JSON.stringify({ ...profile.save, owned: ['classic', 'shades'], coins })
  assert.ok(profile.restore(funded(cost - 1)))
  assert.equal(profile.cost(look), cost)
  const before = profile.encode()
  assert.equal(profile.equip('frog', look), false)
  assert.equal(profile.encode(), before)
  assert.equal(store.getItem(SAVE_KEY), before)
  assert.ok(profile.restore(funded(cost)))
  assert.ok(profile.equip('frog', look))
  assert.equal(profile.save.coins, 0)
  assert.deepEqual(profile.save.owned, ['classic', 'shades', 'gold', 'crown', 'chain'])
  assert.deepEqual(profile.save.heroes.frog, { ...gear, ...look })
  assert.equal(profile.cost(look), 0)
  assert.ok(profile.equip('dog', profile.loadout('frog')))
  assert.deepEqual(profile.save.heroes.dog, { ...defaults('dog'), ...look })
  assert.ok(profile.equip('frog', { face: 'shades' }))
  assert.deepEqual(profile.save.heroes.frog, { ...gear, face: 'shades' })
  assert.deepEqual(new Profile(store).save, profile.save)
})

test('live outfit changes refuse legacy, inherited and wrong-slot items even when affordable', () => {
  const store = storage()
  const profile = new Profile(store)
  assert.ok(profile.restore(JSON.stringify({ ...profile.save, coins: 10000 })))
  const before = profile.encode()
  for (const look of [
    { accessory: 'exam' }, { head: 'exam', accessory: 'exam' }, { skin: 'toString' },
    { head: 'chain' }, { face: 'crown' }, { back: 'shades' }, { head: 'boba', back: null },
    Object.create({ head: 'exam' }), Object.create({ skin: 'gold' }),
    Object.create({ signature: 'pondSovereign' }), Object.create({ recall: 'starGate' }),
  ]) {
    assert.equal(profile.cost(look as Look), Infinity)
    assert.equal(profile.equip('frog', look as Look), false)
    assert.equal(profile.encode(), before)
    assert.equal(store.getItem(SAVE_KEY), before)
  }
})

test('UTF-8 size is checked before parsing, including storage and restore', (t) => {
  const raw = new Profile(storage()).encode()
  assert.ok(decode(raw.padEnd(MAX_BYTES)))
  // The v1 schema has only ASCII values. Observe parsing separately from validation.
  const json = JSON.stringify('界😀')
  const boundary = json.padEnd(json.length + MAX_BYTES - Buffer.byteLength(json))
  const parse = t.mock.method(JSON, 'parse')
  assert.equal(decode(boundary), undefined)
  assert.equal(parse.mock.callCount(), 1)
  const oversized = boundary + ' '
  const store = storage(oversized)
  const profile = new Profile(store)
  assert.equal(profile.status, 'corrupt')
  assert.equal(profile.restore(oversized), false)
  assert.equal(parse.mock.callCount(), 1)
  assert.equal(profile.encode(), raw)
  assert.equal(store.getItem(SAVE_KEY), oversized)
})

test('only declared fields, roster keys and equipment values are accepted', () => {
  const profile = new Profile(storage())
  assert.ok(profile.choosePreset('frog', 0))
  const save = profile.save
  const gear = save.heroes.frog!
  for (const key of ['constructor', 'prototype', '__proto__', 'toString', 'unknown']) {
    for (const candidate of [
      { ...save, [key]: true },
      { ...save, heroes: { [key]: gear } },
      { ...save, heroes: { frog: { ...gear, [key]: true } } },
      { ...save, heroes: { frog: { ...gear, skin: key } }, owned: ['classic', key] },
      { ...save, heroes: { frog: { ...gear, build: [key, ...gear.build.slice(1)] } } },
    ]) assert.equal(decode(JSON.stringify(candidate)), undefined)
  }
  assert.equal(decode(JSON.stringify({ ...save, version: 2 })), undefined)
})
