import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { accountHost, projectSite } from '../src/account-types.ts'
import { AccountAPI } from '../src/meta/account-api.ts'
import { NOTE_LIMIT, SOCIAL_LIMIT, type SocialAction, type SocialState } from '../src/social.ts'

const account = 'a'.repeat(24)
const card = { name: 'Snow', status: 'lobby', stars: 123, dailySent: false } as const
const coins = {
  id: randomUUID(),
  kind: 'coins',
  name: 'Former',
  at: 1_800_000_000_000,
  opened: false,
} as const
const gift = {
  ...coins,
  id: randomUUID(),
  kind: 'cosmetic',
  item: 'mint',
  note: '🎁'.repeat(NOTE_LIMIT),
} as const
const destination = { kind: 'room', code: '0012', mode: 'duel' } as const
const invite = {
  id: randomUUID(),
  kind: 'party',
  code: '1234',
  mode: 'ranked',
  name: card.name,
  expires: coins.at + 60_000,
} as const
const state: SocialState = {
  revision: 1,
  friends: [card],
  incoming: ['Fox'],
  outgoing: ['Cloud'],
  received: [coins],
  sent: [gift],
  invites: [invite],
  destination,
  claimsLeft: 3,
  giftsLeft: 4,
}
const ok = { ok: true, state }

test('social binds private reads and actions to the account, never to a supplied room host', async (t) => {
  const api = new AccountAPI(new URL(projectSite + '?server=wss://elsewhere.test'))
  const action = { kind: 'gift', name: card.name, item: 'mint', note: gift.note } as const
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, accountHost + '/api/account/social')
    assert.equal(options.credentials, 'include')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    const headers = new Headers(options.headers)
    assert.equal(headers.get('X-Milky-Account'), account)
    if (options.method === 'POST') {
      assert.equal(headers.get('Content-Type'), 'application/json')
      assert.deepEqual(JSON.parse(String(options.body)), action)
    } else {
      assert.equal(options.method, 'GET')
      assert.equal(options.body, undefined)
    }
    return Response.json(ok)
  })
  assert.deepEqual(await api.social(account), ok)
  assert.deepEqual(await api.social(account, action), ok)
  assert.deepEqual(
    mock.mock.calls.map((call) => call.arguments[1]?.method),
    ['GET', 'POST'],
  )
  await assert.rejects(api.social(''), { status: 401 })
  api.retire()
  await assert.rejects(api.social(account), { status: 404 })
  for (const url of ['file:///play.html', 'https://example.github.io/game/'])
    await assert.rejects(new AccountAPI(new URL(url)).social(account, action), { status: 404 })
  assert.equal(mock.mock.callCount(), 2)
})

test('social separates HTTP failures, throttling and exact business errors', async (t) => {
  const api = new AccountAPI(new URL(accountHost))
  let status = 200
  let body = JSON.stringify({ ok: false, error: 'not_friends' })
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }))
  assert.deepEqual(await api.social(account), { ok: false, error: 'not_friends' })
  for (status of [401, 403, 404, 500, 503]) await assert.rejects(api.social(account), { status })
  status = 400
  body = JSON.stringify({ ok: false, error: 'invalid' })
  assert.deepEqual(await api.social(account), { ok: false, error: 'invalid' })
  body = 'not JSON'
  status = 429
  assert.deepEqual(await api.social(account), { ok: false, error: 'rate_limited' })
  status = 200
  await assert.rejects(api.social(account), { status: 422 })
  for (const value of [
    null,
    [],
    { ok: true },
    { ok: false, error: 'unknown' },
    { ok: false, error: 'owned', account },
    { ...ok, user: account },
    { ...ok, claimed: 0 },
  ]) {
    body = JSON.stringify(value)
    await assert.rejects(api.social(account), { status: 422 })
  }
})

test('legacy one-way requests and unclaimed mail survive limits and prior friendships', async (t) => {
  const api = new AccountAPI(new URL(accountHost))
  const incoming = Array.from({ length: SOCIAL_LIMIT + 1 }, (_, i) => 'Name' + i)
  const received = incoming.map(() => ({ ...coins, id: randomUUID() }))
  const reply = { ok: true, state: { ...state, incoming, received, destination: null } }
  t.mock.method(globalThis, 'fetch', async () => Response.json(reply))
  assert.deepEqual(await api.social(account), reply)
})

test('social rejects private fields, invalid relationships, malformed mail and destinations', async (t) => {
  const api = new AccountAPI(new URL(accountHost))
  let patch: object = {}
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, state: { ...state, ...patch } }))
  const names = Array.from({ length: SOCIAL_LIMIT + 1 }, (_, i) => 'N' + i)
  for (patch of [
    { account },
    { revision: -1 },
    { claimsLeft: 6 },
    { giftsLeft: 0.1 },
    { incoming: ['FOX', 'Fox'] },
    { outgoing: ['snow'] },
    { incoming: ['Cloud'] },
    { incoming: [account] },
    { outgoing: names },
    { friends: names.map((name) => ({ ...card, name })) },
    ...[
      null,
      { ...card, account },
      { ...card, name: ' Player ' },
      { ...card, name: 'a@b' },
      { ...card, status: 'away' },
      { ...card, stars: -1 },
      { ...card, stars: 2.1 },
      { ...card, dailySent: 1 },
    ].map((friend) => ({ friends: [friend] })),
    { destination: { ...destination, mode: 'ranked' } },
    { destination: { ...destination, code: 1234 } },
    { destination: { ...destination, account } },
    { invites: [coins] },
    { invites: [invite, invite] },
    ...[
      { account },
      { id: account },
      { expires: 1_800_000_000 },
      { mode: 'classic' },
      { name: 'Former' },
    ].map((change) => ({ invites: [{ ...invite, ...change }] })),
    { received: [coins, coins] },
    { sent: [coins] },
    { received: [invite] },
    { received: [{ ...coins, note: 'x' }] },
    ...[
      { id: account },
      { at: -1 },
      { at: 1_800_000_000 },
      { name: account },
      { opened: 0 },
      { account },
      { item: 'classic' },
      { item: 'seasonGlory' },
      { item: 'constructor' },
      { note: 'x'.repeat(NOTE_LIMIT + 1) },
      { note: account },
      { note: '<img>' },
      { note: 'a\nb' },
      { note: 'a\u202eb' },
    ].map((change) => ({ sent: [{ ...gift, ...change }] })),
  ])
    await assert.rejects(api.social(account), { status: 422 }, JSON.stringify(patch))
})

test('ownership, claims and resolved invitations only accept data for the requested action', async (t) => {
  const api = new AccountAPI(new URL(accountHost))
  let extra: object = {}
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ...ok, ...extra }))
  const cases: [SocialAction, object, object[]][] = [
    [
      { kind: 'owned', name: card.name },
      { owned: ['mint'] },
      [{ owned: ['classic'] }, { owned: ['mint', 'mint'] }],
    ],
    [
      { kind: 'owners', item: 'mint' },
      { owners: [card.name] },
      [{ owners: ['Former'] }, { owners: [account] }],
    ],
    [{ kind: 'claim', id: coins.id }, { claimed: 0 }, [{ claimed: 2 }, { claimed: -1 }]],
    [{ kind: 'claimAll', ids: [coins.id, randomUUID()] }, { claimed: 2 }, [{ claimed: 3 }, { claimed: 0.5 }]],
    [
      { kind: 'join', id: invite.id },
      { invite },
      [{ invite: { ...invite, id: randomUUID() } }, { invite: { ...invite, account } }],
    ],
  ]
  for (const [action, valid, invalid] of cases) {
    extra = valid
    assert.deepEqual(await api.social(account, action), { ...ok, ...valid })
    for (extra of [{}, { ...valid, account }, ...invalid])
      await assert.rejects(api.social(account, action), { status: 422 })
    extra = valid
    await assert.rejects(api.social(account, { kind: 'coins', name: card.name }), { status: 422 })
  }
})

test('social never posts a private field, invalid target, unsafe note or malformed claim list', async (t) => {
  const api = new AccountAPI(new URL(accountHost))
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(ok))
  for (const action of [
    { kind: 'request', name: account },
    { kind: 'accept', name: 'Snow', account },
    { kind: 'gift', name: 'Snow', item: 'classic' },
    { kind: 'gift', name: 'Snow', item: 'mint', note: '<img>' },
    { kind: 'invite', name: 'Snow', target: 'room', code: '1' },
    { kind: 'open', id: account },
    { kind: 'claimAll', ids: [] },
    { kind: 'claimAll', ids: [coins.id, coins.id] },
    { kind: 'claimAll', ids: Array.from({ length: 6 }, () => randomUUID()) },
  ])
    await assert.rejects(api.social(account, action as SocialAction), { status: 422 })
  assert.equal(mock.mock.callCount(), 0)
})
