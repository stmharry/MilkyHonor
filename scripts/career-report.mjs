// Against dist: LANG_ID=en VIEW=568x320 CAPTURE=/absolute/path node --import tsx scripts/career-report.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

const { LANG_ID: lang = 'tw', VIEW: view = '852x393', CAPTURE: capture } = process.env
assert(!process.env.SITE, 'Career report requires a loopback build')
assert(['390x844', '568x320', '852x393', '1280x800'].includes(view), 'Invalid VIEW')
assert(['tw', 'en', 'cn'].includes(lang), 'Invalid LANG_ID')
if (capture) {
  assert(isAbsolute(capture), 'CAPTURE must be an absolute directory')
  process.env.SHOTS = capture
}
const webkit = process.env.MOBILE_WEBKIT === '1'
const mouse = view === '1280x800'
const label = ['career-report', webkit ? 'webkit' : 'chromium', view, lang].join('-')
const tabs = {
  tw: ['戰報', '圖表', '全場'],
  en: ['Report', 'Charts', 'Teams'],
  cn: ['战报', '图表', '全场'],
}[lang]
const cases = {
  promotion: { before: 80, after: 160, firstWin: 80 },
  max: { before: 920, after: 960, firstWin: 0 },
}

// Only pin the career deltas. Build the standings and render the dialog with
// the game's own settlement, tab handlers, portraits and production styles.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { Game } from './src/sim/game.ts'
      import { Panels } from './src/meta/panels.ts'
      import { Profile } from './src/meta/profile.ts'
      import { portrait } from './src/ui/words.ts'

      const lang = ${JSON.stringify(lang)}
      const gain = ${JSON.stringify(cases)}[new URLSearchParams(location.search).get('case')]
      // This entry bypasses the normal boot. Load both faces before mounting
      // text so a cold Chromium run cannot cache missing CJK glyphs.
      await Promise.all([
        document.fonts.load('15px Cloudrise', '繁對抗閃現'),
        document.fonts.load('32px Daybreak', '奶蛙榮耀'),
      ])
      const player = { name: 'June', hero: 'frog', team: 0, lane: 'clash', spell: 'flash' }
      const frame = new Game({ mode: 'classic', players: [player], seed: 157 }).world
      const me = frame.roster[0]
      frame.time = 895
      frame.tick = frame.time * 20
      frame.winner = gain.firstWin ? 0 : 1
      for (const [i, p] of frame.roster.entries()) {
        p.level = 15
        p.items = p.build.slice(0, 6)
        const winning = p.team === frame.winner
        Object.assign(p.score, {
          kills: winning ? 6 : 3, deaths: winning ? 3 : 6, assists: 9 - i,
          damage: 40250 - 1800 * i, taken: 24300 + 965 * i, earned: 14700 - 200 * i,
          towers: 2600 - 205 * i, healed: 520 + 94 * i, lastHits: 143 - 7 * i,
        })
        frame.kills[p.team] += p.score.kills
      }
      const profile = new Profile({ getItem: () => null, setItem() {} })
      const receipt = profile.finish(frame, me.id, false)
      receipt.gain = { hero: me.hero, ...gain }
      document.documentElement.lang = { tw: 'zh-Hant', en: 'en', cn: 'zh-Hans' }[lang]
      document.body.dataset.page = 'result'
      document.getElementById('loading').remove()
      const panel = new Panels(document.getElementById('panels'), profile, () => lang, portrait,
        () => {}, 'result', me.hero, () => panel.dispose(), receipt,
        () => { throw Error('Unexpected rematch') }, 'classic')
      panel.mount()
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

async function controls(result, active) {
  await result.locator('[data-share-card]:enabled').waitFor()
  assert.deepEqual(await result.locator('[data-result-tab]').allTextContents(), tabs)
  assert.equal(await result.locator('[data-result-tab][aria-pressed=true]').getAttribute('data-result-tab'), active)
  assert(await result.locator('[data-back]').isEnabled())
  assert(await result.locator('[data-rematch]').isEnabled())
  const issues = await result.evaluate((root) => {
    const issues = []
    for (const button of root.querySelectorAll('button')) {
      const r = button.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      if (r.width < 43.9 || r.height < 43.9 || r.left < -0.5 || r.top < -0.5 ||
          r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 ||
          !button.contains(hit) || button.scrollWidth > button.clientWidth + 1)
        issues.push([button.outerHTML.slice(0, 100), r.toJSON()])
    }
    return issues
  })
  assert.deepEqual(issues, [], active + ' controls')
}

// Scroll only the native report pane. Moving an overflow:hidden ancestor with
// scrollIntoView could otherwise make an unreachable reward look accessible.
async function checkProgress(result, gain) {
  const pane = result.locator('.overview[data-scroll]')
  const row = pane.locator('[data-mastery-gain]')
  await row.waitFor()
  const crest = pane.locator('span.mastery-crest[data-mastery-level]')
  assert(await crest.isVisible())
  const level = await crest.getAttribute('data-mastery-level')
  assert(level?.trim(), 'Missing mastery level')
  const bonus = pane.locator('[data-first-win]')
  assert.equal(await bonus.count(), Number(!!gain.firstWin))
  if (gain.firstWin) {
    assert(await pane.locator('[data-mastery-promoted]:not([data-mastery-promoted=false])').isVisible())
    assert.match(await bonus.innerText(), /\+\s*80\b/)
  }
  // The promotion grants +80 points and +80 coins. A nested bonus cannot
  // stand in for the points, even when both labels show the same number.
  const delta = gain.after - gain.before
  const points = (await row.innerText()).match(new RegExp('\\+\\s*' + delta + '(?!\\d)', 'g')) ?? []
  const nestedBonus = gain.firstWin === delta && await row.locator('[data-first-win]').count()
  assert(points.length > Number(nestedBonus), 'Missing visible mastery gain +' + delta)
  // Measure layout after the decorative promotion halo has faded.
  await row.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  const { issues, top } = await pane.evaluate((el) => {
    const issues = []
    const style = getComputedStyle(el)
    if (el.scrollWidth > el.clientWidth + 1) issues.push('Horizontal overflow')
    if (el.scrollHeight > el.clientHeight + 1 &&
        (!['auto', 'scroll'].includes(style.overflowY) || !/auto|pan-y|manipulation/.test(style.touchAction)))
      issues.push(['Cannot pan report', style.overflowY, style.touchAction])
    const bounds = el.getBoundingClientRect()
    const gain = el.querySelector('[data-mastery-gain]').getBoundingClientRect()
    el.scrollTop += gain.y + gain.height / 2 - bounds.y - bounds.height / 2
    const nodes = el.querySelectorAll('[data-mastery-gain], [data-first-win], .mastery-crest')
    for (const node of nodes) {
      const r = node.getBoundingClientRect()
      if (r.width < 1 || r.height < 1 || r.left < Math.max(0, bounds.left) - 1 ||
          r.right > Math.min(innerWidth, bounds.right) + 1 || r.top < Math.max(0, bounds.top) - 1 ||
          r.bottom > Math.min(innerHeight, bounds.bottom) + 1)
        issues.push([node.outerHTML.slice(0, 96), r.toJSON(), bounds.toJSON()])
    }
    for (const node of el.querySelectorAll('[data-mastery-gain], [data-mastery-gain] *, [data-first-win]')) {
      if (!(node instanceof HTMLElement) || node.closest('.mastery-crest') || !node.innerText.trim()) continue
      if (node.clientWidth && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1))
        issues.push(['Clipped progression text', node.className, node.innerText, node.scrollWidth, node.clientWidth, node.scrollHeight, node.clientHeight])
    }
    return { issues, top: el.scrollTop }
  })
  assert.deepEqual(issues, [], 'Unreachable progression')
  return { level, top }
}

await playTest(
  'career-report',
  async ({ page, site, ready, tap, shot }) => {
    await fixture(page, bundle)
    const result = page.locator('#panels .mh-result')
    let previous
    for (const [name, gain] of Object.entries(cases)) {
      const id = label + '-' + name
      await page.goto(site + '?case=' + name)
      await ready()
      await controls(result, 'report')
      await shot(id)
      const { level, top } = await checkProgress(result, gain)
      if (previous) assert.notEqual(level, previous, 'Max level retained the earlier crest')
      previous = level
      if (top > 0) {
        await shot(id + '-scrolled')
        await controls(result, 'report')
      }
      for (const tab of ['charts', 'teams', 'report']) {
        await tap('.mh-result [data-result-tab=' + tab + ']')
        await controls(result, tab)
        if (tab === 'report') {
          assert.equal((await checkProgress(result, gain)).level, level)
        } else {
          const rows = tab === 'charts' ? '.player-bar' : '.board tbody tr:not(.team-label)'
          assert.equal(await result.locator(rows).count(), 10)
          assert.equal(await result.locator('[data-mastery-gain]').count(), 0)
          if (name === 'promotion') await shot(id + '-' + tab)
        }
      }
      await tap('.mh-result [data-back]')
      await result.waitFor({ state: 'detached' })
      console.log(id, gain, 'level', level)
    }
  },
  view.split('x').map(Number),
  webkit,
  undefined,
  { mouse, skipBoot: true },
)
