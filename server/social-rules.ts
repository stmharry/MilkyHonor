import { isAccountId as accountId } from '../src/broadcast/history.ts'
import { utcDay } from '../src/career.ts'
import {
  cleanNote,
  DAILY_CLAIMS,
  DAILY_GIFTS,
  SOCIAL_LIMIT,
  type Gift,
  type SocialAction,
  type SocialError,
} from '../src/social.ts'
import { validGift, validSocialAction } from '../src/meta/social-validation.ts'

export { accountId }

export function parseSocial(raw: unknown): SocialAction | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
  const action = structuredClone(raw) as SocialAction
  if (action.kind === 'gift' && typeof action.note === 'string') {
    const text = cleanNote(action.note).trim()
    if (text) action.note = text
    else delete action.note
  }
  if (validSocialAction(action)) return action
}

export function parseConsent(raw: unknown, id: string): string[] {
  if (
    !Array.isArray(raw) ||
    raw.length > SOCIAL_LIMIT ||
    !raw.every(accountId) ||
    raw.includes(id) ||
    new Set(raw).size !== raw.length
  )
    throw Error('Invalid friend list')
  return raw
}

export type Relation = 'request' | 'accept' | 'decline' | 'cancel' | 'remove' | 'forget'

// Each mutual friendship consumes a slot in both directions. Accepting an
// incoming request is allowed even when a legacy inbox exceeds the new cap.
export function decideConsent(
  kind: Relation,
  sent: boolean,
  received: boolean,
  sentCount: number,
  otherReceivedCount: number,
): { error: SocialError } | { change: 'request' | 'befriend' | 'delete' | 'none' } {
  const both = sent && received
  if (kind === 'request' || kind === 'accept') {
    if (both) return { error: 'already_friends' }
    if (kind === 'accept' && !received) return { error: 'not_found' }
    if (sent) return { error: 'already_pending' }
    if (sentCount >= SOCIAL_LIMIT || (!received && otherReceivedCount >= SOCIAL_LIMIT))
      return { error: 'limit_reached' }
    return { change: received ? 'befriend' : 'request' }
  }
  if (kind === 'remove' && !both) return { error: 'not_friends' }
  if ((kind === 'cancel' && (!sent || both)) || (kind === 'decline' && (!received || both)))
    return { error: 'not_found' }
  return { change: kind === 'forget' && !sent ? 'none' : 'delete' }
}

export interface Mail {
  day: number
  paid: number
  claims: number
  targets: string[]
  sent: Gift[]
  received: Gift[]
}

const limit = (n: number, max: number) => Number.isSafeInteger(n) && n >= 0 && n <= max
const history = 40
const coinLimit = 4096

export function parseMailbox(raw: unknown | undefined, id: string, now: number): Mail {
  const day = utcDay(now)
  const value: Mail = raw === undefined
    ? { day, paid: 0, claims: 0, targets: [], sent: [], received: [] }
    : (raw as Mail)
  if (
    !value ||
    Object.keys(value).length !== 6 ||
    !limit(value.day, Number.MAX_SAFE_INTEGER) ||
    !limit(value.paid, DAILY_GIFTS) ||
    !limit(value.claims, DAILY_CLAIMS) ||
    !Array.isArray(value.targets) ||
    !value.targets.every(accountId) ||
    new Set(value.targets).size !== value.targets.length ||
    value.targets.includes(id) ||
    !Array.isArray(value.sent) ||
    value.sent.length > history ||
    !value.sent.every(validGift) ||
    !Array.isArray(value.received) ||
    !value.received.every(validGift) ||
    new Set([...value.received, ...value.sent].map((g) => g.id)).size !==
      value.received.length + value.sent.length
  )
    throw Error('Invalid gift record')
  return day > value.day ? { ...value, day, paid: 0, claims: 0, targets: [] } : value
}

export function deliver(
  out: Mail,
  box: Mail,
  from: string,
  to: string,
  other: string,
  action: SocialAction,
  at: number,
  id: string,
): SocialError | undefined {
  const base = { id, at, opened: false, name: from }
  let gift: Gift
  if (action.kind === 'gift') {
    if (out.paid >= DAILY_GIFTS) return 'daily_limit'
    out.paid++
    gift = { ...base, kind: 'cosmetic', item: action.item, ...(action.note && { note: action.note }) }
  } else {
    if (out.targets.includes(other)) return 'already_sent'
    if (
      out.targets.length >= coinLimit ||
      box.received.filter((g) => !g.opened && g.kind === 'coins').length >= coinLimit
    )
      return 'limit_reached'
    out.targets.push(other)
    gift = { ...base, kind: 'coins' }
  }
  box.received.unshift(gift)
  out.sent.unshift({ ...gift, name: to })
  out.sent.splice(history)
}

export function trimHistory(mail: Mail) {
  let seen = 0
  mail.received = mail.received.filter((gift) => !gift.opened || ++seen <= history)
}
