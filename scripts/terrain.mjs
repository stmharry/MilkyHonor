// Real joystick events, authoritative frames and the LAN delta decoder.
// Only the loopback fixture can place a hero at the mouth of the passage.
import assert from 'node:assert/strict'
import { playTest } from './play-test.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { clear } from '../src/sim/maps.ts'
import { dist, pos } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'

await playTest(
  'terrain',
  async ({ page, shot, tap, ready }) => {
    const seat = watchSeat(page)
    await tap('[data-act=rooms]')
    await page.locator('.ml-player input').fill('滑行測試')
    await tap('.ml-arena[data-mode=classic]')
    await tap('.ml-actions .ml-gold')
    await page.locator('.ml-code b').waitFor()
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 50000 })
    await ready()
    const g = games[0].g
    await until(() => seat.frame?.time > openingGate('classic'), 'gate opens', 45)
    const me = g.world.roster.find((p) => p.id === seat.id)
    const shown = () => seat.frame.roster.find((p) => p.id === seat.id)
    assert.equal(me.team, 0)
    tick.next = () => {
      for (const u of g.world.roster) if (u.bot) g.setBot(u.id, false)
      Object.assign(me, { x: 21, z: 41.28 })
    }
    await until(() => Math.abs(shown().x - 21) < 0.01, 'authoritative entrance')
    await shot('entrance')
    const samples = []
    let recording = false
    let crossed = false
    const step = g.step.bind(g)
    g.step = () => {
      // Slow screenshot readback can outlast the entire walk. Stop the
      // test driver only after the server has registered the full path.
      if (crossed) g.input(me.id, { move: { x: 0, z: 0 } })
      const start = pos(me)
      step()
      if (me.x > 21.01) recording = true
      if (recording && !crossed && samples.length < 180) {
        samples.push({ ...pos(me), stride: dist(start, me) })
        crossed = me.x >= 39
      }
    }
    // The isometric camera foreshortens north/south by sin(50°).
    const stick = await page.locator('.mc-stick').boundingBox()
    const x = Math.round(stick.x + stick.width / 2),
      y = Math.round(stick.y + stick.height / 2)
    await page.mouse.move(x, y)
    await page.mouse.down()
    try {
      await page.mouse.move(x + 98, y + 21)
      await until(() => shown().x >= 28, 'walk into the crescent gap', 25)
      await shot('crossing')
      await until(() => shown().x >= 39 || samples.length >= 110, 'exit in the river', 25)
    } finally {
      await page.mouse.up()
    }
    const last = samples.findIndex((p) => p.x >= 39)
    const path = last < 0 ? samples : samples.slice(0, last + 1)
    console.log(
      'Crossing',
      path.length,
      'ticks. Minimum step',
      Math.min(...path.map((p) => p.stride)),
      'exit',
      path.at(-1),
    )
    await shot('river')
    assert(last > 0 && last < 100, 'the held stick did not clear the gap')
    assert(
      path.every((p) => p.stride > 0.12 && clear(g.arena, p, p, me.r)),
      'unexpected stop or clipping',
    )
    assert(
      path.every((p) => Math.abs(p.z - 43.8 - (p.x - 30) * 0.28) < 0.18),
      'walk deflected by terrain',
    )
    assert(shown().x >= 39 && !seat.issues.length)
  },
  [852, 393],
  mobile,
  makeHost,
)
