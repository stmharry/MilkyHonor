import { randomUUID } from 'node:crypto'
import {
  INVITE_MS,
  type Destination,
  type Presence,
  type RoomInvite,
  type SocialError,
} from '../src/social.ts'
import type { Queue } from './queue.ts'
import type { Peer } from './rooms.ts'

const leaseMs = 25_000
const maxLeases = 4096
const maxInvites = 4096

type Pending<K = string | symbol> = { from: string; to: string; key: K; expires: number }
type Name = (id: string) => string | undefined

export interface PresenceRooms {
  presence(peer: Peer): Presence | undefined
  invitation(peer: Peer): { key: string | symbol; destination: Destination } | undefined
}

export interface PresenceState {
  version: 1
  leases: [string, number][]
  pending: [string, Pending<string>][]
}

/** Host-local only. The account layer checks mutual friendship under its locks.
 * A pending invite retains neither a socket nor a room, just the membership key. */
export class LivePresence {
  private peers = new Map<Peer, string | undefined>()
  private leases = new Map<string, number>()
  private pending = new Map<string, Pending>()

  constructor(
    private rooms: PresenceRooms,
    private queue: Queue,
    private now = Date.now,
  ) {}

  // Live connections are registered separately with connect(). LAN room
  // symbols are valid only for the lifetime of the owning Rooms instance.
  exportInvitations(): PresenceState['pending'] {
    const pending: PresenceState['pending'] = []
    for (const [id, invite] of this.pending) {
      if (typeof invite.key === 'string') pending.push([id, { ...invite, key: invite.key }])
    }
    return pending
  }

  exportState(_peerKey?: (peer: Peer) => string): PresenceState {
    return { version: 1, leases: [...this.leases], pending: this.exportInvitations() }
  }

  importState(state: PresenceState, _resolve?: (id: string) => Peer | undefined) {
    if (state.version !== 1) throw Error('Unsupported presence state')
    this.leases = new Map(state.leases)
    this.pending = new Map(structuredClone(state.pending))
  }

  connect(peer: Peer) {
    this.peers.set(peer, peer.accountId)
  }

  disconnect(peer: Peer) {
    this.peers.delete(peer)
  }

  private *connections(id: string) {
    for (const [peer, owner] of this.peers) {
      // The socket token is fixed. Use its first resolved identity as an
      // index only, and check the live session for revocation or expiry.
      if (owner && owner !== id) continue
      const current = peer.accountId
      if (!owner && current) this.peers.set(peer, current)
      if (current === id) yield peer
    }
  }

  pulse(id: string) {
    const now = this.now()
    this.leases.delete(id)
    for (const [account, until] of this.leases) {
      if (until > now && this.leases.size < maxLeases) break
      this.leases.delete(account)
    }
    this.leases.set(id, now + leaseMs)
  }

  forget(id: string) {
    this.leases.delete(id)
  }

  status(id: string): Presence {
    let result: Presence = (this.leases.get(id) ?? 0) > this.now() ? 'online' : 'offline'
    for (const peer of this.connections(id)) {
      const state = this.rooms.presence(peer) ?? this.queue.presence(peer)
      if (state === 'match') return state
      if (state === 'queue' || (state === 'lobby' && result !== 'queue')) result = state
      else if (result === 'offline') result = 'online'
    }
    return result
  }

  private *open(id: string) {
    for (const peer of this.connections(id)) {
      const seat = this.rooms.invitation(peer) ?? this.queue.invitation(peer)
      if (!seat) continue
      // A structural room adapter may hold additional private routing data.
      const { kind, code, mode } = seat.destination
      const destination: Destination =
        kind === 'room' ? { kind: 'room', code, mode } : { kind: 'party', code, mode }
      yield { key: seat.key, destination }
    }
  }

  destination(id: string): Destination | null {
    for (const seat of this.open(id)) return seat.destination
    return null
  }

  invite(id: string, other: string, target: 'room' | 'party', code: string): SocialError | undefined {
    if (id === other) return 'self'
    const seat = [...this.open(id)].find(({ destination: d }) => d.kind === target && d.code === code)
    if (!seat) return 'no_room'
    const status = this.status(other)
    if (status === 'offline') return 'offline'
    if (status !== 'online') return 'busy'
    const now = this.now()
    for (const [key, invite] of this.pending) {
      if (invite.expires <= now) this.pending.delete(key)
      else if (invite.from === id && invite.to === other) {
        if (invite.key === seat.key) return 'already_sent'
        this.pending.delete(key)
      }
    }
    if (this.pending.size >= maxInvites) return 'rate_limited'
    this.pending.set(randomUUID(), { from: id, to: other, key: seat.key, expires: now + INVITE_MS })
  }

  private read(
    inviteId: string,
    invite: Pending,
    mutual: ReadonlySet<string>,
    name: Name,
  ): RoomInvite | undefined {
    const { from, key, expires } = invite
    if (expires <= this.now() || !mutual.has(from)) return
    const handle = name(from)
    if (!handle) return
    for (const seat of this.open(from)) {
      if (seat.key === key) return { ...seat.destination, id: inviteId, name: handle, expires }
    }
  }

  inbox(id: string, mutual: ReadonlySet<string>, name: Name): RoomInvite[] {
    const list: RoomInvite[] = []
    for (const [key, invite] of this.pending) {
      if (invite.to !== id) continue
      const entry = this.read(key, invite, mutual, name)
      if (entry) list.push(entry)
      else this.pending.delete(key)
    }
    return list.reverse()
  }

  resolve(id: string, inviteId: string, mutual: ReadonlySet<string>, name: Name): RoomInvite | undefined {
    const invite = this.pending.get(inviteId)
    if (invite?.to !== id) return
    this.pending.delete(inviteId)
    return this.read(inviteId, invite, mutual, name)
  }

  dismiss(id: string, inviteId: string) {
    if (this.pending.get(inviteId)?.to === id) this.pending.delete(inviteId)
  }

  remove(id: string, other: string) {
    for (const [key, { from, to }] of this.pending) {
      if ((from === id && to === other) || (from === other && to === id)) this.pending.delete(key)
    }
  }
}
