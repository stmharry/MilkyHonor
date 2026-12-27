// Player-eye motion study. Advance the real renderer through multiple frames
// for each capture. Only Game.view(0) leaves this fixture, including when
// a rival is in the bush next to the camera.
import { Game } from '../src/sim/game.ts'
import { shutdownBounty } from '../src/sim/bounty.ts'
import { inBrush } from '../src/sim/maps.ts'
import { ARAM_SHRINE_COOLDOWN } from '../src/sim/rules.ts'
import { settle, unit } from '../src/sim/units.ts'

export const moments = {
  classic: [
    ['sway', 50, 54],
    ['attack', 50, 54],
    ['scout', 50, 54],
    ['wildlife', 56, 56],
    ['splash', 56, 56],
    ['river-dash', 56, 56],
    ['veil', 31, 43],
    ['bounty', 46, 66],
    ['critical', 46, 66],
    ['shutdown', 46, 66],
    ['covered', 68, 45],
    ['lock', 68, 45],
    ['ruins', 68, 45],
    ['vortex', 46, 66],
  ],
  aram: [
    ['recharge', 41, 11.5],
    ['ready', 41, 11.5],
    ['stacked', 48, 16],
    ['takeoff', 65, 16],
  ],
  duel: [
    ['cover', 32, 10],
    ['rally-haste', 32, 15],
    ['laser', 43, 16],
    ['remains', 43, 16],
  ],
}
const group = new Set(['bounty', 'critical', 'shutdown', 'stacked'])
const fort = new Set(['covered', 'lock', 'laser', 'ruins', 'takeoff', 'remains'])
const destroyed = new Set(['ruins', 'takeoff', 'remains'])

function nearestTower(f, x, z) {
  const distance = (item) => Math.hypot(item.x - x, item.z - z)
  return f.units.filter((u) => u.team === 1 && u.kind === 'tower').sort((a, b) => distance(a) - distance(b))[0]
}

export function moment(battle, mode, name) {
  const index = moments[mode].findIndex((row) => row[0] === name)
  const [, x, z] = moments[mode][index]
  const game = new Game({ mode, players: [], seed: 186 })
  const world = game.world
  const me = world.roster[0]
  const rival = world.roster.find((u) => u.team === 1)
  const finish = 240 + index * 5
  const tower = nearestTower(world, x, z)
  battle.peek = { x, z }
  const walk = (person, dx, dz, moving = false) =>
    Object.assign(person, {
      x: x + dx,
      z: z + dz,
      dir: { x: person.team ? -0.94 : 0.94, z: 0.342 },
      moving,
    })
  // Stage a minion under the same tower in the two threat states.
  let escort
  if (fort.has(name)) {
    escort = unit(2000, 'melee', 0, { x: tower.x - 2, z: tower.z + 0.6 })
    settle(escort, world)
    world.units.push(escort)
  }
  const event = (type, age, target, source, rest) => {
    const time = finish - age
    if (world.time + 1e-6 < time) return
    world.events.push({
      id: 4000 + index * 10 + world.events.length,
      time,
      type,
      source: source.id,
      target: target.id,
      team: source.team,
      x: target.x,
      z: target.z,
      ...rest,
    })
  }
  let f
  for (let step = 0; step <= 12; step++) {
    const left = (12 - step) / 20
    world.time = finish - left
    world.tick = Math.round(world.time * 20)
    world.events.length = 0
    walk(me, -2.8, 0.8)
    switch (name) {
      case 'sway':
      case 'attack':
      case 'cover':
      case 'scout': {
        walk(me, -0.06 - left * 4, 0, true)
        if (name === 'attack') me.lastAttackAt = finish - 0.1
        if (name === 'scout') me.buffs.reveal = { until: finish + 0.55, value: 1, source: rival.id }
        if (step === 12 && inBrush(game.arena, me) === -1) throw Error('Not concealed')
        break
      }
      case 'veil':
        walk(me, -6, 1)
        break
      case 'wildlife':
        walk(me, -7, 2)
        break
      case 'splash':
        walk(me, 1 - left * 4, 1 - left * 4, true)
        break
      case 'river-dash': {
        const move = Math.max(-2.75, 2.25 - 16 * left)
        walk(me, move, move, true)
        me.lastCastAt = finish - 0.31
        me.lastSlot = 1
        break
      }
      case 'vortex':
        walk(me, 0, 1)
        me.recallUntil = finish + 0.26
        break
      case 'rally-haste':
        walk(me, 2 - left * 7, 2, true)
        me.buffs.haste = { until: finish + 1.5, value: 0.38, source: me.id }
        break
      case 'recharge':
        world.runes[1] = finish + 0.35 * ARAM_SHRINE_COOLDOWN
        walk(me, -4.6, 2)
        break
      case 'ready':
        world.runes[1] = finish - 0.22
        walk(me, -4.6, 2)
        break
    }
    if (group.has(name)) {
      walk(me, -3.1, 1)
      walk(rival, 2.25, -0.5)
      me.state.streak = 3
      rival.state.streak = 5
      if (name === 'bounty' || name === 'stacked') {
        const ally = mode === 'classic' ? walk(world.roster[1], 6, -5.25) : walk(world.roster[1], 6.8, 2.9)
        ally.state.streak = 4
        if (name === 'stacked') {
          me.hats = 1
          rival.hats = 23
          ally.hats = 8
        }
      }
      if (name === 'critical') {
        me.lastAttackAt = finish - 0.25
        if (left <= 0.1) rival.lastHitAt = finish - 0.1
        event('hit', 0.1, rival, me, { amount: 428, tag: 'basic', crit: true })
      }
      if (name === 'shutdown' && left <= 0.23) {
        rival.hp = 0
        rival.deadUntil = finish + 13
        rival.state.streak = 0
        event('kill', 0.23, rival, me, { shutdown: 5, bounty: shutdownBounty(5) })
      }
    }
    if (escort) {
      walk(me, tower.x - x - 5.4, tower.z - z + 2.55)
      tower.target = name === 'covered' ? escort.id : me.id
      if (destroyed.has(name) && step >= 2) {
        tower.target = 0
        tower.hp = 0
        event('tower', 0.5, tower, me, { tag: 'tower' })
      }
    }
    f = game.view(0)
    if (f.roster.some((u) => u.team === 1 && !f.units.some((v) => v.id === u.id) && (u.x !== -1 || u.z !== -1)))
      throw Error('Unredacted hero')
    battle.draw(
      f,
      f.units.find((u) => u.id === me.id),
      0.05,
    )
  }
  if (group.has(name) && name !== 'shutdown' && !f.units.some((u) => u.id === rival.id))
    throw Error('Rival is out of sight at ' + name)
  for (const u of f.units) {
    if (u.hero && game.arena.rocks.some((c) => Math.hypot(c.x - u.x, c.z - u.z) < c.r + u.r - 0.05)) {
      throw Error('Hero intersects terrain at ' + name)
    }
  }
  const blocked = new Set(f.roster.filter((u) => u.x === -1).map((u) => u.id))
  if (battle.labels.some((label) => blocked.has(label.u.id))) throw Error('Hidden actor has a nameplate')
  return { frame: f, me: f.units.find((u) => u.id === me.id), x, z }
}
