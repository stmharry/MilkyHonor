// Real room inputs and production renderer. Only the loopback engine stages the fight.
import assert from 'node:assert/strict'
import { dist } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import { waveUnit } from '../src/sim/units.ts'
import { hostRoom } from './match-hub.mjs'
import { button, games, makeHost, mobile, tick, until, watchSeat } from './party-engine.mjs'
import { playTest } from './play-test.mjs'

const priority = process.env.PRIORITY || 'lowestPct'
assert(['lowestPct', 'lowestHp', 'nearest'].includes(priority), 'Unknown PRIORITY')

await playTest(
  'combat-priority',
  async ({ page, tap, ready, shot }) => {
    await page.evaluate((targetPriority) => {
      localStorage.setItem(
        'milky-honor.preferences.1',
        JSON.stringify({ targetPriority, hero: 'trickster', mode: 'classic', muted: true, name: 'Scout' }),
      )
    }, priority)
    await page.reload()
    await ready()
    const seat = watchSeat(page)
    await hostRoom(page, 'classic')
    // Keep waves out of the river even on a slow software renderer.
    let stage
    tick.next = function setup(g) {
      for (const u of g.world.roster) if (u.bot) g.setBot(u.id, false)
      for (const u of g.world.units) if (waveUnit(u)) u.expires = g.world.time
      stage?.()
      tick.next = setup
    }
    await tap(button)
    await page.locator('.mh-root').waitFor({ timeout: 50000 })
    await ready()
    await page.locator(`#match[data-target-priority="${priority}"]`).waitFor({ state: 'attached' })
    await until(() => seat.frame?.time > openingGate('classic'), 'gate opens', 45)

    const { g } = games[0]
    const me = g.get(seat.id)
    assert.equal(me.hero, 'trickster')
    const rivals = g.world.roster.filter((u) => u.team !== me.team).slice(0, 3)
    const [lowestPct, lowestHp, nearest] = rivals
    const preferred = { lowestPct, lowestHp, nearest }[priority]
    const locked = preferred === lowestPct ? lowestHp : lowestPct
    const portrait = (u) => `.mh-locks [data-lock="${u.id}"]`
    const pressed = '.mh-locks [data-lock][aria-pressed=true]'
    const self = () => seat.frame.roster.find((u) => u.id === me.id)
    const capture = (name) => shot(`${priority}-${mobile ? 'webkit' : 'desktop'}-${name}`)

    // Hold health steady across regeneration, hits and level-ups. Left has
    // 25%, right has 500 HP (50%), center has 90% and is closest.
    const place = (u, x, z, hp, max) => {
      Object.assign(u, { x, z, hp })
      u.stats.hp = max
    }
    stage = () => {
      Object.assign(me, { x: 56, z: 58 })
      place(lowestPct, 51, 56, 750, 3000)
      place(lowestHp, 61, 56, 500, 1000)
      place(nearest, 56, 54, 900, 1000)
    }
    await Promise.all(rivals.map((u) => page.locator(portrait(u)).waitFor()))
    assert.equal(await page.locator('.mh-locks [data-lock]').count(), 3)

    // Record each new basic order after resolution, so a continuing attack
    // cannot satisfy a second tap. Both of Trickster's casts use ground points.
    const attacks = []
    const casts = []
    const input = g.input.bind(g)
    g.input = (id, cmd) => {
      input(id, cmd)
      if (id !== me.id) return
      if (cmd.action?.type === 'attack') attacks.push(g.orders.order(me).aim)
      if (cmd.action?.type === 'skill') casts.push(cmd.action)
    }
    const attack = async (expected) => {
      const index = attacks.length
      await tap('.mc-attack')
      await until(() => attacks.length > index, 'attack reached the host')
      assert.equal(attacks[index], expected.id, 'resolved basic attack')
    }
    const cast = async (key, slot, expected) => {
      const index = casts.length
      const before = me.lastCastAt
      await tap('.mc-' + key)
      await until(() => casts.length > index && me.lastCastAt > before, 'accepted ' + key)
      assert.equal(me.lastSlot, slot)
      assert(dist(casts[index].aim, expected) < 0.05, `${key} should center on ${expected.hero}`)
    }
    const lock = async (u) => {
      await tap(portrait(u))
      await until(() => self().state.lock === u.id, 'confirmed portrait lock')
      await page.locator(portrait(u) + '[aria-pressed=true]').waitFor()
      assert.equal(await page.locator(pressed).count(), 1)
    }

    // Aim before any basic attack has supplied a target.
    await cast('q', 0, preferred)
    await attack(preferred)
    await until(() => self().lastAttackAt > 0, 'confirmed first strike')
    await capture('reticle')
    assert(!self().state.lock)
    assert.equal(await page.locator(pressed).count(), 0)

    // Tapping the last attack victim must create a lock. Switching portraits
    // must then override both the preference and that previous attack.
    await lock(preferred)
    await lock(locked)
    await capture('lock')
    await cast('r', 2, locked)
    await attack(locked)

    // Let the ground blast finish before inspecting the empty battlefield.
    await until(() => seat.frame.time > me.lastCastAt + 1.5, 'ultimate resolved')
    stage = () => {
      for (const u of rivals) Object.assign(u, u.spawn)
    }
    await until(
      () => !self().state.lock && rivals.every((u) => !seat.frame.units.some((v) => v.id === u.id)),
      'fog removed all targets and cleared the lock',
    )
    await page.locator('.mh-locks [data-lock]').first().waitFor({ state: 'detached' })
    await capture('fog')
    assert.deepEqual(seat.issues, [])
    console.log(priority, 'automatic:', preferred.hero, 'locked:', locked.hero, 'cleared in fog')
  },
  mobile ? [852, 393] : [1280, 800],
  mobile,
  makeHost,
  { mouse: !mobile },
)
