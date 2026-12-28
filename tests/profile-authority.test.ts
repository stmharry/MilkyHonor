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
