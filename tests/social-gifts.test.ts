import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Accounts } from '../server/accounts.ts'
import { prices, type Cosmetic } from '../src/meta/cosmetics.ts'
import { rewardIds } from '../src/meta/entitlements.ts'
import { giftable, giftItems, type SocialAction, type SocialError } from '../src/social.ts'

type Player = { id: string; name: string }
const midnight = Date.UTC(2026, 0, 1)

async function act(store: Accounts, player: Player, action?: SocialAction) {
  const reply = await store.social(player.id, action)
  if (!reply.ok) assert.fail(`${action?.kind ?? 'read'} failed for ${player.name}: ${reply.error}`)
  return reply
}

async function refused(store: Accounts, player: Player, action: SocialAction, error: SocialError) {
  assert.deepEqual(await store.social(player.id, action), { ok: false, error })
}

async function snapshot(store: Accounts, player: Player) {
  const account = await store.read(player.id)
  assert.ok(account.profile)
  assert.equal((await act(store, player)).state.revision, account.revision)
  return { ...account, profile: account.profile }
}

async function connect(store: Accounts, a: Player, b: Player) {
  await act(store, a, { kind: 'request', name: b.name })
  const { state } = await act(store, b, { kind: 'request', name: a.name })
  assert.ok(state.friends.some((f) => f.name === a.name))
}

async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'social-gifts-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let now = midnight - 1
  const instance = () => new Accounts(dir, () => now)
  const store = instance()
  async function register(name: string) {
    const id = randomBytes(12).toString('hex')
    assert.deepEqual(await store.claimHandle(id, name), { handle: name })
    return { id, name }
  }
  const green = await register('Green')
  const blue = await register('Blue')
  await connect(store, green, blue)
  function nextDay() {
    now = midnight
  }
  return { store, instance, green, blue, register, nextDay }
}

async function win(store: Accounts, player: Player) {
  await store.settle(player.id, {
    id: randomUUID(),
    name: player.name,
    hero: 'frog',
    won: true,
    medal: 'MVP',
    ranked: false,
    afk: false,
    underdog: false,
    opponentMmr: 1000,
  })
}

test('only priced, purchasable cosmetics appear in the gift catalog', () => {
  const items = Object.keys(prices) as Cosmetic[]
  const earned = new Set<Cosmetic>(rewardIds)
  const expected = items.filter((item) => prices[item] > 0 && !earned.has(item))
  assert.deepEqual([...giftItems].sort(), expected.sort())
  for (const item of items) assert.equal(giftable(item), expected.includes(item), item)
  for (const bad of [null, 1, ['mint'], 'unknown', 'constructor', '__proto__'])
    assert.equal(giftable(bad), false)
})

test('pending requests grant no gift or inventory access, and denied gifts leave both accounts intact', async (t) => {
  const { store, green, blue, register } = await fixture(t)
  const red = await register('Red')
  await act(store, green, { kind: 'request', name: red.name })
  const before = await Promise.all([green, blue, red].map((p) => snapshot(store, p)))
  await refused(store, green, { kind: 'gift', name: red.name, item: 'mint' }, 'not_friends')
  await refused(store, red, { kind: 'coins', name: green.name }, 'not_friends')
  await refused(store, green, { kind: 'owned', name: red.name }, 'not_friends')
  for (const item of ['classic', ...rewardIds] as const)
    await refused(store, green, { kind: 'gift', name: blue.name, item }, 'invalid')
  assert.ok(before[0].profile.coins < prices.starCourier)
  await refused(store, green, { kind: 'gift', name: blue.name, item: 'starCourier' }, 'insufficient')
  assert.deepEqual(await Promise.all([green, blue, red].map((p) => snapshot(store, p))), before)
  const { state } = await act(store, green)
  assert.equal(state.giftsLeft, 5)
  assert.deepEqual(state.sent, [])
  for (const p of [blue, red]) assert.deepEqual((await act(store, p)).state.received, [])
})

test('a gift charges once, preserves prior unlocks and is owned before its note is opened', async (t) => {
  const { store, instance, green, blue, register } = await fixture(t)
  await win(store, blue)
  const red = await register('Red')
  for (const player of [blue, red]) {
    const { revision } = await store.read(player.id)
    const unlocked = await store.unlock(player.id, 'frog', { skin: 'mint' }, revision)
    assert.ok(unlocked.profile?.owned.includes('mint'))
  }
  const sender = await snapshot(store, green)
  const recipient = await snapshot(store, blue)
  assert.ok(recipient.profile.owned.includes('firstLight'))
  const owned = { kind: 'owned', name: blue.name } as const
  assert.deepEqual((await act(store, green, owned)).owned, ['mint'])
  assert.deepEqual((await act(store, green, { kind: 'owners', item: 'mint' })).owners, [blue.name])
  await refused(store, green, { kind: 'gift', name: blue.name, item: 'mint' }, 'owned')
  const owners = { kind: 'owners', item: 'crown' } as const
  assert.deepEqual((await act(store, green, owners)).owners, [])
  const gift = { kind: 'gift', name: blue.name, item: 'crown' } as const
  const note = 'Nice play!\u0000\n\u202e' + 'x'.repeat(70)
  const { state } = await act(store, green, { ...gift, note })
  const paid = await snapshot(store, green)
  const delivered = await snapshot(instance(), blue)
  assert.equal(state.revision, paid.revision)
  assert.equal(state.giftsLeft, 4)
  assert.equal(paid.revision, sender.revision + 1)
  assert.equal(delivered.revision, recipient.revision + 1)
  assert.deepEqual(paid.profile, { ...sender.profile, coins: sender.profile.coins - prices.crown })
  assert.deepEqual(
    { ...delivered.profile, owned: [...delivered.profile.owned].sort() },
    {
      ...recipient.profile,
      owned: [...recipient.profile.owned, 'crown'].sort(),
    },
  )
  const stale = await instance().write(blue.id, recipient.profile, recipient.revision)
  assert.equal(stale.conflict, true)
  assert.deepEqual(stale.profile, delivered.profile)
  assert.deepEqual((await act(store, green, owners)).owners, [blue.name])
  assert.deepEqual((await act(store, green, owned)).owned?.sort(), ['crown', 'mint'])
  await refused(store, green, gift, 'owned')

  const { received } = (await act(store, blue)).state
  assert.equal(received.length, 1)
  const mail = received[0]
  assert.ok(mail.kind === 'cosmetic' && mail.note)
  assert.equal(mail.item, 'crown')
  assert.equal(mail.at, midnight - 1)
  assert.equal(mail.name, green.name)
  assert.equal(mail.opened, false)
  assert.match(mail.note, /^Nice play!/)
  assert.doesNotMatch(mail.note, /[\p{Cc}\p{Bidi_Control}]/u)
  assert.ok([...mail.note].length <= 60)
  const { sent } = (await act(instance(), green)).state
  assert.equal(sent.length, 1)
  assert.ok(sent[0].kind === 'cosmetic')
  assert.equal(sent[0].id, mail.id)
  assert.equal(sent[0].name, blue.name)
  assert.equal(sent[0].item, mail.item)
  assert.equal(sent[0].note, mail.note)
  for (const account of [store, instance()]) {
    const opened = await act(account, blue, { kind: 'open', id: mail.id })
    assert.deepEqual(opened.state.received, [{ ...mail, opened: true }])
  }
  assert.deepEqual(await snapshot(store, green), paid)
  assert.deepEqual(await snapshot(store, blue), delivered)
})

test('opposite gifts across instances preserve both charges and both deliveries', async (t) => {
  const { store, instance, green, blue } = await fixture(t)
  const other = instance()
  const a = await snapshot(store, green)
  const b = await snapshot(other, blue)
  await Promise.all([
    act(store, green, { kind: 'gift', name: blue.name, item: 'mint' }),
    act(other, blue, { kind: 'gift', name: green.name, item: 'sprout' }),
  ])
  const first = await snapshot(other, green)
  const second = await snapshot(store, blue)
  assert.equal(first.profile.coins, a.profile.coins - prices.mint)
  assert.equal(second.profile.coins, b.profile.coins - prices.sprout)
  assert.deepEqual(first.profile.owned, [...a.profile.owned, 'sprout'])
  assert.deepEqual(second.profile.owned, [...b.profile.owned, 'mint'])
  for (const p of [green, blue]) {
    const { state } = await act(store, p)
    assert.equal(state.sent.length, 1)
    assert.equal(state.received.length, 1)
    assert.equal(state.giftsLeft, 4)
  }
})

test('two senders racing for the same item produce one payment and one delivery', async (t) => {
  const { store, instance, green, blue, register } = await fixture(t)
  const red = await register('Red')
  await connect(store, red, blue)
  const senders = [green, red]
  const before = await Promise.all(senders.map((p) => snapshot(store, p)))
  const gift = { kind: 'gift', name: blue.name, item: 'mint' } as const
  const replies = await Promise.all([store.social(green.id, gift), instance().social(red.id, gift)])
  assert.equal(replies.filter((r) => r.ok).length, 1)
  for (const [i, p] of senders.entries()) {
    const reply = replies[i]
    if (!reply.ok) assert.equal(reply.error, 'owned')
    const after = await snapshot(store, p)
    assert.equal(after.profile.coins, before[i].profile.coins - (reply.ok ? prices.mint : 0))
    const { state } = await act(store, p)
    assert.equal(state.sent.length, reply.ok ? 1 : 0)
    assert.equal(state.giftsLeft, reply.ok ? 4 : 5)
  }
  const { state } = await act(store, blue)
  assert.equal(state.received.length, 1)
  assert.equal(state.received[0].name, senders[replies.findIndex((r) => r.ok)].name)
  assert.equal((await snapshot(store, blue)).profile.owned.filter((id) => id === 'mint').length, 1)
})

test('the fifth cosmetic exhausts the sender allowance until UTC midnight', async (t) => {
  const { store, instance, green, blue, register, nextDay } = await fixture(t)
  await win(store, green)
  const before = await snapshot(store, green)
  assert.ok(before.profile.coins >= 6 * prices.sprout)
  const gift = (name: string) => ({ kind: 'gift', name, item: 'sprout' }) as const
  for (let i = 0; i < 5; i++) {
    const friend = await register('Friend' + i)
    await connect(store, green, friend)
    assert.equal((await act(store, green, gift(friend.name))).state.giftsLeft, 4 - i)
  }
  await refused(instance(), green, gift(blue.name), 'daily_limit')
  assert.equal((await snapshot(store, green)).profile.coins, before.profile.coins - 5 * prices.sprout)
  assert.deepEqual((await act(store, blue)).state.received, [])
  nextDay()
  const { state } = await act(instance(), green, gift(blue.name))
  assert.equal(state.giftsLeft, 4)
  assert.equal(state.sent[0].name, blue.name)
  assert.equal((await snapshot(store, green)).profile.coins, before.profile.coins - 6 * prices.sprout)
})

test('free coins follow the friend through rename and removal, and a claim credits once', async (t) => {
  const { store, instance, green, blue, nextDay } = await fixture(t)
  const before = await snapshot(store, green)
  const send = { kind: 'coins', name: blue.name } as const
  const { state } = await act(store, green, send)
  assert.equal(state.friends[0].dailySent, true)
  assert.equal(state.giftsLeft, 5)
  assert.deepEqual(await snapshot(store, green), before)
  await refused(store, green, send, 'already_sent')
  const renamed = { ...blue, name: 'Azure' }
  assert.deepEqual(await store.claimHandle(blue.id, renamed.name), { handle: renamed.name })
  const again = { kind: 'coins', name: renamed.name } as const
  await refused(instance(), green, again, 'already_sent')
  await act(store, green, { kind: 'remove', name: renamed.name })
  await connect(store, renamed, green)
  assert.equal((await act(store, green)).state.friends[0].dailySent, true)
  await refused(instance(), green, again, 'already_sent')
  const { received } = (await act(store, renamed)).state
  assert.equal(received.length, 1)
  assert.equal(received[0].kind, 'coins')
  assert.equal(received[0].opened, false)
  const wallet = await snapshot(store, renamed)
  const claim = { kind: 'claim', id: received[0].id } as const
  const result = await act(store, renamed, claim)
  assert.equal(result.state.claimsLeft, 4)
  assert.equal(result.state.received[0].opened, true)
  assert.ok(result.claimed && result.claimed > 0)
  assert.equal((await act(instance(), renamed, claim)).claimed, 0)
  const after = await snapshot(store, renamed)
  assert.equal(after.profile.coins, wallet.profile.coins + 20)
  assert.equal(after.revision, wallet.revision + 1)
  nextDay()
  assert.equal((await act(store, green)).state.friends[0].dailySent, false)
  await act(store, green, again)
  assert.equal((await act(store, renamed)).state.received.filter((g) => !g.opened).length, 1)
})

test('claimAll respects remaining claims, replays for zero and carries unpaid coins into the next UTC day', async (t) => {
  const { store, instance, green, blue, register, nextDay } = await fixture(t)
  const before = await snapshot(store, blue)
  const send = { kind: 'coins', name: blue.name } as const
  await act(store, green, send)
  for (let i = 0; i < 5; i++) {
    const friend = await register('Friend' + i)
    await connect(store, friend, blue)
    await act(store, friend, send)
  }
  const { received, claimsLeft } = (await act(store, blue)).state
  assert.equal(claimsLeft, 5)
  assert.equal(received.length, 6)
  const ids = received.map((g) => g.id)
  assert.equal(new Set(ids).size, 6)
  await act(store, blue, { kind: 'claim', id: ids[0] })
  const batch = { kind: 'claimAll', ids: ids.slice(1) } as const
  const { state, claimed } = await act(store, blue, batch)
  assert.ok(claimed && claimed > 0)
  assert.equal(state.claimsLeft, 0)
  const unpaid = state.received.filter((g) => !g.opened)
  assert.equal(unpaid.length, 1)
  const paid = await snapshot(store, blue)
  assert.equal(paid.profile.coins, before.profile.coins + 5 * 20)
  const replay = { kind: 'claimAll', ids: state.received.filter((g) => g.opened).map((g) => g.id) } as const
  assert.equal(replay.ids.length, 5)
  assert.equal((await act(instance(), blue, replay)).claimed, 0)
  assert.deepEqual(await snapshot(store, blue), paid)
  nextDay()
  assert.equal((await act(store, blue)).state.claimsLeft, 5)
  assert.equal((await act(store, blue, replay)).claimed, 0)
  const final = await act(instance(), blue, batch)
  assert.equal(final.state.claimsLeft, 4)
  assert.ok(final.state.received.every((g) => g.opened))
  assert.equal((await act(store, blue, batch)).claimed, 0)
  assert.equal((await snapshot(store, blue)).profile.coins, before.profile.coins + 6 * 20)
})
