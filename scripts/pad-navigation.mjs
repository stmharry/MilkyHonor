import { HERO_IDS } from '../src/sim/types.ts'
import { fieldValue, options as fieldOptions, fieldOn } from './fields.mjs'
// Exercise the production browser UI from Gamepad API samples. The only
// keyboard input here is actual text, after pressing A on its edit box.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { checkLegend, joyCon } from './pad-fixture.mjs'

const mobile = process.env.MOBILE_WEBKIT === '1'
await playTest(
  'pad-navigation',
  async ({ page, shot, tap, resize }) => {
    const { click, move, back, wait, press, rawPress, face, hold } = await joyCon(page)
    const check = async (scope, name) => {
      await wait(scope + ' [data-pad-focus]')
      await checkLegend(page, scope)
      await shot(name)
    }
    const center = '.hero-reel [data-step="0"]'
    const settingsTab = async (id) => {
      await wait(
        `body.pad-nav dialog.preferences[open] [data-settings-tab=${id}][aria-selected=true][data-pad-focus]`,
      )
      await wait(`#prefs-${id}.pref-pane:not([hidden])`)
      assert.equal(await page.locator('[data-pad-focus]').count(), 1)
    }
    const cycleHeroes = async (focus, forward, reverse) => {
      const first = await page.locator('#menu').getAttribute('data-hero')
      const index = HERO_IDS.indexOf(first)
      assert.ok(index >= 0)
      const layout = await page.locator('#menu .pad-badge').getAttribute('data-layout')
      const shoulders = ['left', 'right'].includes(layout) ? 'SL/SR' : 'L/R'
      const expectHero = async (hero) => {
        await wait(`#menu[data-hero="${hero}"] ${focus}[data-pad-focus]:focus`)
        await wait(`#menu ${center}[data-reel-hero="${hero}"][aria-pressed=true][tabindex="0"]`)
        assert.equal(await page.locator('[data-pad-focus]').count(), 1)
        assert.equal(
          await page.locator('.pad-legend kbd').nth(1).textContent(),
          focus === center ? '←→' : shoulders,
        )
      }
      await reverse()
      await expectHero(HERO_IDS[(index + HERO_IDS.length - 1) % HERO_IDS.length])
      await forward()
      await expectHero(first)
    }
    const next = async (selector, button = 15) => {
      await move(selector)
      const read = () => fieldValue(page.locator(selector).first())
      const old = await read()
      if (button===1) {
        await press(1)
        await wait('.field-popup [role=option][data-pad-focus]')
        await press(13)
        await press(1)
        await wait(selector+'[data-pad-focus]')
      } else await press(button)
      assert.notEqual(await read(), old, selector + ' should cycle')
      await press(button === 14 ? 15 : 14)
      assert.equal(await read(), old, selector + ' should cycle back')
    }
    const toggle = async (selector) => {
      const value = () => fieldOn(page.locator(selector))
      const old = await value()
      await click(selector)
      assert.equal(await value(), !old)
      await press(1)
      assert.equal(await value(), old)
    }
    const type = async (selector, word) => {
      await move(selector)
      assert.equal(await page.locator(selector + ':focus').count(), 0, 'highlight without keyboard')
      await press(1)
      await wait(selector + ':focus')
      await page.keyboard.type(word)
      assert.ok((await page.locator(selector).inputValue()).includes(word))
      await back()
      assert.equal(await page.locator(selector + ':focus').count(), 0)
      await wait(selector + '[data-pad-focus]')
    }
    await press(2)
    await wait('#menu [data-act=battlefields][data-pad-focus]')
    await hold([-1, 0, 0, 0], 1)
    assert.equal(await page.locator('#menu [data-act=battlefields][data-pad-focus]').count(), 0)
    await move('[data-act=settings]')
    await check('#menu', 'home')
    await cycleHeroes('[data-act=settings]', () => press(5), () => press(4))
    await move(center)
    await cycleHeroes(center, () => press(15), () => press(14))
    await check('#menu', 'home-reel')
    for (const direction of [12, 13]) {
      await move(center)
      await press(direction)
      assert.equal(await page.locator('.hero-reel [data-pad-focus]').count(), 0)
    }
    await move('[data-act=skills]')
    await press(3)
    await wait('dialog.prompt[open] .skill-row')
    await back()
    await wait('#menu [data-act=skills][data-pad-focus]')
    await wait('#menu [data-act=settings][data-phase]')
    assert.equal(await page.locator('#menu [data-account-chip], #menu .funds:visible').count(), 0)
    for (const lang of ['en', 'cn', 'tw']) {
      await click('[data-act=settings]')
      await settingsTab('account')
      await press(5)
      await settingsTab('audio')
      await press(5)
      await settingsTab('display')
      await move('[data-locale]')
      await press(15)
      assert.equal(await fieldValue(page.locator('[data-locale]')), lang)
      await back()
      await wait('#menu [data-act=settings][data-pad-focus]')
      assert.match(
        await page.locator('.pad-legend').innerText(),
        new RegExp({ tw: '選擇', cn: '选择', en: 'Select' }[lang]),
      )
    }
    assert.equal(await page.locator('#menu [data-mode]').count(), 0)
    await click('[data-act=battlefields]')
    await click('[data-mode=classic]')
    await wait('[data-play-mode=solo][aria-pressed=true]')
    await wait('.launch[data-act=play]')
    await press(5)
    await wait('[data-mode=aram][aria-pressed=true]')
    await wait('[data-play-mode=online][aria-pressed=true]')
    await move('[data-act=party-aram]')
    await move('.launch[data-act=queue-aram]')
    assert.match(await page.locator('.pad-legend').innerText(), /開始配對/)
    assert.equal(await page.locator('.battlefields [name=difficulty]').isVisible(), false)
    assert.equal(await page.locator('.battlefields [data-act=rooms]').count(), 0)
    await click('[data-play-mode=custom]')
    await wait('[data-play-mode=custom][aria-pressed=true][data-pad-focus]')
    await move('.launch[data-act=create]')
    assert.match(await page.locator('.pad-legend').innerText(), /建立房間/)
    await press(4)
    await wait('[data-mode=classic][aria-pressed=true]')
    await wait('[data-play-mode=solo][aria-pressed=true]')
    await move('.launch[data-act=play]')
    assert.match(await page.locator('.pad-legend').innerText(), /開始對戰/)
    await next('.hub-options [name=lane]')
    await next('.hub-options [name=spell]', 1)
    await next('.battlefields [name=difficulty]', 1)
    await check('.battlefields', 'battlefields')
    await click('.hub-hero')
    // The loadout dialog mounts behind the transition cover. Wait for the
    // first controller poll on its surface before sending a one-frame B.
    await wait('dialog.mh-prep [data-pad-focus]')
    await back()
    await wait('.hub-hero[data-pad-focus]')
    await back()
    await wait('#menu [data-act=battlefields]')
    await click('[data-act=roster]')
    await wait('.family')
    await press(5)
    await wait('.family [data-filter]:not([data-filter=all])[aria-pressed=true]')
    await back()
    await click('#menu .pad-badge')
    await wait('dialog.pad-guide')
    const heroKeys = page.locator('.pad-guide .pad-map div', { hasText: '大廳換英雄' }).locator('kbd')
    assert.deepEqual(await heroKeys.allTextContents(), ['L', 'R'])
    await click('[data-pad-calibrate]')
    await wait('[data-pad-lab]')
    await wait('[data-pad-prompt]')
    // Learn the opposite A/B and X/Y assignments, then navigate with them.
    for (const key of [face.B, face.A, face.Y, face.X]) await rawPress(key)
    await wait('[data-pad-reset]')
    await page.evaluate(async ({ A, B }) => {
      await window.setKeys([A, B])
      await window.setKeys([])
    }, face)
    await wait('[data-pad-manual]')
    await move('[data-pad-reset]')
    await rawPress(face.B)
    await page.locator('[data-pad-reset]').waitFor({ state: 'hidden' })
    await wait('[data-pad-manual]')
    await back()
    const sound = () => page.locator('[data-act=sound]').innerHTML()
    const before = await sound()
    await click('[data-act=sound]')
    assert.notEqual(await sound(), before)
    await press(1)
    assert.equal(await sound(), before)
    console.log(
      'Hero cycling, languages, left stick, maps, play modes, spell, roster, mute and pad guide passed',
    )

    await click('[data-act=settings]')
    await settingsTab('account')
    assert.deepEqual(
      await page
        .locator('.preferences [data-settings-tab]')
        .evaluateAll((tabs) => tabs.map((tab) => tab.dataset.settingsTab)),
      ['account', 'audio', 'display', 'controls'],
    )
    assert.equal(await page.locator('dialog[open]').count(), 1)
    assert.equal(await page.locator('[data-account-settings], #prefs-controls input[maxlength]').count(), 0)
    const nickname = '#prefs-account input[data-local-name][maxlength="14"]'
    await type(nickname, 'Joy')
    await check('.preferences', 'account')
    const login = '#prefs-account [data-account-login]'
    if (await page.locator(login).isVisible()) await move(login)
    await move('#prefs-account a[href*="/privacy"]')
    await press(5)
    await settingsTab('audio')
    await page.evaluate(() => {
      window.events = []
      for (const key of ['input', 'change'])
        document.addEventListener(key, (e) => {
          if (e.target.matches('[data-level],[data-mute],[data-track-mode]')) window.events.push(key)
        })
    })
    for (const name of ['music', 'effects']) {
      const slider = '[data-level=' + name + ']'
      await move(slider)
      const value = async () => Number(await fieldValue(page.locator(slider)))
      const base = await value()
      await press(14)
      assert.equal(await value(), base - 5)
      await press(15)
      assert.equal(await value(), base)
      await press(13)
      assert.equal(await page.locator(slider + '[data-pad-focus]').count(), 0)
    }
    await toggle('[data-mute]')
    assert.equal((await fieldOptions(page.locator('[data-track-mode]'))).length, 15)
    await next('[data-track-mode]')
    await press(1)
    await wait('.field-popup [role=option][data-pad-focus]')
    await press(13)
    await check('.field-popup','picker')
    await back()
    await wait('[data-track-mode][data-pad-focus]')
    assert.equal(await fieldValue(page.locator('[data-track-mode]')),'auto')
    assert.deepEqual(await page.evaluate(() => window.events), Array(8).fill(['input', 'change']).flat())
    await check('.preferences', 'soundtrack')
    await toggle('[data-hero-voices]')
    await press(5)
    await settingsTab('display')
    await next('[data-quality]')
    await next('[data-locale]', 1)
    await toggle('[data-show-fps]')
    const install = '#prefs-display [data-install-settings]'
    assert.equal(await page.locator(install).count(), 1)
    if (await page.locator(install).isVisible()) await move(install)
    await press(5)
    await settingsTab('controls')
    await next('.preferences [name=difficulty]', 1)
    await check('.preferences', 'controls')
    await click('[data-guide]')
    await page.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 2)
    await wait('dialog.prompt:not(.preferences) [data-pad-focus]')
    assert.equal(await page.locator('.preferences [data-pad-focus]').count(), 0)
    await hold([0, 0, 0, 1])
    assert.ok(await page.locator('dialog.prompt:not(.preferences) section').evaluate((el) => el.scrollTop > 0))
    await back()
    await wait('.preferences [data-guide][data-pad-focus]')
    await press(4)
    await settingsTab('display')
    // Scroll from the tab rail on a short screen, then switch panes and back.
    const original = page.viewportSize()
    await resize(568, 300)
    await hold([0, 0, 0, -1])
    await hold([0, 0, 0, 1])
    const displayScroll = () => page.locator('#prefs-display').evaluate((pane) => pane.scrollTop)
    const offset = await displayScroll()
    assert.ok(offset > 0, 'right stick should scroll Display from the tab rail')
    await press(5)
    await settingsTab('controls')
    await press(4)
    await settingsTab('display')
    assert.equal(await displayScroll(), offset)
    await move('[data-quality]')
    assert.ok(
      await page.locator('#prefs-display [data-quality][data-pad-focus]').evaluate((button) => {
        const pane = button.closest('.pref-pane').getBoundingClientRect()
        const focus = button.getBoundingClientRect()
        return focus.top >= pane.top - 1 && focus.bottom <= pane.bottom + 1
      }),
      'D-pad should bring the picker back into view',
    )
    await check('.preferences', 'display-compact')
    await resize(original.width, original.height)
    await press(4)
    await press(4)
    await settingsTab('account')
    assert.equal(await page.locator(nickname).inputValue(), 'Joy')
    await back()
    await wait('#menu [data-act=settings][data-pad-focus]')
    console.log(
      'Settings sliders, events, 14 songs plus Auto, game switches, editing and stacked dialogs passed',
    )

    await click('.tools [data-meta=wardrobe]')
    await wait('.mh-wardrobe .pad-badge')
    await next('.mh-wardrobe .game-picker[name=hero]')
    await press(5)
    await wait('[data-look-slot=signature][aria-pressed=true]')
    await press(5)
    await wait('[data-look-slot=recall][aria-pressed=true]')
    await press(5)
    await wait('[data-look-slot=head][aria-pressed=true]')
    await press(5)
    await wait('[data-look-slot=face][aria-pressed=true]')
    await click('[data-look-item=shades]')
    await wait('[data-look-item=shades][aria-pressed=true][data-pad-focus]')
    await check('.mh-wardrobe', 'wardrobe')
    await click('.mh-wardrobe .pad-badge')
    await wait('.pad-guide')
    await back()
    await wait('.mh-wardrobe .pad-badge[data-pad-focus]')
    await back()
    await wait('#menu [data-act=battlefields]')
    await click('.tools [data-meta=prep]')
    await wait('.mh-prep [data-preset]')
    await next('.mh-prep .game-picker[name=hero]', 14)
    await next('.mh-prep .game-picker[name=group]')
    await click('.mh-prep [data-preset="1"]')
    await wait('[data-preset="1"][aria-pressed=true]')
    await press(5)
    await wait('.mh-prep .rune-page')
    await move('.rune-page button')
    await check('.mh-prep', 'arcana')
    await press(4)
    await wait('.mh-prep [data-preset]')
    await back()
    await click('.tools [data-meta=rank]')
    await wait('.mh-rank .history')
    await check('.mh-rank', 'profile')
    await back()
    await wait('#menu [data-act=battlefields]')
    console.log(
      'Skins, accessory preview, guide over wardrobe, builds, Arcana and ranked history passed',
    )

    await click('[data-act=draft]')
    await wait('[data-queue-practice]')
    await click('[data-queue-practice]')
    await wait('.bp .pad-badge')
    await press(5)
    await wait('.bp [data-filter]:not([data-filter=all])[aria-pressed=true]')
    await click('.bp [data-card]:enabled')
    await next('.bp [name=difficulty]', 1)
    await check('.bp', 'draft')
    await press(9)
    await wait('.bp[data-phase=pick]')
    await press(9)
    await wait('.bp[data-phase=ready]')
    await click('[data-edit]')
    await wait('dialog.mh-prep [data-pad-focus]')
    await back()
    await wait('.bp[data-phase=ready] .pad-badge')
    await wait('.bp[data-phase=ready] [data-pad-focus]')
    await back()
    await wait('#menu [data-act=battlefields]')
    await click('[data-act=battlefields]')
    await click('[data-mode=aram]')
    await click('[data-play-mode=solo]')
    await wait('[data-play-mode=solo][aria-pressed=true][data-pad-focus]')
    await click('#menu .launch[data-act=play]')
    await wait('.aram-draft .pad-badge')
    await next('.aram-draft [name=difficulty]', 1)
    await press(3)
    await wait('[data-aram-bench]')
    await move('[data-aram-bench]')
    await check('.aram-draft', 'aram')
    await press(1)
    await click('[data-aram-skills]')
    await wait('dialog.prompt [data-pad-focus]')
    await back()
    await wait('.aram-draft [data-pad-focus]')
    await back()
    await wait('#menu .launch')
    await back()
    await wait('#menu [data-act=battlefields]')
    console.log('Ranked bans, lane filters, lock-in, nested build editor, ARAM roll and swap passed')

    await click('[data-act=spectate]')
    await wait('.bd-desk .pad-badge')
    await click('[data-cast-delay]')
    await wait('[data-cast-delay="10"]')
    await click('[data-cast-voice]')
    await check('.bd-desk', 'desk')
    await type('[data-cast-code]', '1234')
    await back()
    await wait('#menu [data-act=battlefields]')

    // Also exercise custom controls and links with a transient test-only overlay.
    await page.evaluate(() => {
      const overlay = document.createElement('section')
      overlay.dataset.overlay = ''
      overlay.setAttribute('role', 'dialog')
      overlay.style.cssText =
        'position:fixed;top:32px;left:10%;width:80%;background:#123;display:grid;grid-template-columns:1fr 1fr;gap:9px'
      overlay.innerHTML =
        '<div role="switch" class="game-switch" aria-checked="false" tabindex="0">Power</div>' +
        '<a href="#test">Link</a><div role="button" tabindex="0">Apply</div>' +
        '<button hidden>Hidden</button><button disabled>Disabled</button>' +
        '<button style="visibility:hidden">Invisible</button><button aria-disabled="true">Inert</button>' +
        '<button data-close>Close</button>'
      const events = (window.overlayEvents = [])
      overlay.querySelector('a').onclick = (e) => {
        e.preventDefault()
        events.push('link')
      }
      overlay.querySelector('[role=button]').onclick = () => events.push('button')
      overlay.querySelector('[role=switch]').onchange = () => events.push('switch')
      overlay.querySelector('[data-close]').onclick = () => overlay.remove()
      document.querySelector('#panels').append(overlay)
    })
    await wait('[data-overlay] [data-pad-focus]')
    await click('[data-overlay] [role=switch]')
    await wait('[data-overlay] [aria-checked=true]')
    await click('[data-overlay] a')
    await click('[data-overlay] [role=button]')
    assert.deepEqual(await page.evaluate(() => window.overlayEvents), ['switch', 'link', 'button'])
    await back()
    await wait('#menu [data-pad-focus]')

    // A split pair sends Down from the left half and confirm from the right.
    await move('[data-act=settings]')
    await page.evaluate(() => window.plug(['Joy-Con (L)', 'Joy-Con (R)']))
    await wait('.pad-badge[data-layout=pair]')
    const half = async (index, key) =>
      page.evaluate(
        async ([side, k]) => {
          await window.setKeys([k], [0, 0, 0, 0], side)
          await window.setKeys([], [0, 0, 0, 0], side)
        },
        [index, key],
      )
    await cycleHeroes('[data-act=settings]', () => half(1, 8), () => half(0, 8))
    await half(1, 0)
    await settingsTab('account')
    await half(0, 1)
    await wait('.preferences [data-settings-tab=audio][data-pad-focus]')
    await half(1, 0)
    await settingsTab('audio')
    await half(0, 8)
    await settingsTab('account')
    await half(1, 2)
    await wait('#menu [data-act=settings][data-pad-focus]')
    await half(1, 9)
    await wait('.hub-maps [aria-pressed=true][data-pad-focus]')
    await half(1, 8)
    await wait('.hub-maps [data-mode=duel][aria-pressed=true]')
    await half(0, 8)
    await wait('.hub-maps [data-mode=aram][aria-pressed=true]')
    await half(1, 2)
    await wait('#menu [data-act=settings][data-pad-focus]')
    for (const [pad, layout, confirm, cancel] of [
      ['Joy-Con (L)', 'left', 1, 0],
      ['Joy-Con (R)', 'right', 0, 2],
    ]) {
      await page.evaluate((id) => window.plug([id]), pad)
      await wait('.pad-badge[data-layout=' + layout + ']')
      await cycleHeroes('[data-act=settings]', () => rawPress(5), () => rawPress(4))
      await rawPress(confirm)
      await settingsTab('account')
      await rawPress(4)
      await settingsTab('controls')
      await rawPress(5)
      await settingsTab('account')
      await rawPress(5)
      await settingsTab('audio')
      await rawPress(5)
      await settingsTab('display')
      await rawPress(cancel)
      await wait('#menu [data-act=settings][data-pad-focus]')
      await rawPress(layout === 'left' ? 8 : 9)
      await wait('.hub-roll')
      await rawPress(5)
      await wait('.hub-maps [data-mode=duel][aria-pressed=true]')
      await rawPress(4)
      await wait('.hub-roll')
      await rawPress(cancel)
      await wait('#menu [data-act=settings][data-pad-focus]')
    }
    await page.evaluate(() => window.plug(['Joy-Con (L/R)']))
    await wait('.pad-badge[data-layout=switch]')
    console.log(
      'Modal panel scope, custom switches, links, disabled controls and individual halves passed',
    )

    await move('#menu [data-act=battlefields]')
    await tap('[data-act=settings]')
    assert.equal(await page.locator('.pad-nav,.pad-legend,[data-pad-focus]').count(), 0)
    await back()
    await wait('#menu [data-act=battlefields]')
    await page.evaluate(() => window.plug(['DualSense Wireless Controller']))
    await wait('.pad-badge[data-layout=sony]')
    await move('[data-act=settings]')
    assert.match(await page.locator('.pad-legend').innerText(), /×/)
    await rawPress(0)
    await wait('.preferences')
    await rawPress(1)
    await page.evaluate(() => window.plug(['Xbox Wireless Controller']))
    await wait('.pad-badge[data-layout=generic]')
    await move('[data-act=settings]')
    await rawPress(0)
    await wait('.preferences')
    await rawPress(1)
    await page.evaluate(() => window.plug([]))
    await page.locator('.pad-badge').waitFor({ state: 'detached' })
    assert.equal(await page.locator('.pad-nav,.pad-legend,[data-pad-focus]').count(), 0)
    console.log('TV controls, touch hand-off, Sony, Xbox and disconnect passed')
  },
  [852, 393],
  mobile,
)
