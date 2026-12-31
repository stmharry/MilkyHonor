// LANGS=en,tw,cn SHOTS=/tmp/select node --import tsx scripts/select-skills.mjs
import assert from 'node:assert/strict'
import { tr, tx } from '../src/i18n.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { chooseField } from './fields.mjs'
import { hostRoom, openHub, openPractice } from './match-hub.mjs'
import { setPlayMode } from './menu-actions.mjs'
import { joyCon } from './pad-fixture.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE && !process.env.ROOM_SERVER, 'Loopback only')
const webkit = process.env.MOBILE_WEBKIT === '1'
const dialog = 'dialog.prompt[open]:has(.skill-row)'

function geometry(root) {
  const errors = []
  const box = root.getBoundingClientRect()
  if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)
    errors.push(['outside viewport', box.toJSON()])
  const controls = root.matches('.ml-draft-title') ? root.children : root.querySelectorAll('header > *')
  const seen = []
  for (const el of controls) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    if (el.matches('button') && (r.width < 44 || r.height < 44)) errors.push(['small target', el.className, r.toJSON()])
    if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1 ||
        el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      errors.push(['clipped', el.outerHTML.slice(0, 100), r.toJSON(), el.scrollWidth, el.scrollHeight])
    if (el.matches('button') && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
      errors.push(['covered', el.className])
    for (const prev of seen)
      if (Math.min(prev.right, r.right) - Math.max(prev.left, r.left) > 1 &&
          Math.min(prev.bottom, r.bottom) - Math.max(prev.top, r.top) > 1)
        errors.push(['overlap', el.className])
    seen.push(r)
  }
  return errors
}

async function exercise({ page, site, ready, shot, tap, resize }, lang, size, extra) {
  const find = (q) => page.locator(q)
  const capture = (name) => shot([webkit ? 'webkit' : 'chromium', lang, page.viewportSize().width, name].join('-'))
  const check = async (q) => assert.deepEqual(await find(q).evaluate(geometry), [], q)
  const state = () => page.evaluate(() => [
    document.body.dataset.page, document.querySelector('.bp')?.dataset.phase,
    ...Array.from(document.querySelectorAll(
      '.family [aria-pressed=true], .bp [aria-pressed=true], .ml-hero[aria-pressed=true], .ml-ban, .ml-banned, ' +
      '[data-aram-hero], [data-aram-reroll], [data-aram-bench], .bp-seat[aria-current=true]',
    ), el => [{ ...el.dataset }, el.getAttribute('aria-label'), el.disabled, el.innerText]),
  ])
  async function inspect(trigger, id, name, alternate) {
    const button = find(trigger)
    await button.waitFor()
    const before = await state()
    await tap(trigger)
    const panel = find(dialog)
    await panel.waitFor()
    assert(await panel.evaluate(el => el.contains(document.activeElement)))
    await check(dialog)
    const hero = heroes[id]
    assert((await panel.locator('h2').textContent()).startsWith(tr(lang, hero.name) + ' ·'))
    const rows = panel.locator('.skill-row')
    assert.equal(await rows.count(), 4)
    const labels = [tx(lang, '被動', 'Passive', '被动'), 'Q', 'E', 'R']
    for (const [i, skill] of [hero.passive, ...hero.skills].entries()) {
      const heading = rows.nth(i).locator('h3')
      assert.equal(await heading.evaluate(el => el.firstChild.textContent.trim()), tr(lang, skill.name))
      assert((await heading.locator('small').textContent()).startsWith(labels[i]))
    }
    assert(await panel.locator('section').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    if (alternate) {
      const strip = panel.locator('.skill-choices')
      if (page.viewportSize().width >= 1280)
        assert(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'All previews fit across the desktop')
      const tab = dialog + ' [data-skill-hero="' + alternate + '"]'
      await tap(tab)
      assert.equal(await find(tab).getAttribute('aria-pressed'), 'true')
      assert((await panel.locator('h2').textContent()).startsWith(tr(lang, heroes[alternate].name) + ' ·'))
      assert.equal(await rows.first().locator('h3').evaluate(el => el.firstChild.textContent.trim()),
        tr(lang, heroes[alternate].passive.name))
    }
    if (name) await capture(name + '-skills')
    await rows.last().scrollIntoViewIfNeeded()
    if (name === 'family') await page.keyboard.press('Escape')
    else await tap(dialog + ' [data-dismiss]')
    await panel.waitFor({ state: 'hidden' })
    await find(trigger + ':focus').waitFor()
    assert.deepEqual(await state(), before, trigger)
  }
  async function hand(trigger) {
    await find('[data-aram-hero]').waitFor()
    if (!await find('[data-aram-bench]').count()) {
      await tap('[data-aram-reroll]')
      await find('[data-aram-bench]').first().waitFor()
    }
    const id = await find('[data-aram-hero]').getAttribute('data-aram-hero')
    const bench = await find('[data-aram-bench]').first().getAttribute('data-aram-bench')
    await inspect(trigger, id, trigger === '[data-aram-skills]' ? 'solo-bench' : 'room-bench', bench)
    assert.equal(await find('[data-aram-hero]').getAttribute('data-aram-hero'), id)
  }

  await page.addInitScript(language => {
    localStorage.setItem('milky-honor.preferences.1', JSON.stringify({ lang: language, hero: 'frog', name: 'Scout', muted: true }))
  }, lang)
  await page.goto(site)
  await ready()
  await tap('[data-act=roster]')
  await check('.family')
  const cards = find('.family .roster-entry')
  assert.equal(await cards.count(), HERO_IDS.length)
  assert.deepEqual(await cards.evaluateAll(entries => entries.flatMap(entry => {
    const pick = entry.querySelector('[data-card]')
    const skills = entry.querySelector('[data-roster-skills]')
    const a = pick.getBoundingClientRect()
    const b = skills.getBoundingClientRect()
    return pick.dataset.card === skills.dataset.rosterSkills && Math.min(a.width, a.height, b.width, b.height) >= 44 &&
      a.bottom <= b.top + .5 && skills.scrollWidth <= skills.clientWidth + 1 && pick.scrollHeight <= pick.clientHeight + 1
      ? [] : [[pick.dataset.card, a.toJSON(), b.toJSON()]]
  })), [])
  await capture('family')
  const lane = heroes.powder.lanes[0]
  await tap(`.family [data-filter="${lane}"]`)
  assert.deepEqual(await find('.family [data-card]').evaluateAll(cards => cards.map(c => c.dataset.card)),
    HERO_IDS.filter(id => heroes[id].lanes.includes(lane)))
  await inspect('.family [data-roster-skills=powder]', 'powder', 'family')
  if (lang === 'en' && size[0] === 852) {
    const pad = await joyCon(page)
    await pad.click('.family [data-roster-skills=powder]')
    await pad.wait(dialog + ' [data-pad-focus]')
    await pad.back()
    await pad.wait('.family [data-roster-skills=powder][data-pad-focus]')
    await page.evaluate(() => window.plug([]))
  }
  await tap('.family [data-card=powder]')
  await find('#menu[data-hero=powder]').waitFor()
  await find('.family').waitFor({ state: 'hidden' })

  await openPractice(page)
  const help = '.bp [data-help]'
  await inspect(help, 'powder')
  assert(await find('[data-confirm=ban]').isDisabled())
  await tap('.bp [data-card=frog]')
  await inspect(help, 'frog')
  await tap('[data-confirm=ban]')
  const other = '.bp [data-card]:enabled[aria-pressed=false]'
  const pick = await find(other).first().getAttribute('data-card')
  await tap(other)
  await find(`.bp [data-card="${pick}"][aria-pressed=true]`).waitFor()
  await inspect(help, pick)
  await tap('[data-confirm=pick]')
  await find('[data-confirm=ready]').waitFor()
  await inspect(help, pick)
  await tap('.bp [data-exit]')

  await openHub(page, 'aram')
  await setPlayMode(page, 'solo')
  await tap('.launch[data-act=play]')
  await hand('[data-aram-skills]')
  await tap('[data-aram-back]')
  await find('.hub-roll').waitFor()
  await hostRoom(page, 'classic')
  const title = '.ml-draft-title'
  const selected = '.ml-hero[aria-pressed=true]'
  const next = '.ml-hero[aria-pressed=false]:enabled'
  const label = await find(next).first().getAttribute('aria-label')
  const id = HERO_IDS.find(key => tr(lang, heroes[key].name) === label)
  assert(id, label)
  await tap(next)
  await find(`${selected}[aria-label="${label}"]`).waitFor()
  for (const view of [size, extra]) {
    await resize(...view)
    await capture('room')
    await check(title)
    assert.equal(await find(title + ' strong').first().textContent(), label)
    await inspect(title + ' [data-lobby-skills]', id, 'room', 'powder')
    if (view[0] === 568) {
      await tap(title + ' .ml-ban')
      const cancel = title + ' .ml-ban[aria-pressed=true]'
      await find(cancel).waitFor()
      await check(title)
      assert(await find(cancel).evaluate(el => el.scrollWidth <= el.clientWidth), 'Cancel fits in ban mode')
      await inspect(title + ' [data-lobby-skills]', id, 'room-ban', 'mai')
      await tap(cancel)
      await find(title + ' .ml-ban[aria-pressed=false]').waitFor()
    }
  }
  await resize(...size)
  if (lang === 'en' && size[0] === 852) {
    const pad = await joyCon(page)
    await pad.click('[data-lobby-skills]')
    await pad.wait(dialog + ' [data-pad-focus]')
    await pad.back()
    await pad.wait('[data-lobby-skills][data-pad-focus]')
    await page.evaluate(() => window.plug([]))
  }
  await chooseField(find('[name=battlefield]'), 'aram')
  await tap('[data-aram-deal]')
  await hand('[data-lobby-skills]')
}

for (const lang of (process.env.LANGS || 'en').split(',')) {
  assert(['en', 'tw', 'cn'].includes(lang))
  for (const [size, extra] of [[[852, 393], [568, 320]], [[1280, 800], [1440, 900]]]) {
    if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(size.join('x'))) continue
    await playTest('select-skills', actions => exercise(actions, lang, size, extra), size, webkit,
      undefined, { mouse: size[0] >= 1280, skipBoot: true })
  }
}
