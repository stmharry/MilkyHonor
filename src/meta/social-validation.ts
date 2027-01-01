import { handleKey, parseHandle } from '../handle.ts'
import { partyCode, roomCode } from '../room-code.ts'
import { MODES } from '../sim/types.ts'
import {
  DAILY_CLAIMS,
  DAILY_GIFTS,
  NOTE_LIMIT,
  SOCIAL_LIMIT,
  giftable,
  socialErrors,
  type Destination,
  type Gift,
  type Presence,
  type RoomInvite,
  type SocialAction,
  type SocialReply,
  type SocialState,
} from '../social.ts'

const statuses: Presence[] = ['online', 'lobby', 'queue', 'match', 'offline']
const handle = (name: unknown): name is string =>
  typeof name === 'string' && !!name && parseHandle(name) === name
const count = (n: number, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max
const epoch = (n: number) => Number.isSafeInteger(n) && n >= 1e12 && n < 1e13
const uuid = (id: unknown) =>
  typeof id === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id)

// Pair the exact field count with checks for every required field. Never retain
// extra account, profile or session data, even on a nested card or envelope.
function fields(value: unknown, size: number) {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === size
}

function note(text: string | undefined) {
  return (
    text === undefined ||
    (typeof text === 'string' &&
      !!text &&
      text.trim() === text &&
      [...text].length <= NOTE_LIMIT &&
      !/[<>&\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]|[a-f\d]{24}/iu.test(text))
  )
}

export function validSocialAction(action: SocialAction) {
  if (!action || typeof action !== 'object') return false
  switch (action.kind) {
    case 'owners':
      return fields(action, 2) && giftable(action.item)
    case 'gift':
      return (
        fields(action, Object.hasOwn(action, 'note') ? 4 : 3) &&
        handle(action.name) &&
        giftable(action.item) &&
        note(action.note)
      )
    case 'invite':
      return (
        fields(action, 4) &&
        handle(action.name) &&
        (action.target === 'room' ? roomCode(action.code) : action.target === 'party' && partyCode(action.code))
      )
    case 'claimAll':
      return (
        fields(action, 2) &&
        Array.isArray(action.ids) &&
        action.ids.length > 0 &&
        action.ids.length <= DAILY_CLAIMS &&
        action.ids.every(uuid) &&
        new Set(action.ids).size === action.ids.length
      )
    case 'open':
    case 'claim':
    case 'dismiss':
    case 'join':
      return fields(action, 2) && uuid(action.id)
    case 'request':
    case 'accept':
    case 'decline':
    case 'cancel':
    case 'remove':
    case 'coins':
    case 'owned':
      return fields(action, 2) && handle(action.name)
    default:
      return false
  }
}

function destination(value: Destination) {
  return value.kind === 'room'
    ? roomCode(value.code) && MODES.includes(value.mode)
    : value.kind === 'party' && partyCode(value.code) && (value.mode === 'ranked' || value.mode === 'aram')
}

function invite(value: RoomInvite) {
  return (
    fields(value, 6) && destination(value) && uuid(value.id) && handle(value.name) && epoch(value.expires)
  )
}

export function validGift(value: Gift) {
  if (
    !value ||
    !uuid(value.id) ||
    !handle(value.name) ||
    !epoch(value.at) ||
    typeof value.opened !== 'boolean'
  )
    return false
  if (value.kind === 'coins') return fields(value, 5)
  return (
    value.kind === 'cosmetic' &&
    fields(value, value.note === undefined ? 6 : 7) &&
    giftable(value.item) &&
    note(value.note)
  )
}

function validState(state: SocialState) {
  if (
    !fields(state, 10) ||
    !count(state.revision) ||
    !count(state.claimsLeft, DAILY_CLAIMS) ||
    !count(state.giftsLeft, DAILY_GIFTS) ||
    !Array.isArray(state.friends) ||
    state.friends.length > SOCIAL_LIMIT ||
    !Array.isArray(state.incoming) ||
    !Array.isArray(state.outgoing) ||
    state.outgoing.length > SOCIAL_LIMIT ||
    !Array.isArray(state.received) ||
    !Array.isArray(state.sent) ||
    !Array.isArray(state.invites) ||
    state.invites.length > SOCIAL_LIMIT ||
    (state.destination !== null && !(fields(state.destination, 3) && destination(state.destination)))
  )
    return false

  // Many legacy one-way lists can point at one account, so incoming has no cap.
  const names = new Set<string>()
  function unique(name: string) {
    if (!handle(name)) return false
    const key = handleKey(name)
    if (names.has(key)) return false
    names.add(key)
    return true
  }
  for (const card of state.friends) {
    if (
      !fields(card, 4) ||
      !unique(card.name) ||
      !statuses.includes(card.status) ||
      !count(card.stars) ||
      typeof card.dailySent !== 'boolean'
    )
      return false
  }
  if (!state.incoming.every(unique) || !state.outgoing.every(unique)) return false

  // History survives unfriending. Unclaimed mail can span many days.
  const ids = new Set<string>()
  for (const list of [state.received, state.sent]) {
    for (const mail of list) {
      if (!validGift(mail) || ids.has(mail.id)) return false
      ids.add(mail.id)
    }
  }
  for (const entry of state.invites) {
    if (!invite(entry) || ids.has(entry.id) || !state.friends.some((f) => f.name === entry.name)) return false
    ids.add(entry.id)
  }
  return true
}

export function validSocialReply(value: unknown, action?: SocialAction): value is SocialReply {
  const reply = value as SocialReply
  if (!reply || typeof reply !== 'object') return false
  if (reply.ok === false) return fields(reply, 2) && socialErrors.includes(reply.error)
  if (reply.ok !== true || !validState(reply.state)) return false

  const { friends } = reply.state
  switch (action?.kind) {
    case 'owned':
      return (
        fields(reply, 3) &&
        friends.some((f) => handleKey(f.name) === handleKey(action.name)) &&
        Array.isArray(reply.owned) &&
        reply.owned.every(giftable) &&
        new Set(reply.owned).size === reply.owned.length
      )
    case 'owners':
      return (
        fields(reply, 3) &&
        Array.isArray(reply.owners) &&
        reply.owners.length <= friends.length &&
        reply.owners.every((name) => friends.some((f) => f.name === name)) &&
        new Set(reply.owners).size === reply.owners.length
      )
    case 'claim':
    case 'claimAll':
      return (
        fields(reply, 3) &&
        reply.claimed !== undefined &&
        count(reply.claimed, action.kind === 'claim' ? 1 : action.ids.length)
      )
    case 'join':
      return (
        fields(reply, 3) &&
        !!reply.invite &&
        invite(reply.invite) &&
        reply.invite.id === action.id &&
        friends.some((f) => f.name === reply.invite?.name)
      )
    default:
      return fields(reply, 2)
  }
}
