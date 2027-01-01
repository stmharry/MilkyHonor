// Replies can also come from a custom room host. Keep identifiers and other
// values used in DOM attributes in their native types at the wire boundary.
import { partyCode, roomCode } from '../room-code.ts'
import { HERO_IDS, LANES, LOOK_SLOTS, MODES, SPELLS, type Frame, type Kind, type Unit } from '../sim/types.ts'
import { validLook } from '../sim/looks.ts'
import { augments, compatible, REROLLS, stages, type Augment } from '../sim/augments.ts'
import { shutdownBounty } from '../sim/bounty.ts'
import { isStickerId } from '../sim/stickers.ts'
import type { Room } from './api.ts'
import type { HonorsUpdate, TeamUpdate } from './team-play.ts'
import type { QueueIssue, QueueMode, QueueReply } from './queue-types.ts'

const kinds = new Set<Kind>([
  'hero', 'clone', 'tower', 'crystal', 'melee', 'ranged', 'siege', 'super', 'vanguard',
  'red', 'blue', 'sprite', 'tyrant', 'overlord', 'boar', 'wisp',
])

export const serial = (n: number) => Number.isSafeInteger(n) && n >= 0
export const identifier = (n: number) => Number.isSafeInteger(n) && n > 0
const team = (n: number) => n === 0 || n === 1
const pair = (v: number[]) => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1])

export { roomCode as validCode }
export const validMatchId = (s: unknown) => typeof s === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(s)
export const queueMode = (s: unknown): s is QueueMode => s === 'ranked' || s === 'aram'
export const playerName = (s: unknown) => typeof s === 'string' && !!s.trim() && [...s].length <= 24 &&
  !/[<>&\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]/u.test(s) && /[^\p{Cf}\s]/u.test(s)

// The host uses a monotonic clock, so intervals can include fractions of a millisecond.
const duration = (ms: number, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(ms) && ms >= 0 && ms <= max

export function checkMatchUpdate(m: TeamUpdate | HonorsUpdate) {
  if (!identifier(m.round)) throw Error('Invalid round')
  if (m.type === 'honors') {
    const players = m.players
    if (!Array.isArray(players) || !players.length || players.length > 10 ||
        !players.every(p => p && identifier(p.id) && serial(p.likes) && p.likes < players.length &&
          typeof p.liked === 'boolean' && (p.handle === undefined || playerName(p.handle))))
      throw Error('Invalid honors')
    const ids = new Set(players.map(p => p.id))
    if (ids.size !== players.length || ((m.from !== undefined || m.to !== undefined) &&
        (!ids.has(m.from!) || !ids.has(m.to!) || m.from === m.to))) throw Error('Invalid honor seats')
    return
  }
  const subset = (ids: number[], superset?: number[]) => Array.isArray(ids) && ids.length <= 5 &&
    new Set(ids).size === ids.length && ids.every(id => identifier(id) && (!superset || superset.includes(id)))
  if (!subset(m.humans) || !m.humans.length || !subset(m.takeovers, m.humans) ||
      (m.idle !== undefined && !subset(m.idle, m.takeovers)) ||
      (m.availableAt !== undefined && !duration(m.availableAt)))
    throw Error('Invalid team')
  const v = m.vote
  if (v !== undefined && (!v || !identifier(v.id) || !duration(v.until) || !serial(v.yes) || !serial(v.no) ||
      !identifier(v.total) || v.total > m.humans.length || v.yes + v.no > v.total ||
      (v.mine !== undefined && typeof v.mine !== 'boolean'))) throw Error('Invalid surrender vote')
}
const issues = new Set<QueueIssue>(['login', 'cooldown', 'active', 'party', 'full', 'busy', 'declined', 'expired', 'offline'])

export function checkQueueReply(r: QueueReply) {
  const only = (...fields: string[]) => Object.keys(r).every(k => k === 'type' || fields.includes(k))
  switch (r.type) {
    case 'queue:party':
      if (only('code', 'mode', 'leader', 'members') && partyCode(r.code) && queueMode(r.mode) &&
        typeof r.leader === 'boolean' && Array.isArray(r.members) && r.members.length >= 1 &&
        r.members.length <= 5 && r.members.every(playerName)) return
      break
    case 'queue:status':
      if (only('mode', 'count', 'elapsedMs', 'priority') && queueMode(r.mode) && serial(r.count) &&
        r.count <= 256 && duration(r.elapsedMs) && (r.priority === undefined || r.priority === true)) return
      break
    case 'queue:found':
      if (only('mode', 'matchId', 'deadline', 'remainingMs', 'total', 'accepted', 'ready') &&
        queueMode(r.mode) && validMatchId(r.matchId) && duration(r.deadline) && r.deadline > 0 &&
        duration(r.remainingMs, 12_000) && identifier(r.total) && r.total <= 10 &&
        serial(r.accepted) && r.accepted <= r.total && typeof r.ready === 'boolean' &&
        (r.ready ? r.accepted > 0 : r.accepted < r.total)) return
      break
    case 'queue:error':
      if (only('reason', 'retryMs') && issues.has(r.reason) &&
        (r.retryMs === undefined || duration(r.retryMs))) return
      break
    case 'queue:cancelled':
      if (only()) return
  }
  throw Error('Invalid queue reply')
}

export function checkRoom(room: Room) {
  if (!MODES.includes(room.mode) || !roomCode(room.code) ||
    !Array.isArray(room.members) || !Array.isArray(room.banned) || !room.banned.every(h => HERO_IDS.includes(h)) ||
    (room.round !== undefined && !serial(room.round)) ||
    (room.regroup !== undefined && (room.regroup !== true || !room.queue)) ||
    (room.resultKey !== undefined && (!validMatchId(room.resultKey) || room.phase === 'lobby'))) throw Error('Invalid room')
  if (room.queue !== undefined || room.matchId !== undefined || room.draftRemainingMs !== undefined) {
    if (!queueMode(room.queue) || !validMatchId(room.matchId) ||
      room.mode !== (room.queue === 'ranked' ? 'classic' : 'aram') ||
      (room.draftRemainingMs !== undefined && (room.queue !== 'aram' || !duration(room.draftRemainingMs, 20_000))))
      throw Error('Invalid matched room')
  }
  const tier = (n: unknown) => n === 1 || n === 2 || n === 3 || n === 4
  if (room.draft) {
    if (!Array.isArray(room.draft.slots)) throw Error('Invalid draft')
    for (const slot of room.draft.slots)
      if (slot.mastery !== undefined && (!slot.key || !slot.hero || !HERO_IDS.includes(slot.hero) || !tier(slot.mastery)))
        throw Error('Invalid draft tier')
  }
  for (const m of room.members)
    if (!team(m.team) || !HERO_IDS.includes(m.hero) || !LANES.includes(m.lane) ||
      !SPELLS.includes(m.spell) || typeof m.name !== 'string' || typeof m.key !== 'string' ||
      (m.mastery !== undefined && (m.concealed || !tier(m.mastery))) ||
      !validLook(m) || (m.concealed && LOOK_SLOTS.some(slot => slot in m)))
      throw Error('Invalid member')
}

export function checkHeader(f: Pick<Frame, 'mode' | 'tick' | 'time' | 'winner' | 'kills' | 'vanguard' | 'tyrant' | 'runes'>) {
  if (!MODES.includes(f.mode) || !serial(f.tick) || !Number.isFinite(f.time) || f.time < 0 ||
    !(f.winner === null || team(f.winner)) || !pair(f.kills) || !f.kills.every(serial) ||
    !pair(f.vanguard) || !pair(f.tyrant) || !Array.isArray(f.runes) || !f.runes.every(Number.isFinite))
    throw Error('Invalid match header')
}

const stacking = new Set<Augment>([
  'slap', 'deft', 'tankEngine', 'mindMatter', 'evil', 'duality', 'siphon', 'scoped',
  'vitality', 'tapDancer', 'symphony', 'curse', 'conduit', 'siege', 'windup',
])
const adaptive = new Set<Augment>(['slap', 'siege', 'symphony', 'goliath'])

function checkBridge(u: Unit) {
  const { augments: owned, offer: hand, rerolls, augmentStacks: stacks, dualityAttacks, adaptiveStat } = u
  if ((u.kind !== 'hero' && u.kind !== 'clone') || !serial(u.hats!) || !Array.isArray(owned) ||
      owned.length > stages.length || owned.some((id, i) =>
        typeof id !== 'string' || !Object.hasOwn(augments, id) || augments[id].rank !== stages[i].rank ||
        owned.indexOf(id) !== i || (i > 0 && !compatible(owned.slice(0, i), id))))
    throw Error('Invalid bridge loadout')
  if (stacks !== undefined) {
    if (!stacks || typeof stacks !== 'object' || Array.isArray(stacks)) throw Error('Invalid bridge stacks')
    for (const id of Object.keys(stacks) as Augment[]) {
      const count = stacks[id]!
      if (!stacking.has(id) || !owned.includes(id) || !identifier(count) ||
          (id === 'deft' && count > 10) || (id === 'symphony' && count > 12))
        throw Error('Invalid bridge stacks')
    }
  }
  if (dualityAttacks !== undefined && (!serial(dualityAttacks) || !owned.includes('duality') ||
      dualityAttacks > (stacks?.duality ?? 0))) throw Error('Invalid duality count')
  if (adaptiveStat !== undefined && ((adaptiveStat !== 'ap' && adaptiveStat !== 'ad') ||
      !owned.some(id => adaptive.has(id)))) throw Error('Invalid adaptive stat')
  if (rerolls !== undefined && (u.kind !== 'hero' || !serial(rerolls) || rerolls > REROLLS))
    throw Error('Invalid bridge rerolls')
  const next = stages[owned.length]
  if (hand !== undefined && (!hand || u.kind !== 'hero' || !next || hand.level !== next.level ||
      (hand.roll !== undefined && (!serial(hand.roll) || hand.roll + (rerolls ?? 0) > REROLLS)) ||
      !Number.isFinite(hand.until) || hand.until < 0 || !Array.isArray(hand.choices) || hand.choices.length !== 3 ||
      hand.choices.some((id, i) => typeof id !== 'string' || !Object.hasOwn(augments, id) ||
        augments[id].rank !== next.rank || hand.choices.indexOf(id) !== i || owned.includes(id) ||
        !compatible(owned, id))))
    throw Error('Invalid bridge hand')
}

export function checkUnit(u: Unit) {
  const player = u.kind === 'hero' || u.kind === 'clone'
  if (u.hats !== undefined || u.augments !== undefined || u.offer !== undefined || u.rerolls !== undefined ||
      u.augmentStacks !== undefined || u.dualityAttacks !== undefined || u.adaptiveStat !== undefined)
    checkBridge(u)
  if (!identifier(u.id) || !kinds.has(u.kind) || !(team(u.team) || (!player && u.team === 2)) ||
    (player ? !HERO_IDS.includes(u.hero!) : u.hero !== undefined) ||
    !LANES.includes(u.lane) || !SPELLS.includes(u.spell) || typeof u.name !== 'string' ||
    !validLook(u) || (!player && LOOK_SLOTS.some(slot => slot in u)) ||
    !serial(u.level) || !serial(u.target) || !serial(u.owner) ||
    !u.state || typeof u.state !== 'object' || Array.isArray(u.state) ||
    (u.state.streak !== undefined && !serial(u.state.streak)) ||
    !Number.isFinite(u.x) || !Number.isFinite(u.z) || !Number.isFinite(u.hp) || !Number.isFinite(u.mp) ||
    !Number.isFinite(u.gold) || !Number.isFinite(u.xp) || !Number.isFinite(u.stats.hp) ||
    !serial(u.stats.haste) || !Number.isFinite(u.stats.flatCdr) || u.stats.flatCdr < 0 ||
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

const stickerFields = new Set(['id', 'time', 'type', 'tag', 'source', 'target', 'team', 'x', 'z'])

export function checkEvents(
  events: Frame['events'], roster: Unit[], time: number, visible: ReadonlyMap<number, Unit>,
) {
  if (!Array.isArray(events)) throw Error('Invalid events')
  for (const event of events) {
    const claim = shutdownBounty(event.shutdown)
    if (!identifier(event.id) || !(team(event.team) || event.team === 2) ||
      !serial(event.source) || !serial(event.target) || !Number.isFinite(event.time) ||
      typeof event.type !== 'string' || (event.tag !== undefined && typeof event.tag !== 'string') ||
      (event.streak !== undefined && !serial(event.streak)) ||
      (event.shutdown !== undefined && (event.type !== 'kill' || !claim)) ||
      (event.bounty !== undefined && (!claim || event.bounty !== claim)) ||
      (event.amount !== undefined && !Number.isFinite(event.amount))) throw Error('Invalid event')
    // A scoreboard entry alone cannot anchor a sticker through fog.
    if (event.type === 'sticker' && (!isStickerId(event.tag) || !identifier(event.source) ||
      !team(event.team) || event.target !== 0 || event.x !== -1 || event.z !== -1 ||
      event.time < 0 || event.time > time || Object.keys(event).some(key => !stickerFields.has(key)) ||
      visible.get(event.source)?.kind !== 'hero' || visible.get(event.source)?.team !== event.team ||
      !roster.some(u => u.id === event.source && u.team === event.team)))
      throw Error('Invalid sticker event')
  }
  return events
}
