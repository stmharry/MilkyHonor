import { capacity, type CapacityEnv } from './capacity.ts'
import { DurableObject } from 'cloudflare:workers'
import { friendNames, removeFriend, RecentTeams, type RecentTeamsState } from '../server/friends.ts'
import { LivePresence, type PresenceState } from '../server/presence.ts'
import { roomCodeLength } from '../server/room-code.ts'
import type { Peer } from '../server/rooms.ts'
import { isQueueCommand } from '../src/net/queue-types.ts'
import type { SocialAction } from '../src/social.ts'
import { D1Accounts } from './accounts.ts'
import { BudgetDO } from './budget.ts'
import { database, type DatabaseEnv } from './db.ts'
import { Directory } from './directory.ts'
import { checkSessions, restoreSockets, SocketPeer } from './peer.ts'
import { QueueDO } from './queue.ts'
import { QueueClient } from './queue-client.ts'
import type { QueueMatch } from './queue-contract.ts'
import { roomHint, type Shard } from './queue-routing.ts'
import { Relay } from './relay.ts'
import { release } from './release.ts'
import { D1Social } from './social.ts'
import { putState, readState } from './state.ts'
import { ipKey } from './visitors.ts'
import {
  attachment,
  call,
  close,
  deny,
  fault,
  heartbeat,
  noContent,
  service,
  upgrade,
  type Attachment,
  type CompletionNotice,
  type Handoff,
  type Launch,
  type RoomNotice,
  type RoomServices,
} from './transport.ts'

export { BudgetDO, QueueDO }
interface Env extends RoomServices, CapacityEnv, DatabaseEnv {
  ROOM_CODE_LENGTH?: string
  QUEUE_MODE?: string
}
interface Classes {
  BudgetDO: DurableObjectNamespace<BudgetDO>
  QueueDO: DurableObjectNamespace<QueueDO>
  LobbyDO: DurableObjectNamespace<LobbyDO>
}
export default {
  async fetch(request, _env, ctx) {
    const classes = ctx.exports as unknown as Classes
    const path = new URL(request.url).pathname
    if (path === '/budget' || path.startsWith('/budget/')) {
      if (request.method !== 'POST') return deny(405)
      const budget = classes.BudgetDO.getByName('fish')
      if (path === '/budget/available') return Response.json(await budget.available())
      if (path === '/budget/outcome') {
        const { kind, startedAt } = await request.json<{
          kind: 'blocked' | 'transient' | 'success'
          startedAt: number
        }>()
        await budget.outcome(kind, startedAt)
        return noContent()
      }
      if (path === '/budget/permit') {
        const { client, id, op } = await request.json<{
          client: string
          id: string
          op: 'acquire' | 'renew' | 'release'
        }>()
        return Response.json(await budget.permit(client, id, op))
      }
      if (path !== '/budget') return deny(404)
      // The preceding edge version sends only the global reservation during rollout.
      const { bytes, slots, client } = await request.json<{ bytes: number; slots: number; client?: string }>()
      return Response.json(await budget.charge(bytes, slots, client))
    }
    const lobby = classes.LobbyDO.getByName('main')
    if (path === '/health') {
      // Probe the deployed classes without allocating a room or splitting the pool.
      const [response, budgetRevision, queueRevision] = await Promise.all([
        lobby.fetch(request),
        classes.BudgetDO.getByName('fish').revision().catch(() => null),
        classes.QueueDO.getByName('global').revision().catch(() => null),
      ])
      if (!response.ok) return response
      return Response.json({ ...(await response.json<object>()), budgetRevision, queueRevision })
    }
    return lobby.fetch(request)
  },
} satisfies ExportedHandler<Env>

type FriendAction = { remove: string } | { match: string; seat?: number }
const guestIdleMs = 5 * 60_000
export class LobbyDO extends DurableObject<Env> {
  private readonly queue: QueueClient
  private readonly presence: LivePresence
  private readonly teams = new RecentTeams(Date.now)
  private readonly maxLobbySockets: number
  private readonly directory: Directory
  private readonly social?: D1Social
  private readonly peers: Map<WebSocket, SocketPeer>
  private readonly relay: Relay
  private readonly transferring = new Set<Peer>()
  private readonly reservations = new Map<string, string>()
  private alarmAt = Infinity
  private savedPresence = ''

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const limits = capacity(env)
    this.maxLobbySockets = limits.lobbySockets
    this.peers = restoreSockets(ctx)
    // The object survives many requests. A replica session belongs to a single operation.
    const scoped = env.D1_READ_REPLICAS === '1'
    if (!scoped) this.social = new D1Social(env.DB)
    const directory = (this.directory = new Directory(ctx, env, limits.rooms, roomCodeLength(env.ROOM_CODE_LENGTH)))
    this.relay = new Relay(env, directory)
    this.queue = new QueueClient(ctx, env, this.peers, {
      linked: (p) => this.transferring.has(p) || this.relay.linked(p),
      activeMatch: (id) => this.reservations.get(id) ?? directory.activeMatch(id),
      launch: (match, shard, peers) => this.launch(match, shard, peers),
      rejoin: (p) => this.rejoin(p),
      schedule: (at) => this.schedule(at),
    })
    this.presence = new LivePresence(directory, this.queue)
    directory.connect(this.presence)
    for (const p of this.peers.values()) {
      // Give sockets restored from pre-timeout attachments one grace period.
      if (p.state.lastActivity === undefined && !p.accountId) {
        p.state.lastActivity = Date.now()
        p.save()
      }
      this.presence.connect(p)
    }
    this.queue.restore()
    const presence = readState<PresenceState>(ctx.storage, 'presence')
    if (presence) {
      this.presence.importState(presence)
      this.savedPresence = JSON.stringify(presence)
    }
    const teams = readState<RecentTeamsState>(ctx.storage, 'teams')
    if (teams) this.teams.importState(teams)
    for (const peer of this.peers.values()) this.follow(peer)
  }

  private follow(peer: SocketPeer) {
    if (!peer.state.watch) return
    const task = this.relay.auto(peer)
    if (task) this.ctx.waitUntil(task.catch(() => peer.close()))
  }

  private schedule(at = Infinity) {
    const next = Math.min(at, this.directory.next(), this.peers.size ? Date.now() + heartbeat : Infinity)
    if (next >= this.alarmAt) return
    this.alarmAt = next
    this.ctx.waitUntil(this.ctx.storage.setAlarm(next))
  }

  async alarm() {
    this.alarmAt = Infinity
    this.directory.prune()
    const now = Date.now()
    for (const peer of this.peers.values()) {
      if (
        !peer.accountId &&
        now - (peer.state.lastActivity ?? now) >= guestIdleMs &&
        !this.queue.linked(peer) &&
        !this.transferring.has(peer) &&
        !this.relay.linked(peer)
      ) {
        peer.close()
      } else peer.send('{"type":"alive"}')
    }
    try {
      await checkSessions(database(this.env), [...this.peers.values()])
    } catch {
      // A transient D1 failure must not exhaust the queue's alarm retries.
      fault('lobby.sessions')
    }
    await this.queue.tick()
    this.schedule()
  }

  private launch(match: QueueMatch, shard: Shard, peers: Map<string, SocketPeer>) {
    const seats: SocketPeer[] = []
    const unavailable = () => {
      for (const { peer } of match.players) peers.get(peer)?.send('{"type":"queue:error","reason":"offline"}')
    }
    for (const { peer, accountId } of match.players) {
      const p = peers.get(peer)
      if (!p || p.accountId !== accountId || this.transferring.has(p) || this.relay.linked(p) ||
          (accountId && (this.reservations.has(accountId) || this.directory.activeMatch(accountId))))
        return unavailable()
      seats.push(p)
    }
    const code = this.directory.reserve(new Set(seats.map((p) => p.network)))
    if (!code) return unavailable()
    const ranked: string[] = []
    for (const player of seats) {
      this.transferring.add(player)
      if (player.accountId) {
        this.reservations.set(player.accountId, code)
        if (match.mode === 'ranked') ranked.push(player.accountId)
      }
    }
    const launch = async () => {
      const hint = roomHint(shard, seats.map((p) => p.state.client.locationHint))
      const route = await this.directory.allocate(code, hint)
      this.schedule()
      const db = database(this.env)
      await checkSessions(db, seats)
      if (seats.some((p, i) => p.ws.readyState !== 1 || p.accountId !== match.players[i].accountId))
        throw Error('Queue membership changed')
      const accounts = new D1Accounts(db)
      const writes = await Promise.allSettled(ranked.map((id) => accounts.setActive(id, code)))
      if (writes.some((write) => write.status === 'rejected')) throw Error('Ranked reservation failed')
      const data: Launch = {
        ...match,
        players: match.players.map(({ peer, ...pick }, i) => ({ ...pick, client: seats[i].state.client })),
      }
      const handoff = await call<Handoff>(service(this.env, route), '/launch', data, route)
      await this.directory.notice(handoff.notice)
      for (const peer of seats) this.transfer(peer, handoff)
    }
    this.ctx.waitUntil(
      launch()
        .catch(async () => {
          fault('queue.launch')
          unavailable()
          for (const id of ranked) {
            if (this.directory.activeMatch(id) !== code)
              await new D1Accounts(database(this.env)).clearActive(id, code).catch(() => fault('queue.clear'))
          }
        })
        .finally(() => {
          for (const peer of seats) this.transferring.delete(peer)
          for (const { accountId } of match.players)
            if (accountId && this.reservations.get(accountId) === code) this.reservations.delete(accountId)
        }),
    )
    return code
  }

  private rejoin(peer: SocketPeer) {
    const code = peer.accountId && this.directory.activeMatch(peer.accountId)
    const route = code && this.directory.lookup(code)
    if (!route) return false
    this.transferring.add(peer)
    const task = call<Handoff>(service(this.env, route), '/rejoin', peer.state.client, route)
    this.ctx.waitUntil(
      task
        .then((reply) => this.transfer(peer, reply))
        .catch(() => peer.send('{"type":"queue:error","reason":"expired"}'))
        .finally(() => this.transferring.delete(peer)),
    )
    return true
  }

  private transfer(peer: SocketPeer, handoff: Handoff) {
    const reply = handoff.replies[peer.id]
    if (!reply) return peer.send('{"type":"queue:error","reason":"offline"}')
    peer.send(reply)
  }

  private async friends(id: string, action?: FriendAction) {
    const db = database(this.env)
    const social = this.social ?? new D1Social(db)
    if (!action) return Response.json({ names: await friendNames(social, id) })
    if ('remove' in action)
      return Response.json({ ok: await removeFriend(social, id, action.remove, this.presence) })
    const teams = this.teams
    if (action.seat !== undefined)
      return Response.json({ ok: await teams.add(social, id, action.match, action.seat) })
    const seats = teams.exportState().results.find(([match]) => match === action.match)?.[1].players ?? []
    const { results } = await db.prepare(
      'SELECT account_id, name FROM handles WHERE account_id IN (SELECT value FROM json_each(?))',
    )
      .bind(JSON.stringify(seats.map((s) => s.account)))
      .all<{ account_id: string; name: string }>()
    const names = new Map(results.map((r) => [r.account_id, r.name]))
    return Response.json({
      players: await teams.suggestions(
        {
          friends: (key) => social.friends(key),
          handleFor: (key) => names.get(key),
        },
        id,
        action.match,
      ),
    })
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname
    this.directory.prune()
    if (path === '/ws' && request.headers.get('Upgrade') === 'websocket') {
      if (this.peers.size >= this.maxLobbySockets) return deny(429)
      const state = attachment<Attachment>(request)
      const network = ipKey(state.client.ip)
      let connected = 0
      for (const peer of this.peers.values()) if (peer.network === network && ++connected >= 16) return deny(429)
      state.lastActivity = Date.now()
      const [client, socket] = Object.values(new WebSocketPair())
      this.ctx.acceptWebSocket(socket, ['peer'])
      const peer = new SocketPeer(socket, state)
      this.peers.set(socket, peer)
      this.presence.connect(peer)
      this.schedule()
      return upgrade(client, state.client.protocol)
    }
    if (path === '/health')
      return Response.json({
        ...release,
        ok: true,
        active: await this.directory.slot(),
        allocations: this.directory.counts(),
      })
    if (path === '/directory') return Response.json(this.directory.list())
    if (request.method !== 'POST') return deny(405)
    if (path === '/route') {
      const { ip, code } = await request.json<{ ip?: string; code?: string }>()
      if (code) return Response.json(this.directory.lookup(code) ?? null)
      if (!ip) return deny(400)
      const pending = this.directory.reserve(ip)
      if (!pending) return Response.json(null)
      const route = await this.directory.allocate(pending)
      this.schedule()
      return Response.json(route)
    }
    if (path === '/notice') {
      await this.directory.notice(await request.json<RoomNotice>())
      this.schedule()
      for (const peer of this.peers.values()) this.follow(peer)
      return noContent()
    }
    if (path === '/complete') {
      const { id, seats } = await request.json<CompletionNotice>()
      await this.queue.complete(id)
      this.teams.recordSeats(id, seats)
      putState(this.ctx.storage, 'teams', this.teams.exportState())
      return noContent()
    }
    const { id, handle, action } = await request.json<{
      id: string
      handle: string
      action?: SocialAction | FriendAction
    }>()
    if (path === '/ranked') return Response.json(await this.queue.status(id))
    if (path === '/rename') {
      for (const peer of this.peers.values())
        if (peer.accountId === id) {
          peer.state.client.handle = handle
          peer.save()
        }
      await this.queue.rename(id, handle)
      await Promise.all(
        this.directory.byAccount(id).map((r) => call(service(this.env, r), '/rename', { id, handle }, r)),
      )
      return noContent()
    }
    if (path === '/friends' || path === '/social' || path === '/logout') {
      let response: Response
      if (path === '/friends') response = await this.friends(id, action as FriendAction)
      else if (path === '/logout') {
        this.presence.forget(id)
        // Recheck individual session keys so a second signed-in device stays online.
        await Promise.all([
          checkSessions(
            database(this.env),
            [...this.peers.values()].filter((p) => p.accountId === id),
          ),
          ...this.directory.byAccount(id).map((r) => call(service(this.env, r), '/sessions', { id }, r)),
        ])
        response = noContent()
      } else {
        const social = this.social ?? new D1Social(database(this.env))
        const reply = await social.social(id, action as SocialAction, this.presence)
        const status = reply.ok ? 200 : reply.error === 'invalid' ? 400 : reply.error === 'rate_limited' ? 429 : 200
        response = Response.json(reply, { status })
      }
      // Poll leases last only 25 seconds. Only changed, recoverable invitations
      // belong in a checkpoint, including removals caused by an inbox read.
      const pending = this.presence.exportInvitations()
      const state: PresenceState | undefined = pending.length ? { version: 1, leases: [], pending } : undefined
      this.savedPresence = putState(this.ctx.storage, 'presence', state, this.savedPresence)
      return response
    }
    return deny(404)
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const peer = this.peers.get(ws)
    const command = peer?.read(data)
    if (!peer || !command) return
    if (this.transferring.has(peer)) return peer.error('invalid')
    if (!peer.accountId && command.type !== 'ping' && command.type !== 'input') {
      peer.state.lastActivity = Date.now()
      peer.save()
    }
    if (isQueueCommand(command)) {
      await this.queue.handle(peer, command)
      return
    }
    if (this.queue.linked(peer)) return peer.error('invalid')
    try {
      await this.relay.handle(peer, command)
      this.schedule()
    } catch {
      this.relay.disconnect(peer)
      peer.error('offline')
    }
  }

  webSocketClose(ws: WebSocket) {
    const peer = this.peers.get(ws)
    if (!peer) return
    this.peers.delete(ws)
    this.relay.disconnect(peer)
    this.presence.disconnect(peer)
    this.ctx.waitUntil(this.queue.disconnect(peer))
    close(ws)
    this.schedule()
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws)
  }
}
