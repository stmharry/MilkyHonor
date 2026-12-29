// After npm run build: [MOBILE_WEBKIT=1] node --import tsx scripts/signature-wallet.mjs
import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Accounts } from '../server/accounts.ts'
import { hostRoom } from './match-hub.mjs'
import { selectHomeHero } from './menu-actions.mjs'
import { button, mobile, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'
import { connect, signatureHost } from './signature-host.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Wallet sessions require loopback')
const player = { id: 'a'.repeat(24), name: 'MoonReed', picture: '' }
const rival = { id: 'b'.repeat(24), name: 'PondFox', picture: '' }
const dog = { signature: 'starCourier', recall: 'starGate' }
const frog = { signature: 'pondSovereign', recall: 'seasonGlory' }
const rewards = ['firstLight', 'silverMist', frog.recall, frog.signature]
const dir = await mkdtemp(join(await realpath(tmpdir()), 'signature-wallet-'))

function checkLook(row, expected) {
  assert(row, 'Missing hero')
  assert.equal(row.signature, expected.signature, row.hero)
  assert.equal(row.recall, expected.recall, row.hero)
}

async function duel({ page, tap, ready, site }, cookie, capture) {
  const host = watchSeat(page)
  await hostRoom(page, 'duel')
  const code = (await page.locator('.ml-code b').innerText()).trim()
  const clients = [host]
  try {
    const peer = await connect(site, cookie)
    clients.push(peer)
    const tv = await connect(site)
    clients.push(tv)
    const wait = (test, why) =>
      until(
        () => {
          for (const client of clients) assert.deepEqual(client.issues, [])
          return clients.every(test)
        },
        why,
        75,
      )
    const check = (rows) => {
      checkLook(
        rows.find((p) => p.hero === 'dog'),
        dog,
      )
      checkLook(
        rows.find((p) => p.hero === 'frog'),
        frog,
      )
    }
    const seat = { name: 'Visitor', team: 1, lane: 'mid', spell: 'flash' }
    // This account owns the Frog milestones but has never bought a Cat
    // signature or the Gate. An unchecked pick must not grant either one.
    peer.send('join', {
      code,
      pick: { ...seat, hero: 'cat', signature: 'moonPhantom', recall: 'starGate', skin: 'firstLight' },
    })
    tv.send('spectate', { code, delay: 0 })
    await wait((c) => c.room?.members.length === 2, 'Two seats on both clients and TV')
    for (const c of clients) {
      const cat = c.room.members.find((p) => p.hero === 'cat')
      checkLook(cat, {})
      assert.equal(cat.skin, 'firstLight')
    }
    peer.send('pick', { pick: { ...seat, hero: 'frog', ...frog } })
    await wait((c) => c.room.members.some((p) => p.hero === 'frog'), 'Owned quick look on both seats and TV')
    assert.equal(host.room.members.find((m) => m.hero === 'frog')?.name, rival.name, 'Authenticated peer')
    for (const c of clients) check(c.room.members)
    peer.send('ready', { ready: true })
    await page.locator(button).waitFor()
    await capture('lobby')
    await tap(button)
    await wait((c) => c.frame?.tick > 0, 'Live player and broadcast deltas')
    for (const c of clients) check(c.frame.roster)
    check(tv.frame.units)
    await page.locator('body[data-page=battle]').waitFor({ timeout: 60000 })
    await ready()
    await capture('duel')
  } finally {
    for (const client of clients.slice(1)) client.close()
  }
}

async function run(actions, fixture) {
  const { page, context, site, tap, ready, resize, shot } = actions
  const { accounts, login } = fixture
  const capture = (label) => shot((mobile ? 'webkit-' : 'chromium-') + label)
  const settle = (user, round, won = true) =>
    accounts.settle(user.id, {
      id: 'signature-match-' + user.name + '-' + round,
      name: user.name,
      hero: 'frog',
      ranked: won,
      won,
      afk: false,
      underdog: false,
      opponentMmr: 1000,
      medal: '',
    })
  const reload = async () => {
    await page.reload({ timeout: 60000 })
    await ready()
    await page.locator('.utility button[data-act=settings][data-phase=synced][data-signed-in]').waitFor()
  }
  const record = async (earned) => {
    await tap('#menu .tools [data-meta=rank]')
    const strip = page.locator('.mh-meta [data-season-rewards]')
    await strip.scrollIntoViewIfNeeded()
    for (const [i, id] of rewards.entries()) {
      const card = strip.locator('[data-reward=' + id + ']')
      assert.equal(await card.getAttribute('data-earned'), String(i < earned), id)
      if (i >= earned) assert.match(await card.innerText(), /9/, 'Current progress for ' + id)
    }
    await capture('record-' + earned)
    await tap('.mh-meta .close')
  }
  const wardrobe = '#menu .tools [data-meta=wardrobe]'
  const slot = (name) => tap('[data-look-slot=' + name + ']')
  const item = (id) => tap('[data-look-item=' + id + ']')
  const unlock = site + 'api/wardrobe/unlock'

  await context.addCookies([{ ...(await login(player)), url: site, httpOnly: true }])
  // Nine ranked wins plus six unranked losses fund both pieces while
  // keeping the signature and Gold recall one win short.
  for (let i = 1; i <= 9; i++) await settle(player, i)
  for (let i = 1; i <= 6; i++) await settle(player, 'loss-' + i, false)
  await reload()
  const before = await accounts.read(player.id)
  assert.equal(before.profile.coins, 1680)
  assert.equal(before.ranked.peakStars, 9)
  assert.deepEqual(before.online, { matches: 15, wins: 9 })
  await record(2)
  await tap(wardrobe)
  await slot('signature')
  await item(frog.signature)
  assert(await page.locator('[data-look-apply]').isDisabled())
  await capture('locked')
  await tap('.mh-wardrobe .close')

  // Send the forbidden requests outside the page so expected HTTP errors
  // never mask real browser console failures.
  for (const look of [{ signature: frog.signature }, { recall: frog.recall }]) {
    const res = await context.request.post(unlock, {
      headers: { origin: new URL(site).origin, 'x-milky-account': player.id },
      data: { hero: 'frog', look, baseRevision: before.revision },
    })
    assert([400, 403, 422].includes(res.status()), JSON.stringify({ look, status: res.status() }))
  }
  assert.deepEqual(await accounts.read(player.id), before)

  await resize(852, 393)
  await selectHomeHero(page, 'dog')
  await tap(wardrobe)
  await slot('signature')
  await item(dog.signature)
  await slot('recall')
  await item(dog.recall)
  await capture('checkout')
  const [response] = await Promise.all([page.waitForResponse(unlock), tap('[data-look-apply]:enabled')])
  assert.equal(response.status(), 200)
  const bought = await response.json()
  assert.equal(bought.user.id, player.id)
  assert.equal(bought.profile.coins, 0)
  assert.equal(bought.revision, before.revision + 1)
  checkLook(bought.profile.heroes.dog, dog)
  await page.locator('.mh-wardrobe header .coin').filter({ hasText: /^0$/ }).waitFor()
  await tap('.mh-wardrobe .close')

  const tenth = await settle(player, 10)
  assert.deepEqual(await settle(player, 10), tenth, 'Replayed settlement')
  assert.equal(tenth.ranked.peakStars, 10)
  assert.deepEqual(tenth.online, { matches: 16, wins: 10 })
  assert.equal(tenth.profile.coins, 100)
  for (const id of [...rewards, dog.signature, dog.recall])
    assert.equal(tenth.profile.owned.filter((item) => item === id).length, 1, id)
  assert.deepEqual(await new Accounts(dir).read(player.id), tenth)
  await reload()
  await record(4)
  await selectHomeHero(page, 'dog')
  await tap(wardrobe)
  for (const [name, id] of Object.entries(dog)) {
    await slot(name)
    await page.locator('[data-look-item=' + id + '][aria-pressed=true]').waitFor()
  }
  await capture('restored')
  await tap('.mh-wardrobe .close')

  const cookie = await login(rival)
  for (let i = 1; i <= 10; i++) await settle(rival, i)
  const { revision } = await accounts.read(rival.id)
  const equipped = await accounts.unlock(rival.id, 'frog', frog, revision)
  checkLook(equipped.profile.heroes.frog, frog)
  await duel(actions, cookie, capture)
}

try {
  const fixture = signatureHost(dir)
  await playTest('signature-wallet', (actions) => run(actions, fixture), [390, 844], mobile, fixture.start)
} finally {
  await rm(dir, { recursive: true, force: true })
}
