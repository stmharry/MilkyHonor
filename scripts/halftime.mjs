import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createHost } from '../server/http.ts'
import { MatchHistory } from '../server/history.ts'
import { saveMatch } from '../server/history-match.ts'
import { Tape } from '../server/tape.ts'
import { VERSION } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { HERO_IDS, LANES } from '../src/sim/types.ts'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER)
  throw Error('The halftime rehearsal requires a private loopback server')
const mobile = process.env.MOBILE_WEBKIT === '1'
const history = new MatchHistory(null)
const names = [
  '阿水',
  '星光',
  '青蛙隊長',
  '飛羽',
  '豆奶研究員',
  '珊瑚',
  'Little Moon',
  '觀星人',
  '達陣先生',
  'Zephyr',
  '🌊 長名字測試一二三四五六七八九十',
  '乖寶寶',
  '島嶼',
]
const count = 16
const latest = Date.now()
function record(i) {
  const mode = i % 4 === 3 ? 'duel' : 'classic'
  const players = Array.from({ length: mode === 'duel' ? 2 : 10 }, (_, n) => ({
    name: n === 0 ? names[i % 3] : names[((3 + i + n) % 10) + 3],
    team: n >= (mode === 'duel' ? 1 : 5) ? 1 : 0,
    lane: LANES[n % 5],
    hero: HERO_IDS[(i + n) % HERO_IDS.length],
    spell: 'flash',
  }))
  const g = new Game({ mode, players, seed: i + 2 })
  const tape = new Tape()
  const w = g.world
  const mark = (sec) => {
    w.time = sec
    w.tick = sec * 20
  }
  const capture = () => tape.capture(w, w.time * 1000)
  const [star] = w.roster
  star.items = ['knife', 'axe']
  capture()
  for (let j = 1; j < 15; j++) {
    mark(j * 17)
    for (const u of w.roster) {
      u.score.earned += 135 + ((j + u.id) % 6) * 15 + ((u.team + j) % 4 === 0 ? 180 : 0)
      u.score.damage += 108 + u.id * 19
      u.score.taken += 137 + u.id * 21
    }
    star.score.damage += 1480 + i * 50
    if (j === 10)
      g.down(
        w.units.find((u) => u.team === 1 && u.kind === 'tower'),
        star,
      )
    capture()
  }
  let t = w.time
  for (const foe of w.roster.filter((p) => p.team === 1).slice(0, i % 3 === 0 ? 5 : 2)) {
    mark(++t)
    g.down(foe, star)
    capture()
  }
  mark(t + 3)
  g.down(
    w.units.find((u) => u.team === 1 && u.kind === 'crystal'),
    star,
  )
  capture()
  const result = saveMatch(w, tape.finalTimeline, new Set(g.players), latest - (i + 1) * 7)
  assert(result)
  history.add(result)
  assert.equal(history.matches.length, i + 1)
}
let finish = false
function host() {
  for (let i = 0; i < count; i++) record(i)
  return createHost(
    resolve(process.env.DIST || 'dist'),
    (options) => {
      const game = new Game(options)
      const step = game.step.bind(game)
      game.step = () => {
        step()
        if (finish) {
          finish = false
          game.down(
            game.world.units.find((u) => u.kind === 'crystal' && u.team === 1),
            game.world.roster[0],
          )
        }
      }
      return game
    },
    new Set(itemList.map((i) => i.id)),
    undefined,
    history,
  )
}

await playTest(
  'halftime',
  async ({ page, site, resize, shot, tap, ready }) => {
    const watch = new URL('?spectate=1&voice=0', site)
    const sheet = (tab) => page.locator('.bpdm[data-slide="' + tab + '"]')
    const choose = async (tab) => {
      await tap('[data-party="' + tab + '"]')
      await sheet(tab).waitFor()
    }
    const fits = async (label) => {
      const dims = await page.evaluate(() =>
        ['.bd-desk', '.bd-dial', '.bp-controls', '.bp-content', '.bpdm'].map((k) => {
          const el = document.querySelector(k)
          return [k, el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight]
        }),
      )
      console.log(label, JSON.stringify(dims))
      assert(dims[0][4] <= dims[0][3] + 2, label + ' clipped desk')
      for (const [k, w, sw] of dims)
        assert(sw <= w + 2, label + ' horizontal overflow at ' + k + ' ' + sw + '/' + w)
    }
    await page.goto(watch.href)
    await ready()
    await sheet('mvp').waitFor()
    await fits('TV')
    await shot('tonight')
    await sheet('wins').waitFor({ timeout: 16000 })
    await choose('damage')
    await shot('damage')
    await choose('kills')
    await choose('feats')
    assert((await sheet('feats').innerText()).includes('五殺'))
    await shot('multikills')
    await choose('history')
    assert.equal(await page.locator('[data-past]').count(), count)
    await shot('history')
    await tap('[data-past]')
    await page.locator('[data-archived]').waitFor()
    assert.equal(await page.locator('[data-report-player]').count(), 10)
    assert.equal(await page.locator('[data-medal]').count(), 2)
    const pin = page.locator('[data-pin]').first()
    await pin.waitFor()
    await pin.focus()
    await page.keyboard.press('Enter')
    assert(await page.evaluate(() => document.activeElement?.hasAttribute('data-callout')))
    await shot('archived')
    const [download] = await Promise.all([page.waitForEvent('download'), tap('[data-report-export]')])
    const data = readFileSync(await download.path(), 'utf8')
    assert(!/"(code|room|token|state|units|matchId|boost|runes|build)":/.test(data))
    assert.equal(JSON.parse(data).players.length, 10)
    await tap('[data-report-back]')
    await sheet('history').waitFor()
    await choose('mvp')
    for (const [width, height] of [
      [844, 390],
      [568, 320],
      [390, 844],
      [320, 568],
    ]) {
      await resize(width, height)
      await fits(width)
      await shot('mvp-' + width)
      await choose('history')
      await fits('history ' + width)
      await shot('history-' + width)
      await choose('mvp')
    }
    // A server passed in a link needs explicit confirmation before the first request.
    await resize(1366, 768)
    const custom = new URL(watch)
    const url = new URL('/ws', site).href.replace(/^http/, 'ws')
    custom.searchParams.set('server', url)
    let requests = 0
    page.on('request', (r) => {
      if (['/history', '/leaderboard'].includes(new URL(r.url()).pathname)) requests++
    })
    for (const lang of ['cn', 'en']) {
      await page.evaluate(
        (lang) => localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang })),
        lang,
      )
      const before = requests
      await page.goto(custom.href)
      await ready()
      assert.equal(requests, before)
      await tap('[data-cast-auto]')
      await sheet('mvp').waitFor()
      await fits(lang)
      await shot('names-' + lang)
    }
    await choose('history')
    await tap('[data-past]', 3)
    await page.locator('[data-archived]').waitFor()
    assert.equal(await page.locator('[data-report-player]').count(), 2)
    const ws = new WebSocket(url)
    try {
      await once(ws, 'open')
      const send = (type, extra = {}) => ws.send(JSON.stringify({ v: VERSION, type, ...extra }))
      const welcome = once(ws, 'message')
      send('create', {
        mode: 'duel',
        pick: { hero: 'cat', name: 'Night Cat', lane: 'mid', spell: 'flash', team: 0 },
      })
      assert.equal(JSON.parse((await welcome)[0].data).type, 'room')
      await wait(200)
      send('start')
      await page.locator('[data-archived]').waitFor({ state: 'detached' })
      console.log('The room closed the archive')
      await page.locator('[data-bc-hud]').waitFor({ timeout: 35000 })
      finish = true
      await page.locator('[data-broadcast-report]:not([data-archived])').waitFor({ timeout: 30000 })
      await sheet('mvp').waitFor({ timeout: 25000 })
      await choose('history')
      assert.equal(await page.locator('[data-past]').count(), count + 1)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(watch.href)
      await ready()
      await sheet('mvp').waitFor()
      assert.equal(await page.locator('[data-cycle]').getAttribute('aria-pressed'), 'false')
      await tap('[data-cycle]')
      assert.equal(await page.locator('[data-cycle]').getAttribute('aria-pressed'), 'true')
      const cached = await page.evaluate(async () => {
        const urls = await Promise.all(
          (await caches.keys()).map(async (name) =>
            (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname),
          ),
        )
        return urls.flat()
      })
      assert(!cached.some((path) => /\/(history|leaderboard)$/.test(path)))
      console.log('Live room took over from an archived report and returned with a new report.')
    } finally {
      ws.close()
    }
  },
  [1366, 768],
  mobile,
  host,
)
