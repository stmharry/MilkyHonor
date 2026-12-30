import { randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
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
import { AccountFiles, directory, friendBytes, loadPrivate, mailBytes } from './account-files.ts'

export const accountId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id)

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

type Relation = 'request' | 'accept' | 'decline' | 'cancel' | 'remove'

// Every version stores a player's explicit consent as a private list of IDs.
// Reconstruct the reverse edges once, without rewriting the originals. Two
// edges make a friendship and one makes a request, even on pre-upgrade files.
export class Relationships {
  private ready?: Promise<void>
  private forward = new Map<string, Set<string>>()
  private reverse = new Map<string, Set<string>>()
  constructor(
    private dir: string,
    private files: AccountFiles,
  ) {}

  private async load(id: string) {
    const file = join(this.dir, 'friends', id + '.json')
    const stored = await loadPrivate(file, friendBytes)
    const ids = stored ? stored.data : []
    if (
      !Array.isArray(ids) ||
      ids.length > SOCIAL_LIMIT ||
      !ids.every(accountId) ||
      ids.includes(id) ||
      new Set(ids).size !== ids.length
    )
      throw Error('Invalid friend list')
    return { file, ids: ids as string[], info: stored?.info }
  }

  private index(id: string, ids: string[]) {
    for (const other of this.forward.get(id) ?? []) {
      const group = this.reverse.get(other)
      group?.delete(id)
      if (!group?.size) this.reverse.delete(other)
    }
    this.forward.set(id, new Set(ids))
    for (const other of ids) {
      const group = this.reverse.get(other) ?? new Set<string>()
      group.add(id)
      this.reverse.set(other, group)
    }
  }

  private async hydrate() {
    await directory(this.dir)
    const dir = join(this.dir, 'friends')
    await directory(dir)
    for (const filename of await readdir(dir)) {
      if (!/^[a-f0-9]{24}\.json$/.test(filename)) continue
      const id = filename.slice(0, -5)
      const list = await this.load(id)
      this.index(id, list.ids)
    }
  }

  start() {
    return (this.ready ??= this.hydrate().catch((error) => {
      this.ready = undefined
      this.forward.clear()
      this.reverse.clear()
      throw error
    }))
  }

  async consent(id: string) {
    await directory(this.dir)
    return (await this.load(id)).ids
  }

  mutual(id: string, other: string) {
    return !!this.forward.get(id)?.has(other) && !!this.reverse.get(id)?.has(other)
  }

  list(id: string) {
    const sent = this.forward.get(id) ?? new Set<string>()
    const received = this.reverse.get(id) ?? new Set<string>()
    return {
      friends: new Set([...sent].filter((other) => received.has(other))),
      incoming: [...received].filter((other) => !sent.has(other)),
      outgoing: [...sent].filter((other) => !received.has(other)),
    }
  }

  // Caller holds both wallet locks. Recheck the two directions before
  // changing or spending anything. Keep the old POST idempotent by ID.
  async check(id: string, other: string) {
    await directory(this.dir)
    const [a, b] = await Promise.all([this.load(id), this.load(other)])
    for (const [owner, ids] of [
      [id, a.ids],
      [other, b.ids],
    ] as const) {
      const indexed = this.forward.get(owner)
      if ((indexed?.size ?? 0) !== ids.length || ids.some((key) => !indexed?.has(key)))
        throw Error('Friend list changed outside host')
    }
    return { a, b }
  }

  async change(id: string, other: string, kind: Relation | 'forget'): Promise<SocialError | undefined> {
    const { a, b } = await this.check(id, other)
    const sent = a.ids.includes(other)
    const received = b.ids.includes(id)
    const both = sent && received
    const writes = []
    if (kind === 'request' || kind === 'accept') {
      if (both) return 'already_friends'
      if (kind === 'accept' && !received) return 'not_found'
      if (sent) return 'already_pending'
      if (a.ids.length >= SOCIAL_LIMIT || (!received && (this.reverse.get(other)?.size ?? 0) >= SOCIAL_LIMIT))
        return 'limit_reached'
      a.ids.push(other)
      writes.push({ file: a.file, info: a.info, value: a.ids })
    } else {
      if (kind === 'remove' && !both) return 'not_friends'
      if ((kind === 'cancel' && (!sent || both)) || (kind === 'decline' && (!received || both)))
        return 'not_found'
      if (kind === 'forget' && !sent) return
      if (sent) {
        a.ids.splice(a.ids.indexOf(other), 1)
        writes.push({ file: a.file, info: a.info, value: a.ids })
      }
      if (received) {
        b.ids.splice(b.ids.indexOf(id), 1)
        writes.push({ file: b.file, info: b.info, value: b.ids })
      }
    }
    await this.files.commit(writes)
    this.index(id, a.ids)
    this.index(other, b.ids)
  }
}

interface Mail {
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
type Inbox = Awaited<ReturnType<typeof mailbox>>

export async function mailbox(dir: string, id: string, now: number) {
  const file = join(dir, 'gifts', id + '.json')
  const stored = await loadPrivate(file, mailBytes)
  const day = utcDay(now)
  const value: Mail = stored
    ? (stored.data as Mail)
    : { day, paid: 0, claims: 0, targets: [], sent: [], received: [] }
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
  if (day > value.day) Object.assign(value, { day, paid: 0, claims: 0, targets: [] })
  return { file, info: stored?.info, value }
}

export function deliver(
  sender: Inbox,
  receiver: Inbox,
  from: string,
  to: string,
  other: string,
  action: SocialAction,
  at: number,
): SocialError | undefined {
  const out = sender.value
  const box = receiver.value
  const base = { id: randomUUID(), at, opened: false, name: from }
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
