import { PartyDraft } from '../server/draft.ts'
import { LANES } from '../src/sim/types.ts'
import { decodeCommand, encodeReply } from '../src/net/protocol.ts'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { hostPolicy } from '../server/access.ts'
import { Accounts } from '../server/accounts.ts'
import { Auth } from '../server/auth.ts'
import { createHost } from '../server/http.ts'
import { tr } from '../src/i18n.ts'
import { Game } from '../src/sim/game.ts'
import { heroes } from '../src/sim/heroes.ts'
import { itemList } from '../src/sim/items.ts'
import { roles } from '../src/ui/words.ts'
import { setHomeLanguage } from './menu-actions.mjs'
import { mobile, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'
import { rotateCheck } from './rotation.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Ranked account fixtures require loopback')

// Only the identity is synthetic. The normal queue fills the other nine
// seats, so a single browser gets both a captain's ban and a player's pick.
function rankedHost(dir) {
  const policy = hostPolicy({})
  const user = { id: 'b'.repeat(24), name: 'Pond Guard', picture: '' }
  class Player extends Auth {
    accounts = new Accounts(dir)
    socket() {
      return () => user.id
    }
    async serve(req, res, online) {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'application/json')
      const reply = (data) => res.end(JSON.stringify(data))
      if (req.url === '/auth/status') return reply({ enabled: true, user })
      if (req.url === '/api/ranked/status') return reply(await online.status(user.id))
      if (req.url === '/api/ranked/leaderboard') return reply(await this.accounts.leaderboard(user.id))
      if (req.url === '/api/profile') {
        if (req.method === 'GET') return reply({ user, ...(await this.accounts.read(user.id)) })
        if (req.method === 'PUT') {
          const chunks = []
          for await (const chunk of req) chunks.push(chunk)
          const { profile, baseRevision } = JSON.parse(Buffer.concat(chunks).toString())
          const result = await this.accounts.write(user.id, profile, baseRevision)
          if (result.conflict) res.statusCode = 409
          return reply({ user, ...result })
        }
      }
      res.writeHead(404).end()
    }
  }
  return createHost(
    resolve(process.env.DIST || 'dist'),
    (options) => new Game(options),
    new Set(itemList.map((item) => item.id)),
    undefined,
    undefined,
    policy,
    new Player(policy, {}),
  )
}

const panel = '[data-queue-draft=ranked]'
const confirm = panel + ' [data-draft-confirm]'
const selected = panel + ' .ml-hero[aria-pressed=true]'
const tile = (id) => panel + ' [data-draft-hero=' + id + ']'

async function checkPreview(page, lang, id, stage) {
  const name = tr(lang, heroes[id].name)
  const role = tr(lang, roles[heroes[id].role])
  const hero = page.locator(selected)
  await hero.waitFor()
  assert.equal(await hero.getAttribute('data-draft-hero'), id)
  const captions = await page.locator(panel + ' .ml-hero strong').evaluateAll((labels) =>
    labels.map((label) => {
      const text = label.querySelector('span')
      return {
        name: text.innerText,
        visible: text.getClientRects().length > 0,
        size: parseFloat(getComputedStyle(text).fontSize),
        fits: label.scrollWidth <= label.clientWidth + 1 && label.scrollHeight <= label.clientHeight + 1,
      }
    }),
  )
  assert.equal(captions.length, Object.keys(heroes).length)
  assert.deepEqual(captions.filter((c) => !c.visible || !c.fits || c.size < 12), [], 'roster captions')
  assert.equal(await hero.locator('strong span').innerText(), name)
  const highlight = (portrait) =>
    portrait.evaluate((node) => {
      const style = getComputedStyle(node)
      return [style.backgroundImage, style.backgroundColor, style.borderColor, style.boxShadow]
    })
  const other = page.locator(panel + ' .ml-hero:enabled:not([aria-pressed=true])').first()
  assert.notDeepEqual(await highlight(hero), await highlight(other), 'missing selected portrait highlight')
  const button = page.locator(confirm + ':enabled')
  await button.waitFor()
  assert.match(await button.innerText(), stage === 'ban' ? /禁用|ban/i : /鎖定|锁定|lock/i)
  // Scope the detail text to the action row. The portrait caption alone
  // must never satisfy the name check.
  const row = page.locator(panel + ' :has([data-draft-confirm]):not(:has(.ml-roster))').first()
  const detail = (await row.innerText()).toLowerCase()
  assert(detail.includes(name.toLowerCase()) && detail.includes(role.toLowerCase()), detail)
  const box = await button.boundingBox()
  const { width, height } = page.viewportSize()
  assert(box.width >= 44 && box.height >= 44, JSON.stringify(box))
  assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height)
  const background = await button.evaluate((node) => {
    const style = getComputedStyle(node)
    return style.backgroundImage + ' ' + style.backgroundColor
  })
  if (stage === 'ban') {
    // Include gradient stops as well as solid fills, without tying the test to one palette.
    const colors = [...background.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)]
    assert(
      colors.some(([, r, g, b]) => +r > g * 1.4 && +r > b * 1.25),
      'expected danger fill: ' + background,
    )
  }
  return background
}

// Keep the production client and its wire validation. Ten human seats let us
// advance the server's draft explicitly, independent of screenshot latency.
async function skillsDraft({ page, tap, shot }, lang, mouse, label) {
  const matchId = 'ranked-skills-01'
  const key = '1-clash'
  const sent = []
  let send, members, draft
  const publish = () => send({
    type: 'room', key, token: matchId,
    room: {
      code: '1234', host: '0-clash', mode: 'classic', phase: 'lobby', queue: 'ranked',
      matchId, members, banned: draft.banned, draft: draft.view(0),
    },
  })
  const advance = (hero) => {
    const turn = draft.view(0)
    const member = members.find((m) => m.key === turn.key)
    const pick = turn.lane ? { ...member, hero } : undefined
    assert.equal(draft.choose(turn.key, turn.turn, hero, pick, 0), undefined)
    if (pick) member.hero = hero
    publish()
  }
  await page.routeWebSocket('**/ws', (socket) => {
    const reply = (message) => socket.send(encodeReply(message))
    socket.onMessage((data) => {
      const command = decodeCommand(data)
      if (command.type === 'draft') sent.push(command)
      if (command.type === 'queue:join') {
        send = reply
        members = LANES.flatMap((lane) => [0, 1].map((team) => ({
          ...command.pick, key: team + '-' + lane, team, lane, hero: 'frog',
          name: team + ' ' + lane, connected: true, ready: true,
        })))
        draft = new PartyDraft(members.map((pick) => ({ key: pick.key, pick })), 0, 120_000)
        reply({ type: 'queue:found', mode: 'ranked', matchId, deadline: Date.now() + 12000,
          remainingMs: 12000, total: 10, accepted: 9, ready: false })
      }
      if (command.type === 'queue:ready' && command.accept) publish()
    })
  })
  await page.locator('.utility button[data-act=settings][data-phase=synced][data-signed-in]').waitFor()
  await setHomeLanguage(page, lang)
  await tap('#menu [data-act=draft]')
  await tap('[data-queue-find]:enabled')
  await tap('[data-queue-accept]:enabled')
  const skills = panel + ' [data-draft-tool=skills]'
  const dialog = 'dialog.prompt:has(.skill-row)'
  const checkBox = async (selector, min = 44) => {
    const box = await page.locator(selector).boundingBox()
    const { width, height } = page.viewportSize()
    assert(box && box.width >= min && box.height >= min && box.x >= -1 && box.y >= -1 &&
      box.x + box.width <= width + 1 && box.y + box.height <= height + 1, selector + JSON.stringify(box))
  }
  const inspect = async (state, id, editable = false, fresh = false) => {
    const target = page.locator(tile(id))
    await target.waitFor()
    if (!fresh) {
      assert(await target.isEnabled())
      if (!editable) {
        await page.locator(tile(id) + '[data-unavailable]').waitFor()
        if (mouse) await target.dblclick()
        else {
          await target.tap()
          await target.tap()
        }
        await target.press('Enter')
      } else await tap(tile(id))
      assert.equal(await page.locator(selected).getAttribute('data-draft-hero'), id)
      const detail = (await page.locator(panel + ' .ml-draft-selection').innerText()).toLowerCase()
      for (const value of [heroes[id].name, roles[heroes[id].role]])
        assert(detail.includes(tr(lang, value).toLowerCase()), detail)
    } else assert.equal(await page.locator(selected).count(), 0)
    for (const selector of [confirm, ...['loadout', 'looks'].map((tool) => panel + ' [data-draft-tool=' + tool + ']')]) {
      assert.equal(await page.locator(selector).isEnabled(), editable, state + selector)
      await checkBox(selector)
    }
    await checkBox(skills)
    if (['waiting-ban', 'pick', 'picked'].includes(state)) await shot(label + '-' + state)
    await tap(skills + ':enabled')
    await page.locator(dialog).waitFor()
    await checkBox(dialog)
    await checkBox(dialog + ' [data-dismiss]')
    const hero = heroes[id]
    assert((await page.locator(dialog + ' h2').textContent()).includes(tr(lang, hero.name)))
    const names = await page.locator(dialog + ' .skill-row h3').evaluateAll((nodes) =>
      nodes.map((node) => node.firstChild.textContent.trim()),
    )
    assert.deepEqual(names, [hero.passive, ...hero.skills].map((skill) => tr(lang, skill.name)))
    if (state === 'waiting-ban' || state === 'pick') await shot(label + '-' + state + '-abilities')
    if (state === 'waiting-ban') {
      const previous = await page.locator(skills).elementHandle()
      publish()
      await page.waitForFunction((old) => !old.isConnected, previous)
      assert.equal(await page.locator(selected).getAttribute('data-draft-hero'), id)
    }
    await tap(dialog + ' [data-dismiss]')
    await page.locator(dialog).waitFor({ state: 'detached' })
    await page.locator(skills + ':focus').waitFor()
    assert.deepEqual(sent, [], state)
  }
  await page.locator(tile('frog')).waitFor()
  const heartbeat = setInterval(() => send({ type: 'alive' }), 5000)
  try {
    await inspect('fresh', 'frog', false, true)
    await inspect('waiting-ban', 'cat')
    advance('dog')
    await page.locator(tile('dog') + '.ml-banned').waitFor()
    await inspect('fresh-turn', 'frog', false, true)
    await inspect('ban', 'soy', true)
    await inspect('banned', 'dog')
    advance('soy')
    await page.locator(tile('soy') + '.ml-banned').waitFor()
    await inspect('waiting-pick', 'rabbit')
    advance('cat')
    await page.locator(tile('cat') + '.ml-claimed').waitFor()
    await inspect('pick', 'frog', true)
    await inspect('picked', 'cat')
    advance('frog')
    await page.locator(tile('frog') + '.ml-claimed').waitFor()
    await inspect('own-locked', 'frog')
    await inspect('waiting-after-lock', 'bean')
  } finally {
    clearInterval(heartbeat)
  }
}

async function draft({ page, shot, tap }, lang, mouse, label) {
  const seat = watchSeat(page)
  const sent = []
  let input = 0
  page.on('websocket', (socket) => {
    socket.on('framesent', ({ payload }) => {
      const command = decodeCommand(payload)
      if (command.type === 'draft') sent.push(command)
      if (command.type === 'input') input = command.seq
    })
  })

  await page.locator('.utility button[data-act=settings][data-phase=synced][data-signed-in]').waitFor()
  await setHomeLanguage(page, lang)
  await tap('#menu [data-act=draft]')
  await tap('[data-queue-find]:enabled')
  await page.locator('[data-queue-accept]:enabled').waitFor({ timeout: 25_000 })
  await tap('[data-queue-accept]')
  await page.locator(tile('dog') + ':not([data-unavailable])').waitFor()
  assert.equal(seat.room.queue, 'ranked')

  let banStyle
  for (const [stage, id] of [
    ['ban', 'dog'],
    ['pick', 'frog'],
  ]) {
    const ban = stage === 'ban'
    const { turn, key } = seat.room.draft
    assert.equal(key, seat.key)
    assert.equal(seat.room.draft.stage, stage)
    assert.equal(await page.locator(selected).count(), 0, 'stale preview on ' + stage)
    assert.equal(await page.locator(confirm + ':enabled').count(), 0)

    await tap(tile(id))
    const style = await checkPreview(page, lang, id, stage)
    if (ban) banStyle = style
    else assert.notEqual(style, banStyle, 'ban and lock should have distinct treatments')
    await shot(label + '-' + stage + '-preview')
    assert.equal(sent.length, ban ? 0 : 1, 'preview sent a draft command')
    assert.equal(seat.room.draft.turn, turn)
    if (!mouse) {
      // The live draft must stay covered on an upright phone. Verify the
      // selection survives on both sides of the native orientation change.
      const size = page.viewportSize()
      const portrait = ban ? { width: 390, height: 844 } : { width: 430, height: 932 }
      await page.setViewportSize(portrait)
      await rotateCheck(page, lang)
      await shot(label + '-' + stage + '-rotate-' + portrait.width)
      await page.setViewportSize(size)
      await page.locator('.rotate-view').waitFor({ state: 'detached' })
      assert.equal(await page.locator(selected).getAttribute('data-draft-hero'), id)
      assert.equal(sent.length, ban ? 0 : 1, 'rotation must never confirm a selection')
    }

    if (!mouse) await tap(confirm)
    else if (ban) await page.locator(tile(id)).dblclick()
    else await page.locator(confirm).press('Enter')
    if (ban) {
      await page.locator(tile(id) + '.ml-banned[data-unavailable]:enabled').waitFor()
      assert(seat.room.banned.includes(id))
    } else {
      await until(() => seat.room.phase === 'match', 'ranked lock accepted')
      assert.equal(seat.room.members.find((member) => member.key === key).hero, id)
    }
    assert.equal(sent.length, ban ? 1 : 2, 'exactly one command per confirmation')
    const command = sent.at(-1)
    assert.equal(command.turn, turn)
    assert.equal(command.hero, id)
    assert.equal(command.pick?.hero, ban ? undefined : id)
    assert.deepEqual(seat.issues, [])
  }
  await until(() => seat.frame?.time > 5, 'ranked match released', 50)
  assert.equal(seat.frame.mode, 'classic')
  assert.equal(seat.frame.roster.length, 10)
  const prior = input
  await page.keyboard.down('a')
  await until(() => input > prior && seat.ack >= input, 'ranked stick acknowledged')
  const held = input
  await page.keyboard.up('a')
  await until(() => input > held && seat.ack >= input && seat.pongs, 'ranked release and ping')
  assert.equal(seat.sockets, 1)
  assert.deepEqual(seat.issues, [])
}

const scenario = process.env.SKILLS === '1' ? skillsDraft : draft
const views = scenario === skillsDraft ? '852x393,1280x800' : '852x393,1440x900'
for (const view of (process.env.VIEWS || views).split(',')) {
  assert(/^\d+x\d+$/.test(view), view)
  const size = view.split('x').map(Number)
  const mouse = size[0] >= 1152
  for (const lang of (process.env.LANGS || 'tw,en,cn').split(',')) {
    assert(['tw', 'en', 'cn'].includes(lang), lang)
    const label = ['ranked-draft', mobile ? 'webkit' : 'chromium', view, lang].join('-')
    const dir = await mkdtemp(join(tmpdir(), 'ranked-draft-'))
    try {
      await playTest(
        label,
        (actions) => scenario(actions, lang, mouse, label),
        size,
        mobile,
        () => rankedHost(dir),
        { mouse },
      )
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
}
