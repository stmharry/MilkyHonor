// Live and final scoreboards. The fixture replaces the app before a renderer starts.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import sharp from 'sharp'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

if (process.env.SITE) throw Error('Match awards fixtures require a loopback build')
const webkit = process.env.MOBILE_WEBKIT === '1'
const view = process.env.VIEW || '852x393'
const lang = process.env.LANG_ID || 'tw'
assert(['852x393', '568x320', '1280x800'].includes(view))
assert(['tw', 'en', 'cn'].includes(lang))
const mouse = view === '1280x800'
const name = { en: 'June', tw: '杏仁', cn: '小满' }[lang]
const labels = {
  tw: ['繼續', '戰報', '圖表', '全場'],
  en: ['Continue', 'Report', 'Charts', 'Teams'],
  cn: ['继续', '战报', '图表', '全场'],
}[lang]

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { Game } from './src/sim/game.ts'
      import { Panels } from './src/meta/panels.ts'
      import { Profile } from './src/meta/profile.ts'
      import { report } from './src/meta/report.ts'
      import { showOutcome } from './src/ui/outcome.ts'
      import { scoreboard, bindScores } from './src/ui/hud/panels.ts'
      import { portrait } from './src/ui/words.ts'

      const mode = new URLSearchParams(location.search).get('mode')
      const lang = ${JSON.stringify(lang)}
      const duel = mode === 'duel'
      const team = mode === 'aram' ? 1 : 0
      const hero = duel ? 'mai' : mode === 'aram' ? 'sigma' : 'frog'
      const player = { name: ${JSON.stringify(name)}, team, hero, lane: 'clash', spell: 'flash' }
      const frame = new Game({ mode, players: [player], seed: 157 }).world
      const me = frame.roster[0]
      frame.time = duel ? 385 : 893
      frame.tick = frame.time * 20
      for (const side of [0, 1]) {
        const players = frame.roster.filter(p => p.team === side)
        for (const [i, p] of players.entries()) {
          p.level = 15
          p.items = p.build.slice(0, 6)
          if (p.items.length !== 6) throw Error('Expected a complete build')
          if (mode === 'aram') {
            delete p.offer
            p.augments = ['thorn', 'colossus', 'surge', 'comet']
          }
          const local = p === me
          Object.assign(p.score, {
            kills: duel ? (side ? 2 : 7) : (side ? [9,4,2,2,1] : [12,4,3,2,1])[i],
            deaths: duel ? (side ? 7 : 2) : (side ? [2,4,5,5,6] : [1,3,4,5,5])[i],
            assists: duel ? 0 : 8 - i,
            highlights: local ? 1 : 0,
            damage: local ? 48340 : 26500 - 2160 * i,
            taken: local ? 28690 : 41270 - 1230 * i,
            earned: local ? 16630 : 18940 - 460 * i,
            towers: local ? 6720 : 1380 - 270 * i,
            healed: local ? 3860 : 760 + 410 * i,
            lastHits: local ? 146 : 93 - 11 * i,
          })
          frame.kills[side] += p.score.kills
        }
      }

      const host = document.getElementById('panels')
      document.getElementById('loading').remove()
      document.documentElement.lang = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }[lang]
      document.body.dataset.page = 'battle'
      const bridge = { mode, team, id: me.id, frame: () => frame, portrait, lang }
      const root = document.createElement('div')
      root.className = 'mh-root mh-' + mode
      root.innerHTML = '<div class="mh-shade"><section class="mh-dialog" role="dialog">' +
        '<header><h2>Scoreboard</h2><button data-close="1">×</button></header>' +
        '<div class="mh-content">' + scoreboard(bridge) + '</div></section></div>'
      document.body.append(root)
      const paint = bindScores(root, bridge)
      paint(frame)
      window.refresh = () => {
        me.score.deaths += 13
        paint(frame)
      }
      const again = () => { throw Error('Unexpected rematch') }
      const confirm = () => {
        dismiss()
        delete document.body.dataset.finale
        document.body.dataset.page = 'result'
        const profile = new Profile({ getItem: () => null, setItem() {} })
        const receipt = profile.finish(frame, me.id, false)
        const panel = new Panels(host, profile, () => lang, portrait, () => {}, 'result',
          me.hero, () => panel.dispose(), receipt, again, mode)
        panel.mount()
        window.initiallyDisabled = host.querySelector('[data-share-card]')?.disabled
      }
      let dismiss
      window.finish = () => {
        me.score.deaths -= 13
        frame.winner = 0
        root.remove()
        document.body.dataset.finale = 'embers'
        dismiss = showOutcome(host, lang, team === frame.winner, confirm, again, undefined, report(frame, me.id))
        window.initiallyDisabled = host.querySelector('[data-share-card]')?.disabled
      }
    `,
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  loader: { '.css': 'empty' },
  define: {
    'import.meta.env.PROD': 'false',
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
  },
})

function installShare(mouse) {
  let click
  window.shares = []
  window.addEventListener('click', (event) => {
    if (event.target.closest('[data-share-card]')) click = event
  }, true)
  const canShare = ({ files }) => files?.length === 1 && files[0] instanceof File && files[0].type === 'image/png'
  const share = async ({ files, title, text }) => {
    window.shares.push({
      files, title, text,
      synchronous: click?.isTrusted && click.eventPhase !== Event.NONE,
      active: navigator.userActivation?.isActive,
    })
  }
  Object.defineProperties(navigator, {
    share: { value: mouse ? undefined : share },
    canShare: { value: mouse ? undefined : canShare },
  })
}

async function checkCard({ page, tap }, path) {
  const button = 'button[data-share-card]'
  let png
  if (mouse) {
    const [download] = await Promise.all([page.waitForEvent('download'), tap(button)])
    assert.match(download.suggestedFilename(), /\.png$/i)
    if (path) await download.saveAs(path)
    png = readFileSync(await download.path())
  } else {
    await tap(button)
    const shared = await page.evaluate(async () => {
      const calls = window.shares.splice(0)
      const { files, title, text, synchronous, active } = calls[0] || {}
      const file = files?.[0]
      const data = file instanceof File && await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
      })
      return { count: calls.length, files: files?.length, title, text, synchronous, active, data }
    })
    assert.equal(shared.count, 1)
    assert.equal(shared.files, 1)
    assert(shared.title?.trim() && shared.text?.trim())
    assert(shared.synchronous, 'Share must run in the trusted click handler')
    assert.notEqual(shared.active, false, 'User activation lost before sharing')
    assert.match(shared.data, /^data:image\/png;base64,/)
    png = Buffer.from(shared.data.split(',')[1], 'base64')
    if (path) writeFileSync(path, png)
  }
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  const image = sharp(png)
  const { width, height } = await image.metadata()
  assert.deepEqual([width, height], [1200, 675])
  const { channels } = await image.stats()
  assert(channels.slice(0, 3).every(c => c.stdev > 5), 'Blank share card')
}

async function checkLayout(root) {
  const issues = await root.evaluate((el) => {
    const issues = []
    for (const node of el.querySelectorAll('button, .mh-awards, .mh-awards :is([data-rating], [data-crown], [data-medal])')) {
      const r = node.getBoundingClientRect()
      const button = node.matches('button')
      const min = button ? 43.8 : 1
      // Team rows intentionally extend past the scrollport on a phone.
      // Check every badge within its own cell and scroll it into view below.
      const bounds = node.closest('.board td')?.getBoundingClientRect() ??
        { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      if (r.width < min || r.height < min || r.left < bounds.left - 0.5 || r.top < bounds.top - 0.5 ||
          r.right > bounds.right + 0.5 || r.bottom > bounds.bottom + 0.5 ||
          (button && !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) ||
          (node.clientWidth && node.scrollWidth > node.clientWidth + 1) ||
          !(node.getAttribute('aria-label') || node.title || node.textContent.trim()))
        issues.push([node.outerHTML.slice(0, 96), r.toJSON()])
    }
    return issues
  })
  assert.deepEqual(issues, [])
}

async function checkTeams(board, count) {
  const rows = board.locator('tbody tr:not(.team-label)')
  const players = await rows.evaluateAll((rows) => rows.map((row) => ({
    name: row.querySelector('bdi')?.textContent,
    stats: row.querySelectorAll('[data-stat]').length,
    rating: row.querySelector('[data-rating]')?.innerText,
    medals: row.querySelectorAll('[data-medal]').length,
    height: row.getBoundingClientRect().height,
  })))
  assert.equal(players.length, count)
  for (const player of players) {
    assert(player.name && player.height > 0)
    assert.equal(player.stats, 5)
    assert(player.medals <= 2)
    assert.match(player.rating, /\b\d+\.\d\b/)
  }
  const winners = await board.locator('[data-crown]').evaluateAll((els) => els.map((el) => el.dataset.crown).sort())
  assert.deepEqual(winners, count === 2 ? ['winner'] : ['MVP', 'SVP'])
  const clipped = await rows.evaluateAll((list) => list.flatMap((row) => {
    const badge = row.querySelector('.mh-awards')
    badge.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    const r = badge.getBoundingClientRect()
    const bounds = row.closest('.board').getBoundingClientRect()
    const top = row.closest('table').querySelector('thead th').getBoundingClientRect().bottom
    return r.top < Math.max(top, bounds.top) - 1 || r.bottom > bounds.bottom + 1 ||
      r.left < bounds.left - 1 || r.right > bounds.right + 1 ? [row.rowIndex] : []
  }))
  assert.deepEqual(clipped, [], 'Unreachable ratings in Teams')
  assert.equal(await board.locator('.personal bdi').textContent(), name)
  if (count === 2) {
    assert.doesNotMatch(await board.innerText(), /MVP|SVP/)
    assert.equal(await board.locator('[data-crown]:not([data-crown=winner])').count(), 0)
  }
  await rows.last().scrollIntoViewIfNeeded()
  assert(await board.evaluate((el) => {
    const last = el.querySelector('tbody:last-of-type tr:last-child').getBoundingClientRect()
    const bounds = el.getBoundingClientRect()
    return last.top >= bounds.top - 1 && last.bottom <= Math.min(innerHeight, bounds.bottom) + 1
  }), 'Last player is unreachable')
}

await playTest(
  'match-awards',
  async (actions) => {
    const { page, site, shot, ready, tap, out } = actions
    await fixture(page, bundle)
    await page.addInitScript(installShare, mouse)
    for (const mode of ['classic', 'aram', 'duel']) {
      const id = [webkit ? 'webkit' : 'chromium', lang, view, mode].join('-')
      const crown = { classic: 'MVP', aram: 'SVP', duel: 'winner' }[mode]
      await page.goto(site + '?mode=' + mode)
      await ready()
      const live = page.locator('.mh-board')
      const count = mode === 'duel' ? 2 : 10
      assert.equal(await live.locator('[data-crown]').count(), 0)
      assert.equal(await live.locator('[data-rating]').count(), count)
      assert.equal(await live.locator('aside i').count(), 6 * count)
      const before = await live.locator('.mh-self [data-rating]').innerText()
      await shot(id + '-live')
      const overflow = await live.evaluate((el) => {
        const bounds = el.getBoundingClientRect()
        const bad = []
        for (const icon of el.querySelectorAll('aside i, [data-rating], [data-medal], .ma-loadout [data-rank]')) {
          const r = icon.getBoundingClientRect()
          const row = icon.closest('.mh-player').getBoundingClientRect()
          if (r.width < 1 || r.y < row.y - 1 || r.x < row.x - 1 || r.right > row.right + 1 ||
              r.bottom > Math.min(bounds.bottom, row.bottom) + 1)
            bad.push([icon.outerHTML.slice(0, 44), r.toJSON(), row.toJSON(), bounds.bottom])
        }
        return bad.slice(0, 2)
      })
      assert.deepEqual(overflow, [], 'Live scoreboard clipped a rating, item or augment')
      if (mode === 'aram') {
        assert.equal(await live.locator('.ma-loadout').count(), 10)
        await tap('.mh-self .ma-loadout')
        await page.locator('#ma-bonuses:visible').waitFor()
      }
      assert(await live.evaluate((board) => {
        const item = board.querySelector('.mh-self aside i')
        window.refresh()
        return item === board.querySelector('.mh-self aside i')
      }), 'A score change replaced the equipment')
      assert.notEqual(await live.locator('.mh-self [data-rating]').innerText(), before)
      if (mode === 'aram') assert(await page.locator('#ma-bonuses').isVisible())
      await page.evaluate(() => window.finish())
      const outcome = page.locator('#panels [data-outcome]')
      assert.equal(await outcome.getAttribute('data-outcome'), mode === 'aram' ? 'loss' : 'win')
      assert.equal(await outcome.locator('[data-continue]').innerText(), labels[0])
      const result = page.locator('#panels .mh-result')
      const awards = async (root, stage) => {
        assert.equal(await page.evaluate(() => window.initiallyDisabled), true, id + ' ' + stage)
        await root.locator('button[data-share-card]:enabled').waitFor()
        const badges = root.locator('.mh-awards')
        await badges.waitFor()
        assert.equal(await badges.locator('[data-crown]').getAttribute('data-crown'), crown)
        const rating = await badges.locator('[data-rating]').innerText()
        assert.match(rating, /\b\d+\.\d\b/)
        const medals = await badges.locator('[data-medal]').allTextContents()
        assert(medals.length <= 2 && (mode === 'duel' || medals.length > 0), id + ' ' + medals)
        if (mode === 'duel') assert.doesNotMatch(await root.innerText(), /MVP|SVP/)
        await shot(id + '-' + stage)
        await checkLayout(root)
        await checkCard(actions, stage === 'outcome' ? join(out, id + '-card.png') : undefined)
        return { rating, medals }
      }
      const initial = await awards(outcome, 'outcome')
      assert.equal(initial.rating, before)
      await tap('[data-continue]')
      await result.locator('[data-result-tab=report][aria-pressed=true]').waitFor()
      assert.deepEqual(await result.locator('[data-result-tab]').allTextContents(), labels.slice(1))
      assert.deepEqual(await awards(result, 'report'), initial)
      const face = await result.locator('.hero-result .face').boundingBox()
      assert(face && face.width >= 30 && face.height >= 30, 'Portrait collapsed in report')
      await tap('[data-result-tab=teams]')
      await result.locator('[data-result-tab=teams][aria-pressed=true]').waitFor()
      await result.locator('.board').waitFor()
      await result.locator('[data-share-card]:disabled').waitFor({ state: 'detached' })
      await shot(id + '-teams')
      await checkLayout(result)
      await checkTeams(result.locator('.board'), count)
      await tap('[data-result-tab=report]')
      await result.locator('[data-result-tab=report][aria-pressed=true]').waitFor()
      await result.locator('[data-share-card]:enabled').waitFor()
      console.log(id, crown, initial.rating, count, 'players', mouse ? 'downloaded' : 'shared')
    }
  },
  view.split('x').map(Number),
  webkit,
  undefined,
  { mouse, skipBoot: true },
)
