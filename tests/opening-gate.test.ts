import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game, STEP } from '../src/sim/game.ts'
import { add, dir, dist, pos } from '../src/sim/math.ts'
import { FOUNTAIN_RADIUS, openingGate } from '../src/sim/rules.ts'
import type { Mode, Team } from '../src/sim/types.ts'
import { waveUnit } from '../src/sim/units.ts'

const round = (mode: Mode, team: Team) => {
  const g = new Game({
    mode,
    seed: 27,
    players: [{ hero: 'frog', team, spell: 'flash', lane: 'mid', name: 'Lead' }],
  })
  const f = g.world,
    [me] = f.roster,
    base = g.arena.bases[team],
    end = g.arena.bases[1 - team]
  const open = openingGate(mode)
  const inside = () => {
    for (const u of f.units) {
      if (u.team === 2 || !(u.kind === 'hero' || u.kind === 'clone')) continue
      assert.ok(dist(g.arena.bases[u.team], u) <= FOUNTAIN_RADIUS + 1e-8, u.hero + ' crossed at ' + f.time)
    }
  }
  return { g, f, base, end, me, open, inside }
}

for (const mode of ['classic', 'duel', 'aram'] as const)
  for (const team of [0, 1] as const) {
    const id = mode + ' team ' + team
    for (const move of ['stick', 'go'] as const)
      test(id + ' keeps ' + move + ' and purchases, then releases players and bots on the same tick', () => {
        const { g, f, base, end, me, open, inside } = round(mode, team)
        assert.equal(open, { duel: 6, classic: 10, aram: 15 }[mode])
        const bots = f.roster.filter((u) => u.bot)
        assert.equal(bots.length, mode === 'duel' ? 1 : 9)
        g.input(me.id, { action: { type: 'buy', item: 'knife' } })
        assert.deepEqual(me.items, ['knife'])
        g.input(me.id, move === 'stick' ? { move: dir(base, end) } : { go: end })
        for (let i = 1; i < open / STEP; i++) {
          g.step()
          inside()
          for (const u of bots) {
            assert.equal(u.moving, false)
            assert.equal(u.spellCd + u.cd[0] + u.cd[1] + u.cd[2], 0)
          }
          assert.ok(!f.units.some(waveUnit))
        }
        assert.ok(bots.some((u) => u.items.length))
        assert.ok(dist(base, me) > FOUNTAIN_RADIUS - 0.01)
        const before = bots.map(pos)
        g.step()
        assert.equal(f.time, open)
        assert.ok(dist(base, me) > FOUNTAIN_RADIUS)
        for (const [index, u] of bots.entries()) {
          assert.ok(u.moving && dist(u, before[index]) > 0.001, u.hero + ' left late')
        }
        for (let i = 1; i < 1 / STEP; i++) {
          g.step()
          assert.ok(!f.units.some(waveUnit))
        }
        g.step()
        assert.equal(f.time, open + 1)
        assert.equal(f.units.filter(waveUnit).length, { duel: 6, classic: 18, aram: 8 }[mode])
        assert.equal(f.events.find((e) => e.type === 'wave')?.amount, 1)
      })

    test(
      id +
        ' clips Flash and both displacement casts, including the Skyfall telegraph and through-wall frames',
      () => {
        for (const slot of [undefined, 1, 2] as const) {
          const { g, f, me, base, end, open, inside } = round(mode, team)
          const far = add(base, dir(base, end), 18)
          // Isolate the landing from a teammate bumping it after the gate drops.
          for (const u of f.roster) u.bot = false
          // Begin just inside the gate. Exercise a dash that finishes after it opens.
          g.combat.move(me, add(base, dir(base, end), 3.9), true)
          while (f.tick < open / STEP - 3) g.step()
          g.input(me.id, {
            action: slot === undefined ? { type: 'spell', aim: far } : { type: 'skill', slot, aim: far },
          })
          const cue = f.events.find((e) => e.source === me.id && (e.type === 'cast' || e.type === 'spell'))
          assert.ok(cue?.to)
          assert.ok(Math.abs(dist(base, cue.to) - FOUNTAIN_RADIUS) < 1e-8)
          if (slot === 2)
            assert.ok(
              dist(
                base,
                f.zones.find((z) => z.tag === 'frog-skyfall')!,
              ) <=
                FOUNTAIN_RADIUS + 1e-8,
            )
          while (f.time < open) {
            inside()
            g.step()
          }
          for (let i = 0; i < 10; i++) g.step()
          assert.ok(Math.abs(dist(base, me) - FOUNTAIN_RADIUS) < 1e-6)
          g.combat.move(me, far, true)
          assert.ok(dist(base, me) > FOUNTAIN_RADIUS)
        }
      },
    )

    test(id + ' applies identical boundary checks to forced movement, clones and through-wall dashes', () => {
      const { g, me, f, base, end, open, inside } = round(mode, team)
      const other = f.roster.find((u) => u.team !== team)!
      const partner = g.combat.context(me).clone(end, 6)
      assert.ok(dist(base, partner) <= FOUNTAIN_RADIUS + 1e-8)
      for (const u of [other, me]) {
        const to = g.arena.bases[1 - u.team]
        g.combat.move(u, to, true)
        inside()
        g.combat.context(u).dash(u, to, 0.5, true)
      }
      while (f.time < open - STEP) {
        g.step()
        inside()
      }
      g.step()
      assert.equal(f.time, open)
      for (const u of [other, me]) {
        g.combat.move(u, g.arena.bases[1 - u.team], true)
        assert.ok(dist(g.arena.bases[u.team as Team], u) > FOUNTAIN_RADIUS)
      }
    })
  }
