import assert from 'node:assert/strict'
import test from 'node:test'
import { validBuild } from '../src/meta/profile.ts'
import { Bots } from '../src/sim/bots.ts'
import { botBuild, botPurchase } from '../src/sim/bots/equipment.ts'
import { Game } from '../src/sim/game.ts'
import { buy, items, quickBuy, recommended } from '../src/sim/items.ts'
import {
  HERO_IDS,
  LANES,
  MODES,
  type HeroId,
  type Lane,
  type PickConfig,
  type Team,
} from '../src/sim/types.ts'

const seat = (hero: HeroId, lane: Lane = 'mid', team: Team = 0): PickConfig => ({
  hero,
  lane,
  team,
  name: hero,
  spell: 'flash',
  bot: true,
})
const gear = (build: string[]) => [...build].sort().join(',')

test('a fixed mirror draft buys different gear across seeds and opposing seats, reproducibly', () => {
  const side = [
    seat('frog', 'clash'),
    seat('little'),
    seat('mouse', 'farm'),
    seat('fish', 'jungle'),
    seat('egg', 'roam'),
  ]
  const players = [...side, ...side.map((p) => ({ ...p, team: 1 as const }))]
  const play = (seed: number) =>
    new Game({ mode: 'classic', players, seed }).world.roster.map((u) => {
      u.gold = 20000
      for (const id of u.build) {
        const action = botPurchase(u, true)
        assert.deepEqual(action, { type: 'buy', item: id })
        assert.ok(buy(u, id, true))
      }
      assert.deepEqual(u.items, u.build)
      return gear(u.items)
    })
  const games = Array.from({ length: 24 }, (_, seed) => play(seed))
  assert.deepEqual(games[7], play(7))
  for (const [i, p] of side.entries()) {
    assert.ok(new Set(games.map((game) => game[i])).size >= 2, p.hero)
    assert.ok(
      games.some((game) => game[i] !== game[i + side.length]),
      p.hero,
    )
  }
})

const frame = new Game({ mode: 'duel', players: [seat('frog'), seat('cat', 'mid', 1)] }).world
const styles = Array.from({ length: 24 }, (_, seed) => new Bots(seed).style(frame, frame.roster[0]))

test('normal and forced seats retain boots, legal actives and only their own economy opener', () => {
  for (const mode of MODES)
    for (const hero of HERO_IDS)
      for (const lane of LANES) {
        if (mode !== 'classic' && lane !== 'mid') continue
        const p = seat(hero, lane)
        // Bridge seats are spawn slots. Native support heroes keep their opener.
        const support =
          lane === 'roam' || (mode === 'aram' && items[recommended(hero, mode)[0]].group === 'support')
        const expected = lane === 'jungle' ? ['jungle'] : support ? ['support'] : []
        const variants = new Set<string>()
        for (const style of styles) {
          const build = botBuild(p, mode, [p, seat('rooster', 'farm', 1)], style)
          const info = [mode, hero, lane, ...build].join(' ')
          assert.ok(validBuild(build), info)
          assert.equal(new Set(build).size, 6, info)
          const groups = build.map((id) => items[id].group)
          assert.equal(groups.filter((group) => group === 'boots').length, 1, info)
          const economy = groups.filter((group) => group === 'jungle' || group === 'support')
          assert.deepEqual(economy, expected, info)
          if (expected.length) assert.equal(groups[0], expected[0], info)
          if (hero === 'fish' && lane === 'jungle') assert.equal(build[0], 'runeblade')
          variants.add(gear(build))
          const counter = botBuild(p, mode, [p, seat('bottle', 'roam', 1), seat('tea', 'mid', 1)], style)
          assert.ok(validBuild(counter) && new Set(counter).size === 6, counter.join(' '))
        }
        assert.ok(variants.size > 1, [mode, hero, lane].join(' '))
      }
})

test('style keeps early counters, ignores private opposing gear and preserves explicit plans', () => {
  const rival = (hero: HeroId) => seat(hero, 'mid', 1)
  for (const style of styles) {
    const p = seat('little')
    const roster = [p, rival('bottle')]
    const plan = botBuild(p, 'classic', roster, style)
    assert.ok(plan.slice(0, 3).includes('venom'))
    assert.deepEqual(
      botBuild(p, 'classic', [p, { ...roster[1], runes: ['health'], build: ['shell'] }], style),
      plan,
    )
    assert.deepEqual(botBuild({ ...p, build: ['stasis'] }, 'classic', roster, style), ['stasis'])
    assert.ok(botBuild(seat('mouse', 'farm'), 'classic', roster, style).slice(0, 3).includes('punish'))
    assert.ok(botBuild(seat('frog'), 'duel', roster, style).slice(0, 3).includes('punish'))
    assert.equal(botBuild(seat('trickster', 'roam'), 'classic', [rival('tea')], style)[0], 'mirror_eye')
    const poke = [rival('fish'), rival('rooster'), rival('mouse')]
    assert.equal(botBuild(seat('bottle', 'roam'), 'classic', poke, style)[0], 'spring')
    assert.equal(botBuild(seat('bottle'), 'aram', poke, style)[0], 'spring')
    assert.equal(botBuild(seat('frog'), 'aram', [rival('frog'), rival('egg')], style)[1], 'leechplate')
  }
})

test('only spare bridge gold can fund one early hat while waiting on the last combine', () => {
  const u = new Game({ mode: 'aram', players: [{ ...seat('frog'), build: recommended('frog', 'aram') }] })
    .world.roster[0]
  u.items = [...u.build.slice(0, 5), 'cosy']
  u.gold = 500
  assert.deepEqual(quickBuy(u), [])
  const choices = styles.map((style) => botPurchase(u, false, style)?.item)
  assert.deepEqual(new Set(choices), new Set([undefined, 'cappa']))
  const spender = styles[choices.indexOf('cappa')]
  u.gold = 2000
  assert.deepEqual(botPurchase(u, false, spender), { type: 'buy', item: 'longnight' })
  u.gold = 500
  u.hats = 1
  assert.equal(botPurchase(u, false, spender), undefined)
  u.items = [...u.build]
  assert.deepEqual(botPurchase(u, false, spender), { type: 'buy', item: 'cappa' })
})
