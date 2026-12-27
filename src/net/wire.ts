// Replies can also come from a custom room host. Keep identifiers and other
// values used in DOM attributes in their native types at the wire boundary.
import { ACCESSORIES, HERO_IDS, LANES, MODES, SKINS, SPELLS, type Frame, type Kind, type Unit } from '../sim/types.ts'
import { augments, stages } from '../sim/augments.ts'
import { shutdownBounty } from '../sim/bounty.ts'
import type { Room } from './api.ts'

const kinds = new Set<Kind>([
  'hero', 'clone', 'tower', 'crystal', 'melee', 'ranged', 'siege', 'super', 'vanguard',
  'red', 'blue', 'sprite', 'tyrant', 'overlord', 'boar', 'wisp',
])

export const serial = (n: number) => Number.isSafeInteger(n) && n >= 0
export const identifier = (n: number) => Number.isSafeInteger(n) && n > 0
const team = (n: number) => n === 0 || n === 1
const pair = (v: number[]) => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1])

export function checkRoom(room: Room) {
  if (!MODES.includes(room.mode) || typeof room.code !== 'string' || !/^\d{4}$/.test(room.code) ||
    !Array.isArray(room.members) || !Array.isArray(room.banned) || !room.banned.every(h => HERO_IDS.includes(h)) ||
    (room.round !== undefined && !serial(room.round))) throw Error('Invalid room')
  for (const m of room.members)
    if (!team(m.team) || !HERO_IDS.includes(m.hero) || !LANES.includes(m.lane) ||
      !SPELLS.includes(m.spell) || typeof m.name !== 'string' || typeof m.key !== 'string')
      throw Error('Invalid member')
}

export function checkHeader(f: Pick<Frame, 'mode' | 'tick' | 'time' | 'winner' | 'kills' | 'vanguard' | 'tyrant' | 'runes'>) {
  if (!MODES.includes(f.mode) || !serial(f.tick) || !Number.isFinite(f.time) || f.time < 0 ||
    !(f.winner === null || team(f.winner)) || !pair(f.kills) || !f.kills.every(serial) ||
    !pair(f.vanguard) || !pair(f.tyrant) || !Array.isArray(f.runes) || !f.runes.every(Number.isFinite))
    throw Error('Invalid match header')
}

export function checkUnit(u: Unit) {
  const player = u.kind === 'hero' || u.kind === 'clone'
  if (u.hats !== undefined || u.augments !== undefined || u.offer !== undefined) {
    const a = u.augments, hand = u.offer
    if (!player || !serial(u.hats!) || !Array.isArray(a) || a.length > stages.length ||
        a.some((id,i) => typeof id !== 'string' || !Object.hasOwn(augments,id) || augments[id].rank !== stages[i].rank || a.indexOf(id)!==i))
      throw Error('Invalid bridge loadout')
    const next = stages[a.length]
    if (hand !== undefined && (!hand || u.kind !== 'hero' || !next || hand.level !== next.level ||
        !Number.isFinite(hand.until) || hand.until < 0 || !Array.isArray(hand.choices) || hand.choices.length !== 3 ||
        hand.choices.some((id,i) => typeof id !== 'string' || !Object.hasOwn(augments,id) || augments[id].rank !== next.rank ||
          hand.choices.indexOf(id)!==i || a.includes(id)))) throw Error('Invalid bridge hand')
  }
  if (!identifier(u.id) || !kinds.has(u.kind) || !(team(u.team) || (!player && u.team === 2)) ||
    (player ? !HERO_IDS.includes(u.hero!) : u.hero !== undefined) ||
    !LANES.includes(u.lane) || !SPELLS.includes(u.spell) || typeof u.name !== 'string' ||
    (u.skin !== undefined && !SKINS.includes(u.skin)) ||
    (u.accessory !== undefined && !ACCESSORIES.includes(u.accessory)) ||
    !serial(u.level) || !serial(u.target) || !serial(u.owner) ||
    !u.state || typeof u.state !== 'object' || Array.isArray(u.state) ||
    (u.state.streak !== undefined && !serial(u.state.streak)) ||
    !Number.isFinite(u.x) || !Number.isFinite(u.z) || !Number.isFinite(u.hp) || !Number.isFinite(u.mp) ||
    !Number.isFinite(u.gold) || !Number.isFinite(u.xp) || !Number.isFinite(u.stats.hp) ||
    !Array.isArray(u.cd) || u.cd.length !== 3 || !u.cd.every(Number.isFinite) ||
    !serial(u.score.kills) || !serial(u.score.deaths) || !serial(u.score.assists) || !serial(u.score.lastHits) ||
    !Number.isFinite(u.score.earned) || !Number.isFinite(u.score.taken) || !Number.isFinite(u.score.damage) ||
    !Number.isFinite(u.score.towers) || !Number.isFinite(u.score.healed) ||
    !Array.isArray(u.items) || !u.items.every(id => typeof id === 'string'))
    throw Error('Invalid unit')
  return u
}

export function checkRoster(rows: Unit[]) {
  if (rows.length > 10) throw Error('Invalid scoreboard size')
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].kind !== 'hero') throw Error('Invalid scoreboard unit')
    for (let j = 0; j < i; j++) if (rows[j].id === rows[i].id) throw Error('Duplicate scoreboard ID')
  }
}

export function checkEvents(events: Frame['events']) {
  for (const event of events) {
    const claim = shutdownBounty(event.shutdown)
    if (!identifier(event.id) || !(team(event.team) || event.team === 2) ||
      !serial(event.source) || !serial(event.target) || !Number.isFinite(event.time) ||
      typeof event.type !== 'string' || (event.tag !== undefined && typeof event.tag !== 'string') ||
      (event.streak !== undefined && !serial(event.streak)) ||
      (event.shutdown !== undefined && (event.type !== 'kill' || !claim)) ||
      (event.bounty !== undefined && (!claim || event.bounty !== claim)) ||
      (event.amount !== undefined && !Number.isFinite(event.amount))) throw Error('Invalid event')
  }
  return events
}
