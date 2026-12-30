import { hostRoom } from './match-hub.mjs'
import { setHomeLanguage } from './menu-actions.mjs'
import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { checkLegend, joyCon } from './pad-fixture.mjs'

const mouse = process.env.MOUSE === '1'
const lang = process.env.CHART_LANG || 'tw'
const sizes = mouse
  ? [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ]
  : [
      [852, 393],
      [1024, 768],
      [667, 375],
      [568, 320],
    ]
const profileKey = 'honor-of-milky.profile.v1'
const keys = ['damage', 'taken', 'earned', 'healed', 'towers']
await playTest(
  'charts',
  async ({ page, shot, tap, resize, ready, out }) => {
    page.setDefaultTimeout(36000)
    const seat = watchSeat(page)
    const checkScreen = async (name) => {
      const report = await page.evaluate(() => {
        const el = document.querySelector('.mh-result,.mh-rank,.mh-board')
        const measure = (node) => {
          const r = node.getBoundingClientRect()
          return [r.x, r.y, r.width, r.height].map((n) => +n.toFixed(1))
        }
        const targets = [...el.querySelectorAll('button')].filter((n) => n.getClientRects().length)
        const size = [innerWidth, innerHeight]
        const errors = []
        for (const b of targets) {
          const [x, y, w, h] = measure(b)
          if (
            w < 43.8 ||
            h < 43.8 ||
            x < 0 ||
            y < 0 ||
            x + w > innerWidth + 0.5 ||
            y + h > innerHeight + 0.5 ||
            !b.contains(document.elementFromPoint(x + w / 2, y + h / 2))
          )
            errors.push([b.textContent, measure(b)])
        }
        const labels = [
          ...el.querySelectorAll(
            '.player-bar strong,.player-bar small,.compare-row b,.compare-row span,.mh-balance span,.chart-controls button,.mh-totals strong,.tabs button',
          ),
        ]
        for (const item of labels)
          if (item.scrollWidth > item.clientWidth + 1)
            errors.push([item.textContent, item.scrollWidth, item.clientWidth])
        const over = [
          ...el.querySelectorAll(
            '.chart-teams,.overview,.player-bar,.chart-controls,.summary,.team-summary,.compare,.gold-plot,.recent-form,.mh-totals,.mh-balance',
          ),
        ].filter((n) => n.scrollWidth > n.clientWidth + 1)
        return {
          size,
          main: measure(el),
          errors,
          over: over.map((n) => [n.className, n.clientWidth, n.scrollWidth]),
          clamped: [...el.querySelectorAll('.bar-id bdi')]
            .filter((n) => n.scrollWidth > n.clientWidth + 1)
            .map((n) => n.innerText),
          bars: [...el.querySelectorAll('[data-standing]')].map(measure),
        }
      })
      const id = [lang, mouse ? 'mouse' : 'touch', report.size[0], name].join('-')
      await shot(id)
      writeFileSync(join(out, id + '.json'), JSON.stringify(report))
      assert.deepEqual(report.errors, [], id + ' ' + JSON.stringify(report.errors))
      assert.deepEqual(report.over, [], id + ' ' + JSON.stringify(report.over))
      if (name === 'damage' && (mouse || report.size[0] === 852)) {
        assert.equal(report.bars.length, 10)
        for (const [, y, , h] of report.bars)
          assert(y >= 0 && y + h <= report.size[1] - 39, id + ' player row off page')
      }
    }
    const views = async (name) => {
      for (const size of sizes) {
        await resize(...size)
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        await checkScreen(name)
        if (name === 'damage' || name === 'report') {
          const pane = page.locator('.mh-result main.scroll,.mh-result .chart-teams')
          const scrolled = await pane.evaluate((el) => {
            el.scrollTop = el.scrollHeight
            return el.scrollTop > 1
          })
          if (scrolled) {
            const reached = await pane.evaluate((el) => {
              const last = el.querySelector('.gold-plot,.foes .player-bar:last-child')
              const r = last.getBoundingClientRect()
              return r.bottom <= el.getBoundingClientRect().bottom + 1 && r.top > 0
            })
            assert(reached, name + ' cannot reach the last statistic at ' + size.join('x'))
            await checkScreen(name + '-end')
            await pane.evaluate((el) => {
              el.scrollTop = 0
            })
          }
        }
      }
      await resize(...sizes[0])
    }
    const wait = (q) => page.locator(q).first().waitFor()
    await setHomeLanguage(page, lang)
    await hostRoom(page, 'classic', '小綠 Nova')
    await wait('.ml-code b')
    if (mouse) await tap('.ml-red .ml-seat')
    await tap(button)
    await wait('.mh-root')
    await ready()
    const game = games.at(-1).g
    const me = game.world.roster.find((u) => u.id === seat.id)
    assert.ok(me)
    assert.equal(me.team, mouse ? 1 : 0)
    const other = 1 - me.team
    await tap('.mh-score b:first-of-type')
    await wait('.mh-board')
    await page.evaluate(() => {
      window.meters = Array.from(document.querySelectorAll('[data-balance]'))
    })
    tick.next = (g) => {
      for (const [i, p] of g.world.roster.entries()) {
        Object.assign(p.score, {
          damage: 10148 + 3917 * i,
          taken: i * 9204,
          towers: i % 2 ? 1205 * i : 0,
          healed: 0,
          earned: 2000 + 1200 * i,
        })
      }
      g.world.kills[me.team] = 7
      g.world.kills[other] = 3
    }
    await until(() => seat.frame.kills[me.team] === 7, 'live statistics')
    await page.waitForFunction(
      () => document.querySelector('[data-balance=kills]').style.getPropertyValue('--share') === '70.00%',
    )
    await views('live')
    assert(
      await page.evaluate(
        () =>
          window.meters.length === 2 &&
          window.meters.every((m, i) => m === document.querySelectorAll('[data-balance]')[i]),
      ),
    )
    await tap('.mh-dialog [data-close]')
    await until(() => seat.frame.time > 5.25, 'initial sample')
    const flipAt = game.world.time
    tick.next = (g) => {
      g.world.roster.find((p) => p.id === seat.id).score.earned += 180000
    }
    await until(() => seat.frame.time > flipAt + 5.2, 'second sample')
    tick.next = (g) =>
      g.down(
        g.world.units.find((u) => u.kind === 'crystal' && u.team === other),
        me,
      )
    await tap('[data-outcome=win] [data-continue]')
    await wait('[data-rematch]')
    assert.equal(await page.locator('.compare-row').count(), 5)
    assert.equal(await page.locator('.radar tspan').count(), 6)
    const lead = await page.locator('.lead-line').getAttribute('d')
    assert(!/NaN|undefined|Infinity/.test(lead) && lead.includes('L'), lead)
    const sideTotals = (key) =>
      [me.team, other].map((side) =>
        game.world.roster.filter((p) => p.team === side).reduce((a, p) => a + Math.round(p.score[key]), 0),
      )
    for (const key of keys)
      assert.deepEqual(
        (await page.locator('[data-compare=' + key + '] b').allTextContents()).map(Number),
        sideTotals(key),
      )
    const [a, b] = sideTotals('earned')
    assert(a > b)
    assert.equal(Number(await page.locator('.gold-plot strong').textContent()), a - b)
    await views('report')
    await tap('[data-result-tab=charts]')
    for (const key of keys) {
      const q = '[data-metric=' + key + ']'
      await tap(q)
      await wait(q + '[aria-pressed=true]')
      assert.equal(await page.locator('[data-standing]').count(), 10)
      assert.deepEqual((await page.locator('.bar-id [data-crown]').allInnerTexts()).sort(), ['MVP', 'SVP'])
      assert.equal(await page.locator('.player-bar.personal').getAttribute('data-standing'), String(me.id))
      const bars = await page.locator('[data-standing]').evaluateAll((rows) =>
        rows.map((row) => ({
          id: +row.dataset.standing,
          n: +row.querySelector('strong').textContent,
          fraction: parseFloat(row.querySelector('small').textContent),
          width: parseFloat(row.querySelector('.bar-gauge i').style.width),
        })),
      )
      const totals = sideTotals(key)
      for (const bar of bars) {
        const p = game.world.roster.find((u) => u.id === bar.id)
        assert.equal(bar.n, Math.round(p.score[key]))
        const expected = (bar.n * 100) / (totals[p.team === me.team ? 0 : 1] || 1)
        assert(Math.abs(bar.fraction - expected) < 0.051)
        assert(Math.abs(bar.width - (bar.n * 100) / Math.max(1, ...bars.map((b) => b.n))) < 0.01)
      }
      if (key === 'damage') await views(key)
      else if (key === 'healed' || key === 'earned') await checkScreen(key)
    }
    await tap('[data-result-tab=teams]')
    assert.equal(await page.locator('.board tbody [data-stat]').count(), 50)
    await views('teams')
    const pad = await joyCon(page)
    await pad.press(4)
    await wait('[data-result-tab=charts][aria-pressed=true]')
    await pad.move('[data-metric=damage]')
    await pad.press(15)
    await pad.press(1)
    await wait('[data-metric=taken][aria-pressed=true]')
    await checkLegend(page, '.mh-result')
    await checkScreen('pad')
    const profile = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), profileKey)
    assert.equal(profile.history.length, 1)
    assert(!('gold' in profile.history[0]))
    await page.evaluate(
      ({ profile, key }) => {
        profile.history = Array.from({ length: 20 }, (_, i) => ({
          ...profile.history[0],
          won: i % 3 !== 1,
          medal: i % 3 === 1 ? 'SVP' : '',
          reward: i % 3 === 1 ? 50 : 100,
          kills: i % 7,
          deaths: i % 5,
          assists: (16 * i) % 5,
        }))
        localStorage.setItem(key, JSON.stringify(profile))
      },
      { profile, key: profileKey },
    )
    await page.goto(new URL('.', page.url()).href)
    await ready()
    await tap('#menu [data-meta=rank]')
    await wait('.form-marks')
    assert.equal(await page.locator('.form-marks i').count(), 20)
    assert.equal(await page.locator('.form-marks i.won').count(), 13)
    await views('form')
  },
  sizes[0],
  mobile,
  makeHost,
  { mouse },
)
