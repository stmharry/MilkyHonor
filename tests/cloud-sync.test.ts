import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as turn } from 'node:timers/promises'
import { CloudSync, type CloudSnapshot, type CloudState, type CloudTransport } from '../src/meta/cloud.ts'
import { Profile, SAVE_KEY, type Save } from '../src/meta/profile.ts'

function memory() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

function save(fields: Partial<Save> = {}): Save {
  return { ...new Profile(memory()).save, ...fields }
}

function snapshot(profile: Save | null, revision: number): CloudSnapshot {
  return { profile, revision, updatedAt: revision * 1000 }
}

function server(initial: Save | null = null) {
  const writes: { profile: Save; revision: number }[] = []
  const api = {
    current: snapshot(initial, initial ? 1 : 0),
    reads: 0,
    writes,
    async read() {
      api.reads++
      return api.current
    },
    async write(profile: Save, revision: number) {
      writes.push({ profile, revision })
      if (revision !== api.current.revision) return { ...api.current, conflict: true }
      return (api.current = snapshot(profile, revision + 1))
    },
  }
  return api
}

function connect(
  profile: Profile,
  transport: CloudTransport,
  cache?: ConstructorParameters<typeof CloudSync>[3],
) {
  const states: CloudState[] = []
  const sync = new CloudSync(profile, transport, (state) => states.push(state), cache)
  return { sync, states }
}

test('new account uploads immediately, then coalesces changes without echoing cloud updates', async () => {
  const profile = new Profile(memory())
  const api = server()
  const { sync, states } = connect(profile, api)
  await sync.start()
  assert.deepEqual(api.writes, [{ profile: save(), revision: 0 }])
  assert.deepEqual(states.at(-1), { phase: 'synced', updatedAt: 1000 })
  assert.ok(profile.choosePreset('frog', 1))
  assert.ok(profile.equip('frog', { back: 'frame' }))
  await turn()
  assert.equal(api.reads, 1)
  assert.equal(api.writes.length, 2)
  assert.equal(api.current.profile?.coins, 80)
  assert.deepEqual(api.current.profile, profile.save)

  api.current = snapshot({ ...profile.save, coins: 20, protection: 0, heroes: {} }, 3)
  await sync.sync()
  await turn()
  assert.deepEqual(profile.save, api.current.profile)
  assert.equal(api.writes.length, 2)
  assert.equal(api.reads, 2)
  assert.deepEqual(states.at(-1), { phase: 'synced', updatedAt: 3000 })
  sync.stop()
})

test('first login merges both saves and keeps edits made during the read and the upload', async () => {
  const profile = new Profile(memory())
  const api = server(save({ coins: 500, stars: 8, owned: ['classic', 'mint'] }))
  const { sync, states } = connect(profile, {
    async read() {
      profile.choosePreset('dog', 1)
      return api.read()
    },
    async write(data, revision) {
      if (!api.writes.length) profile.equip('frog', { back: 'frame' })
      return api.write(data, revision)
    },
  })
  await sync.start()
  assert.deepEqual(
    api.writes.map((w) => [w.revision, w.profile.coins]),
    [
      [1, 500],
      [2, 400],
    ],
  )
  assert.equal(api.writes[0].profile.heroes.frog, undefined)
  assert.equal(profile.presetIndex('dog'), 1)
  assert.equal(profile.save.stars, 8)
  assert.equal(profile.loadout('frog').back, 'frame')
  assert.ok(profile.save.owned.includes('mint'))
  assert.deepEqual(api.current.profile, profile.save)
  assert.deepEqual(
    states.map((s) => s.phase),
    ['syncing', 'synced'],
  )
  sync.stop()
})

test('an account baseline preserves local spending and rank loss, then follows remote-only changes on reload', async () => {
  const storage = memory()
  const cache = { storage, accountId: 'a'.repeat(24) }
  const api = server(save({ coins: 700, stars: 8 }))
  const first = connect(new Profile(storage), api, cache)
  await first.sync.start()
  first.sync.stop()

  const local = new Profile(storage)
  assert.ok(local.equip('frog', { skin: 'mint' }))
  assert.ok(local.restore(JSON.stringify({ ...local.save, stars: 7 })))
  const next = connect(new Profile(storage), api, cache)
  await next.sync.start()
  next.sync.stop()
  assert.equal(api.current.profile?.coins, 500)
  assert.equal(api.current.profile?.stars, 7)

  const changed = { ...local.save, coins: 200, stars: 6 }
  api.current = snapshot(changed, api.current.revision + 1)
  const other = new Profile(storage)
  const different = connect(other, server(changed), { storage, accountId: 'b'.repeat(24) })
  await different.sync.start()
  different.sync.stop()
  assert.equal(other.save.coins, 500)
  const same = connect(new Profile(storage), api, cache)
  const count = api.writes.length
  await same.sync.start()
  assert.deepEqual(new Profile(storage).save, changed)
  assert.equal(api.writes.length, count)
  same.sync.stop()
})

test('409 merges the latest local edits with the competing save and retries against its revision', async () => {
  const api = server()
  const profile = new Profile(memory())
  const { sync, states } = connect(profile, {
    read: api.read,
    async write(data, revision) {
      if (!api.writes.length) {
        profile.choosePreset('dog', 2)
        api.current = snapshot(save({ coins: 330, owned: ['classic', 'mint'] }), 4)
      }
      return api.write(data, revision)
    },
  })
  await sync.start()
  assert.deepEqual(
    api.writes.map((w) => w.revision),
    [0, 4],
  )
  assert.equal(api.current.profile?.heroes.dog?.preset, 2)
  assert.equal(profile.save.coins, 330)
  assert.ok(profile.save.owned.includes('mint'))
  assert.deepEqual(api.current.profile, profile.save)
  assert.deepEqual(states.at(-1), { phase: 'synced', updatedAt: 5000 })
  sync.stop()
})

test('persistent conflicts stop after three writes and leave local edits available for manual retry', async () => {
  const profile = new Profile(memory())
  assert.ok(profile.choosePreset('frog', 1))
  const api = server()
  let competing = true
  const { sync, states } = connect(profile, {
    read: api.read,
    async write(data, revision) {
      if (competing) api.current = snapshot(save(), revision + 1)
      return api.write(data, revision)
    },
  })
  await sync.start()
  assert.equal(api.writes.length, 3)
  assert.equal(states.at(-1)?.reason, 'conflict')
  assert.equal(profile.presetIndex('frog'), 1)
  competing = false
  await sync.sync()
  assert.deepEqual(api.current.profile, profile.save)
  assert.equal(states.at(-1)?.phase, 'synced')
  sync.stop()
})

test('a failed initial read retries automatically, retaining purchases during login, and stop cancels retries', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const profile = new Profile(memory())
  const api = server(save())
  let attempts = 0
  const { sync, states } = connect(profile, {
    async read() {
      if (++attempts === 1) profile.equip('frog', { back: 'frame' })
      if (attempts !== 2) throw Object.assign(new Error(), { status: 503 })
      return api.read()
    },
    write: api.write,
  })
  await sync.start()
  assert.equal(states.at(-1)?.phase, 'offline')
  assert.equal(api.writes.length, 0)
  t.mock.timers.tick(2000)
  await turn()
  assert.equal(api.current.profile?.coins, 80)
  assert.equal(states.at(-1)?.phase, 'synced')
  await sync.sync()
  assert.equal(states.at(-1)?.phase, 'offline')
  sync.stop()
  t.mock.timers.tick(60000)
  await turn()
  assert.equal(attempts, 3)
})

test('a lost upload response does not refund a subsequent purchase on reconnect', async () => {
  const profile = new Profile(memory())
  const api = server()
  const { sync, states } = connect(profile, {
    read: api.read,
    async write(data, revision) {
      const result = await api.write(data, revision)
      if (revision === 0) {
        profile.equip('frog', { back: 'frame' })
        throw new TypeError('offline')
      }
      return result
    },
  })
  await sync.start()
  assert.equal(states.at(-1)?.phase, 'offline')
  assert.equal(profile.save.coins, 80)
  await sync.sync()
  assert.equal(api.reads, 2)
  assert.deepEqual(
    api.writes.map((w) => w.profile.coins),
    [180, 80],
  )
  assert.deepEqual(api.current.profile, profile.save)
  sync.stop()
})

test('stop ignores late reads and writes, detaches observers and never publishes a different profile', async () => {
  for (const stage of ['read', 'write']) {
    const profile = new Profile(memory())
    const api = server()
    let release!: () => void
    const wait = new Promise<void>((resolve) => {
      release = resolve
    })
    const { sync, states } = connect(profile, {
      async read() {
        if (stage === 'write') return api.read()
        await wait
        return snapshot(save({ coins: 900 }), 9)
      },
      async write(data, revision) {
        await wait
        return api.write(data, revision)
      },
    })
    const started = sync.start()
    await turn()
    sync.stop()
    assert.ok(profile.equip('frog', { back: 'frame' }))
    release()
    await started
    await sync.sync()
    assert.deepEqual(
      states.map((s) => s.phase),
      ['syncing'],
    )
    assert.equal(profile.save.coins, 80)
    assert.deepEqual(
      api.writes.map((w) => w.profile.coins),
      stage === 'read' ? [] : [180],
    )
  }
})

test('expired sessions disable further requests and corrupt local saves stay untouched', async () => {
  const storage = memory()
  const profile = new Profile(storage)
  const api = server()
  const expired = connect(profile, {
    read: api.read,
    async write() {
      throw Object.assign(new Error(), { status: 401 })
    },
  })
  await expired.sync.start()
  assert.equal(expired.states.at(-1)?.reason, 'session')
  assert.ok(profile.choosePreset('frog', 1))
  await expired.sync.sync()
  assert.equal(api.reads, 1)
  storage.setItem(SAVE_KEY, 'invalid')
  const corrupt = connect(new Profile(storage), api)
  await corrupt.sync.start()
  assert.equal(corrupt.states.at(-1)?.reason, 'storage')
  assert.equal(storage.getItem(SAVE_KEY), 'invalid')
  assert.equal(api.reads, 1)
  corrupt.sync.stop()
})
