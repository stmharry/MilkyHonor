// Against dist: LANG_ID=en VIEW=568x320 node --import tsx scripts/career-draft.mjs
// Set MOBILE_WEBKIT=1 for WebKit and CAPTURE=/absolute/path to redirect both shots.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { build } from 'esbuild'
import { tr } from '../src/i18n.ts'
import { heroes } from '../src/sim/heroes.ts'
import { LANES } from '../src/sim/types.ts'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

const { VIEW: view = '568x320', LANG_ID: lang = 'tw', CAPTURE: capture } = process.env
const webkit = process.env.MOBILE_WEBKIT === '1'
const mouse = view === '1280x800'
const locales = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }
assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Local fixture only')
assert(['568x320', '852x393', '1280x800'].includes(view), 'Invalid VIEW')
assert(Object.hasOwn(locales, lang), 'Invalid LANG_ID')
if (capture) {
  assert(isAbsolute(capture), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = capture
}
const run = ['career', webkit ? 'webkit' : 'chromium', view, lang].join('-')
const [side, bottom] = view === '852x393' ? [59, 21] : [0, 0]

// Snake order deliberately differs from the order of seats on screen. The
// viewer is about to pick. The last enemy's hero is private until loading.
const players = [
  [0, 'clash', 'dog', 'Pond', 4],
  [1, 'clash', 'rooster', 'Fern', 2],
  [1, 'mid', 'powder', null],
  [0, 'mid', 'bean', 'Rain', 1],
  [0, 'farm', 'rabbit', 'Lake'],
  [1, 'farm', 'fish', 'Reed', 3],
  [1, 'jungle', 'cat', null],
  [0, 'jungle', 'soy', 'Brook', 2],
  [0, 'roam', 'little', 'Cloud'],
  [1, 'roam', 'veil', 'Mist', 4],
].map(([team, lane, hero, name, mastery]) => ({
  team, lane, hero, name: name ?? hero, bot: !name, spell: 'flash', mastery,
}))
const viewer = 7
const me = players[viewer]
const slots = players.map(({ team, lane, name, bot, hero, mastery }, i) => ({
  team, lane, ...(!bot && { key: name }), ...(i < viewer && { hero, mastery }),
}))
const room = {
  code: '2468', mode: 'classic', phase: 'lobby', queue: 'ranked', matchId: 'career-draft',
  host: players[0].name, banned: ['egg', 'tea'], rules: { draft: true, difficulty: 'hard' },
  draft: {
    stage: 'pick', team: me.team, lane: me.lane, key: me.name,
    turn: viewer + 2, remainingMs: 15000, slots,
  },
  // As in ranked rooms, even a rival with a public draft slot has a
  // concealed pre-draft preference. Never send a private level alongside it.
  members: players.filter((p) => !p.bot).map(({ team, lane, name, hero, spell }) => ({
    team, lane, key: name, name, spell, connected: true, ready: false,
    ...(team === me.team ? { hero } : { hero: 'frog', concealed: true }),
  })),
}

// Adopt a matched room through Lobby's normal transport boundary. The
// instrumented entry is served only on the fixture's loopback origin.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { loadingProgress } from './src/loading.ts'
      import { prefs } from './src/prefs.ts'
      import { Game } from './src/sim/game.ts'
      import { Lobby } from './src/ui/lobby.ts'
      import { loadingLineup } from './src/ui/loading-lineup.ts'
      import { portrait } from './src/ui/words.ts'

      await Promise.all([
        document.fonts.load('15px Cloudrise', '繁對抗閃現'),
        document.fonts.load('32px Daybreak', '奶蛙榮耀'),
      ])
      const lang = prefs.lang
      document.documentElement.lang = ${JSON.stringify(locales)}[lang]
      const style = document.documentElement.style
      for (const edge of ['left', 'right']) style.setProperty('--safe-' + edge, '${side}px')
      style.setProperty('--safe-bottom', '${bottom}px')
      const cover = document.querySelector('#loading')
      const room = ${JSON.stringify(room)}
      const key = room.draft.key
      const client = {
        adopt(events, room, key) { events.room(room, key) },
        leave() {}, dispose() {},
      }
      document.body.dataset.page = 'lobby'
      const lobby = new Lobby(document.querySelector('#panels'), {
        lang, portrait, hero: room.members.find(m => m.key === key).hero, name: key,
        quickLook() {}, prep() {}, toast: console.error, exit() {},
        returning: {
          client, name: key, url: 'ws://' + location.host, mode: room.mode, code: room.code,
          matched: { room, key },
        },
      })
      cover.hidden = true

      // In a free-pick room, a visitor has no account tier. Their equipment
      // icons must still render with the portrait in the same seat.
      window.visitorOutfit = () => {
        const party = structuredClone(room)
        delete party.draft
        delete party.queue
        const viewer = party.members.find((m) => m.key === key)
        const visitor = party.members.find((m) => m.name === 'Lake')
        visitor.head = 'crown'
        const table = lobby.team(party, viewer, viewer.team)
        const face = [...table.querySelectorAll('.ml-seat')].find((el) => el.querySelector('bdi')?.textContent === 'Lake')
        return [face.querySelectorAll('.ml-pieces > *').length, face.querySelectorAll('.mastery-crest').length]
      }
      window.showLineup = ({ players, viewer }) => {
        lobby.dispose()
        document.body.dataset.page = 'battle'
        const game = new Game({
          mode: room.mode, seed: 157, players: players.map(({ mastery, ...pick }) => pick),
        })
        const frame = game.view(players[viewer].team)
        const levels = new Map()
        players.forEach(({ mastery }, i) => {
          if (mastery) levels.set(game.players[i], mastery)
        })
        const meter = document.querySelector('#loading-progress')
        const progress = loadingProgress(room.mode, lang, (percent, label) => {
          meter.setAttribute('aria-valuenow', String(percent))
          meter.style.setProperty('--fill', String(percent / 100))
          meter.querySelector('.load-value').textContent = percent + '%'
          document.querySelector('#loading-message').textContent = label
        })
        cover.hidden = false
        window.clearLineup = loadingLineup(cover, lang, frame, game.players[viewer], levels)
        progress.warm(.6, 6, 10)
        return game.players
      }
    `,
  },
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.css': 'empty' },
  define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version) },
})

function layout({ view, side, bottom, loading }) {
  const issues = []
  if (innerWidth + 'x' + innerHeight !== view) issues.push(['viewport', innerWidth, innerHeight])
  const seats = [...document.querySelectorAll(loading ? '[data-loading-seat]' : '.ml-team .ml-seat')]
  const controls = [...document.querySelectorAll(loading ? '#loading-progress, #loading-message' : '[data-draft-confirm]')]
  const label = (el) => el.dataset.loadingSeat || el.id || el.getAttribute('aria-label') || el.className
  const check = (el) => {
    const r = el.getBoundingClientRect()
    if (
      !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
      !r.width || !r.height || r.left < side - 0.5 || r.top < -0.5 ||
      r.right > innerWidth - side + 0.5 || r.bottom > innerHeight - bottom + 0.5
    )
      issues.push(['hidden or clipped', label(el), r.toJSON()])
    return r
  }
  const boxes = [...seats, ...controls]
  for (const [i, el] of boxes.entries()) {
    const r = check(el)
    for (const other of boxes.slice(i + 1)) {
      const b = other.getBoundingClientRect()
      if (
        Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
        Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
      )
        issues.push(['overlap', label(el), label(other)])
    }
    for (const crest of el.querySelectorAll('.mastery-crest')) {
      const c = check(crest)
      if (c.left < r.left - 1 || c.top < r.top - 1 || c.right > r.right + 1 || c.bottom > r.bottom + 1)
        issues.push(['crest outside seat', label(el), c.toJSON(), r.toJSON()])
    }
  }
  if (loading) {
    for (const selector of ['.load-track', '.load-value']) {
      const part = document.querySelector('#loading-progress ' + selector)
      if (!part) {
        issues.push(['missing meter part', selector])
        continue
      }
      const r = check(part)
      if (!part.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
        issues.push(['meter covered', label(part)])
    }
  }
  return issues
}

await playTest(
  'career-draft',
  async ({ page, site, ready, shot, tap }) => {
    await fixture(page, bundle)
    await page.addInitScript((lang) => {
      localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang, muted: true }))
    }, lang)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(site)
    await ready()
    const captureScreen = async (root, loading) => {
      await root.locator('img').evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
      await page.evaluate(() => document.fonts.ready)
      await shot(run + (loading ? '-loading' : '-draft'))
      assert.deepEqual(await page.evaluate(layout, { view, side, bottom, loading }), [])
    }
    const badges = (seat) => seat.locator('span.mastery-crest[data-mastery-level]')
      .evaluateAll((els) => els.map((el) => Number(el.dataset.masteryLevel)))
    const draft = page.locator('[data-queue-draft=ranked]')
    await draft.waitFor()
    assert.equal(await page.locator('.ml-lobby').getAttribute('lang'), locales[lang])
    await tap('[data-draft-hero=' + me.hero + ']:enabled')
    await draft.locator('[data-draft-confirm]:enabled').waitFor()
    await captureScreen(draft, false)
    assert.equal(await draft.locator('.ml-team .ml-seat').count(), 10)
    for (const { team, lane, key, hero, mastery } of slots) {
      const panel = draft.locator(team ? '.ml-team.ml-red' : '.ml-team.ml-blue')
      const seat = panel.locator('.ml-seat').nth(LANES.indexOf(lane))
      if (key) assert.equal(await seat.locator('bdi').textContent(), key)
      assert.deepEqual(await badges(seat), mastery ? [mastery] : [], key ?? lane)
      assert.equal(await seat.locator('[data-draft-mastery] .mastery-crest').count(), mastery ? 1 : 0)
      const portraits = await seat.locator('img.ml-portrait')
        .evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src')))
      assert.deepEqual(portraits, hero ? ['./portraits/' + hero + '.webp'] : [], key ?? lane)
      if (!hero && team !== me.team) {
        const markup = await seat.evaluate((el) => el.outerHTML)
        for (const id of ['frog', players.find((p) => p.name === key).hero])
          assert(!markup.includes(tr(lang, heroes[id].name)), 'Concealed hero in seat label')
        assert.equal(await seat.locator('[data-draft-mastery], [data-mastery-level]').count(), 0)
      }
    }
    assert.equal(await draft.locator('.ml-team .mastery-crest').count(), slots.filter((s) => s.mastery).length)

    // Classic swatch and crown, no invented proficiency.
    assert.deepEqual(await page.evaluate(() => window.visitorOutfit()), [2, 0])
    // The preview of our next pick has its own crest outside the locked seats.
    assert.equal(await draft.locator('[data-draft-mastery="' + me.hero + '"] .mastery-crest').count(), 1)
    const ids = await page.evaluate((data) => window.showLineup(data), { players, viewer })
    const lineup = page.locator('#loading[data-loading-lineup], #loading [data-loading-lineup]')
    await lineup.waitFor()
    await captureScreen(lineup, true)
    assert.equal(await lineup.locator('[data-loading-seat]').count(), 10)
    for (const [i, { name, mastery }] of players.entries()) {
      const seat = lineup.locator('[data-loading-seat="' + ids[i] + '"]')
      assert.equal(await seat.count(), 1, name)
      assert.deepEqual(await badges(seat), mastery ? [mastery] : [], name)
    }
    assert.equal(await lineup.locator('.mastery-crest').count(), players.filter((p) => p.mastery).length)
    assert.equal(await page.locator('#loading-progress .load-value').innerText(), '63%')
    await page.evaluate(() => window.clearLineup())
    assert.equal(await page.locator('[data-loading-lineup], [data-loading-seat]').count(), 0)
  },
  view.split('x').map(Number),
  webkit,
  undefined,
  { mouse, skipBoot: true },
)
