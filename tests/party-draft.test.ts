import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PartyDraft } from '../server/draft.ts'
import { defaults } from '../src/meta/profile.ts'
import { lanePresets } from '../src/sim/items/lane.ts'
import { heroes } from '../src/sim/heroes.ts'
import { LANES, type HeroId, type Lane, type PickConfig, type Team } from '../src/sim/types.ts'

function seat(team: Team, lane: Lane, hero: HeroId) {
  const key = team + lane
  const pick: PickConfig = { team, lane, hero, name: 'player-' + key, spell: 'flash', ...defaults(hero) }
  return { key, pick }
}

function checkLocked(draft: PartyDraft) {
  assert.ok(draft.locked)
  assert.equal(draft.next, Infinity)
  assert.equal(draft.step(1_000_000), false)
  const { slots, ...state } = draft.view(1_000_000)
  assert.deepEqual(state, { stage: 'locked', turn: 12, team: 1, remainingMs: 0 })
  assert.equal(slots.length, 10)
  const roster = draft.roster()
  assert.equal(roster.length, 10)
  assert.equal(draft.banned.length, 2)
  assert.equal(new Set([...draft.banned, ...roster.map((p) => p.hero)]).size, 12)
  for (const team of [0, 1]) {
    assert.deepEqual(new Set(roster.filter((p) => p.team === team).map((p) => p.lane)), new Set(LANES))
  }
  for (const { team, lane, hero, bot } of roster) {
    const slot = slots.find((s) => s.team === team && s.lane === lane)!
    assert.equal(slot.hero, hero)
    assert.equal('key' in slot, !bot)
  }
  return roster
}

test('the first human on each side bans, then every lane picks in snake order', () => {
  const order = [
    seat(0, 'clash', 'frog'), seat(1, 'clash', 'bean'),
    seat(1, 'mid', 'soy'), seat(0, 'mid', 'tea'),
    seat(0, 'farm', 'mouse'), seat(1, 'farm', 'fish'),
    seat(1, 'jungle', 'cat'), seat(0, 'jungle', 'dog'),
    seat(0, 'roam', 'egg'), seat(1, 'roam', 'bottle'),
  ]
  const seats = [...order].reverse()
  const draft = new PartyDraft(seats, 100)
  assert.throws(() => draft.roster())
  assert.equal(draft.view(100).key, '0roam')
  assert.equal(draft.choose('0roam', 0, 'sigma', undefined, 200), undefined)
  assert.equal(draft.view(200).key, '1roam')
  assert.equal(draft.choose('1roam', 1, 'veil', undefined, 300), undefined)
  for (const [i, { key, pick }] of order.entries()) {
    const { slots, ...state } = draft.view(300 + i)
    assert.deepEqual(state, {
      stage: 'pick', turn: i + 2, team: pick.team, lane: pick.lane, key, remainingMs: 18_000,
    })
    assert.equal(slots.filter((s) => s.hero).length, i)
    assert.equal(draft.choose(key, i + 2, pick.hero, pick, 301 + i), undefined)
  }
  assert.deepEqual(checkLocked(draft), seats.map((s) => s.pick))
  assert.equal(draft.choose('1roam', 12, 'little', undefined, 400), 'invalid')
})

test('bad choices leave the turn intact and a submitted loadout stays private until match setup', () => {
  const blue = seat(0, 'clash', 'frog')
  const red = seat(1, 'clash', 'bean')
  const seats = [red, blue]
  const original = structuredClone(seats)
  const draft = new PartyDraft(seats, 0)
  const start = draft.view(100)
  assert.equal(start.slots.length, 10)
  for (const slot of start.slots) {
    const { team, lane } = slot
    assert.deepEqual(slot, lane === 'clash' ? { team, lane, key: team + lane } : { team, lane })
  }
  assert.equal(draft.choose(red.key, 0, 'dog', undefined, 100), 'invalid')
  assert.equal(draft.choose(blue.key, 1, 'dog', undefined, 100), 'invalid')
  assert.equal(draft.choose(blue.key, 0, 'frog', blue.pick, 100), 'invalid')
  assert.deepEqual(draft.view(100), start)
  assert.equal(draft.choose(blue.key, 0, 'dog', undefined, 100), undefined)
  assert.equal(draft.choose(red.key, 1, 'dog', undefined, 100), 'banned')
  assert.equal(draft.choose(red.key, 1, 'soy', undefined, 101), undefined)
  assert.equal(draft.choose(blue.key, 0, 'frog', undefined, 102), 'invalid')
  assert.equal(draft.choose(blue.key, 2, 'dog', { ...blue.pick, hero: 'dog' }, 102), 'banned')
  assert.equal(draft.choose(blue.key, 2, 'frog', undefined, 102), 'invalid')
  for (const change of [{ name: 'other' }, { lane: 'mid' }, { team: 1 }, { hero: 'bean' }, { bot: true }] as const)
    assert.equal(draft.choose(blue.key, 2, 'frog', { ...blue.pick, ...change }, 102), 'invalid')
  assert.equal(draft.next, 18_101)
  const submitted: PickConfig = {
    ...blue.pick, hero: 'powder', spell: 'execute', skin: 'gold', head: 'crown', face: 'shades', back: 'chain',
    build: ['echo', 'mask'], runes: ['magic', 'health', 'haste'],
  }
  const expected = structuredClone(submitted)
  assert.equal(draft.choose(blue.key, 2, 'powder', submitted, 103), undefined)
  submitted.build!.pop()
  const visible = draft.view(104).slots.find((s) => s.key === blue.key)!
  assert.deepEqual(visible, { team: 0, lane: 'clash', key: blue.key, hero: 'powder' })
  visible.hero = 'frog'
  draft.banned.pop()
  assert.equal(draft.choose(red.key, 3, 'powder', { ...red.pick, hero: 'powder' }, 104), 'taken')
  assert.equal(draft.choose(red.key, 3, 'bean', red.pick, 105), undefined)
  const roster = checkLocked(draft)
  assert.deepEqual(roster.slice(0, 2), [red.pick, expected])
  assert.ok(roster.slice(2).every((p) => p.bot))
  roster[1].runes!.pop()
  assert.deepEqual(draft.roster()[1], expected)
  assert.deepEqual(seats, original)
})

test('bot turns take no clock time and late ticks catch up from the original deadline', () => {
  const human = seat(1, 'roam', 'egg')
  const draft = new PartyDraft([human], 50)
  const { slots, ...state } = draft.view(51)
  assert.deepEqual(state, { stage: 'ban', team: 1, turn: 1, key: human.key, remainingMs: 17_999 })
  assert.ok(slots.every((s) => !('hero' in s)))
  assert.equal(draft.banned.length, 1)
  assert.equal(draft.next, 18_050)
  assert.equal(draft.step(18_049), false)
  assert.equal(draft.choose(human.key, 1, 'egg', undefined, 18_050), 'invalid')
  assert.equal(draft.view(20_000).remainingMs, 0)
  assert.equal(draft.step(20_000), true)
  assert.equal(draft.view(20_000).turn, 11)
  assert.equal(draft.next, 36_050)
  assert.equal(draft.step(36_049), false)
  assert.equal(draft.step(36_050), true)
  const roster = checkLocked(draft)
  assert.deepEqual(roster[0], human.pick)
  const delayed = new PartyDraft([human], 50)
  assert.equal(delayed.step(90_000), true)
  assert.deepEqual(delayed.banned, draft.banned)
  assert.deepEqual(checkLocked(delayed), roster)
})

test('a banned preference times out to a fitting hero and bots defer their gear until the roster is known', () => {
  const human = seat(0, 'jungle', 'dog')
  const draft = new PartyDraft([human], 0)
  assert.equal(draft.choose(human.key, 0, 'dog', undefined, 500), undefined)
  assert.equal(draft.view(500).turn, 9)
  assert.equal(draft.next, 18_500)
  assert.equal(draft.step(18_500), true)
  const roster = checkLocked(draft)
  assert.equal(roster[0].name, human.pick.name)
  assert.ok(!roster[0].bot)
  for (const p of roster) {
    assert.ok(heroes[p.hero].lanes.includes(p.lane))
    if (p.lane === 'jungle') assert.equal(p.spell, 'smite')
    if (p.lane === 'roam') assert.equal(p.spell, 'heal')
    if (p.bot) assert.equal(p.name, heroes[p.hero].name[0])
    assert.deepEqual(p.build, p.bot ? undefined : lanePresets(p.hero, 'classic', p.lane)[0].build)
  }
  const bots = checkLocked(new PartyDraft([], 0))
  assert.ok(bots.every((p) => p.bot && heroes[p.hero].lanes.includes(p.lane)))
})

test('a depleted lane still fills both slots without reusing a hero or a ban', () => {
  const blue = seat(0, 'roam', 'trickster')
  const red = seat(1, 'roam', 'bottle')
  const draft = new PartyDraft([red, blue], 0)
  assert.equal(draft.choose(blue.key, 0, 'egg', undefined, 1), undefined)
  assert.equal(draft.choose(red.key, 1, 'bottle', undefined, 2), undefined)
  assert.equal(draft.view(2).turn, 10)
  assert.equal(draft.step(36_002), true)
  const roster = checkLocked(draft)
  assert.deepEqual(roster[1], blue.pick)
  assert.equal(roster[0].name, red.pick.name)
  assert.equal(roster[0].spell, 'heal')
})
