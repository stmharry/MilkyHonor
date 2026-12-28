import assert from 'node:assert/strict'
import test from 'node:test'
import { PartyDraft } from '../server/draft.ts'
import { rankPicks } from '../src/meta/draft.ts'
import { defaults, Profile, validBuild } from '../src/meta/profile.ts'
import { Bots } from '../src/sim/bots.ts'
import { botBuild } from '../src/sim/bots/equipment.ts'
import { Game } from '../src/sim/game.ts'
import { buildPresets, buy, items, quickBuy, quote } from '../src/sim/items.ts'
import { lanePresets } from '../src/sim/items/lane.ts'
import { copyLook } from '../src/sim/looks.ts'
import { HERO_IDS, LANES, MODES, type PickConfig } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'

test('a saved plan follows Classic seats, while personal gear and runes stay unchanged', () => {
  let saved: string | null = null
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value
    },
  }
  const profile = new Profile(storage)
  for (const hero of HERO_IDS) {
    const custom = ['page', 'knife', 'bun', 'straw', 'whisk', 'pearl']
    assert.equal(profile.prepare(hero, custom, ['health', 'guard', 'speed']), true)
    for (const index of [0, 1, 2, 3, -1]) {
      assert.equal(profile.choosePreset(hero, index), true)
      const fresh = new Profile(storage)
      assert.equal(fresh.presetIndex(hero), index)
      for (const mode of MODES)
        for (const lane of LANES) {
          const target = index === -1 ? custom : lanePresets(hero, mode, lane)[index].build
          const { build, runes } = fresh.loadout(hero, mode, lane)
          assert.deepEqual(build, target, [hero, mode, lane, index].join(' '))
          assert.deepEqual(runes, ['health', 'guard', 'speed'])
          build.shift()
          assert.deepEqual(fresh.loadout(hero, mode, lane).build, target)
        }
    }
  }
})

test('Classic hosts without a supplied player plan use the actual seat', () => {
  for (const [hero, lane] of [
    ['rabbit', 'jungle'],
    ['dog', 'farm'],
    ['frog', 'roam'],
  ] as const) {
    const g = new Game({
      mode: 'classic',
      difficulty: 'normal',
      players: [{ name: 'A', team: 0, hero, spell: 'flash', lane }],
    })
    assert.deepEqual(g.world.roster[0].build, lanePresets(hero, 'classic', lane)[0].build)
  }
})

const counter = (id: string) => id === 'venom' || id === 'punish'
const sustain = (id: string) => items[id].bonus.lifesteal || items[id].bonus.spellVamp
const conditional = new Set(['siphon', 'fang', 'drinker', 'nectar', 'cauldron', 'leechplate', 'vampblade'])

test('only Classic with an assigned lane adjusts presets, always on fresh copies', () => {
  for (const hero of HERO_IDS)
    for (const mode of MODES) {
      const stock = buildPresets(hero, mode)
      assert.deepEqual(lanePresets(hero, mode), stock)
      for (const lane of LANES) {
        const plans = lanePresets(hero, mode, lane)
        if (mode !== 'classic') assert.deepEqual(plans, stock)
        const fresh = structuredClone(plans)
        for (const plan of plans) {
          plan.build.pop()
          plan.name[1] = ''
        }
        assert.deepEqual(lanePresets(hero, mode, lane), fresh)
      }
      assert.deepEqual(buildPresets(hero, mode), stock)
    }
})

test('every Classic seat keeps four distinct, purchasable routes and all matching native plans', () => {
  for (const hero of HERO_IDS)
    for (const lane of LANES) {
      const native = buildPresets(hero, 'classic')
      const plans = lanePresets(hero, 'classic', lane)
      const role = lane === 'jungle' ? 'jungle' : lane === 'roam' ? 'support' : undefined
      assert.equal(plans.length, 4)
      assert.equal(new Set(plans.map(({ build }) => [...build].sort().join(','))).size, 4, hero + ' ' + lane)
      for (const [index, plan] of plans.entries()) {
        const { build } = plan
        const label = [hero, lane, index, ...build].join(' ')
        const original = native[index].build
        const group = items[original[0]].group
        const prior = group === 'jungle' || group === 'support' ? group : undefined
        assert.deepEqual(plan.name, native[index].name, label)
        if (prior === role) assert.deepEqual(build, original, label)
        if (role) {
          assert.equal(build[5], original[5], label)
          for (const id of original) {
            const { active, bonus } = items[id]
            if ((active && id !== original[0]) || bonus.percentPen || bonus.percentMagicPen)
              assert.ok(build.includes(id), label)
          }
        }
        assert.ok(validBuild(build), label)
        assert.equal(new Set(build).size, 6, label)
        const gear = build.map((id) => items[id])
        assert.ok(
          gear.every((item) => item.group !== 'parts' && item.parts.length),
          label,
        )
        assert.equal(gear.filter((item) => item.group === 'boots').length, 1, label)
        assert.ok(gear.filter((item) => item.active).length <= 1, label)
        const economy = gear.filter((item) => item.group === 'jungle' || item.group === 'support')
        assert.deepEqual(
          economy.map((item) => item.group),
          role ? [role] : [],
          label,
        )
        if (role) assert.equal(gear[0].group, role, label)
        if (index === 2) assert.ok(build.slice(0, 3).some(counter), label)
        if (index === 3) {
          assert.ok(build.slice(0, 3).some(sustain), label)
          assert.ok(build.slice(3).some(sustain), label)
          assert.ok(
            build.some((id) => conditional.has(id)),
            label,
          )
        }

        for (const discount of [false, true]) {
          const u = unit(1, 'hero', 0, { x: 0, z: 0 })
          u.hero = hero
          u.build = [...build]
          const cost = build.reduce((sum, id) => sum + quote(u, id, discount).cost, 0)
          u.gold = 400
          if (role) {
            const starter = role === 'jungle' ? 'scoop' : 'bottle'
            assert.equal(quickBuy(u, discount)[0], starter, label)
            assert.ok(buy(u, starter, discount), label)
          }
          u.gold += cost - 400
          for (const id of build) {
            assert.equal(quickBuy(u, discount)[0], id, label)
            assert.ok(buy(u, id, discount), label)
          }
          assert.deepEqual(u.items, build, label)
          assert.equal(u.gold, 0, label)
        }
      }
    }
})

test('jungle keeps native upgrades, tank defenses and Fish’s Runeblade combos', () => {
  for (const hero of ['bean', 'powder', 'egg'] as const)
    for (const { build } of lanePresets(hero, 'classic', 'jungle')) assert.equal(build[0], 'churn')
  for (const hero of ['rabbit', 'sigma'] as const)
    for (const { build } of lanePresets(hero, 'classic', 'jungle')) assert.equal(build[0], 'juicer')
  const fish = lanePresets('fish', 'classic', 'jungle')
  for (const { build } of fish) assert.equal(build[0], 'runeblade')
  assert.ok(fish[1].build.includes('lich'))
  assert.ok(fish[2].build.includes('goldblade') && fish[2].build.includes('void'))
})

test('bridge styles keep both recovery items when countering a frontline without an allied healer', () => {
  const p: PickConfig = { hero: 'frog', team: 0, lane: 'mid', spell: 'flash', name: 'A', bot: true }
  const rivals: PickConfig[] = [
    { ...p, team: 1 },
    { ...p, hero: 'egg', team: 1 },
  ]
  const frame = new Game({ mode: 'aram', players: [p, ...rivals] }).world
  for (let seed = 0; seed < 24; seed++) {
    const style = new Bots(seed).style(frame, frame.roster[0])
    const build = botBuild(p, 'aram', [p, ...rivals], style)
    assert.ok(build.filter(sustain).length >= 2, build.join(' '))
  }
})

const player: PickConfig = {
  hero: 'bottle',
  team: 0,
  lane: 'roam',
  spell: 'flash',
  name: 'A',
  skin: 'sky',
  head: 'shower',
  face: 'pacifier',
  back: 'wings',
  runes: ['force', 'health', 'speed'],
  build: ['grip', 'echo', 'mask', 'cap', 'stasis', 'void'],
}

function checkDraft(players: PickConfig[], ranked: boolean) {
  assert.equal(players.length, 10)
  const seed = 43
  const game = new Game({ mode: 'classic', players, ranked, seed })
  const styles = new Bots(seed)
  const [human] = game.world.roster
  for (const bot of [false, true, false]) {
    game.setBot(human.id, bot)
    for (const key of ['build', 'runes', 'skin', 'head', 'face', 'back', 'spell'] as const)
      assert.deepEqual(human[key], player[key])
  }
  for (const [i, pick] of players.entries()) {
    if (!i) continue
    assert.ok(pick.bot)
    assert.ok(!('build' in pick))
    const base = defaults(pick.hero)
    assert.deepEqual(pick.runes, base.runes)
    assert.deepEqual(copyLook(pick), copyLook(base))
    const u = game.world.roster[i]
    assert.deepEqual(u.build, botBuild(pick, 'classic', players, styles.style(game.world, u)))
    if (pick.lane === 'jungle') assert.equal(items[u.build[0]].group, 'jungle')
    if (pick.lane === 'roam') assert.equal(items[u.build[0]].group, 'support')
    if (pick.team === 1 && (pick.lane === 'mid' || pick.lane === 'farm'))
      assert.ok(u.build.slice(0, 3).some(counter), pick.hero)
  }
}

test('ranked bot seats defer to the seeded match and preserve the human loadout on takeover', () => {
  checkDraft(rankPicks(43, ['tea', 'cat'], player), true)
})

test('host draft bots see the final healer pick while an explicit player build stays intact', () => {
  const draft = new PartyDraft([{ key: 'a', pick: player }], 0)
  assert.equal(draft.choose('a', 0, 'tea', undefined, 1), undefined)
  assert.equal(draft.choose('a', draft.view(2).turn, player.hero, player, 2), undefined)
  assert.ok(draft.locked)
  checkDraft(draft.roster(), false)
})

test('a banned preference timing out gets the new hero’s lane plan without becoming a bot', () => {
  const pick: PickConfig = { ...player, hero: 'dog', lane: 'jungle' }
  const draft = new PartyDraft([{ key: 'a', pick }], 0)
  assert.equal(draft.choose('a', 0, pick.hero, undefined, 1), undefined)
  draft.step(draft.next)
  const [replacement] = draft.roster()
  assert.equal(replacement.bot, false)
  assert.notEqual(replacement.hero, pick.hero)
  assert.deepEqual(replacement.build, lanePresets(replacement.hero, 'classic', pick.lane)[0].build)
})
