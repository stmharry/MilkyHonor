import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { lstat, readFile, realpath, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import { projectSite } from '../src/account-types.ts'
import { VersionMismatch } from '../src/net/binary.ts'
import { decodeCommand, type Failure } from '../src/net/protocol.ts'
import { isPremium } from '../src/meta/cosmetics.ts'
import { isQueueCommand } from '../src/net/queue-types.ts'
import { readBuild } from '../src/build.ts'
import { Rooms, type Factory, type Peer } from './rooms.ts'
import { roomTimer } from './timer.ts'
import { validate } from './validation.ts'
import { directory } from './lan.ts'
import { allowedHost, allowedOrigin, clientIp, hostPolicy, pages, SpeechTokens } from './access.ts'
import { MatchHistory } from './history.ts'
import { saveMatch } from './history-match.ts'
import { HistoryFeeds } from './history-http.ts'
import { LiveSockets, liveGrant } from './live-socket.ts'
import { readLine, SpeechCache } from './tts.ts'
import { maxSpeechBytes, readSpeechBody } from './speech-body.ts'
import { Auth } from './auth.ts'
import { Online } from './online.ts'
import { Bucket, RequestLimits } from './limits.ts'
import { privacyHTML } from './privacy.ts'
import { acceptsGzip, StaticCache } from './static-cache.ts'

export { allowedHost, allowedOrigin, clientIp } from './access.ts'

const csp = "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com; connect-src 'self' http: https: ws: wss:"
const permissions = 'camera=(), microphone=(), geolocation=(), payment=()'
const hsts = 'max-age=31536000; includeSubDomains'
const discoveryOrigin = new URL(projectSite).origin

function securityHeaders(req: IncomingMessage, set: (name: string, value: string) => void) {
  set('Permissions-Policy', permissions)
  if (req.headers['x-forwarded-proto'] === 'https') set('Strict-Transport-Security', hsts)
}

const mime = new Map(
  Object.entries({
    '.txt': 'text/plain; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.glb': 'model/gltf-binary',
    '.mp3': 'audio/mpeg',
    '.bin': 'application/octet-stream',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.wasm': 'application/wasm',
  }),
)

async function serve(
  req: IncomingMessage,
  res: ServerResponse,
  dist: string,
  rooms: Rooms,
  speech: SpeechCache,
  reports: HistoryFeeds,
  access: HostAccess,
  assets: StaticCache,
) {
  const { policy, tokens } = access
  const fail = (status: number) => {
    // Do not wait for the rest of a rejected or expired upload on keep-alive.
    if (!req.complete) res.setHeader('Connection', 'close')
    res.writeHead(status).end()
    req.resume()
  }
  securityHeaders(req, (name, value) => res.setHeader(name, value))
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cache-Control', 'no-cache')
  if (!allowedHost(req.headers.host, policy)) return fail(421)
  if (/^\/(?:auth|api)(?:\/|$)/.test(req.url ?? '')) {
    return access.auth.serve(req, res, access.online)
  }
  if (req.url?.split('?')[0] === '/privacy') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405)
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'",
    }).end(req.method === 'GET' ? privacyHTML : undefined)
    return
  }
  if (/^\/(?:history|leaderboard)(?:\?|$)/.test(req.url ?? '')) {
    const { origin, host } = req.headers
    // A different service on the same laptop isn't the game origin.
    const allowed =
      allowedOrigin(origin, host, policy) && (!origin || pages.has(origin) || new URL(origin).host === host)
    if (allowed && (req.method === 'GET' || req.method === 'HEAD')) {
      const status = access.feeds.check(clientIp(req, policy.fly))
      if (status) return fail(status)
      try {
        await access.auth.accounts?.ready()
      } catch {
        return fail(503)
      }
    }
    return reports.serve(req, res, allowed)
  }
  if (req.url === '/tts') {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin')
    const origin = req.headers.origin
    if (!allowedOrigin(origin, req.headers.host, policy)) return fail(403)
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Expose-Headers', 'X-Voice')
    }
    if (req.method === 'OPTIONS') {
      res
        .writeHead(204, {
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type, X-TTS-Token, X-TTS-Fallback',
          'Access-Control-Max-Age': '600',
        })
        .end()
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS')
      return fail(405)
    }
    const token = req.headers['x-tts-token']
    const ip = clientIp(req, policy.fly)
    if (policy.isPublic && !tokens.allows(token, ip, origin, performance.now())) return fail(403)
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return fail(415)
    if (Number(req.headers['content-length']) > maxSpeechBytes) return fail(413)
    const status = access.speech.check(ip)
    if (status) return fail(status)
    const raw = await readSpeechBody(req)
    if (typeof raw !== 'string') return fail(raw)
    let line
    try {
      line = readLine(JSON.parse(raw))
    } catch {
      /* invalid JSON */
    }
    if (!line) return fail(400)
    // A slow upload can outlive the disconnect grace period.
    if (policy.isPublic && !tokens.allows(token, ip, origin, performance.now())) return fail(403)
    try {
      const { voice, bytes } = await speech.say(line, req.headers['x-tts-fallback'] === 'edge')
      res
        .writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': bytes.length, 'X-Voice': voice })
        .end(bytes)
    } catch {
      res.writeHead(503).end()
    }
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    req.resume()
    return
  }
  let path: string
  try {
    path = decodeURIComponent(req.url!.split('?')[0])
  } catch {
    res.writeHead(400).end()
    return
  }
  if (path === '/lan' || path === '/health') {
    if (path === '/lan') {
      if (policy.isPublic) {
        res.setHeader('Vary', 'Origin')
        if (req.headers.origin === discoveryOrigin) res.setHeader('Access-Control-Allow-Origin', discoveryOrigin)
      }
      const status = access.feeds.check(clientIp(req, policy.fly))
      if (status) return fail(status)
    }
    const data = path === '/lan' ? directory(req.socket.localPort!, rooms.directory(), policy) : { ok: true }
    // Hosts may serve a replacement dist without restarting the process.
    // Only report the public identity, never the manifest or its file path.
    try {
      let file = resolve(dist, 'version.json')
      let info
      try {
        info = await lstat(file)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        file = resolve(dist, 'build.json')
        info = await lstat(file)
      }
      if (info.isFile() && info.size <= 1024 * 1024) {
        const build = readBuild(JSON.parse(await readFile(file, 'utf8')))
        if (build) Object.assign(data, { buildVersion: build.version, buildFingerprint: build.fingerprint })
      }
    } catch {
      // A development server can be live before its first client build.
    }
    res
      .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify(data))
    return
  }
  if (path === '/') path = '/index.html'
  if (path === '/build.json' || path === '/version.json') res.setHeader('Cache-Control', 'no-store')
  const extension = extname(path)
  const type = mime.get(extension)
  if (
    !type ||
    (extension === '.glb' && !/^\/models\/showcase\/[a-z]+\.glb$/.test(path)) ||
    !path.startsWith('/') ||
    /[\\\0]/.test(path) ||
    path
      .slice(1)
      .split('/')
      .some((part) => !part || part.startsWith('.'))
  ) {
    res.writeHead(404).end()
    return
  }
  const root = await realpath(dist)
  const file = await realpath(resolve(root, path.slice(1)))
  if (!file.startsWith(root + sep) || access.auth.isPrivateFile(file)) {
    res.writeHead(404).end()
    return
  }
  const info = await stat(file)
  if (!info.isFile()) {
    res.writeHead(404).end()
    return
  }
  if (extname(path) === '.html') res.setHeader('Content-Security-Policy', csp)
  const immutable = /^\/assets\/[^/]+-[\w-]{8,}\.\w+$/.test(path)
  if (immutable) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  const compressible = immutable && /\.(js|css)$/.test(path) && info.size >= 1024 && info.size <= 1024 * 1024
  if (compressible) res.setHeader('Vary', 'Accept-Encoding')
  const gzip = compressible && !req.headers.range && acceptsGzip(req.headers['accept-encoding'])
  // Plain HTTP clients cannot use a service worker. Revalidate static
  // recordings, fonts and portraits on repeat visits without resending them.
  // The stat marker is weak, so it never authorizes a byte-range splice.
  const tag = '"' + [info.ino, info.ctimeMs, info.mtimeMs, info.size, gzip ? 'gz' : 'id'].join('-') + '"'
  if (res.getHeader('Cache-Control') !== 'no-store') {
    res.setHeader('ETag', 'W/' + tag)
    const match = req.headers['if-none-match']
    if (match && match.split(',').some((part) => part.trim() === '*' || part.trim().replace(/^W\//, '') === tag)) {
      res.writeHead(304).end()
      return
    }
  }
  if (gzip) {
    const body = await assets.get(file, info.size, tag)
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Encoding': 'gzip',
      'Content-Length': body.byteLength,
    })
    res.end(req.method === 'HEAD' ? undefined : body)
    return
  }
  // Mobile media players probe audio with a single byte range.
  let range: { start: number; end: number } | undefined
  res.setHeader('Accept-Ranges', 'bytes')
  if (req.method === 'GET' && req.headers.range && !req.headers['if-range']) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    if (parts && (parts[1] || parts[2])) {
      const start = parts[1] ? Number(parts[1]) : Math.max(0, info.size - Number(parts[2]))
      const end = parts[1] && parts[2] ? Math.min(info.size - 1, Number(parts[2])) : info.size - 1
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end()
        return
      }
      range = { start, end }
      res.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`)
    }
  }
  res.writeHead(range ? 206 : 200, {
    'Content-Type': type,
    'Content-Length': range ? range.end - range.start + 1 : info.size,
  })
  if (req.method === 'HEAD') res.end()
  else pipeline(createReadStream(file, range), res, () => {})
}

interface HostAccess {
  auth: Auth
  online: Online
  policy: ReturnType<typeof hostPolicy>
  tokens: SpeechTokens
  feeds: RequestLimits
  speech: RequestLimits
}

export function createHost(
  dist: string,
  factory: Factory,
  items: ReadonlySet<string>,
  speech = new SpeechCache(),
  history = new MatchHistory(null),
  policy = hostPolicy(),
  auth = new Auth(policy),
) {
  const rooms = new Rooms(
    factory,
    (frame, timeline, seats, accounts, details) => {
      online.complete(frame, accounts, details)
      // Auto-matched seats are private. Their season standings have a
      // separate public projection, without the party archive's account IDs.
      if (details.queue) return
      const match = saveMatch(frame, timeline, seats, Date.now(), accounts)
      if (match) history.add(match)
    },
    { maxRooms: policy.maxRooms, maxPerIp: policy.isPublic ? 3 : undefined },
    (code, ids) => online.closed(code, ids),
    (id, hero) => auth.accounts?.masteryFor(id, hero) ?? 1,
  )
  const online = new Online(rooms, auth.accounts, () => ticks.refresh(), auth.clock)
  const ticks = roomTimer((now) => Math.min(online.queue.update(now), rooms.update(now)))
  const access: HostAccess = {
    auth,
    online,
    policy,
    tokens: new SpeechTokens(),
    feeds: new RequestLimits(30, 5),
    speech: policy.isPublic ? new RequestLimits(12, 1.2) : new RequestLimits(24, 3),
  }
  const assets = new StaticCache()
  const reports = new HistoryFeeds(history, auth.accounts)
  const unsubscribe = auth.accounts?.subscribeHandles((id, handle) => {
    online.queue.rename(id, handle)
    rooms.rename(id, handle, performance.now())
  })
  const timeouts = { headersTimeout: 10_000, requestTimeout: 15_000, connectionsCheckingInterval: 1000 }
  const server = createServer(timeouts, (req, res) => {
    serve(req, res, dist, rooms, speech, reports, access, assets).catch(() => {
      if (!res.headersSent) res.writeHead(404)
      res.end()
    })
  })
  server.maxConnections = 256
  server.setTimeout(30_000)
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 4096,
    maxFragments: 32,
    maxBufferedChunks: 128,
    // Frequent small LAN frames should not wait in a zlib worker queue.
    perMessageDeflate: false,
  })
  const live = new LiveSockets(speech, access.speech, rooms.followBooth.bind(rooms))
  for (const listener of [sockets, live.server]) {
    listener.on('headers', (headers, req) => {
      securityHeaders(req, (name, value) => headers.push(name + ': ' + value))
    })
  }
  const clients = new Map<WebSocket, { pong: boolean; active: number; peer: Peer }>()
  const hosts = new Map<string, { seen: number; active: number; speech: number; open: Bucket; joins: Bucket }>()
  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    const reject = (status: string) => {
      const lines = ['HTTP/1.1 ' + status, 'Connection: close', 'Content-Length: 0']
      securityHeaders(req, (name, value) => lines.push(name + ': ' + value))
      socket.end(lines.join('\r\n') + '\r\n\r\n')
    }
    const streaming = req.url === '/tts/live'
    if ((!streaming && req.url !== '/ws') || !allowedOrigin(req.headers.origin, req.headers.host, policy)) {
      reject('403 Forbidden')
      return
    }
    const ip = clientIp(req, policy.fly)
    const now = performance.now()
    if (clients.size + live.size >= 128 || (!hosts.has(ip) && hosts.size >= 2048)) {
      reject('503 Service Unavailable')
      return
    }
    const host = hosts.get(ip) ?? { seen: now, active: 0, speech: 0, open: new Bucket(40, 4), joins: new Bucket(24, 1) }
    host.seen = now
    hosts.set(ip, host)
    if (host.active >= 16 || !host.open.take(now)) {
      reject('429 Too Many Requests')
      return
    }
    if (streaming) {
      const grant = liveGrant(req.headers['sec-websocket-protocol'])
      const origin = req.headers.origin
      if (grant === false) return reject('403 Forbidden')
      const authorized = () => !policy.isPublic || access.tokens.allows(grant, ip, origin, performance.now())
      if (!authorized()) return reject('403 Forbidden')
      if (host.speech >= 4 || live.size >= 32) return reject('429 Too Many Requests')
      req.socket.setNoDelay(true)
      live.server.handleUpgrade(req, socket, head, (ws) => {
        host.active++
        host.speech++
        ws.on('close', () => {
          host.speech--
          host.active--
          host.seen = performance.now()
        })
        live.attach(ws, ip, authorized)
      })
      return
    }
    const identity = auth.socket(req)
    if (identity === false) return reject('403 Forbidden')
    if (identity && auth.accounts) {
      try {
        await auth.accounts.ready()
      } catch {
        return reject('503 Service Unavailable')
      }
      if (socket.destroyed) return
      if (clients.size + live.size >= 128 || host.active >= 16) return reject('503 Service Unavailable')
    }
    req.socket.setNoDelay(true)
    sockets.handleUpgrade(req, socket, head, (ws) => {
      host.active++
      let blocked = false
      const peer: Peer = {
        ip,
        get accountId() { return identity?.() },
        get handle() {
          const id = identity?.()
          return id && auth.accounts?.handleFor(id)
        },
        buffered() {
          const bytes = ws.bufferedAmount
          if (bytes > 128 * 1024) blocked = true
          return bytes
        },
        send(data) {
          if (ws.bufferedAmount > 512 * 1024) ws.terminate()
          else if (ws.readyState === WebSocket.OPEN) ws.send(data)
        },
        close: () => ws.close(4001, 'Replaced'),
      }
      const ttsToken = policy.isPublic && req.headers.origin
        ? access.tokens.issue(ip, req.headers.origin, () => rooms.spectating(peer))
        : undefined
      const state = { pong: true, active: now, peer }
      clients.set(ws, state)
      online.presence.connect(peer)
      // Leave headroom for action edges during a 120 Hz stick drag.
      const messages = new Bucket(90, 144)
      const lobby = new Bucket(12, 4)
      const probes = new Bucket(3, 1)
      const violations = new Bucket(8, 1)
      const replyError = (code: Failure) => peer.send(JSON.stringify({ type: 'error', code }))
      const fail = (code: 'rate' | 'invalid' | 'version') => {
        if (violations.take(performance.now())) replyError(code)
        else ws.terminate()
      }
      ws.on('error', () => ws.terminate())
      ws.on('pong', () => {
        state.pong = true
      })
      ws.on('close', () => {
        clients.delete(ws)
        online.presence.disconnect(peer)
        const closed = performance.now()
        host.active--
        host.seen = closed
        if (ttsToken) access.tokens.close(ttsToken, closed)
        online.disconnect(peer, closed)
        rooms.disconnect(peer, closed)
        ticks.refresh()
      })
      if (policy.isPublic) peer.send(JSON.stringify({ type: 'hello', ttsToken }))
      // A blocked spectator can miss the last lobby or post-game packet,
      // when there may be no more physics ticks to trigger a retry.
      socket.on('drain', () => {
        if (blocked) {
          blocked = false
          ticks.refresh()
        }
      })
      ws.on('message', (data, binary) => {
        if (ws.readyState !== WebSocket.OPEN) return
        const at = performance.now()
        if (!messages.take(at)) return fail('rate')
        if (binary && !(data instanceof Uint8Array)) return fail('invalid')
        let packet
        try {
          packet = decodeCommand(binary ? data as Uint8Array : data.toString())
        } catch (error) {
          return fail(error instanceof VersionMismatch ? 'version' : 'invalid')
        }
        if (!validate(packet, items)) return fail('invalid')
        if (packet.type === 'ping') {
          if (!probes.take(at)) return fail('rate')
        } else if (packet.type !== 'input' && packet.type !== 'leave' && !lobby.take(at)) return fail('rate')
        if (
          (packet.type === 'create' || packet.type === 'join' || packet.type === 'spectate' ||
            packet.type === 'queue:join' || packet.type === 'queue:resume' || packet.type === 'queue:party') &&
          !host.joins.take(at)
        )
          return fail('rate')
        state.active = at
        try {
          // Older clients can still propose a room alias. An authenticated
          // player must claim a handle before occupying a private seat.
          if ((packet.type === 'create' || packet.type === 'join') && peer.accountId && !peer.handle)
            return replyError('invalid')
          // Picks can come from a different hosting origin or a stale cache.
          // Keep the seat and its ordinary fittings, and show only premium
          // pieces the session's host can confirm. Never forward the ledger.
          if ('pick' in packet && packet.pick) {
            const { pick } = packet
            const id = peer.accountId
            const owned = id ? auth.accounts?.wardrobeFor(id) : undefined
            if (pick.signature && !owned?.includes(pick.signature)) delete pick.signature
            if (pick.recall && isPremium(pick.recall) && !owned?.includes(pick.recall)) delete pick.recall
            if (pick.skin && isPremium(pick.skin) && !owned?.includes(pick.skin)) delete pick.skin
          }
          if (isQueueCommand(packet)) {
            online.handle(peer, packet, at)
            ticks.refresh()
            return
          }
          if (online.linked(peer)) {
            if (packet.type !== 'leave') return replyError('started')
            online.disconnect(peer, at)
          }
          const error = rooms.handle(peer, packet, at)
          // A legal command can lose a draft or bench race, or arrive at a
          // full action queue. Only wire errors and traffic limits use fail().
          if (error) replyError(error)
          else if (packet.type !== 'input' && packet.type !== 'ping') ticks.refresh()
        } catch (err) {
          console.error('Room command failed', err)
          replyError('offline')
        }
      })
    })
  })

  const heartbeat = setInterval(() => {
    const now = performance.now()
    live.heartbeat(now)
    access.tokens.prune(now)
    access.auth.prune(now)
    access.feeds.prune(now)
    access.speech.prune(now)
    for (const [ip, h] of hosts) if (!h.active && now - h.seen > 120_000) hosts.delete(ip)
    for (const [ws, state] of clients) {
      if (
        (!state.pong && !rooms.loading(state.peer, now)) ||
        ws.bufferedAmount > 512 * 1024 ||
        (now - state.active > 120_000 && !rooms.linked(state.peer) && !online.linked(state.peer))
      ) {
        ws.terminate()
      } else if (ws.readyState === WebSocket.OPEN) {
        state.pong = false
        ws.ping()
        state.peer.send('{"type":"alive"}')
      }
    }
  }, 10_000)
  heartbeat.unref()
  server.on('close', () => {
    unsubscribe?.()
    ticks.close()
    clearInterval(heartbeat)
    sockets.close()
  })
  return {
    server,
    diagnostics: () => ({ ...rooms.diagnostics(), ...ticks.diagnostics() }),
    close: async () => {
      await new Promise<void>((done) => {
        live.close()
        for (const ws of clients.keys()) ws.terminate()
        server.close(() => done())
        server.closeAllConnections()
      })
      await Promise.all([history.flush(), online.flush(), speech.flush?.()])
    },
  }
}
