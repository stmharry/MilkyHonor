// Exercise the player's own loadout from the battlefield picker through an
// authoritative Classic room and all four in-match shop routes.
import assert from 'node:assert/strict'
import { chooseField } from './fields.mjs'
import { hostRoom } from './match-hub.mjs'
import { button, games, makeHost, mobile, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'
import { LANES } from '../src/sim/types.ts'
import { lanePresets } from '../src/sim/items/lane.ts'

await playTest(
  'lane-builds',
  async ({ page, tap, shot, ready }) => {
    page.setDefaultTimeout(45000)
    const seat = watchSeat(page)
    const plans = (lane, index) => lanePresets('frog', 'classic', lane)[index].build
    const mine = () => seat.room?.members.find((m) => m.key === seat.key)
    async function echo(lane, index, expected = plans(lane, index)) {
      await until(
        () => mine()?.lane === lane && mine()?.build?.join() === expected.join(),
        lane + ' plan ' + index,
      )
      assert.equal(mine().hero, 'frog')
      assert.deepEqual(mine().build, expected)
    }
    const slots = () =>
      page.locator('.mh-prep [data-slot-id]').evaluateAll((els) => els.map((el) => el.dataset.slotId))
    const sit = (lane) => tap('.ml-blue .ml-seat', LANES.indexOf(lane))

    await hostRoom(page, 'classic', '分路員', undefined, async () => {
      await chooseField(page.locator('.hub-options [name=lane]'), 'jungle')
    })
    await echo('jungle', 0)
    await tap('.ml-prep')
    await page.locator('.mh-prep').waitFor()
    for (const index of [0, 1, 2, 3]) {
      await tap('.mh-prep [data-preset="' + index + '"]')
      assert.deepEqual(await slots(), plans('jungle', index))
    }
    await shot('jungle-vamp')
    await tap('.mh-prep .close')
    await echo('jungle', 3)

    await sit('roam')
    await echo('roam', 3)
    await tap('.ml-prep')
    await page.locator('.mh-prep').waitFor()
    const custom = plans('roam', 3)
    assert.deepEqual(await slots(), custom)
    await tap('.mh-prep .slot', 3)
    await tap('.mh-prep [data-shift="1"]')
    ;[custom[3], custom[4]] = [custom[4], custom[3]]
    assert.deepEqual(await slots(), custom)
    await shot('roam-custom')
    await tap('.mh-prep .close')
    await echo('roam', -1, custom)
    await sit('mid')
    await echo('mid', -1, custom)
    await tap('.ml-prep')
    await page.locator('.mh-prep [data-preset="-1"][aria-pressed=true]').waitFor()
    assert.deepEqual(await slots(), custom)
    await tap('.mh-prep [data-preset="2"]')
    assert.deepEqual(await slots(), plans('mid', 2))
    await tap('.mh-prep .close')
    await echo('mid', 2)
    await sit('jungle')
    await echo('jungle', 2)
    await shot('assigned')
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 60000 })
    await ready()
    const me = games[0].g.world.roster.find((u) => !u.bot)
    assert.deepEqual(me.build, plans('jungle', 2))
    await tap('.mh-wallet')
    const shelf = () =>
      page.locator('.mh-shelf [data-item]').evaluateAll((els) => els.map((el) => el.dataset.item))
    await page.locator('.mh-market [data-preset="2"][aria-pressed=true]').waitFor()
    assert.deepEqual(await shelf(), me.build)
    for (const index of [0, 1, 3, 2]) {
      await tap('.mh-market [data-preset="' + index + '"]')
      assert.deepEqual(await shelf(), plans('jungle', index))
    }
    await shot('shop-jungle-counter')
    assert.deepEqual(seat.issues, [])
    console.log(
      'Saved routes tracked Jungle, Roam, Mid, personal edits, authoritative kickoff and all four shop choices.',
    )
  },
  [852, 393],
  mobile,
  makeHost,
)
