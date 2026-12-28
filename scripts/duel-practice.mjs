import assert from 'node:assert/strict'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { chooseField, fieldValue, options } from './fields.mjs'
import { openHub } from './match-hub.mjs'
import { joyCon } from './pad-fixture.mjs'
import { playTest } from './play-test.mjs'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Duel practice requires a loopback build')

await playTest(
  'duel-practice',
  async ({ page, tap, ready, shot }) => {
    await openHub(page, 'duel')
    const player = page.locator('.hub-options button.game-picker[name=duel-hero]')
    const opponent = page.locator('.hub-options button.game-picker[name=opponent]')
    const values = async (field) => (await options(field)).map(({ value }) => value).sort()
    const savedHero = () => page.evaluate(() => JSON.parse(localStorage.getItem('milky-honor.preferences.1')).hero)
    assert.deepEqual(await values(player), [...HERO_IDS].sort())
    assert.deepEqual(await values(opponent), ['random', ...HERO_IDS].sort())
    assert.equal(await fieldValue(opponent), 'random')

    await player.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    assert.equal(await fieldValue(player), 'mai')
    assert.equal(await savedHero(), 'mai')
    await opponent.tap()
    await page.locator('.hero-grid [role=option][value=random]').waitFor()
    await shot('roster')
    await page.keyboard.press('Escape')
    assert.equal(await fieldValue(opponent), 'random')
    await chooseField(opponent, 'mai')
    assert.equal(await fieldValue(player), 'mai', 'Duel allows mirror matches')
    const pad = await joyCon(page)
    await pad.click('[name=opponent]')
    await pad.wait('.field-popup[open] [data-pad-focus]')
    await pad.click('.field-popup[open] [role=option][value=veil]')
    assert.equal(await fieldValue(opponent), 'veil')

    await tap('.hub-options [data-meta=prep]')
    const loadout = page.locator('.mh-prep [name=hero]')
    await loadout.waitFor()
    assert.equal(await fieldValue(loadout), 'mai')
    await tap('.mh-prep .close')
    await player.waitFor()
    assert.equal(await fieldValue(player), 'mai')
    assert.equal(await savedHero(), 'mai')
    assert.equal(await fieldValue(opponent), 'veil')
    await shot('options')

    await tap('.battlefields [data-act=play]')
    await page.locator('.mh-root').waitFor({ timeout: 60000 })
    await ready()
    await tap('.mh-score b:first-of-type')
    const board = page.locator('.mh-board')
    await board.waitFor()
    assert.equal(await board.locator('.mh-player').count(), 2)
    const heroLabel = (row) => board.locator(row + ' .mh-identity + small').innerText()
    assert.equal(await heroLabel('.mh-player.mh-self'), heroes.mai.name[0])
    assert.equal(await heroLabel('.mh-player:not(.mh-self)'), heroes.veil.name[0] + ' · AI')
    await shot('teams')
  },
  [852, 393],
)
