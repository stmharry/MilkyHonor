// Loopback-only responses for the production account and social clients.
// A social mutation never returns a wallet. The client has to pull /api/profile.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initialRanked } from '../server/season.ts'
import { giftable } from '../src/social.ts'
import { prices } from '../src/meta/cosmetics.ts'
import { entitled } from '../src/meta/entitlements.ts'
import { Profile, SAVE_KEY } from '../src/meta/profile.ts'

export async function socialFixture(page, site) {
  const user = { id: 'a'.repeat(24), name: 'MoonReed', picture: '' }
  const identity = { user, handle: user.name, needsHandle: false }
  const ranked = initialRanked()
  const fresh = new Profile({ getItem: () => null, setItem() {} }).save
  let profile = { ...fresh, coins: 12345, owned: ['classic', 'lilac', 'gold'] }
  let signedIn = false
  let updatedAt = Date.now()
  const friend = (name, status, stars, dailySent = false) => ({ name, status, stars, dailySent })
  const envelope = (name, minutes, opened, item, note) => ({
    id: randomUUID(),
    name,
    at: Date.now() - minutes * 60000,
    opened,
    ...(item ? { kind: 'cosmetic', item, note } : { kind: 'coins' }),
  })
  const present = envelope('RiverMint', 1, false, 'gold', 'For the final push.')
  const history = envelope('CloudFox', 90, true, 'lilac', 'Good save.')
  const state = {
    revision: 1,
    friends: [
      friend('RiverMint', 'online', 33),
      friend('MoonlightRider', 'queue', 19, true),
      friend('CloudFox', 'offline', 3),
      friend('Maple', 'lobby', 21),
      friend('Koi', 'match', 12),
    ],
    incoming: ['FrostFin'],
    outgoing: ['Lotus'],
    received: [present, envelope('Koi', 4, false), envelope('Maple', 7, false), history],
    sent: [envelope('MoonlightRider', 3, false), envelope('CloudFox', 1500, true, 'peach', 'Well played.')],
    invites: [],
    destination: null,
    claimsLeft: 5,
    giftsLeft: 5,
  }
  const owned = new Map([
    ['CloudFox', ['classic', 'peach']],
    ['RiverMint', ['classic', 'lilac']],
  ])
  const items = (name) => owned.get(name) ?? ['classic']
  const ok = (extra) => ({ ok: true, state, ...extra })
  function changed() {
    state.revision++
    updatedAt = Date.now()
  }

  function act({ kind, name, item, note, id, ids }) {
    const card = state.friends.find((f) => f.name === name)
    if (kind === 'owned' && card) return ok({ owned: items(name).filter(giftable) })
    if (kind === 'owners')
      return ok({ owners: state.friends.map((f) => f.name).filter((n) => items(n).includes(item)) })
    let result
    if (kind === 'request' && name === 'Sprout') {
      state.outgoing.push(name)
    } else if (kind === 'cancel' && state.outgoing.includes(name)) {
      state.outgoing = state.outgoing.filter((n) => n !== name)
    } else if (kind === 'accept' && state.incoming.includes(name)) {
      state.incoming = state.incoming.filter((n) => n !== name)
      state.friends.push(friend(name, 'online', 9))
    } else if (kind === 'coins' && card && !card.dailySent) {
      card.dailySent = true
      state.sent.unshift(envelope(name, 0, false))
    } else if (kind === 'claimAll') {
      const coins = state.received.filter((g) => !g.opened && g.kind === 'coins')
      assert.deepEqual(ids.toSorted(), coins.map((g) => g.id).sort())
      for (const g of coins) g.opened = true
      state.claimsLeft -= coins.length
      profile.coins += coins.length * 20
      result = { claimed: coins.length }
    } else if (kind === 'open' && id === present.id && !present.opened) {
      present.opened = true
      assert(profile.owned.includes(present.item))
    } else if (kind === 'gift' && card && prices[item] > 0) {
      if (items(name).includes(item)) return { ok: false, error: 'owned' }
      owned.set(name, [...items(name), item])
      profile.coins -= prices[item]
      state.giftsLeft--
      state.sent.unshift(envelope(name, 0, false, item, note))
    } else {
      assert.fail('Unexpected social action ' + kind)
    }
    changed()
    return ok(result)
  }

  const origin = new URL(site).origin
  await page.route(
    (url) => url.origin !== origin || /^\/(auth|api)\//.test(url.pathname),
    (route, request) => {
      const url = new URL(request.url())
      if (url.origin !== origin) return route.abort()
      const key = request.method() + ' ' + url.pathname
      const reply = (json, status = 200) =>
        route.fulfill({ json, status, headers: { 'Cache-Control': 'no-store' } })
      if (key === 'GET /auth/status')
        return reply({ enabled: true, ...(signedIn ? identity : { user: null }) })
      if (key === 'GET /api/ranked/status')
        return reply({ queues: { ranked: 0, aram: 0 }, ...(signedIn && { ranked }) })
      assert(signedIn, 'Guest requested ' + key)
      assert.equal(request.headers()['x-milky-account'], user.id, key)
      if (key === 'GET /api/account/social') return reply(ok())
      if (key === 'POST /api/account/social') return reply(act(request.postDataJSON()))
      if (key === 'GET /api/profile' || key === 'PUT /api/profile') {
        let status = 200
        if (request.method() === 'PUT') {
          const data = request.postDataJSON()
          if (data.baseRevision !== state.revision) status = 409
          else {
            profile = entitled(data.profile, profile)
            changed()
          }
        }
        return reply(
          { ...identity, profile, revision: state.revision, updatedAt, ranked, welcomeGranted: true },
          status,
        )
      }
      assert.fail('Unexpected account request ' + key)
    },
  )
  return {
    signIn() {
      signedIn = true
    },
    saveKey: SAVE_KEY + '.' + user.id,
    get profile() {
      return profile
    },
    state,
    present,
    history,
  }
}
