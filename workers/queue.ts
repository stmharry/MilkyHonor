import { DurableObject } from 'cloudflare:workers'
import { Queue, type QueueState } from '../server/queue.ts'
import type { Peer } from '../server/rooms.ts'
import type { QueueLink, QueuePeer, QueueRequest, QueueResult, QueueView } from './queue-contract.ts'
import { release } from './release.ts'
import { putState, readState } from './state.ts'

interface Checkpoint {
  id: string
  state: QueueState
  result: QueueResult
}

type ProxyPeer = Peer & QueuePeer
const peerId = (peer: Peer) => (peer as ProxyPeer).id
const identity = (accountId?: string, guestKey?: string) =>
  accountId ?? (guestKey ? 'guest:' + guestKey : undefined)

function mergeStrike(
  state: QueueState,
  owner: string | { peer: string },
  strike: { expires: number; until: number },
) {
  const local = state.strikes.find(([key]) =>
    typeof owner === 'string' ? key === owner : typeof key !== 'string' && key.peer === owner.peer,
  )
  if (!local) state.strikes.push([owner, strike])
  else if (strike.expires > local[1].expires) local[1] = strike
  else if (strike.expires === local[1].expires) local[1].until = Math.max(local[1].until, strike.until)
}

function snapshot(queue: Queue, peers: Map<string, ProxyPeer>, now: number, next: number) {
  // invitation() allocates a membership key lazily. Persist it in this same step.
  const invites = new Map<string, QueueLink['invite']>()
  for (const peer of peers.values()) {
    const invite = queue.invitation(peer)
    if (invite) invites.set(peer.id, invite)
  }
  const state = queue.exportState(peerId)
  const links: QueueLink[] = []
  function link(members: QueueState['waiting'][number]['members'], party?: string) {
    for (const { peer, accountId, guestKey } of members) {
      const entry: QueueLink = { peer }
      const id = identity(accountId, guestKey)
      if (id) entry.identity = id
      if (party) entry.party = party
      const invite = invites.get(peer)
      if (invite) entry.invite = invite
      links.push(entry)
    }
  }
  for (const party of state.parties) link(party.members, party.invite.code)
  for (const ticket of state.waiting) link(ticket.members)
  for (const check of state.checks) for (const ticket of check.tickets) link(ticket.members)

  const strikes: QueueView['strikes'] = []
  state.strikes = state.strikes.filter(([, strike]) => strike.expires > now)
  for (const [key, strike] of state.strikes)
    strikes.push({ identity: typeof key === 'string' ? key : 'peer:' + key.peer, ...strike })
  const view: QueueView = {
    links,
    counts: queue.counts(),
    next: Number.isFinite(next) ? next : null,
    previous: state.previous.map(([id]) => id),
    strikes,
  }
  return { state, view }
}

export class QueueDO extends DurableObject {
  revision(): string {
    return release.revision
  }

  step({ id, action, peers, blockedCodes }: QueueRequest): QueueResult {
    const saved = readState<Checkpoint>(this.ctx.storage, 'queue')
    if (saved?.id === id) return saved.result

    const now = Date.now()
    const replies: QueueResult['replies'] = []
    const matches: QueueResult['matches'] = []
    const penalties: QueueResult['penalties'] = []
    const connected = new Map<string, ProxyPeer>()
    for (const { id, accountId, handle } of peers) {
      connected.set(id, {
        id,
        accountId,
        handle,
        send(data) {
          if (typeof data !== 'string') throw Error('Expected a queue message')
          replies.push({ peer: id, message: data })
        },
        buffered: () => 0,
        close() {},
      })
    }
    const queue = new Queue({
      epoch: () => now,
      blockedCodes: new Set(blockedCodes),
      penalize: (account, until) => penalties.push({ accountId: account, until }),
      launch({ mode, difficulty, matchId, players, tickets }) {
        matches.push({
          mode,
          difficulty,
          matchId,
          players: players.map(({ peer, ...pick }) => ({ ...pick, peer: peerId(peer) })),
          parties: tickets.filter((t) => t.party).map((t) => t.members.map((m) => peerId(m.peer))),
        })
        return true
      },
    })

    // An adoption can seed a new shard only. Rebuild every step with the current
    // peers so a disappeared connection or changed account loses its old seat.
    const prior = saved?.state ?? (action.type === 'adopt' ? action.state : queue.exportState(peerId))
    const actor = 'peer' in action ? connected.get(action.peer) : undefined
    if (actor && action.type === 'command' && action.strike && action.strike.expires > now) {
      const { command, strike } = action
      if (command.type === 'queue:join' || command.type === 'queue:party')
        mergeStrike(prior, identity(actor.accountId, command.guestKey) ?? { peer: actor.id }, strike)
    }
    queue.importState(prior, (key) => connected.get(key))
    switch (action.type) {
      case 'command':
        if (actor) queue.handle(actor, action.command, now, action.ranked)
        break
      case 'disconnect':
        if (actor) queue.disconnect(actor, now)
        break
      case 'complete':
        queue.complete(action.matchId)
        break
      case 'rename':
        queue.rename(action.accountId, action.handle)
        break
    }
    const next = queue.update(now)
    const { state, view } = snapshot(queue, connected, now, next)
    const result = { view, replies, matches, penalties }
    // Lobby serializes operations and retries the last one until acknowledged.
    putState(this.ctx.storage, 'queue', { id, state, result } satisfies Checkpoint)
    return result
  }
}
