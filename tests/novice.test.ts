import assert from 'node:assert/strict'
import test from 'node:test'
import { Profile } from '../src/meta/profile.ts'
import { Bots } from '../src/sim/bots.ts'
import { Game, STEP } from '../src/sim/game.ts'
import { dist, pos, toward } from '../src/sim/math.ts'
import { openingGate } from '../src/sim/rules.ts'
import { DIFFICULTIES, type Difficulty, type HeroId, type Options } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { difficulty } from '../src/ui/words.ts'

test('Novice comes first and preferences retain all four choices across reloads', async () => {
  assert.deepEqual(Object.keys(difficulty), ['novice', 'easy', 'normal', 'hard'])
  assert.deepEqual(difficulty.novice, ['入門', 'Novice', '入门'])
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw = ''
  const storage = {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value
    },
  }
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
    for (const tier of [...DIFFICULTIES, 'invalid']) {
      raw = JSON.stringify({ difficulty: tier })
      const { prefs, savePrefs }: typeof import('../src/prefs.ts') = await import(`../src/prefs.ts?${tier}`)
      assert.equal(prefs.difficulty, tier === 'invalid' ? 'normal' : tier)
      savePrefs()
      assert.equal(JSON.parse(raw).difficulty, prefs.difficulty)
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

function duelAtSpawn(tier: Difficulty, hero: HeroId = 'mouse') {
  const game = new Game({
    mode: 'duel',
    difficulty: tier,
    players: [
      { team: 0, name: 'bot', lane: 'mid', hero, spell: 'flash', bot: true },
      { team: 1, name: 'player', lane: 'mid', hero: 'frog', spell: 'heal' },
    ],
  })
  const [bot, foe] = game.world.roster
  const bots = new Bots()
  function think(time: number) {
    game.world.time = time
    game.world.tick = Math.round(time / STEP)
    return bots.think(game.world, game.arena, bot, tier)
  }
  return { game, bot, foe, think }
}

function duel(tier: Difficulty, hero?: HeroId) {
  const { game, bot, foe, think } = duelAtSpawn(tier, hero)
  const start = openingGate(game.world.mode)
  game.world.time = start
  game.world.tick = start / STEP
  Object.assign(bot, { x: 30, z: 15, gold: 0 })
  Object.assign(foe, { x: 34, z: 15 })
  return { game, bot, foe, think: (elapsed: number) => think(start + elapsed) }
}

test('Novice gives time to react, spaces casts and lands fewer basic attacks than Easy', () => {
  function exchange(tier: Difficulty) {
    const { game, bot, foe } = duel(tier)
    const casts: number[] = [],
      attacks: number[] = []
    for (let i = 0; i < 120; i++) {
      game.step()
      const now = game.world.time
      if (bot.lastCastAt === now) casts.push(now)
      if (bot.lastAttackAt === now) attacks.push(now)
    }
    return { casts, attacks, hp: foe.hp }
  }
  const novice = exchange('novice'),
    easy = exchange('easy')
  assert.ok(novice.casts.length >= 2 && novice.casts.length < easy.casts.length)
  assert.ok(novice.casts[0] >= easy.casts[0] + 0.4)
  assert.ok(novice.casts[1] - novice.casts[0] >= 2.4 - 1e-6)
  assert.ok(novice.attacks.length > 1 && novice.attacks.length < easy.attacks.length)
  assert.ok(novice.hp > easy.hp)
})

test('a cooldown reset cannot reuse the last novice attack order', () => {
  const { game, bot } = duel('novice')
  bot.cd.fill(20)
  for (let i = 0; i < 20 && bot.lastAttackAt < 0; i++) game.step()
  const first = bot.lastAttackAt
  assert.ok(first > 0)
  for (let i = 0; i < 4; i++) game.step()
  bot.attackCd = 0
  game.step()
  assert.equal(bot.lastAttackAt, first)
})

test('Novice shops every twelve seconds and skips clutch spells, restore and active items', () => {
  for (const tier of ['novice', 'easy'] as const) {
    const { bot, think } = duelAtSpawn(tier)
    bot.gold = 400
    assert.equal(think(0).action?.type, 'buy')
    assert.equal(think(1).action?.type === 'buy', tier === 'easy')
    assert.equal(think(12).action?.type, 'buy')

    const fight = duel(tier)
    fight.bot.cd.fill(30)
    fight.bot.spell = 'execute'
    fight.foe.x = 33
    fight.foe.hp = 50
    fight.bot.hp *= 0.35
    fight.bot.items.push('horn')
    fight.think(0)
    for (const [i, expected] of ['spell', 'heal', 'active'].entries()) {
      const action = fight.think((i + 1) * 2).action
      assert.equal(action?.type, tier === 'easy' ? expected : 'attack')
      if (expected === 'spell') fight.bot.spellCd = 20
      if (expected === 'heal') fight.bot.healCd = 20
    }
  }
})

test('Novice stays with the wave when a wounded player backs away', () => {
  for (const tier of ['novice', 'easy'] as const) {
    const { bot, foe, game, think } = duel(tier)
    bot.cd.fill(30)
    foe.hp = 50
    const minion = unit(game.uid(), 'melee', 1, { x: 32, z: 15 })
    game.add(minion)
    think(0)
    assert.equal(think(1).action?.target, foe.id)
    foe.x = 37
    assert.equal(think(3).action?.target, tier === 'novice' ? minion.id : foe.id)
  }
})

test('novice skillshots scatter deterministically without leading or shifting allied heals', () => {
  const { foe, think } = duel('novice', 'fish')
  foe.moving = true
  think(0)
  const aim = think(1).action?.aim
  assert.ok(aim && dist(aim, foe) > 0.1 && dist(aim, foe) < 1)
  foe.moving = false
  assert.deepEqual(think(5).action?.aim, aim)
  const support = duel('novice', 'bottle')
  const ally = unit(support.game.uid(), 'hero', 0, { x: 32, z: 16 })
  ally.hp *= 0.5
  support.game.add(ally)
  support.think(0)
  assert.deepEqual(support.think(1).action?.aim, pos(ally))
})

for (const mode of ['duel', 'classic'] as const) {
  test(`novice ${mode} bots advance from spawn and siege with a friendly wave`, () => {
    const profile = new Profile()
    const opts: Options = {
      mode,
      difficulty: 'novice',
      players: [
        {
          team: 0,
          name: 'bot',
          lane: 'mid',
          hero: 'mouse',
          spell: 'flash',
          bot: true,
          ...profile.loadout('mouse', mode),
        },
      ],
    }
    const game = new Game(opts)
    const { roster, units } = game.world
    assert.equal(roster.length, mode === 'duel' ? 2 : 10)
    for (let i = 0; i < openingGate(mode) / STEP + 60; i++) game.step()
    assert.ok(roster.every((u) => dist(u, u.spawn) > 4))
    const tower = units.find((u) => u.team === 1 && u.kind === 'tower' && u.lane === 'mid' && u.tier === 1)!
    const bot = roster[0]
    for (const enemy of roster) if (enemy.team === 1) Object.assign(enemy, enemy.spawn)
    Object.assign(bot, toward(tower, bot, 6))
    game.add(unit(game.uid(), 'melee', 0, toward(tower, bot, 3)))
    for (let i = 0; i < 5; i++) game.step()
    assert.equal(bot.target, tower.id)
    assert.ok(bot.lastAttackAt > openingGate(mode) + 3)
  })
}
