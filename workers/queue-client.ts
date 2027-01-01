import type { QueueState } from '../server/queue.ts'
import type { Peer } from '../server/rooms.ts'
import { initialRanked } from '../server/season.ts'
import type { QueueCommand, QueueIssue } from '../src/net/queue-types.ts'
import type { Ranked, RankedStatus } from '../src/progression.ts'
import { D1Accounts } from './accounts.ts'
import { database, type DatabaseEnv } from './db.ts'
import type { SocketPeer } from './peer.ts'
import type { QueueDO } from './queue.ts'
import type { QueueAction, QueueMatch, QueuePeer, QueueRequest, QueueView } from './queue-contract.ts'
import { queueShard, queueStub, type Shard } from './queue-routing.ts'
import { putState, readState } from './state.ts'
import { fault } from './transport.ts'

type Pending = { shard: Shard; request: QueueRequest }
type Routing = { views: [Shard, QueueView][]; pending?: Pending }
type Command = Extract<QueueAction, { type: 'command' }>
interface Ports {
  linked(peer: SocketPeer): boolean
  activeMatch(id: string): string | undefined
  rejoin(peer: SocketPeer): boolean
  launch(match: QueueMatch, shard: Shard, peers: Map<string, SocketPeer>): void
  schedule(at: number): void
}

function issue(peer: Peer, reason: QueueIssue) {
  peer.send(JSON.stringify({ type: 'queue:error', reason }))
}

function project(peer: SocketPeer): QueuePeer {
  return { id: peer.id, accountId: peer.accountId, handle: peer.handle }
}

// LobbyDO holds the sockets and a routing view. Only QueueDO owns the actual
// tickets, parties, solver and ready checks. Never pass an attachment to it.
export class QueueClient {
  private readonly views: Map<Shard, QueueView>
  private readonly admissions = new Map<SocketPeer, symbol>()
  private pending?: Pending
  private legacy?: QueueState
  private tail = Promise.resolve()
  private retryMs = 1000

  constructor(
    private ctx: DurableObjectState,
    private env: DatabaseEnv & { QUEUE_MODE?: string },
    private peers: Map<WebSocket, SocketPeer>,
    private ports: Ports,
  ) {
    const saved = readState<Routing>(ctx.storage, 'routing')
    this.views = new Map(saved?.views)
    this.pending = saved?.pending
    if (!saved) this.legacy = readState<QueueState>(ctx.storage, 'queue')
  }

  restore() {
    const old = this.legacy
    if (old && ![old.parties, old.waiting, old.checks, old.strikes, old.previous].some((a) => a.length)) {
      putState(this.ctx.storage, 'queue', undefined)
      this.legacy = undefined
    }
    if (this.legacy || this.pending || this.views.size) this.ctx.waitUntil(this.tick())
  }

  private live() {
    const peers = new Map<string, SocketPeer>()
    for (const p of this.peers.values())
      if (p.ws.readyState === 1 && (!p.state.client.accountId || p.accountId)) peers.set(p.id, p)
    return peers
  }

  private find(id: string) {
    for (const [shard, view] of this.views) {
      const link = view.links.find((l) => l.peer === id)
      if (link) return { shard, link }
    }
  }

  linked(peer: SocketPeer) {
    return (
      this.admissions.has(peer) ||
      !!this.find(peer.id) ||
      (this.pending?.request.action.type === 'command' && this.pending.request.action.peer === peer.id)
    )
  }

  presence(peer: Peer) {
    const found = this.find((peer as SocketPeer).id)
    if (found) return found.link.party ? ('lobby' as const) : ('queue' as const)
  }

  invitation(peer: Peer) {
    return this.find((peer as SocketPeer).id)?.link.invite
  }

  private async current(id: string): Promise<Ranked> {
    const snapshot = await new D1Accounts(database(this.env)).read(id)
    const ranked = { ...(snapshot.ranked ?? initialRanked()) }
    // A stale persisted code alone is never sufficient for a rejoin.
    const code = this.ports.activeMatch(id)
    if (code) ranked.activeMatchCode = code
    else delete ranked.activeMatchCode
    return ranked
  }

  async status(id?: string): Promise<RankedStatus> {
    const ranked = id ? await this.current(id) : undefined
    const queues = { ranked: 0, aram: 0 }
    for (const { counts } of this.views.values()) {
      queues.ranked += counts.ranked
      queues.aram += counts.aram
    }
    return { queues, ranked, activeMatchCode: ranked?.activeMatchCode }
  }

  private checkpoint() {
    putState(this.ctx.storage, 'routing', { views: [...this.views], pending: this.pending } satisfies Routing)
  }

  // At most one in-flight operation. Persist its UUID before crossing the RPC
  // boundary. A lost response, including across hibernation, replays the same
  // result before the next operation can replace the shard's receipt.
  private async deliver({ shard, request }: Pending) {
    const namespace = (this.ctx.exports as unknown as { QueueDO: DurableObjectNamespace<QueueDO> }).QueueDO
    const send = () => queueStub(namespace, shard).step(request)
    const result = await send().catch(send)
    this.retryMs = 1000
    this.views.set(shard, result.view)
    this.pending = undefined
    this.checkpoint()
    if (request.action.type === 'adopt') {
      this.legacy = undefined
      putState(this.ctx.storage, 'queue', undefined)
    }
    const peers = this.live()
    for (const { peer, message } of result.replies) peers.get(peer)?.send(message)
    for (const { accountId: id, until } of result.penalties)
      this.ctx.waitUntil(
        new D1Accounts(database(this.env)).penalize(id, until).catch(() => fault('queue.penalty')),
      )
    for (const match of result.matches) this.ports.launch(match, shard, peers)
  }

  private step(shard: Shard, action: QueueAction, actor?: SocketPeer) {
    const live = this.live()
    const view = this.views.get(shard)
    const ids = new Set(view?.links.map((l) => l.peer))
    // A guest without a stable key still owns a refusal on this socket after leaving the queue.
    for (const { identity, expires } of view?.strikes ?? [])
      if (identity.startsWith('peer:') && expires > Date.now()) ids.add(identity.slice(5))
    const peers: QueuePeer[] = []
    for (const peer of live.values()) {
      if (action.type === 'adopt' || ids.has(peer.id) || peer === actor) peers.push(project(peer))
    }
    if (actor && !live.has(actor.id) && action.type === 'disconnect') peers.push(project(actor))
    const request: QueueRequest = { id: crypto.randomUUID(), action, peers }
    if (action.type === 'command' && action.command.type === 'queue:party') {
      const codes = new Set<string>()
      for (const [key, view] of this.views)
        if (key !== shard) for (const link of view.links) if (link.party) codes.add(link.party)
      if (codes.size) request.blockedCodes = [...codes]
    }
    this.pending = { shard, request }
    this.checkpoint()
    return this.deliver(this.pending)
  }

  private serial(work: () => Promise<void>) {
    const task = this.tail
      .then(async () => {
        if (this.pending) await this.deliver(this.pending)
        if (this.legacy) await this.step('global', { type: 'adopt', state: this.legacy })
        await work()
      })
      .finally(() => {
        if (this.pending) {
          this.ports.schedule(Date.now() + this.retryMs)
          this.retryMs = Math.min(this.retryMs * 2, 60_000)
        } else for (const { next } of this.views.values()) if (next !== null) this.ports.schedule(next)
      })
    this.tail = task.catch(() => fault('queue.rpc'))
    return task
  }

  tick() {
    return this.serial(async () => {
      const peers = this.live()
      for (const [shard, view] of this.views) {
        if ((view.next !== null && view.next <= Date.now()) || view.links.some((l) => !peers.has(l.peer)))
          await this.step(shard, { type: 'tick' })
      }
    }).catch(() => {})
  }

  rename(accountId: string, handle: string) {
    return this.serial(async () => {
      for (const [shard, view] of this.views)
        if (view.links.some((l) => l.identity === accountId && l.party))
          await this.step(shard, { type: 'rename', accountId, handle })
    })
  }

  complete(matchId: string) {
    return this.serial(async () => {
      for (const [shard, view] of this.views)
        if (view.previous.includes(matchId)) return this.step(shard, { type: 'complete', matchId })
    })
  }

  disconnect(peer: SocketPeer) {
    this.admissions.delete(peer)
    return this.serial(async () => {
      const link = this.find(peer.id)
      if (link) await this.step(link.shard, { type: 'disconnect', peer: peer.id }, peer)
    }).catch(() => {})
  }

  async handle(peer: SocketPeer, command: QueueCommand) {
    if (this.ports.linked(peer)) return issue(peer, 'busy')
    if (command.type === 'queue:cancel') this.admissions.delete(peer)
    if (this.admissions.has(peer)) return issue(peer, 'busy')
    const id = peer.accountId
    const entering = command.type === 'queue:join' || command.type === 'queue:party'
    const ticket = Symbol()
    if (entering) this.admissions.set(peer, ticket)
    try {
      // D1 admission is outside the queue lock. A cancel or disconnect can
      // invalidate the ticket while the profile read is still in flight.
      const ranked = entering && id ? await this.current(id) : undefined
      await this.serial(async () => {
        if (entering && this.admissions.get(peer) !== ticket) return
        if (this.peers.get(peer.ws) !== peer || peer.ws.readyState !== 1) return
        if (peer.accountId !== id) return issue(peer, 'login')
        if (this.ports.linked(peer)) return issue(peer, 'busy')
        const existing = this.find(peer.id)
        if (command.type === 'queue:resume') {
          if (!id) return issue(peer, 'login')
          if (existing) return issue(peer, 'busy')
          if (!this.ports.rejoin(peer)) issue(peer, 'expired')
          return
        }
        const action: Command = { type: 'command', peer: peer.id, command }
        if (!entering) {
          if (existing) return this.step(existing.shard, action, peer)
          if (command.type === 'queue:cancel') peer.send('{"type":"queue:cancelled"}')
          if (command.type === 'queue:start') issue(peer, 'party')
          return
        }
        if (existing) return issue(peer, 'busy')
        const identity = id ?? (command.guestKey && 'guest:' + command.guestKey)
        const strikeKey = identity || 'peer:' + peer.id
        let shard = queueShard(this.env.QUEUE_MODE, peer.state.client.locationHint)
        for (const [key, view] of this.views) {
          if (identity && view.links.some((l) => l.identity === identity)) return issue(peer, 'busy')
          if (
            command.type === 'queue:party' &&
            ((command.code && view.links.some((l) => l.party === command.code)) ||
              (command.regroup && view.previous.includes(command.regroup)))
          )
            shard = key
          for (const { identity: owner, expires, until } of view.strikes)
            if (owner === strikeKey && expires > Date.now() && expires > (action.strike?.expires ?? 0))
              action.strike = { expires, until }
        }
        if (id && ranked)
          action.ranked = {
            stars: ranked.stars,
            mmr: ranked.mmr,
            activeMatchCode: this.ports.activeMatch(id),
            cooldownUntil: ranked.cooldownUntil,
          }
        return this.step(shard, action, peer)
      })
    } catch {
      if (!entering || this.admissions.get(peer) === ticket) issue(peer, 'offline')
    } finally {
      if (this.admissions.get(peer) === ticket) this.admissions.delete(peer)
    }
  }
}
