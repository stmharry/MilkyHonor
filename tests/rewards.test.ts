import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { accountHost } from '../src/account-types.ts'
import { freshCareer, utcDay } from '../src/career.ts'
import { guestCareerKey } from '../src/meta/guest-career.ts'
import { LocalSession } from '../src/sim/game.ts'
import { AccountAPI } from '../src/meta/account-api.ts'
import { Profile, SAVE_KEY, type Receipt } from '../src/meta/profile.ts'
import { reward, Rewards, takeReward } from '../src/meta/rewards.ts'
import type { Claim } from '../src/progression.ts'

const user = { id: 'a'.repeat(24), name: 'Test Player', picture: '' }
const ranked = {
  season: 1,
  stars: 2,
  peakStars: 3,
  protection: 40,
  mmr: 990,
  wins: 3,
  losses: 2,
  streak: 0,
  mvps: 1,
  cooldownUntil: 0,
}
const queues = { ranked: 4, aram: 6 }
const row = { name: 'Mint', position: 1, avatar: 'frog', stars: 2, wins: 3, losses: 2, mvps: 1 }
const result = (won = true) =>
  ({
    match: { at: Date.now(), seconds: 60, mode: 'duel', hero: 'frog', won, reward: won ? 100 : 50 },
  }) as Receipt

function browser(t: TestContext, href = accountHost) {
  const storage = () => {
    const map = new Map<string, string>()
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, v),
      removeItem: (k: string) => map.delete(k),
    }
  }
  const localStorage = storage()
  const redirects: string[] = []
  const location = { href, assign: (url: string) => redirects.push(url) }
  const window = Object.assign(new EventTarget(), { localStorage })
  const globals = {
    location,
    window,
    localStorage,
    sessionStorage: storage(),
    matchMedia: () => ({ matches: false }),
  }
  for (const [key, value] of Object.entries(globals)) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, key, prior)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  return { ...globals, redirects }
}

async function until(done: () => boolean) {
  for (let i = 0; i < 30 && !done(); i++) await new Promise((resolve) => setImmediate(resolve))
  assert.ok(done())
}

test('public queue reads stay anonymous on unsupported hosts and reject malformed or private projections', async (t) => {
  const { sessionStorage } = browser(t)
  sessionStorage.setItem('honor-of-milky.tab.v1', 'a'.repeat(43) + '.' + 'b'.repeat(43))
  const api = new AccountAPI(new URL('https://example.github.io/game/?server=wss://elsewhere.test'))
  let payload: unknown = { queues }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).origin, 'https://example.github.io')
    assert.equal(init.credentials, 'omit')
    assert.equal(new Headers(init.headers).has('Authorization'), false)
    return Response.json(payload)
  })
  assert.deepEqual(await api.rankedStatus(), { queues })
  for (payload of [
    { queues, activeMatchCode: 1234 },
    { queues: { ...queues, ranked: -1 } },
    { queues, ranked: { ...ranked, mmr: 6000 } },
  ])
    await assert.rejects(api.rankedStatus(), { status: 422 })
  payload = { season: 1, top: [row], me: { ...row, position: 55 } }
  assert.deepEqual(await api.leaderboard(), payload)
  for (const invalid of [
    { name: 'test@test' },
    { sub: 'private' },
    { avatar: 'missing' },
    { wins: 1.5 },
    { position: 0 },
  ]) {
    payload = { season: 1, top: [{ ...row, ...invalid }] }
    await assert.rejects(api.leaderboard(), { status: 422 })
  }
})

test('signed outboxes are bounded, account-scoped and carry only valid claim fields', (t) => {
  browser(t)
  const queue = new Rewards(user.id)
  const match = result().match
  assert.equal(reward({ ...match, seconds: 14 }), undefined)
  assert.equal(reward({ ...match, at: Date.now() - 8 * 86400_000 }), undefined)
  const claim = reward(match)!
  queue.add(claim)
  queue.add(claim)
  assert.deepEqual(new Rewards(user.id).next(), claim)
  assert.equal(new Rewards('b'.repeat(24)).next(), undefined)
  queue.remove(claim.id)
  assert.equal(queue.next(), undefined)
  for (let i = 0; i < 33; i++) queue.add({ ...claim, id: String(i).padStart(16, '0') })
  assert.equal(queue.next()?.id, '0000000000000001')
})

test('an offline boot preserves managed saves but waits for a live host before polling Ranked', async (t) => {
  const { location, window } = browser(t)
  const { account } = await import('../src/meta/account.ts')
  let enabled = true,
    offline = true
  t.mock.method(globalThis, 'fetch', async () => {
    if (offline) throw Error('offline')
    return Response.json({ enabled, user: null })
  })
  const profile = new Profile()
  account.start(profile)
  assert.equal(profile.managed, true)
  assert.equal(account.canPollRanked, false)
  location.href = 'http://localhost:7865/'
  offline = false
  account.start(profile)
  await until(() => account.state.enabled)
  assert.equal(account.canPollRanked, true)
  offline = true
  account.start(profile)
  assert.equal(profile.managed, true)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(account.canPollRanked, false)
  offline = false
  window.dispatchEvent(new Event('online'))
  await until(() => account.canPollRanked)
  offline = enabled = false
  account.start(profile)
  await until(() => !profile.managed)
  assert.equal(account.state.enabled, false)
  assert.equal(account.canPollRanked, false)
})

test('a slow first status read gets one retry, and an old login cannot retry into a new session', async (t) => {
  browser(t)
  const { account } = await import('../src/meta/account.ts')
  const timeout = new DOMException('Timed out', 'TimeoutError')
  const profile = new Profile()
  let attempts = 0
  let succeed = true
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).pathname, '/auth/status')
    assert.equal(init.method, 'GET')
    if (++attempts === 1 || !succeed) throw timeout
    return Response.json({ enabled: true, user: null })
  })
  account.start(profile)
  await until(() => account.canPollRanked)
  assert.equal(attempts, 2)
  succeed = false
  account.start(profile)
  account.start(profile)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(attempts, 5)
  assert.equal(account.canPollRanked, false)
})

test('only the result CTA carries the latest guest reward through a successful callback, then signed solo retries use the same ID', async (t) => {
  const { redirects, location, localStorage } = browser(t, 'https://game.example.test/')
  const { account } = await import('../src/meta/account.ts')
  const profile = new Profile()
  let signed = false
  let revision = 1
  const save = { ...profile.save, coins: 480 }
  const claims: Claim[] = []
  const change = { id: 'match'.repeat(4), delta: 1, bonus: 15, protected: false, afk: false }
  let settled = false
  const snapshot = () => ({
    user,
    profile: save,
    revision,
    updatedAt: 42,
    ranked,
    welcomeGranted: true,
    lastRanked: settled ? change : undefined,
  })
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user: signed ? user : null })
    assert.equal(new Headers(init.headers).get('X-Milky-Account'), user.id)
    if (url.endsWith('/api/rewards/claim')) {
      claims.push(JSON.parse(String(init.body)))
      if (claims.length === 2) throw Error('offline')
      save.coins += claims.at(-1)!.won ? 100 : 50
      revision++
    }
    return Response.json(snapshot())
  })
  account.start(profile)
  await new Promise((resolve) => setImmediate(resolve))
  account.afterMatch(result(), false)
  account.signIn()
  await until(() => redirects.length === 1)
  assert.equal(takeReward(), undefined)
  account.start(profile)
  await new Promise((resolve) => setImmediate(resolve))
  account.afterMatch(result(), false)
  account.afterMatch(result(false), true)
  account.claimAndSignIn()
  account.claimAndSignIn()
  await until(() => redirects.length === 2)
  signed = true
  account.start(profile, 'done')
  await until(() => profile.save.coins === 530)
  assert.equal(claims.length, 1)
  assert.equal(claims[0].won, false)
  assert.deepEqual(Object.keys(claims[0]).sort(), ['at', 'hero', 'id', 'mode', 'seconds', 'won'])
  assert.equal(takeReward(), undefined)
  const solo = result()
  account.afterMatch(solo, false)
  account.afterMatch(solo, false)
  await until(() => claims.length === 2)
  assert.deepEqual(new Rewards(user.id).next(), claims[1])
  const reloaded = new Profile(localStorage)
  account.start(reloaded)
  await until(() => reloaded.save.coins === 630)
  assert.equal(claims.length, 3)
  assert.deepEqual(claims[2], claims[1])
  assert.equal(new Rewards(user.id).next(), undefined)
  settled = true
  revision++
  account.afterMatch({ ...result(), onlineId: change.id }, true)
  await account.sync()
  assert.deepEqual(account.lastRanked, change)
  assert.equal(claims.length, 3)
  location.href = 'file:///offline.html'
  account.start(reloaded)
})

test('mutations validate the account, ranked metadata and revision, and legacy requires a prior empty GET', async (t) => {
  browser(t)
  const api = new AccountAPI(new URL(accountHost))
  const profile = new Profile().save
  const initial = { user, profile: null, revision: 0, updatedAt: 0 }
  const current = { user, profile, revision: 1, updatedAt: 10, ranked, welcomeGranted: true }
  let payload: object = initial
  const bodies: object[] = []
  const writes: string[] = []
  let status = 200
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get('X-Milky-Account'), user.id)
    if (init.body) {
      bodies.push(JSON.parse(String(init.body)))
      writes.push(init.method + ' ' + new URL(url).pathname)
    }
    return Response.json(payload, { status })
  })
  const cloud = api.transport(user.id, () => true)
  await cloud.read()
  payload = current
  await cloud.write(profile, 0)
  await cloud.write(profile, 1)
  assert.deepEqual(writes, ['POST /api/profile/migrate', 'PUT /api/profile'])
  assert.deepEqual(bodies, [
    { profile, baseRevision: 0 },
    { profile, baseRevision: 1 },
  ])
  status = 409
  assert.equal((await api.unlock(user.id, 'frog', { skin: 'mint' }, 0)).conflict, true)
  assert.deepEqual(bodies.at(-1), { hero: 'frog', look: { skin: 'mint' }, baseRevision: 0 })
  status = 200
  payload = { ...current, user: { ...user, id: 'b'.repeat(24) } }
  await assert.rejects(api.claim(user.id, reward(result().match)!), { status: 401 })
  for (const invalid of [
    { ranked: {} },
    { ranked: { ...ranked, streak: -1 } },
    { welcomeGranted: 1 },
    { lastRanked: { delta: 1 } },
    { revision: -1 },
  ]) {
    payload = { ...current, ...invalid }
    await assert.rejects(api.unlock(user.id, 'frog', { skin: 'mint' }, 1), { status: 422 })
  }
})

test('a stale purchase retries on the new balance, serializes taps, and ignores a response after logout', async (t) => {
  browser(t, 'https://game.example.test/')
  const { account } = await import('../src/meta/account.ts')
  const profile = new Profile()
  let revision = 1
  let save = { ...profile.save, coins: 480 }
  const revisions: number[] = []
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user })
    if (url.endsWith('/auth/logout')) return Response.json({ ok: true })
    let status = 200
    if (url.endsWith('/api/wardrobe/unlock')) {
      const { baseRevision, look } = JSON.parse(String(init.body))
      revisions.push(baseRevision)
      if (revisions.length === 1) {
        status = 409
        save.coins += 100
      } else {
        if (revisions.length === 3) await hold
        save.coins -= 200
        save.owned.push(look.skin)
      }
      revision++
    } else if (init.method === 'PUT') {
      save = JSON.parse(String(init.body)).profile
      revision++
    }
    return Response.json(
      { user, profile: save, revision, updatedAt: 42, ranked, welcomeGranted: true },
      { status },
    )
  })
  account.start(profile)
  await until(() => account.state.phase === 'synced')
  assert.deepEqual(account.ranked, ranked)
  const purchase = account.unlock('frog', { skin: 'mint' })
  assert.equal(await account.unlock('frog', { skin: 'mint' }), false)
  assert.equal(await purchase, true)
  assert.deepEqual(revisions, [1, 2])
  assert.equal(profile.save.coins, 380)
  assert.equal(profile.loadout('frog').skin, 'mint')
  const late = account.unlock('frog', { skin: 'roast' })
  await until(() => revisions.length === 3)
  await account.signOut()
  release()
  assert.equal(await late, false)
  assert.equal(account.ranked, undefined)
  assert.deepEqual(profile.save.owned, ['classic'])
  assert.equal(profile.save.coins, 180)
})

test('only the first Google account can seed its empty ledger from the original guest wardrobe', async (t) => {
  const { localStorage } = browser(t, 'https://game.example.test/')
  const { account } = await import('../src/meta/account.ts')
  const guest = { ...new Profile().save, coins: 800, stars: 7, owned: ['classic', 'mint'] }
  localStorage.setItem(SAVE_KEY, JSON.stringify(guest))
  const profile = new Profile()
  let player = user
  const writes: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user: player })
    if (url.endsWith('/auth/logout')) return Response.json({ ok: true })
    if (init.method === 'GET')
      return Response.json({ user: player, profile: null, revision: 0, updatedAt: 0 })
    writes.push(new URL(url).pathname)
    const { profile } = JSON.parse(String(init.body))
    profile.coins = 480
    return Response.json({ user: player, profile, revision: 1, updatedAt: 42, welcomeGranted: true })
  })
  account.start(profile)
  await until(() => account.state.phase === 'synced')
  assert.equal(profile.save.stars, 7)
  assert.deepEqual(profile.save.owned, guest.owned)
  assert.equal(profile.save.coins, 480)
  await account.signOut()
  player = { ...user, id: 'b'.repeat(24) }
  account.start(profile)
  await until(() => account.state.phase === 'synced')
  assert.deepEqual(writes, ['/api/profile/migrate', '/api/profile'])
  assert.equal(profile.save.stars, 0)
  assert.deepEqual(profile.save.owned, ['classic'])
  await account.signOut()
})

test('a delayed profile response cannot undo a rename and logout restores both guest aliases', async (t) => {
  const { localStorage } = browser(t, 'https://game.example.test/')
  const { account } = await import('../src/meta/account.ts')
  const { prefs } = await import('../src/prefs.ts')
  const before = prefs.name
  t.after(() => {
    prefs.name = before
  })
  prefs.name = 'PondGuest'
  const key = 'honor-of-milky.nickname'
  localStorage.setItem(key, 'RoomGuest')
  const profile = new Profile()
  let handle: string | null = null
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const identity = () => ({ user: { ...user, name: handle ?? user.name }, handle, needsHandle: !handle })
  let reads = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, ...identity() })
    if (url.endsWith('/auth/logout')) return Response.json({ ok: true })
    if (url.endsWith('/api/account/name')) {
      handle = JSON.parse(String(init.body)).name
      return Response.json({ handle })
    }
    const snapshot = { ...identity(), profile: profile.save, revision: ++reads, updatedAt: reads }
    if (reads === 3) {
      await hold
    }
    return Response.json(snapshot)
  })
  account.start(profile)
  await until(() => account.state.phase === 'synced')
  assert.deepEqual(account.state.nameSuggestions, ['PondGuest', 'Test'])
  assert.equal(account.state.user?.name, '')
  assert.equal(prefs.name, 'PondGuest')
  assert.equal(localStorage.getItem(key), 'RoomGuest')
  await account.claimHandle('Mint')
  await until(() => reads === 2 && account.state.phase === 'synced')
  const seen: string[] = []
  const stop = account.subscribe((s) => {
    if (s.handle) seen.push(s.handle)
  })
  const delayed = account.sync()
  await until(() => reads === 3)
  await account.claimHandle('Leaf')
  seen.length = 0
  release()
  await delayed
  await until(() => reads >= 4 && account.state.phase === 'synced')
  assert(!seen.includes('Mint'))
  stop()
  assert.equal(account.state.user?.name, 'Leaf')
  assert.equal(prefs.name, 'Leaf')
  assert.equal(localStorage.getItem(key), 'Leaf')
  handle = 'AcrossDevices'
  await account.sync()
  assert.equal(account.state.handle, 'AcrossDevices')
  assert.equal(prefs.name, handle)
  assert.equal(localStorage.getItem(key), handle)
  await account.signOut()
  assert.equal(prefs.name, 'PondGuest')
  assert.equal(localStorage.getItem(key), 'RoomGuest')
})

test('a previous automatic provider label stays out of offline Home and both public defaults', async (t) => {
  const { localStorage } = browser(t)
  const { cachedIdentity, activeKey, identity, forgetIdentity } = await import('../src/meta/account-names.ts')
  const { prefs } = await import('../src/prefs.ts')
  const previous = prefs.name
  t.after(() => {
    prefs.name = previous
  })
  const key = SAVE_KEY + '.' + user.id
  localStorage.setItem(key, '{}')
  localStorage.setItem(key + '.named', '1')
  localStorage.setItem(activeKey, JSON.stringify(user))
  localStorage.setItem('honor-of-milky.nickname', user.name)
  prefs.name = user.name
  assert.equal(cachedIdentity()?.user.name, '')
  assert.equal(prefs.name, '')
  assert.equal(localStorage.getItem('honor-of-milky.nickname'), null)
  assert.deepEqual(identity(user, null).nameSuggestions, ['Test'])
  identity({ ...user, name: 'GameOnly' }, 'GameOnly')
  forgetIdentity()
  assert.equal(prefs.name, '')
  assert.equal(localStorage.getItem('honor-of-milky.nickname'), null)
})

test('guest preview persists through login without seeding account money, stars, missions or XP', async (t) => {
  const { location, localStorage } = browser(t, 'file:///local/index.html')
  const now = 21_000 * 86_400_000 + 600_000
  t.mock.method(Date, 'now', () => now)
  const day = utcDay(now)
  const { account } = await import('../src/meta/account.ts')
  const profile = new Profile()
  const cloud = { ...structuredClone(profile.save), coins: 480 }
  account.start(profile)
  const round = new LocalSession({
    mode: 'duel', players: [{ hero: 'frog', team: 0, lane: 'mid', spell: 'heal', name: 'Guest' }],
  })
  const frame = round.game.world
  frame.winner = 0
  frame.time = 100
  const receipt = profile.finish(frame, round.id, false)!
  account.afterMatch(receipt, false, frame)
  account.afterMatch(profile.finish(frame, round.id, false)!, false, frame)
  assert.equal(receipt.gain?.firstWin, 80)
  assert.equal(account.career.mastery.frog, 60)
  assert.equal(profile.save.coins, 360)
  assert.deepEqual(await Promise.all([account.claimDaily(day, 'play'), account.claimDaily(day, 'play')]), [true, false])
  assert.equal(profile.save.coins, 380)
  const stored = localStorage.getItem(guestCareerKey)!
  assert.deepEqual(JSON.parse(stored), account.career)
  const host = freshCareer(now)
  host.mastery.cat = 950
  host.daily.firstWin = true
  host.daily.progress.win = 1
  let revision = 1
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/status')) return Response.json({ enabled: true, user })
    if (url.endsWith('/auth/logout')) return Response.json({ ok: true })
    if (init.body && url.endsWith('/api/profile')) {
      // Existing merge may add local match history but carries no career or wallet bonus.
      const body = JSON.parse(String(init.body))
      assert.equal(body.profile.coins, 480)
      assert.equal(body.profile.stars, 0)
      assert.equal(body.profile.history[0].reward, 100)
      assert.doesNotMatch(String(init.body), /career|mastery|firstWin|claimed/)
      Object.assign(cloud, body.profile)
      revision++
    } else if (init.body) requests.push(String(init.body))
    if (url.endsWith('/api/rewards/daily')) {
      assert.equal(new Headers(init.headers).get('X-Milky-Account'), user.id)
      assert.deepEqual(JSON.parse(String(init.body)), { day, id: 'win' })
      host.daily.claimed.push('win')
      cloud.coins += 40
      revision++
    }
    return Response.json({ user, profile: cloud, revision, updatedAt: now, ranked, career: host })
  })
  location.href = accountHost
  account.start(profile)
  await until(() => account.state.phase === 'synced')
  assert.equal(profile.save.coins, 480)
  assert.deepEqual(account.career, host)
  assert.equal(account.ranked?.stars, ranked.stars)
  assert.deepEqual(requests, [])
  assert.equal(await account.claimDaily(day, 'win'), true)
  assert.equal(profile.save.coins, 520)
  assert.equal(requests.length, 1)
  assert.deepEqual(account.career.daily.claimed, ['win'])
  assert.equal(localStorage.getItem(guestCareerKey), stored)
  await account.signOut()
  assert.equal(profile.save.coins, 380)
  assert.deepEqual(account.career, JSON.parse(stored))
  assert.equal(await account.claimDaily(day, 'play'), false)
})
