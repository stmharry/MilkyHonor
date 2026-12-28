import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as turn } from 'node:timers/promises'
import { CloudSync, type CloudSnapshot, type CloudState } from '../src/meta/cloud.ts'
import { entitled } from '../src/meta/entitlements.ts'
import { defaults, Profile, type Save } from '../src/meta/profile.ts'

function storage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

function snapshot(profile: Save | null, revision: number): CloudSnapshot {
  return { profile, revision, updatedAt: revision * 100, welcomeGranted: true }
}

test('the seed PUT accepts the welcome grant and corrected outfit without echoing either', async () => {
  const profile = new Profile(storage())
  assert.ok(profile.equip('frog', { back: 'frame' }))
  const received: CloudSnapshot[] = []
  const states: CloudState[] = []
  const sync = new CloudSync(
    profile,
    {
      async read() {
        return { ...snapshot(null, 0), welcomeGranted: false }
      },
      async write(save, revision) {
        assert.equal(revision, 0)
        assert.equal(save.heroes.frog?.back, 'frame')
        return {
          ...snapshot(entitled(save, { coins: 480, owned: ['classic'] }), 1),
          ranked: {
            season: 1,
            stars: 3,
            protection: 75,
            mmr: 1050,
            wins: 3,
            losses: 0,
            peakStars: 3,
            streak: 3,
            mvps: 1,
            cooldownUntil: 0,
          },
        }
      },
    },
    (state) => states.push(state),
    undefined,
    (data) => received.push(data),
  )
  assert.equal(sync.currentRevision, undefined)
  await sync.start()
  assert.deepEqual(
    received.map((data) => data.revision),
    [0, 1],
  )
  assert.equal(sync.currentRevision, 1)
  assert.equal(received[1].ranked?.stars, 3)
  assert.equal(profile.save.stars, 0)
  assert.equal(profile.save.coins, 480)
  assert.equal(profile.loadout('frog').back, undefined)
  assert.deepEqual(profile.save, received[1].profile)
  assert.equal(states.at(-1)?.phase, 'synced')
  sync.stop()
})

test('false welcome flag still enforces ownership on stale imports and identical reads', async () => {
  const profile = new Profile(storage())
  assert.ok(profile.equip('frog', { back: 'frame' }))
  const remote: Save = {
    ...profile.save,
    coins: 20,
    owned: ['classic', 'wings'],
    heroes: { frog: { ...defaults('frog'), back: 'wings' } },
  }
  const writes: Save[] = []
  const sync = new CloudSync(
    profile,
    {
      async read() {
        return { ...snapshot(remote, 1), welcomeGranted: false }
      },
      async write(save) {
        writes.push(save)
        return snapshot(save, 2)
      },
    },
    () => {},
  )
  await sync.start()
  assert.deepEqual(profile.save, remote)
  const forged = { ...remote, coins: 900, owned: [...remote.owned, 'mint'] }
  assert.ok(profile.restore(JSON.stringify(forged)))
  await sync.sync()
  assert.deepEqual(profile.save, remote)
  assert.equal(writes.length, 0)
  assert.ok(
    profile.restore(
      JSON.stringify({
        ...forged,
        heroes: { frog: { ...defaults('frog'), preset: 2, skin: 'mint' } },
      }),
    ),
  )
  await turn()
  assert.deepEqual(writes, [{ ...remote, heroes: { frog: { ...defaults('frog'), preset: 2 } } }])
  assert.deepEqual(profile.save, writes[0])
  sync.stop()
})

test('409 keeps a purchase, remote rune edit and local resets on the same hero, then retries once', async () => {
  const profile = new Profile(storage())
  const original: Save = {
    ...profile.save,
    stars: 5,
    protection: 80,
    coins: 480,
    owned: ['classic', 'frame'],
    heroes: { frog: { ...defaults('frog'), preset: 2, back: 'frame' } },
  }
  const purchase: Save = {
    ...original,
    coins: 280,
    owned: [...original.owned, 'mint'],
    heroes: { frog: { ...original.heroes.frog!, skin: 'mint', runes: ['guard', 'guard', 'guard'] } },
  }
  const writes: number[] = []
  const observed: number[] = []
  const sync = new CloudSync(
    profile,
    {
      async read() {
        return snapshot(original, 1)
      },
      async write(save, revision) {
        writes.push(revision)
        if (revision === 1) {
          profile.choosePreset('dog', 1)
          return { ...snapshot(purchase, 2), conflict: true }
        }
        return snapshot(save, 3)
      },
    },
    () => {},
    undefined,
    (data) => observed.push(data.revision),
  )
  await sync.start()
  assert.ok(profile.equip('frog', { skin: 'classic' }))
  assert.ok(profile.choosePreset('frog', 0))
  assert.ok(profile.restore(JSON.stringify({ ...profile.save, stars: 4, protection: 0 })))
  await turn()
  assert.deepEqual(writes, [1, 2])
  assert.deepEqual(observed, [1, 2, 3])
  assert.deepEqual(profile.save, {
    ...purchase,
    stars: 4,
    protection: 0,
    heroes: {
      frog: { ...defaults('frog'), preset: 0, skin: 'mint', runes: ['guard', 'guard', 'guard'] },
      dog: { ...defaults('dog'), preset: 1 },
    },
  })
  sync.stop()
})

test('refresh during a stale read or PUT waits for a new grant, including a metadata-only change', async () => {
  for (const stage of ['read', 'write']) {
    const profile = new Profile(storage())
    let current = snapshot({ ...profile.save, coins: 480 }, 1)
    let reads = 0
    let writes = 0
    const received: CloudSnapshot[] = []
    let refresh: Promise<void> | undefined
    function grant() {
      current = snapshot({ ...current.profile!, coins: 580 }, current.revision + 1)
      refresh = sync.sync()
      void sync.sync()
    }
    const sync = new CloudSync(
      profile,
      {
        async read() {
          const stale = current
          if (++reads === 1 && stage === 'read') grant()
          return stale
        },
        async write(save, revision) {
          const stale = (current = snapshot(save, revision + 1))
          if (++writes === 1 && stage === 'write') grant()
          return stale
        },
      },
      () => {},
      undefined,
      (data) => received.push(data),
    )
    await sync.start()
    if (stage === 'write') {
      profile.choosePreset('dog', 1)
      await turn()
    }
    assert.ok(refresh)
    await refresh
    assert.equal(profile.save.coins, 580)
    assert.equal(reads, 2)
    assert.equal(sync.currentRevision, current.revision)
    current = {
      ...current,
      revision: current.revision + 1,
      lastRanked: { id: 'match-1234567890', delta: 1, protected: false, afk: false, bonus: 20 },
    }
    await sync.sync()
    assert.equal(received.at(-1)?.lastRanked?.bonus, 20)
    assert.equal(writes, stage === 'write' ? 1 : 0)
    sync.stop()
  }
})

test('new edits survive a corrected seed PUT even when its response is lost', async () => {
  for (const lost of [false, true]) {
    const profile = new Profile(storage())
    profile.choosePreset('frog', 2)
    let current = snapshot(null, 0)
    const writes: Save[] = []
    const sync = new CloudSync(
      profile,
      {
        async read() {
          return current
        },
        async write(save, revision) {
          writes.push(save)
          current = snapshot({ ...save, coins: 480 }, revision + 1)
          if (!revision) {
            profile.choosePreset('frog', 0)
            if (lost) throw new TypeError('offline')
          }
          return current
        },
      },
      () => {},
    )
    await sync.start()
    if (lost) {
      assert.equal(sync.currentRevision, undefined)
      await sync.sync()
    }
    assert.deepEqual(
      writes.map((save) => [save.coins, save.heroes.frog?.preset]),
      [
        [180, 2],
        [480, 0],
      ],
    )
    assert.deepEqual(profile.save, current.profile)
    sync.stop()
  }
})

test('a purchase already containing the pending edit settles the conflict without another PUT', async () => {
  const profile = new Profile(storage())
  const original = { ...profile.save, coins: 480 }
  let writes = 0
  const states: CloudState[] = []
  const sync = new CloudSync(
    profile,
    {
      async read() {
        return snapshot(original, 1)
      },
      async write(save) {
        writes++
        const purchased: Save = { ...save, owned: ['classic', 'mint'], coins: 280 }
        return { ...snapshot(purchased, 3), conflict: true }
      },
    },
    (state) => states.push(state),
  )
  await sync.start()
  profile.choosePreset('frog', 1)
  await turn()
  assert.equal(writes, 1)
  assert.equal(sync.currentRevision, 3)
  assert.equal(profile.save.coins, 280)
  assert.equal(profile.cost({ skin: 'mint' }), 0)
  assert.equal(profile.presetIndex('frog'), 1)
  assert.equal(states.at(-1)?.phase, 'synced')
  sync.stop()
})
