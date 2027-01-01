import { DurableObject } from 'cloudflare:workers'
import { randomBytes } from 'node:crypto'
import type { FoundMatch } from '../server/matched.ts'
import { Rooms, type Peer, type RoomLobbyState } from '../server/rooms.ts'
import { delayedEvent, delayedLead } from '../src/broadcast/delayed.ts'
import { validCode } from '../src/net/wire.ts'
import { Game } from '../src/sim/game.ts'
import type { Lang } from '../src/sim/types.ts'
import { database, type DatabaseEnv } from './db.ts'
import { checkSessions, restoreSockets, SocketPeer } from './peer.ts'
import { release } from './release.ts'
import { Settlement } from './settlement.ts'
import { isLocationHint } from './visitors.ts'
import {
  attachment,
  call,
  close,
  deny,
  fault,
  heartbeat,
  noContent,
  upgrade,
  type Attachment,
  type Client,
  type Handoff,
  type Launch,
  type RoomNotice,
  type Route,
  type SpeechGrant,
} from './transport.ts'

interface Env extends DatabaseEnv {
  SLOT: Route['slot']
  LOBBY: Fetcher
  BUCKET: R2Bucket
}

type EndedGrant = Pick<SpeechGrant, 'ip' | 'token' | 'origin' | 'policy'> & { until: number; fishAllowed: boolean }

const uuid = /^[a-f0-9-]{36}$/
export default {
  fetch(request, env, ctx) {
    const code = request.headers.get('X-Room-Code')
    const generation = request.headers.get('X-Room-Generation')
    const classes = ctx.exports as unknown as { RoomDO: DurableObjectNamespace<RoomDO> }
    // The probe exercises an actual object in this namespace, without
    // registering a room, opening the directory, or creating a player.
    if (new URL(request.url).pathname === '/health') return classes.RoomDO.getByName('probe').fetch(request)
    if (!validCode(code) || !generation || !uuid.test(generation)) return deny()
    const hint = request.headers.get('X-Room-Location')
    const placement = isLocationHint(hint) ? { locationHint: hint } : undefined
    return classes.RoomDO.getByName(code + '.' + generation, placement).fetch(request)
  },
} satisfies ExportedHandler<Env>

export class RoomDO extends DurableObject<Env> {
  private readonly route: Route
  private readonly peers: Map<WebSocket, SocketPeer>
  private readonly rooms: Rooms
  private readonly settlement: Settlement
  private readonly mastery = new Map<string, Client['tiers']>()
  private readonly ended = new Map<string, EndedGrant>()
  private timer?: ReturnType<typeof setTimeout>
  private alarmAt = Infinity
  private firstUntil = 0
  private reporting = false
  private previous?: string
  private live = false

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // A final alarm can be delivered after an already drained generation has
    // cleared its identity. It must not allocate storage or recreate the room.
    const identity = ctx.id.name ?? ctx.storage.kv.get<string>('identity') ?? ''
    const [code, generation] = identity.split('.')
    this.route = { code, generation, slot: env.SLOT }
    this.peers = restoreSockets(ctx)
    this.settlement = new Settlement(ctx, env)
    this.rooms = new Rooms(
      (options) => new Game(options),
      this.settlement.capture,
      { maxRooms: 1, code },
      undefined,
      (id, hero) => this.mastery.get(id)?.[hero] ?? 1,
    )
    if (!code || code === 'probe') return
    const kv = ctx.storage.kv
    for (const item of kv.get<(EndedGrant)[]>('ended') ?? [])
      if (item.until > Date.now()) this.ended.set(item.token, item)
    const saved = kv.get<RoomLobbyState>('idle')
    this.live = !!kv.get('created')
    this.firstUntil = kv.get<number>('admit') ?? 0
    const byId = new Map<string, Peer>()
    for (const peer of this.peers.values()) {
      byId.set(peer.id, peer)
      this.remember(peer.state.client)
    }
    if (saved) {
      this.rooms.restoreLobby(saved, (id) => byId.get(id), Date.now())
      this.previous = JSON.stringify(kv.get('published') ?? null)
      for (const peer of this.peers.values())
        if (peer.state.watch) this.rooms.handle(peer, peer.state.watch, Date.now())
    } else if (this.live) {
      // An unexpected runtime reset cannot be mistaken for a fresh game.
      // Keep terminal work, retire the generation, and detach stale clients.
      for (const peer of this.peers.values()) peer.close()
    }
    if (this.live || this.firstUntil || this.settlement.pending || kv.get('notice')) this.refresh(true)
  }

  private remember(client: Client) {
    if (client.accountId && client.tiers) this.mastery.set(client.accountId, client.tiers)
  }

  private notify() {
    if (this.reporting) return
    const kv = this.ctx.storage.kv
    const first = kv.get<RoomNotice>('notice')
    if (!first) return
    this.reporting = true
    const send = async () => {
      let notice: RoomNotice | undefined = first
      while (notice) {
        await call(this.env.LOBBY, '/notice', notice)
        const next = kv.get<RoomNotice>('notice')
        if (next?.serial === notice.serial) {
          kv.delete('notice')
          break
        }
        notice = next
      }
    }
    this.ctx.waitUntil(
      send()
        .catch(() => fault('directory.retry'))
        .finally(() => {
          this.reporting = false
        }),
    )
  }

  private schedule(at: number) {
    if (at >= this.alarmAt) return
    if (!this.ctx.storage.kv.get('identity')) {
      this.ctx.storage.kv.put('identity', this.route.code + '.' + this.route.generation)
    }
    this.alarmAt = at
    this.ctx.waitUntil(this.ctx.storage.setAlarm(at))
  }

  // The engine supplies its absolute deadline. The tick path is synchronous
  // and does no storage or cross-Worker I/O until a phase actually changes.
  private refresh(changed = false) {
    const now = Date.now()
    const next = this.rooms.update(now)
    const summary = this.rooms.summary(this.route.code)
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    if (summary && !summary.hibernatable) {
      // An in-memory timer cannot recover a disconnected match after a reset.
      this.schedule(now + heartbeat)
      const wait = Math.max(1, Math.min(5000, next - now))
      this.timer = setTimeout(() => this.refresh(), wait)
      if (!changed && this.previous === JSON.stringify(summary)) return
    }
    const kv = this.ctx.storage.kv
    if (summary && !this.live) {
      this.live = true
      kv.put('created', true)
      kv.delete('admit')
      this.firstUntil = 0
    }
    if (summary?.hibernatable) {
      const idle = this.rooms.saveLobby(this.route.code, (peer) => (peer as SocketPeer).id)
      if (idle) kv.put('idle', idle)
    } else if (kv.get('idle')) kv.delete('idle')
    if (this.live || (this.firstUntil && now >= this.firstUntil)) {
      const current = JSON.stringify(summary ?? null)
      if (this.previous !== current) {
        const serial = (kv.get<number>('serial') ?? 0) + 1
        kv.put('serial', serial)
        kv.put('notice', { ...this.route, serial, summary })
        if (summary?.hibernatable) kv.put('published', summary)
        else kv.delete('published')
        this.previous = current
      }
      if (!summary) {
        // The durable retirement notice is now the only outstanding directory
        // work. A final alarm after hibernation must not invent another close
        // notice (and another alarm) for a generation that already drained.
        kv.delete('created')
        this.live = false
        for (const peer of this.peers.values()) close(peer.ws)
        kv.delete('admit')
        this.firstUntil = 0
      }
    }
    this.notify()
    this.settlement.drain()
    if (this.peers.size || kv.get('notice') || this.ended.size) this.schedule(now + heartbeat)
    if (this.settlement.pending) {
      const retry = this.settlement.next()
      this.schedule(Number.isFinite(retry) && retry > now ? retry : now + heartbeat)
    }
    if (summary?.hibernatable) this.schedule(next)
    if (this.firstUntil > now) this.schedule(this.firstUntil)
  }

  async alarm() {
    this.alarmAt = Infinity
    if (!this.route.code || this.route.code === 'probe') return
    const now = Date.now()
    for (const [token, grant] of this.ended) if (grant.until <= now) this.ended.delete(token)
    if (!this.ended.size) this.ctx.storage.kv.delete('ended')
    for (const peer of this.peers.values()) {
      if (!this.rooms.linked(peer) && now >= (peer.state.admitUntil ?? 0)) peer.close()
      else peer.send('{"type":"alive"}')
    }
    this.refresh(true)
    // Acknowledged notices, expired grants and persisted dead letters no
    // longer need a room database. Never erase an outstanding delivery.
    if (
      !this.live &&
      !this.firstUntil &&
      !this.peers.size &&
      !this.settlement.pending &&
      !this.ctx.storage.kv.get('notice') &&
      !this.ended.size
    ) {
      await this.ctx.storage.deleteAll()
      this.alarmAt = Infinity
      return
    }
    try {
      await checkSessions(database(this.env), [...this.peers.values()])
    } catch {
      fault('room.sessions')
    }
  }

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname
    if (path === '/health' && this.route.code === 'probe')
      return Response.json({ ...release, ok: true, slot: this.env.SLOT })
    if (path === '/speech') {
      const access = this.permitted(await req.json<SpeechGrant>())
      if (!access) return deny()
      const headers = new Headers({ 'X-Fish-Allowed': access.fishAllowed ? '1' : '0' })
      if (access.refresh?.length) headers.set('X-Fish-Refresh', access.refresh.join(','))
      return new Response(null, { status: 204, headers })
    }
    if (path === '/booth') return this.booth(req)
    if (path === '/launch') return this.handoff(await req.json<Launch>())
    if (path === '/rejoin') return this.handoff(await req.json<Client>())
    if (path === '/sessions') {
      await checkSessions(database(this.env), [...this.peers.values()])
      return noContent()
    }
    if (path === '/rename') {
      const { id, handle } = await req.json<{ id: string; handle: string }>()
      this.rooms.rename(id, handle, Date.now())
      this.refresh(true)
      return noContent()
    }
    if (path !== '/ws' || req.headers.get('Upgrade') !== 'websocket') return deny(404)
    const state = attachment<Attachment>(req)
    state.admitUntil = Date.now() + 20_000
    if (state.create && (this.live || this.firstUntil)) return deny(409)
    if (this.peers.size >= 128) return deny(429)
    if (state.create) {
      this.firstUntil = Date.now() + 20_000
      this.ctx.storage.kv.put('admit', this.firstUntil)
    }
    const [client, socket] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(socket, ['peer'])
    const peer = new SocketPeer(socket, state)
    this.remember(state.client)
    this.peers.set(socket, peer)
    this.schedule(Date.now() + heartbeat)
    return upgrade(client, state.client.protocol)
  }

  private handoff(data: Launch | Client): Response {
    const now = Date.now()
    const replies: Record<string, string> = {}
    const staged = new Map<string, Peer>()
    const temporary = (client: Client) => {
      this.remember(client)
      const peer: Peer = {
        ip: client.ip,
        accountId: client.accountId,
        handle: client.handle,
        buffered: () => 0,
        close() {},
        send(packet) {
          if (typeof packet === 'string' && JSON.parse(packet).token) replies[client.id] = packet
        },
      }
      staged.set(client.id, peer)
      return peer
    }
    if ('players' in data) {
      if (this.live) return deny(409)
      const players = data.players.map(({ client, ...p }) => ({ ...p, peer: temporary(client) }))
      const tickets: FoundMatch['tickets'] = data.parties.map((ids) => ({
        party: true,
        since: now,
        members: players.filter((p) => ids.some((id) => staged.get(id) === p.peer)),
      }))
      if (!this.rooms.launch({ ...data, players, tickets }, now)) return deny(409)
    } else if (!this.rooms.reconnectRanked(temporary(data), now)) return deny(404)
    for (const peer of staged.values()) this.rooms.disconnect(peer, now)
    this.refresh(true)
    const summary = this.rooms.summary(this.route.code)!
    const serial = this.ctx.storage.kv.get<number>('serial')!
    return Response.json({ replies, notice: { ...this.route, serial, summary } } satisfies Handoff)
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const peer = this.peers.get(ws)
    const cmd = peer?.read(message)
    if (!peer || !cmd) return
    if (cmd.type === 'create' && (!peer.state.create || this.live || Date.now() >= this.firstUntil))
      return peer.error('invalid')
    if (cmd.type === 'spectate') {
      const summary = this.rooms.summary(this.route.code)
      if (!summary || summary.queue || this.rooms.linked(peer) || (cmd.code && cmd.code !== this.route.code))
        return peer.error('not-found')
      peer.state.token = this.route.code + randomBytes(21).toString('base64url')
      peer.state.watch = cmd
      peer.save()
      peer.send(JSON.stringify({ type: 'hello', ttsToken: peer.state.token }))
    }
    const error = this.rooms.handle(peer, cmd, Date.now())
    if (error) return peer.error(error)
    if (cmd.type === 'input' || cmd.type === 'ping') return
    if (cmd.type === 'leave' && peer.state.watch) {
      delete peer.state.token
      delete peer.state.watch
      peer.save()
    }
    this.refresh(true)
  }

  webSocketClose(ws: WebSocket) {
    const peer = this.peers.get(ws)
    if (!peer) return
    this.peers.delete(ws)
    const now = Date.now()
    const {
      token,
      client: { origin, ip },
    } = peer.state
    if (token && this.rooms.spectating(peer)) {
      if (this.ended.size >= 128) this.ended.delete(this.ended.keys().next().value!)
      const allowed = this.sponsors(peer).find((p) => p.state.client.fishAllowed)
      this.ended.set(token, {
        token, ip, origin, until: now + 60_000, fishAllowed: !!allowed, policy: allowed?.state.client.fishPolicy,
      })
      this.ctx.storage.kv.put('ended', [...this.ended.values()])
    }
    this.rooms.disconnect(peer, now)
    close(ws)
    this.refresh(true)
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws)
  }

  private sponsors(viewer: SocketPeer) {
    const host = this.rooms.hostPeer(this.route.code)
    return [viewer, host].filter((p): p is SocketPeer => p instanceof SocketPeer && !!p.accountId)
  }

  private permitted({ token, ip, origin, policy, refresh }: SpeechGrant):
    { fishAllowed: boolean; refresh?: string[] } | undefined {
    const ended = this.ended.get(token)
    if (ended && ended.until > Date.now() && ended.ip === ip && ended.origin === origin)
      return { fishAllowed: !!policy && ended.policy === policy && ended.fishAllowed === true }
    for (const peer of this.peers.values()) {
      if (peer.state.token !== token || peer.ip !== ip || peer.state.client.origin !== origin ||
        !this.rooms.spectating(peer)) continue
      if (!policy) return { fishAllowed: false }
      const stale: string[] = []
      for (const sponsor of this.sponsors(peer)) {
        const client = sponsor.state.client
        if (!client.sessionKey) continue
        if (client.fishPolicy !== policy) {
          // A secret changed after upgrade. Only the edge may update
          // the decision, and only for this exact, still-connected seat.
          const next = refresh?.find((item) => item.key === client.sessionKey && item.id === sponsor.accountId)
          if (!next) {
            stale.push(client.sessionKey)
            continue
          }
          client.fishAllowed = next.allowed
          client.fishPolicy = policy
          sponsor.save()
        }
        if (client.fishAllowed === true) return { fishAllowed: true }
      }
      return { fishAllowed: false, refresh: stale }
    }
  }

  private booth(request: Request) {
    const grant = attachment<SpeechGrant & { key: string; lang: Lang }>(request)
    const allowed = () => this.permitted(grant)?.fishAllowed === true
    if (!allowed()) return deny()
    const [client, socket] = Object.values(new WebSocketPair())
    const pending: number[] = []
    const stop = this.rooms.followBooth(grant.key, grant.ip, {
      preview(frame, add) {
        const event = delayedEvent(frame, add)
        const lead = event && delayedLead(grant.lang, frame, event)
        if (lead) {
          if (!allowed()) return close(socket)
          if (pending.at(-1) !== frame.tick) pending.push(frame.tick)
          socket.send(JSON.stringify({ tick: frame.tick, lead }))
        }
      },
      release(tick) {
        if (pending.length && tick >= pending[0]) {
          socket.send(JSON.stringify({ tick }))
          while (pending.length && tick >= pending[0]) pending.shift()
        }
      },
      detach() {
        close(socket)
      },
    })
    if (!stop) return deny()
    socket.accept()
    socket.addEventListener('close', stop)
    socket.addEventListener('error', stop)
    return upgrade(client)
  }
}
