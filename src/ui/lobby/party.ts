import type { LobbyOptions, Member, PartyRules, Room, RoomClient } from '../../net/api.ts'
import { DIFFICULTIES, HERO_IDS, LANES, type HeroId } from '../../sim/types.ts'

export function partyRules(room: Room): PartyRules {
  return {
    difficulty: room.rules?.difficulty ?? 'normal',
    draft: room.mode === 'classic' && !!room.rules?.draft,
  }
}

// Custom hosts can send malformed room messages. Check fields used to index local art and copy.
export function validParty(room: Room) {
  if (room.banned.some((id) => !HERO_IDS.includes(id))) return false
  if (room.rules && (!DIFFICULTIES.includes(room.rules.difficulty) || typeof room.rules.draft !== 'boolean'))
    return false
  if (room.aram !== undefined) {
    if (room.mode !== 'aram' || !room.aram) return false
    const { hands, bench, dice } = room.aram
    if (
      !Array.isArray(hands) ||
      hands.length !== LANES.length ||
      !Array.isArray(bench) ||
      bench.length > LANES.length * 2 ||
      !Number.isInteger(dice) ||
      dice < 0 ||
      dice > 2
    )
      return false
    const dealt = [...hands, ...bench]
    if (new Set(dealt).size !== dealt.length || !dealt.every((id) => HERO_IDS.includes(id))) return false
  }
  const draft = room.draft
  if (!draft) return true
  return (
    room.mode === 'classic' &&
    ['ban', 'pick', 'locked'].includes(draft.stage) &&
    (draft.lane === undefined || LANES.includes(draft.lane)) &&
    Number.isInteger(draft.turn) &&
    Number.isFinite(draft.remainingMs) &&
    Array.isArray(draft.slots) &&
    draft.slots.every(
      (s) => s && LANES.includes(s.lane) && (s.hero === undefined || HERO_IDS.includes(s.hero)),
    )
  )
}

export function canStart(room: Room) {
  const locked = room.draft?.stage === 'locked'
  return (
    room.phase === 'lobby' &&
    (!room.draft || locked) &&
    room.members.every((m) => m.connected && !m.pending && (locked || m.key === room.host || m.ready))
  )
}

export function canChoose(room: Room, me: Member, hero: HeroId) {
  const draft = room.draft
  return (
    room.phase === 'lobby' &&
    !!draft &&
    draft.stage !== 'locked' &&
    draft.remainingMs > 0 &&
    draft.key === me.key &&
    me.connected &&
    !me.pending &&
    !room.banned.includes(hero) &&
    !draft.slots.some((s) => s.hero === hero)
  )
}

export function chooseHero(
  client: Pick<RoomClient, 'choose'>,
  room: Room,
  me: Member,
  hero: HeroId,
  loadout: LobbyOptions['loadout'],
) {
  const draft = room.draft
  if (!draft || !canChoose(room, me, hero)) return
  if (draft.stage === 'ban') return client.choose(draft.turn, hero)
  const { name, team, lane, spell } = me
  client.choose(draft.turn, hero, { ...loadout(hero, room.mode, lane), name, team, lane, hero, spell })
}
