import assert from 'node:assert/strict'
import test from 'node:test'
import { Game, LocalSession } from '../src/sim/game.ts'
import { difficultyScaling } from '../src/sim/rules.ts'
import { DIFFICULTIES, type Difficulty, type Options, type Unit } from '../src/sim/types.ts'
import { award, refresh } from '../src/sim/units.ts'
import { difficulty, difficultyBonus, difficultyDetails } from '../src/ui/words.ts'

const expected = {
  novice: [1.2, 0.8, 1],
  easy: [1.1, 0.9, 1],
  normal: [1, 1, 1],
  hard: [1, 1.15, 1.1],
} as const
function close(n: number, want: number) {
  assert(Math.abs(n - want) < 1e-8, n + ' expected ' + want)
}
function stats(u: Unit, base: Unit, tier: Difficulty, initialBot: boolean) {
  const [human, ai, defense] = expected[tier]
  assert.equal(u.hero, base.hero)
  for (const key of Object.keys(base.stats) as (keyof Unit['stats'])[]) {
    const scale = ['hp', 'ad', 'ap'].includes(key)
      ? initialBot
        ? ai
        : human
      : initialBot && (key === 'armor' || key === 'mr')
        ? defense
        : 1
    close(u.stats[key], base.stats[key] * scale)
  }
}

test('four named tiers and localized percentages match the authoritative multipliers', () => {
  assert.deepEqual(DIFFICULTIES, Object.keys(expected))
  assert.deepEqual(
    Object.values(difficulty).map((w) => w[0]),
    ['入門', '簡單', '標準', '困難'],
  )
  for (const tier of DIFFICULTIES) {
    const [human, ai, aiDefense] = expected[tier]
    assert.deepEqual(difficultyScaling(tier), { human, ai, aiDefense })
    for (const lang of ['tw', 'en', 'cn'] as const) {
      const short = difficultyBonus(lang, tier)
      const expanded = difficultyDetails(lang, tier)
      for (const s of [short, expanded]) {
        switch (tier) {
          case 'novice':
            assert(s.includes('+20%') && s.includes('−20%'))
            break
          case 'easy':
            assert(s.includes('+10%') && s.includes('−10%'))
            break
          case 'normal':
            assert(s.includes('100%'))
            break
          case 'hard':
            assert(s.includes('+15%') && s.includes('+10%'))
            break
        }
      }
    }
  }
})

for (const mode of ['classic', 'duel'] as const)
  for (const tier of DIFFICULTIES) {
    test(
      mode + ' ' + tier + ' scales every original seat after growth, shopping, sales and bot takeovers',
      () => {
        const opts: Options = {
          mode,
          seed: 447,
          players: [
            {
              hero: 'soy',
              team: 1,
              spell: 'flash',
              lane: 'mid',
              name: '豆奶',
              runes: ['health', 'magic', 'force'],
            },
          ],
        }
        const session = new LocalSession({ ...opts, difficulty: tier })
        const g = session.game
        const base = new Game(opts)
        assert.equal(g.world.roster.length, mode === 'classic' ? 10 : 2)
        assert.equal(g.world.roster.filter((u) => u.bot).length, mode === 'classic' ? 9 : 1)
        for (const [i, u] of g.world.roster.entries()) {
          const reference = base.world.roster[i]
          const bot = u.bot
          const check = () => {
            stats(u, reference, tier, bot)
            close(u.hp / u.stats.hp, 0.375)
            close(u.mp / u.stats.mp, 0.25)
          }
          assert.equal(u.hp, u.stats.hp)
          u.hp = u.stats.hp * 0.375
          u.mp = u.stats.mp * 0.25
          check()
          g.setBot(u.id, !bot)
          for (const player of [u, reference]) award(player, 100000, 700)
          assert(u.level > 1)
          check()
          for (const item of ['axe', 'cap', 'tome', 'foam', 'double']) {
            for (const [game, v] of [
              [g, u],
              [base, reference],
            ] as const) {
              game.orders.input(v, { action: { type: 'buy', item } })
              assert(v.items.includes(item))
            }
            check()
          }
          assert(u.stats.ap > 0)
          const before = { ...u.stats }
          g.setBot(u.id, bot)
          refresh(u)
          assert.deepEqual(u.stats, before)
          check()
          for (const [game, v] of [
            [g, u],
            [base, reference],
          ] as const)
            game.orders.input(v, { action: { type: 'sell', index: 2 } })
          check()
          u.hp = 0
          refresh(u)
          assert.equal(u.hp, 0)
          refresh(u, true)
          assert.equal(u.hp, u.stats.hp)
          assert.equal(u.mp, u.stats.mp)
          stats(u, reference, tier, bot)
        }
        session.dispose()
      },
    )
  }
