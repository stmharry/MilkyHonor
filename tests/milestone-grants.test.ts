import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { hostPolicy } from '../server/access.ts'
import { Accounts } from '../server/accounts.ts'
import { Auth } from '../server/auth.ts'
import { Sessions } from '../server/sessions.ts'
import { prices, type Cosmetic } from '../src/meta/cosmetics.ts'
import { rewardIds } from '../src/meta/entitlements.ts'
import { defaults, maxHistory, MAX_BYTES, Profile, type Save } from '../src/meta/profile.ts'
import type { Outcome } from '../src/progression.ts'
import { signatureOf } from '../src/sim/looks.ts'
import { ACCESSORIES, HERO_IDS, SKINS } from '../src/sim/types.ts'

const id = 'a'.repeat(24)
const now = 1_800_000_000_000
const all = Object.keys(prices) as Cosmetic[]
const game = (patch: Partial<Outcome> = {}): Outcome => ({
  id: randomUUID(),
  name: 'River',
  hero: 'frog',
  ranked: false,
  won: true,
  afk: false,
  medal: '',
  underdog: false,
  opponentMmr: 1000,
  ...patch,
})

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'milestones-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const restart = () => new Accounts(dir, () => now)
  const file = join(dir, id + '.json')
  const record = () => JSON.parse(readFileSync(file, 'utf8'))
  const replace = (data: object) => writeFileSync(file, JSON.stringify(data))
  return { dir, restart, store: restart(), file, record, replace }
}

test('only trusted non-AFK results progress once, even after a matching claim or a restart', async (t) => {
  const { store, restart } = fixture(t)
  const loss = game({ won: false })
  const claim = { id: loss.id, at: now, seconds: 120, mode: 'classic', hero: 'dog', won: true } as const
  const paid = await store.claim(id, claim)
  assert.deepEqual(paid.online, { matches: 0, wins: 0 })
  assert.deepEqual(paid.profile?.owned, ['classic'])
  const afk = game({ ranked: true, afk: true })
  const skipped = await store.settle(id, afk)
  assert.deepEqual(skipped.online, paid.online)
  assert.deepEqual(skipped.profile?.owned, ['classic'])
  assert.deepEqual(await restart().settle(id, { ...afk, afk: false }), skipped)
  const [one, two] = await Promise.all([store.settle(id, loss), restart().settle(id, loss)])
  assert.deepEqual(two, one)
  assert.deepEqual(one.online, { matches: 1, wins: 0 })
  assert.deepEqual(one.profile?.owned, ['classic', 'firstLight'])
  assert.equal(one.profile?.coins, skipped.profile?.coins)
  assert.deepEqual(await store.claim(id, claim), one)
  for (let wins = 1; wins <= 10; wins++) {
    const result = await store.settle(id, game())
    assert.deepEqual(result.online, { matches: wins + 1, wins })
    assert.equal(result.profile?.owned.includes('pondSovereign'), wins === 10)
  }
  const latest = await restart().read(id)
  assert.deepEqual(latest.profile?.owned, ['classic', 'firstLight', 'pondSovereign'])
  assert.deepEqual(Object.keys(latest).sort(), [
    'career',
    'lastMastery',
    'lastRanked',
    'online',
    'profile',
    'ranked',
    'revision',
    'updatedAt',
    'welcomeGranted',
  ])
  assert.ok(!JSON.stringify(await store.leaderboard(id)).includes('online'))
})

test('Silver and Gold grant on the settlement that crosses the peak and survive demotion and stale edits', async (t) => {
  const { store, restart } = fixture(t)
  for (let stars = 1; stars <= 10; stars++) {
    const result = await store.settle(id, game({ ranked: true }))
    assert.equal(result.ranked?.peakStars, stars)
    assert.equal(result.profile?.owned.includes('silverMist'), stars >= 5)
    assert.equal(result.profile?.owned.includes('seasonGlory'), stars >= 10)
    assert.equal(result.profile?.coins, 480 + 80 + stars * 100)
  }
  const loss = await store.settle(id, game({ ranked: true, won: false }))
  assert.equal(loss.ranked?.stars, 9)
  assert.deepEqual(loss.profile?.owned, ['classic', ...rewardIds])
  const save = new Profile().save
  assert.deepEqual(await store.write(id, save, 10), { ...loss, conflict: true })
  const saved = await store.write(id, save, loss.revision, true)
  assert.deepEqual(saved.profile?.owned, loss.profile?.owned)
  const look = { skin: 'silverMist', signature: 'pondSovereign', recall: 'seasonGlory' } as const
  const equipped = await store.unlock(id, 'frog', look, saved.revision)
  assert.deepEqual(equipped.profile?.heroes.frog, { ...defaults('frog'), ...look })
  assert.equal(equipped.profile?.coins, loss.profile?.coins)
  assert.deepEqual(await restart().read(id), equipped)
})

test('migration ignores old claim IDs and credits only completions for unranked host IDs', async (t) => {
  const { store, record, replace, restart } = fixture(t)
  await store.claim(id, { id: randomUUID(), at: now, seconds: 120, mode: 'duel', hero: 'frog', won: true })
  const old = record()
  delete old.online
  replace(old)
  const claimed = await store.read(id)
  assert.deepEqual(claimed.online, { matches: 0, wins: 0 })
  assert.deepEqual(claimed.profile?.owned, ['classic'])
  old.results = Array.from({ length: 12 }, (_, i) => String(i).padStart(20, 'b'))
  replace(old)
  const migrated = await restart().read(id)
  assert.deepEqual(migrated.online, { matches: 12, wins: 0 })
  assert.deepEqual(migrated.profile?.owned, ['classic', 'firstLight'])
  assert.equal(migrated.profile?.coins, claimed.profile?.coins)
})

test('old result IDs overlap ranked totals and exclude a known AFK win', async (t) => {
  const { store, record, replace, restart } = fixture(t)
  await store.settle(id, game({ ranked: true, afk: true }))
  const old = record()
  delete old.online
  replace(old)
  const absent = await restart().read(id)
  assert.deepEqual(absent.online, { matches: 0, wins: 0 })
  assert.deepEqual(absent.profile?.owned, ['classic'])
  // One known AFK win plus nine other wins, with more retained IDs than ranked games.
  Object.assign(old.ranked, { wins: 10, losses: 2, peakStars: 7, stars: 4 })
  old.results.push(...Array.from({ length: 15 }, (_, i) => String(i).padStart(20, 'b')))
  old.results.push(old.results.at(-1))
  replace(old)
  const migrated = await restart().read(id)
  assert.deepEqual(migrated.online, { matches: 15, wins: 9 })
  assert.deepEqual(migrated.profile?.owned, ['classic', 'firstLight', 'silverMist'])
  assert.deepEqual(record().online, migrated.online)
  const win = await store.settle(id, game())
  assert.deepEqual(win.online, { matches: 16, wins: 10 })
  assert.ok(win.profile?.owned.includes('pondSovereign'))
  // Older ranked games can also outnumber the bounded digest history.
  old.ranked.wins = 140
  replace(old)
  assert.deepEqual((await store.read(id)).online, { matches: 141, wins: 139 })
})

test('a historical Platinum peak repairs missing grants once, even on a purchase conflict', async (t) => {
  const { store, record, replace, restart } = fixture(t)
  const initial = await store.settle(id, game({ ranked: true }))
  const old = record()
  Object.assign(old.ranked, { peakStars: 15, stars: 2, wins: 15, losses: 13 })
  replace(old)
  const stale = await store.unlock(id, 'frog', { signature: 'pondSovereign' }, 0)
  const repaired = await restart().read(id)
  assert.deepEqual(stale, { ...repaired, conflict: true })
  assert.equal(repaired.revision, initial.revision + 1)
  assert.deepEqual(repaired.profile?.owned, ['classic', ...rewardIds])
  assert.deepEqual(record().profile, repaired.profile)
  assert.equal(repaired.profile?.coins, initial.profile?.coins)
  assert.deepEqual(await store.read(id), repaired)
})

test('legacy import and profile writes cannot mint premium items from local rank or history', async (t) => {
  const { store } = fixture(t)
  const profile: Save = {
    ...new Profile().save,
    stars: 100,
    owned: all,
    heroes: {
      frog: { ...defaults('frog'), skin: 'firstLight', signature: 'pondSovereign', recall: 'seasonGlory' },
      dog: {
        ...defaults('dog'),
        skin: 'mint',
        signature: 'starCourier',
        recall: 'neonVortex',
        head: 'crown',
      },
    },
    history: Array.from({ length: 10 }, () => ({
      at: now,
      hero: 'dog',
      mode: 'classic',
      ranked: true,
      won: true,
      seconds: 120,
      kills: 1,
      assists: 0,
      deaths: 0,
      medal: '',
      delta: 1,
      protected: false,
      reward: 100,
    })),
  }
  const imported = await store.write(id, profile, 0, true)
  assert.deepEqual(imported.online, { matches: 0, wins: 0 })
  assert.deepEqual(imported.profile?.owned, [
    ...SKINS.filter((skin) => skin !== 'firstLight' && skin !== 'silverMist'),
    ...ACCESSORIES,
  ])
  assert.deepEqual(imported.profile?.heroes, {
    frog: defaults('frog'),
    dog: { ...defaults('dog'), skin: 'mint', head: 'crown' },
  })
  const edited = await store.write(id, profile, imported.revision)
  assert.deepEqual(edited.profile, imported.profile)
  assert.deepEqual(edited.online, imported.online)
})

test('a fully dressed roster, maximum history and both private ledgers fit the 64 KiB account', async (t) => {
  const { store, record, replace, file, restart } = fixture(t)
  await store.settle(id, game({ ranked: true }))
  const full = record()
  full.claims = Array.from({ length: 2048 }, (_, i) => String(i).padStart(20, 'c'))
  full.results = Array.from({ length: 128 }, (_, i) => String(i).padStart(20, 'd'))
  full.received = Array(12).fill(now)
  full.profile.owned = all
  for (const hero of HERO_IDS) {
    full.profile.heroes[hero] = {
      ...defaults(hero),
      skin: 'silverMist',
      signature: signatureOf(hero),
      recall: 'goldenLotus',
      head: 'shower',
      face: 'pacifier',
      back: 'sticker',
      preset: 2,
    }
  }
  full.profile.history = Array(maxHistory).fill({
    at: 8.64e15,
    hero: 'trickster',
    mode: 'classic',
    ranked: true,
    won: false,
    seconds: 1e9,
    kills: 1e9,
    assists: 1e9,
    deaths: 1e9,
    medal: 'SVP',
    delta: -1,
    protected: false,
    reward: 50,
  })
  replace(full)
  const latest = await store.settle(id, game({ ranked: true }))
  assert.ok(readFileSync(file).byteLength <= MAX_BYTES)
  assert.deepEqual(await restart().read(id), latest)
  assert.equal(record().claims.length, 2048)
  assert.equal(record().results.length, 128)
})

test('authenticated unlock rejects forged rewards and charges for an entire legal outfit once', async (t) => {
  const { dir, store, restart } = fixture(t)
  const host = 'wardrobe.example.test'
  const secret = randomUUID()
  const env = {
    GOOGLE_CLIENT_ID: 'fixture',
    GOOGLE_CLIENT_SECRET: randomUUID(),
    AUTH_SESSION_SECRET: secret,
    AUTH_DATA_DIR: dir,
    MILKY_HOSTS: host,
  }
  const user = { id, name: 'River', picture: '' }
  const token = await new Sessions(dir, secret, () => now).issue(user)
  const auth = new Auth(hostPolicy(env), env, fetch, () => now)
  const server = createServer((req, res) => void auth.serve(req, res))
  t.after(() => {
    server.close()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const { port } = address
  function unlock(hero: string, look: object, baseRevision: number, signed = true) {
    return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path: '/api/wardrobe/unlock',
          method: 'POST',
          headers: {
            host,
            origin: 'https://' + host,
            'content-type': 'application/json',
            ...(signed && { authorization: 'Bearer ' + token }),
          },
        },
        (res) => {
          let raw = ''
          res.on('data', (data) => {
            raw += data
          })
          res.on('error', reject)
          res.on('end', () => resolve({ status: res.statusCode!, body: JSON.parse(raw) }))
        },
      )
      req.on('error', reject)
      req.end(JSON.stringify({ hero, look, baseRevision }))
    })
  }
  const seed = await store.write(id, new Profile().save, 0)
  assert.equal((await unlock('dog', { recall: 'starGate' }, 1, false)).status, 401)
  assert.equal((await unlock('dog', { signature: 'pondSovereign' }, 1)).status, 400)
  assert.equal((await unlock('dog', { recall: 'starGate', price: 0 }, 1)).status, 400)
  assert.equal((await unlock('dog', { recall: 'bogus' }, 1)).status, 400)
  for (const look of [
    { skin: 'firstLight' },
    { skin: 'silverMist' },
    { recall: 'seasonGlory' },
    { signature: 'pondSovereign', recall: 'starGate' },
  ])
    assert.equal((await unlock('frog', look, 1)).status, 422)
  const outfit = { signature: 'starCourier', recall: 'neonVortex' }
  assert.equal((await unlock('dog', outfit, 1)).status, 422)
  assert.deepEqual(await store.read(id), seed)
  for (let i = 0; i < 12; i++) await store.settle(id, game())
  const before = await store.read(id)
  const purchase = () => unlock('dog', outfit, before.revision)
  const replies = await Promise.all([purchase(), purchase()])
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409])
  const paid = await restart().read(id)
  assert.equal(paid.profile?.coins, 80) // Only the daily bonus remains.
  assert.deepEqual(paid.profile?.heroes.dog, { ...defaults('dog'), ...outfit })
  for (const reply of replies)
    assert.deepEqual(reply.body, { ...paid, user, handle: null, needsHandle: true })
  assert.equal((await unlock('dog', {}, paid.revision)).status, 200)
  const cleared = await restart().read(id)
  assert.deepEqual(cleared.profile?.heroes.dog, defaults('dog'))
  assert.deepEqual(cleared.profile?.owned, paid.profile?.owned)
})
