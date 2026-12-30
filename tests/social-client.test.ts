import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import type { AccountState } from '../src/account-types.ts'
import { SocialStore } from '../src/meta/social.ts'
import type { Gift, SocialReply, SocialState } from '../src/social.ts'

function pendingReply() {
  let resolve!: (result: SocialReply) => void
  const promise = new Promise<SocialReply>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const guest: AccountState = { enabled: true, phase: 'guest', user: null, updatedAt: 0 }
const signed = (name: string): AccountState => ({
  ...guest,
  phase: 'synced',
  handle: name,
  user: { id: name.slice(0, 1).toLowerCase().repeat(24), name, picture: '' },
})
const sample = (patch: Partial<SocialState> = {}): SocialState => ({
  revision: 1,
  friends: [],
  incoming: [],
  outgoing: [],
  received: [],
  sent: [],
  invites: [],
  destination: null,
  claimsLeft: 5,
  giftsLeft: 5,
  ...patch,
})

test('unread combines only live invites, incoming requests, unopened looks and claimable coins', () => {
  const store = new SocialStore(async () => ({ ok: false, error: 'unavailable' }))
  const now = Date.now()
  const mail = (opened: boolean) => ({ name: 'Birch', id: randomUUID(), at: now, opened })
  const invite = { name: 'Ally', kind: 'party', mode: 'aram', code: '1234' } as const
  const coins: Gift[] = Array.from({ length: 8 }, () => ({ ...mail(false), kind: 'coins' }))
  const state = sample({
    incoming: ['Cloud', 'Dew'],
    outgoing: ['Forest'],
    received: [
      ...coins,
      { ...mail(false), kind: 'cosmetic', item: 'mint' },
      { ...mail(true), kind: 'cosmetic', item: 'gold' },
      { ...mail(true), kind: 'coins' },
    ],
    sent: coins,
    invites: [
      { ...invite, expires: now - 1, id: randomUUID() },
      { ...invite, expires: now + 60000, id: randomUUID() },
    ],
  })
  assert.equal(store.unread(), 0)
  assert.equal(store.unread(state), 2 + 1 + 5 + 1)
  assert.equal(store.unread({ ...state, claimsLeft: 0 }), 2 + 1 + 1)
  assert.equal(store.unread({ ...state, received: coins.slice(0, 1) }), 2 + 1 + 1)
})

test('a slow refresh cannot roll back a gift, and concurrent actions never send twice', async () => {
  const read = pendingReply()
  const write = pendingReply()
  const requests: string[] = []
  const store = new SocialStore((action) => {
    requests.push(action?.kind ?? 'refresh')
    return action ? write.promise : read.promise
  })
  assert.equal(store.identify(signed('Ally')), true)
  const poll = store.refresh()
  assert.equal(store.refresh(), poll)
  const pay = { kind: 'gift', item: 'mint', name: 'Birch' } as const
  const purchase = store.act(pay)
  assert.equal(store.refresh(), purchase)
  assert.deepEqual(await store.act(pay), { ok: false, error: 'busy' })
  write.resolve({ ok: true, state: sample({ revision: 2, giftsLeft: 4 }) })
  assert.ok((await purchase).ok)
  read.resolve({ ok: true, state: sample() })
  await poll
  assert.deepEqual(requests, ['refresh', 'gift'])
  assert.equal(store.current?.revision, 2)
  assert.equal(store.current?.giftsLeft, 4)
})

test('switching accounts immediately clears social data, including late results, and skips identical snapshots', async () => {
  const work = pendingReply()
  let count = 0
  const store = new SocialStore(async () => {
    if (++count === 3) return work.promise
    return { ok: true, state: sample({ incoming: [count < 3 ? 'Breeze' : 'Acorn'] }) }
  })
  const events: number[] = []
  const stop = store.subscribe((data) => events.push(store.unread(data)))
  assert.equal((await store.refresh()).ok, false)
  assert.equal(count, 0)
  store.identify(signed('Ally'))
  await store.refresh()
  await store.refresh()
  assert.deepEqual(events, [0, 1])
  const pending = store.refresh()
  assert.equal(store.identify({ ...signed('Ally'), phase: 'syncing' }), false)
  store.identify(signed('Birch'))
  assert.equal(store.unread(), 0)
  await store.refresh()
  work.resolve({ ok: true, state: sample({ incoming: ['Breeze'] }) })
  assert.deepEqual(await pending, { ok: false, error: 'login' })
  assert.deepEqual(store.current?.incoming, ['Acorn'])
  store.identify(guest)
  assert.equal(store.current, undefined)
  assert.deepEqual(await store.act({ kind: 'coins', name: 'Ally' }), { ok: false, error: 'login' })
  assert.deepEqual(events, [0, 1, 0, 1, 0])
  stop()
})

test('expired authentication clears the cached social state while a transient outage can be retried', async () => {
  let code = 0
  const store = new SocialStore(async () => {
    if (code) throw Object.assign(new Error('Unavailable'), { status: code })
    return { ok: true, state: sample({ incoming: ['Archer'] }) }
  })
  store.identify(signed('Birch'))
  await store.refresh()
  code = 503
  assert.deepEqual(await store.refresh(), { ok: false, error: 'unavailable' })
  assert.equal(store.unread(), 1)
  code = 401
  assert.deepEqual(await store.refresh(), { ok: false, error: 'login' })
  assert.equal(store.unread(), 0)
})
