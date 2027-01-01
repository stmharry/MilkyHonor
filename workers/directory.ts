import { capacity } from './capacity.ts'
import { generateRoomCode } from '../server/room-code.ts'
import { validCode } from '../src/net/wire.ts'
import type { Online } from '../server/online.ts'
import type { Peer } from '../server/rooms.ts'
import type { Destination, Presence } from '../src/social.ts'
import { D1Accounts } from './accounts.ts'
import { database, type DatabaseEnv } from './db.ts'
import { fault, type RoomNotice, type Route, type Summary } from './transport.ts'
import { ipKey, type LocationHint } from './visitors.ts'

interface Entry extends RoomNotice {
  owners: string[]
  fencedUntil: number
  updatedAt: number
  since: number
  expires: number
}
type StoredEntry = Omit<Entry, 'owners'> & { owner?: string; owners?: string[] }
interface Projection {
  phase: Presence
  invite?: { key: string; destination: Destination }
}

// Reserve the owner's entire possible lifetime before the first upgrade.
// A late heartbeat or a temporarily unavailable directory cannot prematurely
// make a still-running room's Worker eligible for replacement.
const fence = 130 * 60_000
const admit = 30_000
const margin = 30_000
const name = (code: string) => 'room:' + code
export const routeOf = ({ code, generation, slot, locationHint }: Route): Route =>
  ({ code, generation, slot, ...(locationHint && { locationHint }) })

export class Directory {
  private readonly rooms = new Map<string, Entry>()
  private readonly pending = new Set<string>()
  private readonly creating = new Map<string, string[]>()
  private readonly views = new Map<Peer, Projection>()
  private readonly members = new Map<string, Peer[]>()
  private online!: Online

  constructor(
    private ctx: DurableObjectState,
    private env: DatabaseEnv,
    private readonly maxRooms = capacity({}).rooms,
    private readonly length: 4 | 5 | 6 = 4,
  ) {
    for (const [, { owner, owners, ...item }] of ctx.storage.kv.list<StoredEntry>({ prefix: 'room:' })) {
      // Older custom rooms stored one address. Older queue rooms had no owner.
      this.rooms.set(item.code, { ...item, owners: owners ?? (owner ? [ipKey(owner)] : []) })
    }
  }

  connect(online: Online) {
    this.online = online
    for (const entry of this.rooms.values()) this.project(entry)
  }

  private project(entry: Entry) {
    this.forget(entry.code)
    const summary = entry.summary
    if (!summary || summary.channel.phase === 'finished') return
    const { code, mode, phase } = summary.channel
    const peers: Peer[] = []
    for (const seat of summary.members) {
      const peer: Peer = { accountId: seat.id, send() {}, close() {}, buffered: () => 0 }
      const view: Projection = { phase }
      if (seat.invite) view.invite = { key: seat.invite, destination: { kind: 'room', mode, code } }
      this.views.set(peer, view)
      this.online.presence.connect(peer)
      peers.push(peer)
    }
    this.members.set(code, peers)
  }

  private forget(code: string) {
    for (const peer of this.members.get(code) ?? []) {
      this.views.delete(peer)
      this.online.presence.disconnect(peer)
    }
    this.members.delete(code)
  }

  presence(peer: Peer) {
    return this.views.get(peer)?.phase
  }
  invitation(peer: Peer) {
    return this.views.get(peer)?.invite
  }
  activeMatch(id: string) {
    for (const { code, summary } of this.rooms.values())
      if (summary?.queue === 'ranked' && summary.channel.phase !== 'finished' && summary.accounts.includes(id))
        return code
  }

  counts() {
    const counts = { a: 0, b: 0 }
    for (const entry of this.rooms.values()) counts[entry.slot]++
    return counts
  }

  byAccount(id: string) {
    return [...this.rooms.values()]
      .filter(({ summary }) => summary?.accounts.includes(id) || summary?.members.some((m) => m.id === id))
      .map(routeOf)
  }

  next() {
    let next = Infinity
    for (const r of this.rooms.values()) next = Math.min(next, r.expires)
    return next
  }

  list() {
    return [...this.rooms.values()].flatMap(({ summary }) => (summary && !summary.queue ? [summary.channel] : []))
  }

  watch() {
    let match: Entry | undefined, lobby: Entry | undefined
    for (const entry of this.rooms.values()) {
      const { summary, since } = entry
      if (!summary || summary.queue) continue
      if (summary.channel.phase === 'match' && (!match || match.since < since)) match = entry
      if (summary.channel.phase === 'lobby' && (!lobby || lobby.since < since)) lobby = entry
    }
    return match ?? lobby
  }

  lookup(code: string) {
    if (!validCode(code)) return
    const entry = this.rooms.get(code)
    return entry && routeOf(entry)
  }

  reserve(source: string | ReadonlySet<string>): string | undefined {
    const { rooms, creating } = this
    // Count a shared network once per room, including allocations awaiting D1.
    const owners = typeof source === 'string' ? [ipKey(source)] : [...source]
    if (!owners.length || rooms.size + creating.size >= this.maxRooms) return
    for (const network of owners) {
      let count = 0
      for (const entry of rooms.values()) if (entry.owners.includes(network)) count++
      for (const pending of creating.values()) if (pending.includes(network)) count++
      if (count >= 3) return
    }
    let code: string
    do {
      code = generateRoomCode(this.length)
    } while (rooms.has(code) || creating.has(code) || this.pending.has(code))
    creating.set(code, owners)
    return code
  }

  async allocate(code: string, locationHint?: LocationHint): Promise<Route> {
    const generation = crypto.randomUUID()
    const owners = this.creating.get(code)
    if (!owners) throw Error('Room was not reserved')
    try {
      // Selecting the slot and inserting the fence is one SQLite statement.
      // A concurrent deploy sees either this lease or the next generation.
      const fencedUntil = Date.now() + fence
      const row = await database(this.env)
        .prepare(
          `INSERT INTO room_leases(code, generation, slot, expires)
        SELECT ?, ?, value, ? FROM runtime_state WHERE key = 'ACTIVE_ROOM_SLOT'
        ON CONFLICT(code) DO UPDATE SET generation=excluded.generation, slot=excluded.slot, expires=excluded.expires
        WHERE room_leases.expires <= ? RETURNING slot`,
        )
        .bind(code, generation, fencedUntil, Date.now())
        .first<{ slot: 'a' | 'b' }>()
      if (!row || (row.slot !== 'a' && row.slot !== 'b')) throw Error('Allocation unavailable')
      const now = Date.now()
      const route = { code, generation, slot: row.slot, ...(locationHint && { locationHint }) }
      this.store({ ...route, owners, fencedUntil, serial: 0, updatedAt: now, since: now, expires: now + admit })
      return route
    } finally {
      this.creating.delete(code)
    }
  }

  private store(entry: Entry) {
    this.rooms.set(entry.code, entry)
    this.ctx.storage.kv.put(name(entry.code), entry)
    this.project(entry)
  }

  async notice(report: RoomNotice): Promise<void> {
    const { code, generation, slot, serial, summary } = report
    const entry = this.rooms.get(code)
    if (!entry || entry.generation !== generation || entry.slot !== slot || entry.serial >= serial) return
    if (!summary) return this.release(entry)
    const now = Date.now()
    const since = entry.summary?.channel.phase === summary.channel.phase ? entry.since : now
    const expires = summary.expires + margin
    const update = { ...entry, serial, summary, updatedAt: now, since, expires }
    // Compare to the durable fence, never to the last keystroke. A lobby can
    // be extended in many small steps, then launch a full-length match.
    if (expires + 35 * 60_000 > entry.fencedUntil) {
      await this.extend(code, generation, expires)
      update.fencedUntil = expires + 100 * 60_000
      if (this.rooms.get(code) !== entry) return this.notice(report)
    }
    this.store(update)
  }

  private async extend(code: string, generation: string, expires: number) {
    await database(this.env)
      .prepare('UPDATE room_leases SET expires=max(expires, ?) WHERE code=? AND generation=?')
      .bind(expires + 100 * 60_000, code, generation)
      .run()
  }

  private async release(entry: Entry) {
    const { code, generation } = entry
    this.pending.add(code)
    this.forget(code)
    this.rooms.delete(code)
    this.ctx.storage.kv.delete(name(code))
    try {
      const db = database(this.env)
      await db.prepare('DELETE FROM room_leases WHERE code=? AND generation=?').bind(code, generation).run()
      if (entry.summary?.queue === 'ranked') {
        const accounts = new D1Accounts(db)
        for (const id of entry.summary.accounts) await accounts.clearActive(id, code)
      }
    } catch {
      // A failed delete leaves a conservative fence in place until expiry.
      fault('directory.release')
    } finally {
      this.pending.delete(code)
    }
  }

  prune() {
    for (const entry of this.rooms.values()) if (entry.expires <= Date.now()) this.ctx.waitUntil(this.release(entry))
  }

  async slot() {
    const slot = await database(this.env).prepare("SELECT value FROM runtime_state WHERE key='ACTIVE_ROOM_SLOT'").first('value')
    if (slot !== 'a' && slot !== 'b') throw Error('No active slot')
    return slot
  }
}
