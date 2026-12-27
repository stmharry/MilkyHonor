// Exercise the production client and real socket orders. Only the loopback
// match supplies gold and puts the two test heroes in melee range.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { openingGate } from '../src/sim/rules.ts'
import { join } from 'node:path'
import { buildPresets, items } from '../src/sim/items.ts'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'

const gear = ['siphon', 'fang', 'cauldron', 'nectar', 'leechplate', 'vampblade', 'drinker']
const language = process.env.GEAR_LANG || 'tw'
const lang = ['tw', 'en', 'cn'].indexOf(language)
const sizes = [
  // Width, height, simulated safe areas [top, right, bottom, left].
  [852, 393, [0, 59, 21, 59]], [844, 390, [0, 44, 20, 44]],
  [568, 320], [667, 375], [480, 270], [1366, 768], [844, 390],
]

await playTest('vamp', async ({ page, out, tap, ready, resize }) => {
  const shot = async (name) => {
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await page.screenshot({ path: join(out, name + '.png'), animations: 'disabled', scale: 'css' })
  }
  const seat = watchSeat(page)
  await tap('[data-lang=' + language + ']')
  await tap('[data-mode=duel]')
  await tap('[data-act=rooms]')
  await page.locator('.ml-player input').fill('小滿')
  await tap('.ml-arena[data-mode=duel]')
  await tap('.ml-actions .ml-gold')
  await page.locator('.ml-code b').waitFor()
  await tap(button)
  await page.locator('.mh-quick [data-buy]').first().waitFor({ timeout: 50000 })
  await ready()
  const game = games[0].g
  const [me, enemy] = game.world.roster
  const actual = () => seat.frame?.roster.find(p => p.id === me.id)
  assert.equal(me.hero, 'frog')
  tick.next = g => {
    g.setBot(enemy.id, false)
    me.gold = 400
  }
  await until(() => actual() && seat.frame.time > openingGate('duel'), 'server opened the gate', 30)
  const measurements = []
  for (const [w, h, safe] of sizes) {
    await resize(w, h)
    // Playwright has no native notch. Replace only the env() values in
    // stylesheets so the real sizing rules use the requested safe area.
    await page.evaluate(insets => {
      const directions = ['top', 'right', 'bottom', 'left']
      window.originalStyles ??= []
      function adjust(sheet) {
        for (const rule of sheet.cssRules) {
          if (rule.cssRules) adjust(rule)
          const style = rule.style
          if (!style) continue
          for (const key of [...style]) {
            const value = style.getPropertyValue(key)
            if (!value.includes('env(safe-area-inset-')) continue
            window.originalStyles.push([style, key, value])
            style.setProperty(key, value.replace(/env\(safe-area-inset-(top|right|bottom|left)[^)]*\)/g,
              (_, edge) => insets[directions.indexOf(edge)] + 'px'))
          }
        }
      }
      if (insets) for (const sheet of document.styleSheets) adjust(sheet)
    }, safe)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForFunction(() => {
      const scene = document.querySelector('#scene')
      return Math.abs(scene.width / scene.height - innerWidth / innerHeight) < .02
    })
    const hud = await page.evaluate(() => {
      const bounds = q => document.querySelector(q).getBoundingClientRect()
      const map = bounds('.mh-map'), stick = bounds('.mc-field'), wallet = bounds('.mh-wallet')
      const offers = [...document.querySelectorAll('.mh-quick button:not([hidden])')].map(b => b.getBoundingClientRect())
      const supply = [wallet, ...offers]
      const overlap = (a, b) => a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top
      return {
        mapGap: Math.min(...supply.map(b => b.top)) - map.bottom,
        stickGap: stick.top - Math.max(...supply.map(b => b.bottom)),
        collision: supply.some((b, i) => supply.slice(i + 1).some(c => overlap(b, c))),
        wallet: [wallet.width, wallet.height],
        left: wallet.left,
        offers: offers.map(b => [b.width, b.height]),
        reachable: supply.every(b => !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.mh-supply button')),
      }
    })
    const offerMin = h < 290 ? 48 : 54
    assert.ok(hud.offers.length && hud.offers.every(([x, y]) => x >= offerMin && y >= offerMin), JSON.stringify(hud))
    assert.ok(hud.wallet[1] >= 44 && hud.left < .12 * w && hud.reachable, JSON.stringify(hud))
    assert.ok(hud.mapGap >= 3 && hud.stickGap >= 3 && !hud.collision, JSON.stringify(hud))
    await shot('rail-' + w)
    await tap('.mh-wallet')
    await tap('[data-preset="3"]')
    const shelf = page.locator('.mh-shelf')
    assert.deepEqual(await shelf.locator('[data-item]').evaluateAll(els => els.map(el => el.dataset.item)),
      buildPresets('frog', 'duel')[3].build)
    await tap('[data-item=siphon]')
    await shot('plan-' + w)
    await tap('[data-group=physical]')
    await tap('[data-item=drinker]')
    await tap('.mh-order')
    await page.locator('[data-item=drinker][data-queued]').waitFor()
    await shelf.evaluate(el => el.scrollTop = 0)
    await shot('shop-' + w)
    const layout = await page.evaluate(() => {
      const bounds = q => document.querySelector(q).getBoundingClientRect()
      const panel = bounds('.mh-dialog'), grid = bounds('.mh-shelf'), art = bounds('[data-item] > svg')
      const cell = bounds('.mh-market footer div > :first-child')
      const buttons = [...document.querySelectorAll('.mh-shelf button')].map(b => b.getBoundingClientRect())
      const visible = buttons.filter(b => b.top >= grid.top - 1 && b.bottom <= grid.bottom + 1)
      const controls = [...document.querySelectorAll('.mh-shop-actions button, .mh-dialog [data-close]')]
      const collisions = [...document.querySelectorAll('.mh-shelf [data-item]')].filter(b=>{
        const price=b.querySelector('strong')
        const label=b.querySelector('span').getBoundingClientRect()
        const badge=b.querySelector('i')
        const box=b.getBoundingClientRect()
        const digits=document.createRange()
        digits.selectNodeContents(price.lastChild)
        const p=digits.getBoundingClientRect()
        const q=badge.getBoundingClientRect()
        return digits.getClientRects().length!==1 || p.right>box.right+1 || p.left<box.left-1 ||
          label.bottom>box.bottom+1 || p.bottom>box.bottom+1 ||
          (label.top<p.bottom-1 && label.bottom>p.top+1) ||
          (!badge.hidden && [p,label].some(rect=>q.left<rect.right && q.right>rect.left && q.top<rect.bottom && q.bottom>rect.top))
      }).map(b=>b.dataset.item)
      const elements = document.querySelectorAll('.mh-market, .mh-market nav, .mh-market nav button, .mh-details, .mh-shelf, .mh-market footer, .mh-shelf button, .mh-shop-actions')
      return {
        panel: [panel.x, panel.y, panel.width, panel.height],
        grid: [grid.width, grid.height],
        cols: new Set(buttons.map(b => Math.round(b.x))).size,
        rows: new Set(visible.map(b => Math.round(b.y))).size,
        icon: art.width, slot: [cell.width, cell.height],
        navScroll: document.querySelector('.mh-market nav').scrollHeight - document.querySelector('.mh-market nav').clientHeight,
        actions: controls.map(b => b.getBoundingClientRect().height), collisions,
        overflow: [...elements].filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.className || el.tagName),
      }
    })
    const [t, r, b, l] = safe ?? [0, 0, 0, 0]
    const [x, y, width, height] = layout.panel
    const report = { w, h, safe, ...hud, ...layout }
    measurements.push(report)
    console.log(JSON.stringify(report))
    writeFileSync(join(out, 'layout.json'), JSON.stringify(measurements, null, 2))
    assert.ok(x >= l - 1 && x <= Math.max(13, l) && y >= t - 1 && x + width <= w - r + 1 && y + height <= h - b + 1)
    assert.ok(width >= Math.min(939, (w - r - l) * .88) && height >= Math.min(679, (h - t - b) * (w > h ? .88 : .79)))
    if (w === 852 || w === 1366) assert.ok(layout.navScroll <= 1, 'all eight categories in view')
    assert.ok(layout.cols >= (w < 500 && w !== 393 ? 2 : 3) && layout.rows >= (safe ? 3 : 1))
    assert.ok(layout.icon >= 38 && layout.slot[0] >= (w === 480 ? 35 : w < 350 ? 36 : 42) && layout.slot[1] >= 42)
    assert.ok(layout.actions.every(y => y >= 44))
    assert.deepEqual(layout.collisions, [])
    assert.deepEqual(layout.overflow, [])
    await tap('.mh-order')
    // A tap on the dimmed strip must close without triggering an attack.
    await page.touchscreen.tap((x + width + w - r) / 2, y + height / 2)
    await page.locator('.mh-market').waitFor({ state: 'detached' })
    await page.evaluate(() => {
      for (const [style, key, value] of window.originalStyles) style.setProperty(key, value)
      window.originalStyles = []
    })
  }
  tick.next = () => { me.gold = 32000 }
  await until(() => actual().gold >= 32000, 'funded real purchases')
  await tap('.mh-wallet')
  for (const id of gear) {
    const item = items[id]
    await tap('[data-group=' + item.group + ']')
    const selector = '.mh-shelf [data-item=' + id + ']'
    await tap(selector)
    assert.equal(await page.locator(selector + ' span').textContent(), item.name[lang])
    assert.ok(await page.locator(selector + ' svg path').count() > 0)
    assert.equal(await page.locator('.mh-details p').textContent(), item.desc[lang])
    await tap('.mh-trade[data-buy=' + id + ']:enabled')
    await until(() => actual().items[0] === id, 'bought ' + id)
    if (id === 'drinker') break
    await tap('.mh-market footer [data-slot="0"]')
    await tap('.mh-trade[data-sell]')
    await until(() => !actual().items.length, 'sold ' + id)
  }
  await tap('.mh-dialog [data-close]')
  const place = async loss => {
    tick.next = g => {
      g.orders.clear(me)
      g.orders.clear(enemy)
      // Keep the sample outside the wave path and both towers. A slow
      // browser may finish the shop pass several waves later than a fast one.
      Object.assign(me, { x: 29, z: 2.6, hp: me.stats.hp - loss, lastHitAt: g.world.time, attackCd: 0 })
      Object.assign(enemy, { x: 30.5, z: 2.6, hp: enemy.stats.hp })
    }
    await until(() => actual().x === 29 && actual().hp === actual().stats.hp - loss, 'heroes in melee range')
  }
  await place(400)
  const health = actual().hp
  await tap('.mc-attack')
  await until(() => actual().score.healed > 0, 'authoritative basic-attack healing')
  const hit = seat.frame.events.find(e => e.type === 'hit' && e.source === me.id && e.target === enemy.id)
  assert.ok(hit && actual().hp > health)
  assert.equal(actual().score.healed, Math.round(hit.amount * .32))
  console.log('Bloodsipper hit', hit.amount, 'healed', actual().score.healed)
  await place(0)
  await tap('.mc-attack')
  await until(() => actual().buffs.drinker && actual().shield > 0, 'authoritative excess shield')
  assert.ok(seat.frame.events.some(e => e.tag === 'item-drinker' && e.type === 'effect'))
  assert.ok(actual().shield <= actual().stats.hp * .15)
  await shot('shield')
  assert.deepEqual(seat.issues, [])
  console.log('All seven icons, descriptions, purchases, six sales, real attack healing and overheal passed')
}, [852, 393], mobile, makeHost)
