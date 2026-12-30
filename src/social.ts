import { prices, isReward, type Cosmetic } from './meta/cosmetics.ts'
import type { Mode } from './sim/types.ts'

export const SOCIAL_LIMIT = 100
export const COIN_GIFT = 20
export const DAILY_CLAIMS = 5
export const DAILY_GIFTS = 5
export const NOTE_LIMIT = 60
export const INVITE_MS = 60_000

export function cleanNote(value: string) {
  const text = value
    .replace(/[<>&\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]/gu, '')
    .replace(/[a-f\d]{24,}/gi, '')
  return [...text].slice(0, NOTE_LIMIT).join('')
}

export function giftable(item: unknown): item is Cosmetic {
  return (
    typeof item === 'string' &&
    Object.hasOwn(prices, item) &&
    prices[item as Cosmetic] > 0 &&
    !isReward(item as Cosmetic)
  )
}
export const giftItems = Object.keys(prices).filter(giftable)
export type Presence = 'online' | 'lobby' | 'queue' | 'match' | 'offline'
export interface FriendCard {
  name: string
  status: Presence
  stars: number
  dailySent: boolean
}
export type Destination =
  { kind: 'room'; code: string; mode: Mode } | { kind: 'party'; code: string; mode: 'ranked' | 'aram' }
export type RoomInvite = Destination & { id: string; name: string; expires: number }
export type Gift = { id: string; name: string; at: number; opened: boolean } & (
  { kind: 'coins' } | { kind: 'cosmetic'; item: Cosmetic; note?: string }
)
export interface SocialState {
  revision: number
  friends: FriendCard[]
  incoming: string[]
  outgoing: string[]
  received: Gift[]
  sent: Gift[]
  invites: RoomInvite[]
  destination: Destination | null
  claimsLeft: number
  giftsLeft: number
}
type Named = 'request' | 'accept' | 'decline' | 'cancel' | 'remove' | 'coins' | 'owned'
type ById = 'open' | 'claim' | 'dismiss' | 'join'
export type SocialAction =
  | { [K in Named]: { kind: K; name: string } }[Named]
  | { kind: 'owners'; item: Cosmetic }
  | { kind: 'gift'; name: string; item: Cosmetic; note?: string }
  | { [K in ById]: { kind: K; id: string } }[ById]
  | { kind: 'claimAll'; ids: string[] }
  | { kind: 'invite'; name: string; code: string; target: 'party' | 'room' }
export const socialErrors = [
  'not_found',
  'self',
  'already_friends',
  'already_pending',
  'limit_reached',
  'not_friends',
  'invalid',
  'owned',
  'insufficient',
  'daily_limit',
  'already_sent',
  'offline',
  'no_room',
  'expired',
  'rate_limited',
  'unavailable',
  'login',
  'handle_required',
  'busy',
] as const
export type SocialError = (typeof socialErrors)[number]
export type SocialReply =
  | { ok: false; error: SocialError }
  | {
      ok: true
      state: SocialState
      owned?: Cosmetic[]
      owners?: string[]
      claimed?: number
      invite?: RoomInvite
    }
