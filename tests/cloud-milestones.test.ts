import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as turn } from 'node:timers/promises'
import { accountHost } from '../src/account-types.ts'
import { AccountAPI } from '../src/meta/account-api.ts'
import { defaults, Profile, SAVE_KEY, type Receipt, type Save } from '../src/meta/profile.ts'
import { Rewards } from '../src/meta/rewards.ts'

const player = { id: 'a'.repeat(24), name: 'Player', picture: '' }
const zero = { matches: 0, wins: 0 }
const first = { matches: 1, wins: 1 }

async function browser(t: TestContext) {
  const storage = () => {
    const map = new Map<string, string>()
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => map.set(key, value),
      removeItem: (key: string) => map.delete(key),
    }
  }
  const localStorage = storage()
  const location = { href: accountHost }
  const window = Object.assign(new EventTarget(), { localStorage })
  const globals = { window, location, localStorage, sessionStorage: storage() }
  const restore = new Map<string, PropertyDescriptor | undefined>()
  for (const [key, value] of Object.entries(globals)) {
    restore.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    Object.defineProperty(globalThis, key, { configurable: true, value })
  }
  const { account } = await import('../src/meta/account.ts')
  const profile = new Profile()
  t.after(() => {
    location.href = 'file:///offline.html'
    account.start(profile)
    for (const [key, descriptor] of restore) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    }
  })
  return { account, profile }
}

test('only well-formed private progress is accepted, with support for older hosts', async (t) => {
  const profile = (await browser(t)).profile.save
  const api = new AccountAPI(new URL(accountHost))
  const cloud = api.transport(player.id)
  let online: unknown
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ user: player, profile, revision: 1, updatedAt: 100, online }),
  )
  assert.equal((await cloud.read()).online, undefined)
  online = first
  assert.deepEqual((await cloud.read()).online, first)
  for (online of [
    null,
    {},
    { matches: -1, wins: 0 },
    { matches: 1.5, wins: 0 },
    { ...zero, wins: 1 },
    { ...first, id: player.id },
  ])
    await assert.rejects(cloud.read(), { status: 422 })
})

test('initial migration keeps legacy items and strips premium claims and selections from the request only', async (t) => {
  const seed: Save = {
    ...(await browser(t)).profile.save,
    owned: ['classic', 'mint', 'starCourier', 'starGate', 'seasonGlory', 'firstLight'],
    heroes: { dog: { ...defaults('dog'), skin: 'mint', signature: 'starCourier', recall: 'starGate' } },
  }
  const api = new AccountAPI(new URL(accountHost))
  const cloud = api.transport(player.id, () => true)
  let sent: Save | undefined
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (!init.body) return Response.json({ user: player, profile: null, revision: 0, updatedAt: 0 })
    assert.equal(url, accountHost + '/api/profile/migrate')
    sent = JSON.parse(String(init.body)).profile
    return Response.json({ user: player, profile: sent, revision: 1, updatedAt: 1, online: zero })
  })
  await cloud.read()
  await cloud.write(seed, 0)
  assert.deepEqual(sent?.owned, ['classic', 'mint'])
  assert.deepEqual(sent?.heroes.dog, { ...defaults('dog'), skin: 'mint' })
  assert.equal(seed.heroes.dog?.signature, 'starCourier')
  assert.equal(seed.owned.length, 6)
})

test('a delayed unranked settlement refreshes grants once and keeps offline ownership scoped to its account', async (t) => {
  const { profile, account } = await browser(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const initial = profile.save
  let user = player
  let offline = false
  let reads = 0
  const writes: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (offline) throw Error('offline')
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user })
    if (init.method !== 'GET') writes.push(url)
    const settled = ++reads >= 3 && user === player
    return Response.json({
      user,
      profile: settled ? { ...initial, coins: 580, owned: ['classic', 'firstLight'] } : initial,
      revision: settled ? 2 : 1,
      updatedAt: 10,
      online: settled ? first : zero,
    })
  })
  account.start(profile)
  await turn()
  assert.deepEqual(account.online, zero)
  const receipt = { match: { won: true, mode: 'aram' } } as Receipt
  account.afterMatch(receipt, true)
  account.afterMatch(receipt, true)
  await turn()
  assert.deepEqual(account.online, zero)
  t.mock.timers.tick(500)
  await turn()
  assert.deepEqual(account.online, first)
  assert.equal(profile.save.coins, 580)
  assert.ok(profile.save.owned.includes('firstLight'))
  t.mock.timers.tick(1500)
  await turn()
  assert.equal(reads, 3)

  offline = true
  account.start(profile)
  await turn()
  assert.equal(account.state.phase, 'offline')
  assert.ok(profile.save.owned.includes('firstLight'))
  offline = false
  user = { ...player, id: 'b'.repeat(24) }
  account.start(profile)
  await turn()
  assert.equal(account.state.user?.id, user.id)
  assert.deepEqual(account.online, zero)
  assert.deepEqual(profile.save.owned, ['classic'])
  assert.equal(profile.save.coins, initial.coins)
  assert.deepEqual(writes, [])
  assert.ok(JSON.parse(localStorage.getItem(SAVE_KEY + '.' + player.id)!).owned.includes('firstLight'))
})

test('a login callback skips the previous identity and replaces stale local claims from the new account', async (t) => {
  const { profile, account } = await browser(t)
  const { activeKey } = await import('../src/meta/account-names.ts')
  const user = { ...player, id: 'b'.repeat(24) }
  const initial = profile.save
  localStorage.setItem(activeKey, JSON.stringify({ user: player }))
  for (const { id } of [player, user])
    localStorage.setItem(
      SAVE_KEY + '.' + id,
      JSON.stringify({
        ...initial,
        coins: 9999,
        owned: ['classic', 'pondSovereign'],
      }),
    )
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user })
    return Response.json({ user, profile: initial, revision: 1, updatedAt: 1, online: zero })
  })
  account.start(profile, 'done')
  assert.deepEqual(profile.save, initial)
  assert.equal(account.online, undefined)
  await turn()
  assert.equal(account.state.user?.id, user.id)
  assert.equal(account.state.phase, 'synced')
  assert.deepEqual(profile.save, initial)
})

test('a malformed claim response preserves the session and retries the same offline claim', async (t) => {
  const { profile, account } = await browser(t)
  const claim = {
    id: 'x'.repeat(16),
    at: Date.now(),
    seconds: 60,
    mode: 'duel',
    hero: 'dog',
    won: true,
  } as const
  const queue = new Rewards(player.id)
  queue.add(claim)
  const ids: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user: player })
    const claiming = url.endsWith('/api/rewards/claim')
    if (claiming) ids.push(JSON.parse(String(init.body)).id)
    const online = claiming && ids.length === 1 ? { matches: 0, wins: 1 } : zero
    return Response.json({ user: player, profile: profile.save, revision: 1, updatedAt: 1, online })
  })
  account.start(profile)
  await turn()
  assert.deepEqual(queue.next(), claim)
  assert.equal(account.state.user?.id, player.id)
  account.start(profile)
  await turn()
  assert.deepEqual(ids, [claim.id, claim.id])
  assert.equal(queue.next(), undefined)
  assert.deepEqual(account.online, zero)
})

test('the signed shop rejects mismatched signatures and unearned rewards before charging for valid pieces', async (t) => {
  const { profile, account } = await browser(t)
  let save: Save = { ...profile.save, owned: ['classic', 'firstLight'], coins: 1680 }
  const purchases: unknown[] = []
  const outfit = { skin: 'firstLight', signature: 'starCourier', recall: 'starGate' } as const
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user: player })
    if (url.endsWith('/api/wardrobe/unlock')) {
      purchases.push(JSON.parse(String(init.body)))
      save = {
        ...save,
        owned: [...save.owned, 'starCourier', 'starGate'],
        coins: 0,
        heroes: { dog: { ...defaults('dog'), ...outfit } },
      }
    }
    return Response.json({
      user: player,
      profile: save,
      revision: 1 + purchases.length,
      updatedAt: 1,
      online: first,
    })
  })
  account.start(profile)
  await turn()
  assert.equal(await account.unlock('frog', outfit), false)
  assert.equal(await account.unlock('frog', { signature: 'pondSovereign', recall: 'starGate' }), false)
  assert.equal(await account.unlock('dog', { recall: 'seasonGlory' }), false)
  assert.equal(await account.unlock('dog', outfit), true)
  assert.equal(await account.unlock('dog', { recall: 'goldenLotus' }), false)
  assert.deepEqual(purchases, [{ hero: 'dog', look: outfit, baseRevision: 1 }])
  assert.equal(profile.save.coins, 0)
  assert.deepEqual(profile.loadout('dog'), { ...defaults('dog'), ...outfit })
})
