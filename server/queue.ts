import { randomInt, randomUUID } from 'node:crypto'
import type { QueueCommand, QueueIssue, QueueMode, QueueReply } from '../src/net/queue-types.ts'
import type { Ranked } from '../src/progression.ts'
import type { Entrant, FoundMatch, Ticket } from './matched.ts'
import { matchmake, nextPop } from './matchmaker.ts'
import type { Peer } from './rooms.ts'

interface Ports {
  launch(match: FoundMatch, now: number): boolean
  penalize?(id: string, until: number): void
  epoch?(): number
}

type Party = { code: string; members: Entrant[] }
type Check = { match: FoundMatch; accepted: Set<Peer>; expires: number; deadline: number }
type Strike = { expires: number; until: number }

// A guest normally opens a new socket after a refusal. Never penalize a
// whole LAN or let a guest-supplied value collide with an account ID.
function strikeKey(peer: Peer, accountId?: string, guestKey?: string) {
  return accountId ?? (guestKey ? 'guest:' + guestKey : peer)
}

const readyMs = 12_000
const cooldownMs = 20_000
const repeatWindow = 5 * 60_000
const send = (peer: Peer, reply: QueueReply) => peer.send(JSON.stringify(reply))
const error = (peer: Peer, reason: QueueIssue, retryMs?: number) =>
  send(peer, { type: 'queue:error', reason, retryMs })

function announce(party: Party) {
  const members = party.members.map((m) => m.pick.name)
  party.members.forEach(({ peer, mode }, i) =>
    send(peer, { type: 'queue:party', mode, code: party.code, leader: i === 0, members }),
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
  private accounts = new Set<string>()
  private strikes = new Map<string | Peer, Strike>()
  private epoch: () => number

  constructor(private ports: Ports) {
    this.epoch = ports.epoch ?? Date.now
  }

  linked(peer: Peer): boolean {
    return this.links.has(peer)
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

  private release({ peer, accountId }: Entrant) {
    this.links.delete(peer)
    if (accountId) this.accounts.delete(accountId)
  }

  handle(peer: Peer, command: QueueCommand, now: number, ranked?: Ranked): void {
    const state = this.links.get(peer)
    switch (command.type) {
      case 'queue:resume':
        // Room recovery is authenticated separately by the host.
        return
      case 'queue:cancel':
        this.leave(peer, now, false)
        return
      case 'queue:start':
        if (!state || !('code' in state) || state.members[0].peer !== peer) return error(peer, 'party')
        this.parties.delete(state.code)
        this.enqueue({ members: state.members, since: now })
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
    if (state || (accountId && this.accounts.has(accountId))) return error(peer, 'busy')
    if (command.mode === 'ranked' && (!accountId || !ranked)) return error(peer, 'login')
    if (ranked?.activeMatchCode) return error(peer, 'active')
    const local = this.strikes.get(strikeKey(peer, accountId, command.guestKey))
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
      let party: Party
      if (command.code !== undefined) {
        const invite = this.parties.get(command.code)
        if (!invite || invite.members[0].mode !== mode) return error(peer, 'party')
        if (invite.members.length >= 5) return error(peer, 'full')
        party = invite
      } else {
        if (this.parties.size >= 9000) return error(peer, 'full')
        let code = randomInt(1000, 10_000)
        while (this.parties.has(String(code))) code = code === 9999 ? 1000 : code + 1
        party = { code: String(code), members: [] }
        this.parties.set(party.code, party)
      }
      party.members.push(member)
      this.links.set(peer, party)
      if (accountId) this.accounts.add(accountId)
      announce(party)
    } else {
      if (accountId) this.accounts.add(accountId)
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
      if ('code' in state) {
        if (state.members.length) announce(state)
        else this.parties.delete(state.code)
      } else {
        if (!state.members.length) this.waiting.splice(this.waiting.indexOf(state), 1)
        this.status(member.mode, now)
      }
    }
    if (!disconnected) send(peer, { type: 'queue:cancelled' })
  }

  private decline(member: Entrant, now: number, reason: 'declined' | 'expired') {
    const { accountId, peer } = member
    const key = strikeKey(peer, accountId, member.guestKey)
    for (const [id, strike] of this.strikes) if (strike.expires <= now) this.strikes.delete(id)
    const repeat = this.strikes.has(key)
    this.strikes.set(key, { expires: now + repeatWindow, until: repeat ? now + cooldownMs : 0 })
    if (!repeat) return error(peer, reason)
    if (accountId) this.ports.penalize?.(accountId, this.epoch() + cooldownMs)
    error(peer, 'cooldown', cooldownMs)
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
      if (members.length) {
        const priority = ticket.priority || members.some((m) => check.accepted.has(m.peer))
        this.enqueue({ members, since: ticket.since, priority })
      }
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
    }
  }

  update(now: number): number {
    let next = Infinity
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
