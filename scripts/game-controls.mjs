import { openPractice } from './match-hub.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { chooseField, fieldOn, fieldValue, noNative, options } from './fields.mjs'

const webkit = process.env.MOBILE_WEBKIT === '1'
const mouse = process.env.MOUSE === '1'
const lang = process.env.FIELD_LANG || 'tw'
const start = mouse ? [1440, 900] : process.env.COMPACT === '1' ? [568, 320] : [852, 393]
await playTest(
  'game-controls',
  async ({ page, tap, shot }) => {
    const find = (s) => page.locator(s).first()
    const press = (k) => page.keyboard.press(k)
    const screen = async (name) => {
      await noNative(page)
      const issues = await page.evaluate(() => {
        const problems = []
        const panel = document.querySelector('.field-popup[open]')
        const root = panel || [...document.querySelectorAll('dialog[open]')].at(-1) || document
        const rect = (el) => el.getBoundingClientRect()
        for (const el of root.querySelectorAll(
          '[role=slider],[role=switch],[role=combobox],[role=option],input,textarea',
        )) {
          const { x, y, width, height } = rect(el)
          if (
            width &&
            height &&
            (width < 43.95 || height < 43.95 || x < -0.5 || x + width > innerWidth + 0.5)
          )
            problems.push([el.outerHTML.slice(0, 80), x, y, width, height])
        }
        if (panel) {
          const { x, y, right, bottom } = rect(panel.querySelector('.field-sheet'))
          if (x < 0 || y < 0 || right > innerWidth || bottom > innerHeight)
            problems.push({ x, y, right, bottom })
          const selected = panel.querySelectorAll('[aria-selected=true]')
          if (selected.length !== 1) problems.push('number of current options ' + selected.length)
        }
        return problems
      })
      await shot(name)
      assert.deepEqual(issues, [], name + JSON.stringify(issues))
    }
    const popup = '.field-popup[open]'
    await setHomeLanguage(page, lang)
    await screen('home')
    await tap('[data-act=battlefields]')
    await tap('[data-mode=classic]')
    await screen('battlefields')
    await tap('[name=lane]')
    await screen('lane')
    await press('Escape')
    assert.equal(await find(popup).count(), 0)
    await chooseField(find('[name=lane]'), 'jungle')
    assert.equal(await fieldValue(find('.hub-options [name=spell]')), 'smite')
    assert.equal(await page.locator('#menu [name=difficulty]').count(), 1)
    await chooseField(find('.hub-options [name=spell]'), 'heal')
    await tap('[data-act=home]')
    await tap('[data-act=settings]')
    await screen('audio')
    const soundtrack = find('[data-track-mode]')
    const songs = await options(soundtrack)
    assert.equal(songs.length, 15)
    await tap('[data-track-mode]')
    await screen('soundtrack')
    await press('End')
    assert.equal(await page.evaluate(() => document.activeElement.value), songs.at(-1).value)
    await screen('end')
    await press('Enter')
    assert.equal(await fieldValue(soundtrack), songs.at(-1).value)
    await chooseField(soundtrack, 'auto')
    const mute = find('[data-mute]')
    if (await fieldOn(mute)) await tap('[data-mute]')
    await mute.focus()
    await press('Space')
    assert.equal(await fieldOn(mute), true)
    const slider = find('[data-level=music]')
    await slider.scrollIntoViewIfNeeded()
    const box = await slider.locator('i').boundingBox()
    const pos = (f) => box.x + f * box.width
    const cy = box.y + box.height / 2
    if (!mouse) await page.touchscreen.tap(pos(0.67), cy)
    else await page.mouse.click(pos(0.67), cy)
    assert(Math.abs(Number(await fieldValue(slider)) - 67) <= 2)
    assert.equal(await fieldOn(mute), false)
    await page.mouse.move(pos(0.7), cy)
    await page.mouse.down()
    await page.mouse.move(pos(0.25), cy + 14, { steps: 6 })
    await page.mouse.up()
    assert(Math.abs(Number(await fieldValue(slider)) - 25) <= 1)
    await slider.focus()
    await press('Home')
    await press('ArrowRight')
    assert.equal(await fieldValue(slider), '5')
    await press('End')
    await press('ArrowLeft')
    assert.equal(await fieldValue(slider), '95')
    await screen('adjusted')
    await tap('[data-settings-tab=display]')
    await chooseField(find('[data-quality]'), 'battery')
    await tap('[data-locale]')
    await screen('language')
    if (mouse) await page.mouse.click(3, 3)
    else await page.touchscreen.tap(3, 3)
    await find(popup).waitFor({ state: 'detached' })
    await screen('display')
    await tap('[data-settings-tab=controls]')
    await find('.preferences [maxlength]').fill('奶蛙 雪 A')
    assert.equal(await find('.preferences [maxlength]').inputValue(), '奶蛙 雪 A')
    const gameAI = find('.preferences [name=difficulty]')
    await chooseField(gameAI,'novice')
    assert.match(await find('.preferences [data-difficulty-bonus]').innerText(), /\+20%/)
    assert.equal(await find('.preferences [maxlength]').inputValue(), '奶蛙 雪 A')
    await screen('controls')
    await tap('.preferences header [data-dismiss]')
    await tap('.tools [data-meta=prep]')
    await tap('.mh-prep [name=hero]')
    await press('End')
    await screen('heroes')
    await press('Enter')
    await tap('.mh-prep [name=group]')
    await screen('categories')
    await press('Escape')
    await tap('.mh-prep .close')
    await tap('.tools [data-meta=wardrobe]')
    await chooseField(find('.mh-wardrobe [name=hero]'), 'veil')
    await screen('wardrobe')
    await tap('.mh-wardrobe .close')
    assert.equal(await page.locator('input[type=file]').count(), 0)
    await openPractice(page)
    await tap('.bp [data-card=egg]')
    const rankedAI = find('.bp [name=difficulty]')
    assert.equal(await fieldValue(rankedAI),'novice')
    await rankedAI.focus()
    await press('ArrowRight')
    assert.equal(await fieldValue(rankedAI),'easy')
    await screen('ranked-difficulty')
    await tap('.bp [data-confirm=ban]')
    await tap('.bp [data-card=frog]:enabled')
    await tap('[data-confirm=pick]')
    assert.equal(await fieldValue(rankedAI),'easy')
    await tap('.bp [name=spell]')
    await screen('draft-spells')
    await press('Escape')
    await tap('.bp [data-quick-open]')
    await screen('draft-skins')
    await press('Escape')
    await page.locator('[data-quick-look]').waitFor({state:'detached'})
    await tap('.bp [data-exit]')
    await tap('[data-act=battlefields]')
    await tap('[data-mode=aram]')
    await setPlayMode(page, 'solo')
    await tap('[data-act=play]')
    const aramAI = find('.aram-draft [name=difficulty]')
    const hand = find('[data-aram-hero]')
    const before = await hand.getAttribute('data-aram-hero')
    assert.equal(await fieldValue(aramAI),'easy')
    await chooseField(aramAI,'hard')
    assert.equal(await hand.getAttribute('data-aram-hero'),before)
    assert.match(await find('.aram-top [data-difficulty-bonus]').innerText(),/\+15%/)
    await screen('aram-difficulty')
    await tap('.aram-draft [name=spell]')
    await screen('aram-spells')
    await press('Escape')
    await chooseField(find('.aram-draft [name=spell]'), 'heal')
    await tap('[data-aram-back]')
    await tap('[data-act=home]')
    await tap('[data-act=rooms]')
    await find('.ml-join input').fill('0123')
    assert.equal(await find('.ml-join input').inputValue(), '0123')
    await screen('lobby')
    await tap('.ml-back')
    await tap('[data-act=spectate]')
    await find('[data-cast-code]').fill('9876')
    await screen('desk')
  },
  start,
  webkit,
  undefined,
  { mouse },
)
