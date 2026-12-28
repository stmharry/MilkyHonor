import assert from 'node:assert/strict'
import test from 'node:test'
import { decode, defaults, Profile, SAVE_KEY } from '../src/meta/profile.ts'
import type { Frame, Team } from '../src/sim/types.ts'

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  }
}

function end(winner: Team): Frame {
  return {
    winner,
    mode: 'classic',
    time: 120,
    kills: [1, 0],
    roster: [
      {
        kind: 'hero',
        id: 1,
        hero: 'frog',
        team: 0,
        score: { kills: 1, deaths: 0, assists: 0, damage: 10, taken: 0, earned: 100, towers: 0 },
      },
    ],
  } as unknown as Frame
}

test('local rewards and purchases survive enabling managed play and seeding the account cache', () => {
  const store = storage()
  const p = new Profile(store)
  assert.equal(p.managed, false)
  p.finish(end(0), 1, false)
  assert.equal(p.save.coins, 280)
  assert.ok(p.equip('frog', { head: 'exam' }))
  assert.equal(p.save.coins, 160)
  const guest = p.encode()

  p.managed = true
  assert.ok(p.switchCache('account', p.save))
  assert.equal(p.encode(), guest)
  const look = { head: 'exam', back: 'frame' } as const
  assert.equal(p.cost(look), 100)
  assert.equal(p.equip('dog', look), false)
  assert.equal(p.encode(), guest)
  assert.ok(p.equip('dog', { head: 'exam' }))
  assert.equal(p.save.coins, 160)
  assert.ok(p.acceptCloud({ ...p.save, coins: 60, owned: ['classic', 'exam', 'frame'] }))
  assert.ok(p.equip('dog', look))
  assert.equal(p.save.coins, 60)
  assert.deepEqual(new Profile(store, 'account').loadout('dog'), { ...defaults('dog'), ...look })
  assert.ok(p.resumeGuest())
  assert.equal(p.encode(), guest)
  assert.equal(p.equip('dog', look), false)
})

test('managed imports cannot replace entitlements or cache locked outfits', () => {
  const store = storage()
  const p = new Profile(store)
  p.managed = true
  assert.ok(p.acceptCloud({ ...p.save, coins: 480, owned: ['classic', 'mint'] }))
  const before = p.encode()
  for (const patch of [
    { coins: 999 },
    { owned: ['classic', 'gold'] },
    { owned: ['classic', 'mint', 'exam'] },
  ]) {
    const raw = JSON.stringify({ ...p.save, ...patch })
    const seed = decode(raw)!
    assert.ok(seed)
    assert.equal(p.restore(raw), false)
    assert.equal(p.switchCache('new', seed), false)
    assert.equal(store.getItem('new'), null)
  }
  const locked = { ...p.save, heroes: { frog: { ...defaults('frog'), head: 'exam' as const } } }
  store.setItem('broken', JSON.stringify(locked))
  assert.equal(p.switchCache('broken'), false)
  assert.equal(p.acceptCloud(locked), false)
  assert.equal(p.encode(), before)
  assert.equal(store.getItem(SAVE_KEY), before)
  assert.ok(p.restore(JSON.stringify({ ...p.save, stars: 7 })))
  assert.equal(p.save.stars, 7)
})

test('managed practice records potential rewards while online results leave practice stars and shield intact', () => {
  const p = new Profile(storage())
  p.managed = true
  for (let i = 0; i < 2; i++) {
    const practice = p.finish(end(0), 1, true)!
    assert.equal(practice.match.delta, 1)
    assert.equal(practice.match.reward, 100)
    assert.equal(practice.onlineId, undefined)
  }
  assert.equal(p.save.protection, 100)
  const frame = end(1)
  const id = 'online-ranked-001'
  const loss = p.finish(frame, 1, true, id)!
  assert.equal(loss.onlineId, id)
  assert.equal(loss.onlineChange, undefined)
  assert.equal(loss.match.reward, 50)
  assert.equal(loss.match.ranked, false)
  assert.equal(loss.match.protected, false)
  assert.equal(loss.match.delta, 0)
  loss.onlineChange = { id, delta: -1, protected: false, afk: false, bonus: 20 }
  assert.equal(p.finish(frame, 1, true, id), loss)
  assert.equal(p.finish(end(0), 1, true, 'online-ranked-002')!.match.delta, 0)
  assert.equal(p.save.stars, 2)
  assert.equal(p.save.protection, 100)
  assert.equal(p.save.coins, 180)
  assert.deepEqual(
    p.save.history.map((m) => m.reward),
    [100, 50, 100, 100],
  )
  assert.deepEqual(decode(p.encode()), p.save)
})

test('unowned signatures, recalls and rewards cannot be bought locally or imported as unlocks', () => {
  const store = storage()
  const p = new Profile(store)
  assert.ok(p.restore(JSON.stringify({ ...p.save, coins: 10000 })))
  const before = p.encode()
  const purchase = { signature: 'starCourier', recall: 'starGate', head: 'exam' } as const
  const rewards = [
    { skin: 'firstLight' },
    { skin: 'silverMist' },
    { recall: 'seasonGlory' },
    { signature: 'pondSovereign' },
  ] as const
  for (const managed of [false, true]) {
    p.managed = managed
    assert.equal(p.cost(purchase), 1200 + 480 + 120)
    assert.equal(p.equip('dog', purchase), false)
    assert.equal(p.equip('dog', { recall: 'goldenLotus' }), false)
    for (const reward of rewards) {
      const look = { ...reward, head: 'exam' } as const
      assert.equal(p.cost(look), Infinity)
      assert.equal(p.equip('frog', look), false)
    }
    for (const item of [
      'starCourier',
      'starGate',
      'firstLight',
      'silverMist',
      'seasonGlory',
      'pondSovereign',
    ]) {
      const raw = JSON.stringify({ ...p.save, owned: ['classic', item] })
      const seed = decode(raw)
      assert.ok(seed)
      assert.equal(p.restore(raw), false)
      assert.equal(p.switchCache('seed', seed), false)
    }
    assert.equal(store.getItem('seed'), null)
    assert.equal(store.getItem(SAVE_KEY), before)
    assert.equal(p.encode(), before)
  }
})

test('only the account cache retains offline access to granted pieces', () => {
  const store = storage()
  const gear = { ...defaults('frog'), preset: 2, head: 'exam' } as const
  const look = { skin: 'silverMist', signature: 'pondSovereign', recall: 'neonVortex' } as const
  const owned = ['classic', 'exam', ...Object.values(look)] as const
  const save = { ...new Profile(store).save, owned: [...owned], heroes: { frog: { ...gear, ...look } } }
  store.setItem(SAVE_KEY, JSON.stringify(save))
  const guest = new Profile(store)
  assert.deepEqual(guest.save.owned, ['classic', 'exam'])
  assert.deepEqual(guest.save.heroes.frog, gear)
  const original = guest.encode()
  assert.ok(guest.switchCache('account', guest.save))
  guest.managed = true
  assert.ok(guest.acceptCloud(save))
  assert.ok(guest.equip('frog', { head: 'exam' }))
  const offline = new Profile(store, 'account')
  assert.equal(offline.restore(original), false)
  assert.equal(offline.cost(look), 0)
  assert.ok(offline.equip('frog', { ...look, head: 'exam' }))
  assert.deepEqual(offline.save, save)
  assert.equal(offline.switchCache('different-account', offline.save), false)
  assert.ok(offline.resumeGuest())
  assert.deepEqual(offline.save.heroes.frog, gear)
  assert.equal(offline.equip('frog', look), false)
  assert.deepEqual(new Profile(store, 'account').save, save)
})
