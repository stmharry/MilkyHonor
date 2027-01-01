import { randomInt, randomUUID } from 'node:crypto'
import type { QueueCommand, QueueIssue, QueueMode, QueueReply } from '../src/net/queue-types.ts'
import type { Ranked } from '../src/progression.ts'
import type { Assignment, Entrant, FoundMatch, Ticket } from './matched.ts'
import { matchmake, nextPop } from './matchmaker.ts'
import type { Peer } from './rooms.ts'

interface Ports {
  launch(match: FoundMatch, now: number): boolean
  penalize?(id: string, until: number): void
  epoch?(): number
  blockedCodes?: ReadonlySet<string>
}

export type QueueRanked = Pick<Ranked, 'stars' | 'mmr' | 'activeMatchCode' | 'cooldownUntil'>

// A new invite has a distinct identity even if its four digits are reused.
// Retaining the invite alone cannot keep the party's sockets alive.
type Invite = { code: string; id: string }
type Member = Entrant & { invitation?: string }
type Party = { invite: Invite; members: Member[] }
type FormerParty = { identities: string[]; invite?: Invite }
type PreviousMatch = { mode: QueueMode; parties: FormerParty[]; complete: boolean; expires: number }
type Check = { match: FoundMatch; accepted: Set<Peer>; expires: number; deadline: number }
type Strike = { expires: number; until: number }

type StoredMember = Omit<Member, 'peer'> & { peer: string }
type StoredTicket = Omit<Ticket, 'members'> & { members: StoredMember[] }
type StoredCheck = Pick<Check, 'expires' | 'deadline'> &
  Pick<FoundMatch, 'matchId' | 'mode' | 'difficulty'> & {
    tickets: StoredTicket[]
    players: (Pick<Assignment, 'team' | 'lane'> & { peer: string; ready: boolean })[]
  }

/** Private host snapshot. Peer keys identify connections, never room seat tokens. */
export interface QueueState {
  version: 1
  parties: { invite: Invite; members: StoredMember[] }[]
  waiting: StoredTicket[]
  checks: StoredCheck[]
  previous: [string, PreviousMatch][]
  strikes: [string | { peer: string }, Strike][]
}

// A guest normally opens a new socket after a refusal. Never penalize a
// whole LAN or let a guest-supplied value collide with an account ID.
function identity(accountId?: string, guestKey?: string) {
  return accountId ?? (guestKey ? 'guest:' + guestKey : undefined)
}

const readyMs = 12_000
const partySize = 5
const cooldownMs = 20_000
const repeatWindow = 5 * 60_000
const matchLifetime = 2 * 60 * 60_000
const regroupWindow = 10 * 60_000
const maxPreviousMatches = 256
const send = (peer: Peer, reply: QueueReply) => peer.send(JSON.stringify(reply))
const error = (peer: Peer, reason: QueueIssue, retryMs?: number) =>
  send(peer, { type: 'queue:error', reason, retryMs })

function announce(party: Party) {
  const members = party.members.map((m) => m.pick.name)
  party.members.forEach(({ peer, mode }, i) =>
    send(peer, { type: 'queue:party', mode, code: party.invite.code, leader: i === 0, members }),
  )
}

function found(check: Check, now: number) {
  const { match, accepted, expires, deadline } = check
  for (const { peer } of match.players) {
    send(peer, {
      type: 'queue:found',
      matchId: match.matchId,
      mode: match.mode,
      deadline,
      remainingMs: Math.min(readyMs, Math.ceil(expires - now)),
      total: match.players.length,
      accepted: accepted.size,
      ready: accepted.has(peer),
    })
  }
}

export class Queue {
  private parties = new Map<string, Party>()
  private waiting: Ticket[] = []
  private checks = new Set<Check>()
  // Keep the same identity reservation through party, search and ready check.
  private links = new Map<Peer, Party | Ticket | Check>()
  private reserved = new Set<string>()
  private previous = new Map<string, PreviousMatch>()
  private nextExpiry = Infinity
  private strikes = new Map<string | Peer, Strike>()
  private epoch: () => number

  constructor(private ports: Ports) {
    this.epoch = ports.epoch ?? Date.now
  }

  exportState(peerKey: (peer: Peer) => string): QueueState {
    const member = (m: Member): StoredMember => ({ ...m, peer: peerKey(m.peer) })
    const ticket = (t: Ticket): StoredTicket => ({ ...t, members: t.members.map(member) })
    const strikes: QueueState['strikes'] = []
    for (const [key, strike] of this.strikes)
      strikes.push([typeof key === 'string' ? key : { peer: peerKey(key) }, strike])
    return structuredClone<QueueState>({
      version: 1,
      parties: [...this.parties.values()].map(({ invite, members }) => ({
        invite,
        members: members.map(member),
      })),
      waiting: this.waiting.map(ticket),
      checks: [...this.checks].map(({ match, accepted, expires, deadline }) => ({
        ...match,
        expires,
        deadline,
        tickets: match.tickets.map(ticket),
        players: match.players.map(({ peer, team, lane }) => ({
          peer: peerKey(peer),
          team,
          lane,
          ready: accepted.has(peer),
        })),
      })),
      previous: [...this.previous],
      strikes,
    })
  }

  importState(state: QueueState, resolve: (id: string) => Peer | undefined) {
    if (state.version !== 1) throw Error('Unsupported queue state')
    const { parties, waiting, checks, previous, strikes } = structuredClone(state)
    this.parties.clear()
    this.waiting = []
    this.checks.clear()
    this.links.clear()
    this.reserved.clear()
    this.previous = new Map(previous)
    this.nextExpiry = Infinity
    for (const match of this.previous.values()) this.nextExpiry = Math.min(this.nextExpiry, match.expires)
    this.strikes.clear()
    for (const [key, strike] of strikes) {
      const owner = typeof key === 'string' ? key : resolve(key.peer)
      if (owner !== undefined) this.strikes.set(owner, strike)
    }

    // Rebuild indexes from surviving members. A missing or revoked peer must
    // neither hold a reservation nor pass its accepted seat to another user.
    const restored = new Map<string, Member>()
    const changed = new Set<QueueMode>()
    const member = (stored: StoredMember) => {
      const peer = resolve(stored.peer)
      if (!peer || peer.accountId !== stored.accountId) return []
      const id = identity(stored.accountId, stored.guestKey)
      if (id) this.reserved.add(id)
      const entrant = { ...stored, peer }
      restored.set(stored.peer, entrant)
      return [entrant]
    }
    const ticket = (stored: StoredTicket) => {
      const members = stored.members.flatMap(member)
      if (members.length !== stored.members.length) changed.add(stored.members[0].mode)
      return members.length ? [{ ...stored, members }] : []
    }
    for (const { invite, members } of parties) {
      const party = { invite, members: members.flatMap(member) }
      if (!party.members.length) continue
      this.parties.set(invite.code, party)
      for (const { peer } of party.members) this.links.set(peer, party)
      if (party.members.length !== members.length) announce(party)
    }
    for (const t of waiting.flatMap(ticket)) this.enqueue(t)
    for (const { expires, deadline, matchId, mode, difficulty, ...saved } of checks) {
      const tickets = saved.tickets.flatMap(ticket)
      const players: Assignment[] = []
      const accepted = new Set<Peer>()
      for (const { peer, team, lane, ready } of saved.players) {
        const player = restored.get(peer)
        if (!player) continue
        players.push({ ...player, team, lane })
        if (ready) accepted.add(player.peer)
      }
      if (!players.length) continue
      const match = { matchId, mode, difficulty, tickets, players }
      const check = { match, accepted, expires, deadline }
      if (players.length !== saved.players.length) {
        // An incomplete check needs fresh consent. A deadline that already
        // passed still counts silence as a refusal.
        const now = this.epoch()
        if (now >= deadline) {
          this.requeue(check, now)
          changed.delete(mode) // requeue already published the new count
        } else {
          for (const t of tickets) this.returnTicket(t, accepted)
        }
        continue
      }
      this.checks.add(check)
      for (const { peer } of players) this.links.set(peer, check)
    }
    for (const mode of changed) this.status(mode, this.epoch())
  }

  linked(peer: Peer): boolean {
    return this.links.has(peer)
  }

  presence(peer: Peer) {
    const state = this.links.get(peer)
    if (state) return 'invite' in state ? 'lobby' : 'queue'
  }

  invitation(peer: Peer) {
    const party = this.links.get(peer)
    if (!party || !('invite' in party) || party.members.length >= partySize) return
    const member = party.members.find((m) => m.peer === peer)!
    const key = (member.invitation ??= randomUUID())
    return { key, destination: { kind: 'party' as const, code: party.invite.code, mode: member.mode } }
  }

  rename(id: string, handle: string) {
    // Only a gathering party publishes participant names. Launch resolves
    // each accepted seat's latest identity again, including a long search.
    for (const party of this.parties.values()) {
      const member = party.members.find((m) => m.accountId === id)
      if (member) {
        member.pick.name = handle
        announce(party)
      }
    }
  }

  counts() {
    const counts = { ranked: 0, aram: 0 }
    for (const { members } of this.waiting) counts[members[0].mode] += members.length
    return counts
  }

  private status(mode: QueueMode, now: number) {
    const count = this.counts()[mode]
    for (const ticket of this.waiting) {
      if (ticket.members[0].mode !== mode) continue
      const elapsedMs = Math.floor(now - ticket.since)
      for (const { peer } of ticket.members)
        send(peer, { type: 'queue:status', mode, elapsedMs, count, priority: ticket.priority || undefined })
    }
  }

  private enqueue(ticket: Ticket) {
    this.waiting.push(ticket)
    for (const { peer } of ticket.members) this.links.set(peer, ticket)
  }

  private release({ peer, accountId, guestKey }: Entrant) {
    this.links.delete(peer)
    const id = identity(accountId, guestKey)
    if (id) this.reserved.delete(id)
  }

  private remember(match: FoundMatch) {
    const parties: FormerParty[] = []
    for (const ticket of match.tickets) {
      if (!ticket.party) continue
      const identities = ticket.members
        .map((m) => identity(m.accountId, m.guestKey))
        .filter((id) => id !== undefined)
      if (identities.length) parties.push({ identities })
    }
    if (!parties.length) return
    if (this.previous.size >= maxPreviousMatches) this.previous.delete(this.previous.keys().next().value!)
    const expires = this.epoch() + matchLifetime
    this.previous.set(match.matchId, { mode: match.mode, parties, complete: false, expires })
    this.nextExpiry = Math.min(this.nextExpiry, expires)
  }

  // Only a terminal result opens the window. Repeated settlement must not extend it.
  complete(matchId: string) {
    const match = this.previous.get(matchId)
    const now = this.epoch()
    if (!match || match.complete || now >= match.expires) return
    match.complete = true
    match.expires = now + regroupWindow
    this.nextExpiry = Math.min(this.nextExpiry, match.expires)
  }

  private formerParty(matchId: string, mode: QueueMode, id: string) {
    const match = this.previous.get(matchId)
    if (!match?.complete || match.mode !== mode || this.epoch() >= match.expires) return
    return match.parties.find((p) => p.identities.includes(id))
  }

  private expireMatches(now: number) {
    if (!this.previous.size) return Infinity
    const epoch = this.epoch()
    if (epoch >= this.nextExpiry) {
      this.nextExpiry = Infinity
      for (const [id, match] of this.previous) {
        if (epoch >= match.expires) this.previous.delete(id)
        else this.nextExpiry = Math.min(this.nextExpiry, match.expires)
      }
    }
    return now + (this.nextExpiry - epoch)
  }

  handle(peer: Peer, command: QueueCommand, now: number, ranked?: QueueRanked): void {
    const state = this.links.get(peer)
    switch (command.type) {
      case 'queue:resume':
        // Room recovery is authenticated separately by the host.
        return
      case 'queue:cancel':
        this.leave(peer, now, false)
        return
      case 'queue:start':
        if (!state || !('invite' in state) || state.members[0].peer !== peer) return error(peer, 'party')
        this.parties.delete(state.invite.code)
        for (const member of state.members) delete member.invitation
        this.enqueue({ members: state.members, since: now, party: true })
        this.status(state.members[0].mode, now)
        return
      case 'queue:ready':
        // Late replies must never affect a replacement check.
        if (!state || !('match' in state) || command.matchId !== state.match.matchId) return
        if (now >= state.expires) return this.requeue(state, now)
        if (!command.accept) return this.requeue(state, now, peer)
        if (state.accepted.has(peer)) return
        state.accepted.add(peer)
        found(state, now)
        if (state.accepted.size === state.match.players.length) this.launch(state, now)
        return
    }

    const accountId = peer.accountId
    const id = identity(accountId, command.guestKey)
    if (state || (id && this.reserved.has(id))) return error(peer, 'busy')
    if (command.mode === 'ranked' && (!accountId || !ranked)) return error(peer, 'login')
    if (ranked?.activeMatchCode) return error(peer, 'active')
    const local = this.strikes.get(id ?? peer)
    const retry = Math.max((local?.until ?? 0) - now, (ranked?.cooldownUntil ?? 0) - this.epoch())
    if (retry > 0) return error(peer, 'cooldown', Math.ceil(retry))

    const { mode, pick, primary, secondary, allowBots } = command
    const member: Entrant = {
      peer,
      accountId,
      guestKey: accountId ? undefined : command.guestKey,
      mode,
      pick: { ...pick, name: peer.handle ?? pick.name },
      primary,
      secondary,
      allowBots,
      mmr: ranked?.mmr ?? 1000,
      stars: ranked?.stars ?? 0,
    }
    if (command.type === 'queue:party') {
      let former: FormerParty | undefined
      if (command.regroup !== undefined) {
        if (command.code !== undefined || !id) return error(peer, 'party')
        former = this.formerParty(command.regroup, mode, id)
        if (!former) return error(peer, 'party')
      }
      let party: Party
      const code = former?.invite?.code ?? command.code
      if (code !== undefined) {
        const existing = this.parties.get(code)
        if (
          !existing ||
          existing.members[0].mode !== mode ||
          (former && former.invite?.id !== existing.invite.id)
        )
          return error(peer, 'party')
        if (existing.members.length >= partySize) return error(peer, 'full')
        party = existing
      } else {
        const start = randomInt(1000, 10_000)
        let code = start
        while (this.parties.has(String(code)) || this.ports.blockedCodes?.has(String(code))) {
          code = code === 9999 ? 1000 : code + 1
          if (code === start) return error(peer, 'full')
        }
        const invite = { code: String(code), id: randomUUID() }
        if (former) former.invite = invite
        party = { invite, members: [] }
        this.parties.set(invite.code, party)
      }
      party.members.push(member)
      if (party.members.length === partySize) for (const m of party.members) delete m.invitation
      this.links.set(peer, party)
      if (id) this.reserved.add(id)
      announce(party)
    } else {
      if (id) this.reserved.add(id)
      this.enqueue({ members: [member], since: now })
      this.status(mode, now)
    }
  }

  disconnect(peer: Peer, now: number): void {
    this.leave(peer, now, true)
    this.strikes.delete(peer)
  }

  private leave(peer: Peer, now: number, disconnected: boolean) {
    let state = this.links.get(peer)
    if (state && 'match' in state && now >= state.expires) {
      this.requeue(state, now)
      state = this.links.get(peer)
      if (!state) return
    }
    if (state && 'match' in state) return this.requeue(state, now, peer)
    if (state) {
      const index = state.members.findIndex((m) => m.peer === peer)
      const [member] = state.members.splice(index, 1)
      this.release(member)
      if ('invite' in state) {
        if (state.members.length) announce(state)
        else this.parties.delete(state.invite.code)
      } else {
        if (!state.members.length) this.waiting.splice(this.waiting.indexOf(state), 1)
        this.status(member.mode, now)
      }
    }
    if (!disconnected) send(peer, { type: 'queue:cancelled' })
  }

  private decline(member: Entrant, now: number, reason: 'declined' | 'expired') {
    const { accountId, peer } = member
    const key = identity(accountId, member.guestKey) ?? peer
    for (const [id, strike] of this.strikes) if (strike.expires <= now) this.strikes.delete(id)
    const repeat = this.strikes.has(key)
    this.strikes.set(key, { expires: now + repeatWindow, until: repeat ? now + cooldownMs : 0 })
    if (!repeat) return error(peer, reason)
    if (accountId) this.ports.penalize?.(accountId, this.epoch() + cooldownMs)
    error(peer, 'cooldown', cooldownMs)
  }

  private returnTicket(ticket: Ticket, accepted: Set<Peer>) {
    const priority = ticket.priority || ticket.members.some((m) => accepted.has(m.peer))
    this.enqueue({ ...ticket, priority })
  }

  // An explicit refusal ends the check immediately. Others who have not yet
  // answered keep their place. Only a deadline counts silence as a refusal.
  private requeue(check: Check, now: number, declined?: Peer) {
    this.checks.delete(check)
    for (const ticket of check.match.tickets) {
      const members = ticket.members.filter((member) => {
        const { peer } = member
        if (declined ? peer !== declined : check.accepted.has(peer)) return true
        this.release(member)
        this.decline(member, now, declined ? 'declined' : 'expired')
        return false
      })
      if (members.length) this.returnTicket({ ...ticket, members }, check.accepted)
    }
    this.status(check.match.mode, now)
  }

  private launch(check: Check, now: number) {
    this.checks.delete(check)
    const { match } = check
    const valid = match.players.every((p) => p.peer.accountId === p.accountId)
    for (const player of match.players) this.release(player)
    if (!valid || !this.ports.launch(match, now)) {
      for (const { peer } of match.players) error(peer, valid ? 'offline' : 'login')
    } else this.remember(match)
  }

  update(now: number): number {
    let next = this.expireMatches(now)
    for (const check of this.checks) {
      if (now >= check.expires) this.requeue(check, now)
      else next = Math.min(next, check.expires)
    }
    while (this.waiting.length) {
      const at = nextPop(this.waiting, now)
      if (at > now) return Math.min(next, at)
      const pop = matchmake(this.waiting, now)
      if (!pop) break
      this.waiting = this.waiting.filter((ticket) => !pop.tickets.includes(ticket))
      const check: Check = {
        match: { ...pop, matchId: randomUUID() },
        accepted: new Set(),
        expires: now + readyMs,
        deadline: this.epoch() + readyMs,
      }
      this.checks.add(check)
      for (const { peer } of pop.players) this.links.set(peer, check)
      found(check, now)
      this.status(pop.mode, now)
      next = Math.min(next, check.expires)
    }
    return next
  }
}
