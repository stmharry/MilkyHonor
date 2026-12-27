import { hostRoom } from './match-hub.mjs'
// Drive real rival visibility, button presses and confirmed lock targets over
// the room protocol. Only this loopback server can grant a scout reveal.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { openingGate } from '../src/sim/rules.ts'

await playTest(
  'target-locks',
  async ({ page, tap, ready, shot }) => {
    const seat = watchSeat(page)
    await hostRoom(page, 'classic', '偵查兵')
    await page.locator('.ml-code b').waitFor()
    // Freeze the squads on the first server tick. If the client takes longer
    // than the gate to load, a real skirmish could keep a rival visible after
    // we revoke the scout, preventing the intended total-fog check.
    tick.next = (g) => {
      for (const u of g.world.roster) if (u.bot) g.setBot(u.id, false)
    }
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 50000 })
    await ready()
    const { g } = games[0]
    assert(g.world.roster.every((u) => !u.bot))
    await until(() => seat.frame?.time > openingGate('classic'), 'gate opens', 45)
    const me = g.world.roster.find((u) => u.id === seat.id)
    const rivals = g.world.roster.filter((u) => u.team !== me.team)
    const row = '.mh-locks [data-lock]'
    const reveal = async (shown) => {
      tick.next = () => {
        for (const u of rivals) {
          if (shown.includes(u))
            u.buffs.reveal = {
              until: g.world.time + 60,
              value: 1,
              source: me.id,
            }
          else delete u.buffs.reveal
        }
      }
      await page.waitForFunction(
        (ids) => {
          const list = [...document.querySelectorAll('.mh-locks [data-lock]')]
          return list.length === ids.length && list.every((b, i) => Number(b.dataset.lock) === ids[i])
        },
        shown.map((u) => u.id),
      )
    }
    await reveal(rivals)
    const originals = await page.locator(row).elementHandles()
    assert.equal(originals.length, 5)
    for (const [i, handle] of originals.entries()) {
      const url = await handle.evaluate(async (b) => {
        const img = b.querySelector('img')
        await img.decode()
        const r = b.getBoundingClientRect()
        return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          ? new URL(img.src).pathname
          : ''
      })
      assert.equal(url, '/portraits/' + rivals[i].hero + '.webp')
    }
    const selected = rivals[3]
    await tap(row, 3)
    await until(() => me.state.lock === selected.id, 'server accepted the fourth portrait')
    await page.locator(row + '[aria-pressed=true]').waitFor()
    await shot('five')
    await reveal([selected])
    assert.equal(await originals[3].evaluate((b) => b.isConnected && b.ariaPressed === 'true'), true)
    await reveal([])
    await until(() => !me.state.lock, 'lost vision clears the lock')
    await reveal(rivals)
    for (const b of originals)
      assert.equal(await b.evaluate((b) => b.isConnected && b.ariaPressed === 'false'), true)
    await tap(row, 0)
    await until(() => me.state.lock === rivals[0].id, 'restored portrait locked')
    await tap(row, 0)
    await until(() => !me.state.lock, 'second press unlocks')
    console.log('Five loaded portraits preserved across partial and total fog, locked and released')
  },
  mobile ? [852, 393] : [1280, 800],
  mobile,
  makeHost,
  { mouse: !mobile },
)
