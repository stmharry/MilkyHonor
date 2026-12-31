import { randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { SocialAction, SocialError } from '../src/social.ts'
import { AccountFiles, directory, friendBytes, loadPrivate, mailBytes } from './account-files.ts'
import { decideConsent, deliver as deliverMail, parseConsent, parseMailbox, type Relation } from './social-rules.ts'

export { accountId, parseSocial, trimHistory } from './social-rules.ts'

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
    return { file, ids: parseConsent(stored ? stored.data : [], id), info: stored?.info }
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

  async change(id: string, other: string, kind: Relation): Promise<SocialError | undefined> {
    const { a, b } = await this.check(id, other)
    const sent = a.ids.includes(other)
    const received = b.ids.includes(id)
    const decision = decideConsent(kind, sent, received, a.ids.length, this.reverse.get(other)?.size ?? 0)
    if ('error' in decision) return decision.error
    if (decision.change === 'none') return
    const writes = []
    if (decision.change === 'request' || decision.change === 'befriend') {
      a.ids.push(other)
      writes.push({ file: a.file, info: a.info, value: a.ids })
    } else {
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

type Inbox = Awaited<ReturnType<typeof mailbox>>

export async function mailbox(dir: string, id: string, now: number) {
  const file = join(dir, 'gifts', id + '.json')
  const stored = await loadPrivate(file, mailBytes)
  return { file, info: stored?.info, value: parseMailbox(stored?.data, id, now) }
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
  return deliverMail(sender.value, receiver.value, from, to, other, action, at, randomUUID())
}
