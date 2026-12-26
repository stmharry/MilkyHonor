import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { isIP } from 'node:net'
import { hostname } from 'node:os'
import { lstat, readFile, realpath, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import { VERSION, type Failure } from '../src/net/protocol.ts'
import { readBuild } from '../src/build.ts'
import { Rooms, type Factory, type Peer } from './rooms.ts'
import { roomTimer } from './timer.ts'
import { validate } from './validation.ts'
import { discover } from './lan.ts'
import { MatchHistory } from './history.ts'
import { saveMatch } from './history-match.ts'
import { HistoryFeeds } from './history-http.ts'
import { readLine, SpeechCache } from './tts.ts'
import { acceptsGzip, StaticCache } from './static-cache.ts'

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
  limits: Map<string, { seen: number; bucket: Bucket }>,
  assets: StaticCache,
) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cache-Control', 'no-cache')
  if (!allowedHost(req.headers.host)) {
    req.resume()
    res.writeHead(421).end()
    return
  }
  if (/^\/(?:history|leaderboard)(?:\?|$)/.test(req.url ?? '')) {
    const { origin, host } = req.headers
    // A different service on the same laptop isn't the game origin.
    const allowed =
      allowedOrigin(origin, host) && (!origin || pages.has(origin) || new URL(origin).host === host)
    return reports.serve(req, res, allowed)
  }
  if (req.url === '/tts') {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin')
    const fail = (status: number) => {
      res.writeHead(status).end()
      req.resume()
    }
    const origin = req.headers.origin
    if (!allowedOrigin(origin, req.headers.host)) return fail(403)
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Expose-Headers', 'X-Voice')
    }
    if (req.method === 'OPTIONS') {
      res
        .writeHead(204, {
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
        })
        .end()
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS')
      return fail(405)
    }
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return fail(415)
    if (Number(req.headers['content-length']) > 2048) return fail(413)
    const ip = req.socket.remoteAddress || ''
    const now = performance.now()
    if (!limits.has(ip) && limits.size >= 2048) return fail(503)
    const entry = limits.get(ip) ?? { seen: now, bucket: new Bucket(24, 3) }
    entry.seen = now
    limits.set(ip, entry)
    if (!entry.bucket.take(now)) return fail(429)
    let raw = ''
    req.setEncoding('utf8')
    for await (const part of req.iterator({ destroyOnReturn: false })) {
      raw += part
      if (Buffer.byteLength(raw) > 2048) return fail(413)
    }
    let line
    try {
      line = readLine(JSON.parse(raw))
    } catch {
      /* invalid JSON */
    }
    if (!line) return fail(400)
    try {
      const { voice, bytes } = await speech.say(line)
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
    const data = path === '/lan' ? discover(req.socket.localPort!, rooms.directory()) : { ok: true }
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
  const type = mime.get(extname(path))
  if (
    !type ||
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
  if (!file.startsWith(root + sep)) {
    res.writeHead(404).end()
    return
  }
  const info = await stat(file)
  if (!info.isFile()) {
    res.writeHead(404).end()
    return
  }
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

const pages = new Set(['https://www.stmharry.io', 'https://stmharry.github.io'])
const local = new Set(['localhost', '127.0.0.1', '[::1]'])
const machine = hostname().toLowerCase()

// The same-origin check alone cannot distinguish a LAN name from an
// unrelated domain that happens to resolve to the room server.
function allowedHost(host?: string) {
  if (!host || !/^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i.test(host)) return false
  try {
    const name = new URL('http://' + host).hostname.replace(/\.$/, '')
    if (isIP(name.startsWith('[') ? name.slice(1, -1) : name) || name === machine) return true
    if (/^[a-z0-9-]+$/.test(name) || /\.(?:local|lan|home\.arpa|ts\.net)$/.test(name)) return true
    return !!process.env.MILKY_HOSTS?.split(',').some(value => value.trim().toLowerCase() === name)
  } catch {
    return false
  }
}

export function allowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!host || !allowedHost(host)) return false
  if (origin === undefined || pages.has(origin)) return true
  try {
    const from = new URL(origin)
    if (from.origin !== origin || !['https:', 'http:'].includes(from.protocol)) return false
    const to = new URL(from.protocol + '//' + host)
    return from.host === to.host || (local.has(from.hostname) && local.has(to.hostname))
  } catch {
    return false
  }
}

class Bucket {
  private last = performance.now()
  private tokens: number
  private capacity: number
  private rate: number
  constructor(capacity: number, rate: number) {
    this.tokens = this.capacity = capacity
    this.rate = rate
  }
  take(now: number) {
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) * this.rate) / 1000)
    this.last = now
    if (this.tokens < 1) return false
    this.tokens--
    return true
  }
}

export function createHost(
  dist: string,
  factory: Factory,
  items: ReadonlySet<string>,
  speech = new SpeechCache(),
  history = new MatchHistory(null),
) {
  const limits = new Map<string, { seen: number; bucket: Bucket }>()
  const assets = new StaticCache()
  const reports = new HistoryFeeds(history)
  const rooms = new Rooms(factory, (frame, timeline, seats) => {
    const match = saveMatch(frame, timeline, seats, Date.now())
    if (match) history.add(match)
  })
  const ticks = roomTimer((now) => rooms.update(now))
  const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000 }, (req, res) => {
    serve(req, res, dist, rooms, speech, reports, limits, assets).catch(() => {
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
  const clients = new Map<WebSocket, { pong: boolean; active: number; peer: Peer }>()
  const hosts = new Map<string, { seen: number; open: Bucket; joins: Bucket }>()
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    const reject = (status: string) =>
      socket.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
    if (req.url !== '/ws' || !allowedOrigin(req.headers.origin, req.headers.host)) {
      reject('403 Forbidden')
      return
    }
    const ip = req.socket.remoteAddress ?? ''
    const now = performance.now()
    if (clients.size >= 128 || (!hosts.has(ip) && hosts.size >= 2048)) {
      reject('503 Service Unavailable')
      return
    }
    const host = hosts.get(ip) ?? { seen: now, open: new Bucket(40, 4), joins: new Bucket(24, 1) }
    host.seen = now
    hosts.set(ip, host)
    if (!host.open.take(now)) {
      reject('429 Too Many Requests')
      return
    }
    req.socket.setNoDelay(true)
    sockets.handleUpgrade(req, socket, head, (ws) => {
      let blocked = false
      const peer: Peer = {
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
      const state = { pong: true, active: now, peer }
      clients.set(ws, state)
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
        rooms.disconnect(peer, performance.now())
        ticks.refresh()
      })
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
        if (binary) return fail('invalid')
        let packet
        try {
          packet = JSON.parse(data.toString())
        } catch {
          return fail('invalid')
        }
        if (packet?.v !== VERSION) return fail('version')
        if (!validate(packet, items)) return fail('invalid')
        if (packet.type === 'ping') {
          if (!probes.take(at)) return fail('rate')
        } else if (packet.type !== 'input' && packet.type !== 'leave' && !lobby.take(at)) return fail('rate')
        if (
          (packet.type === 'create' || packet.type === 'join' || packet.type === 'spectate') &&
          !host.joins.take(at)
        )
          return fail('rate')
        state.active = at
        try {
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
    for (const [ip, h] of limits) if (now - h.seen > 120_000) limits.delete(ip)
    for (const [ip, h] of hosts) if (now - h.seen > 120_000) hosts.delete(ip)
    for (const [ws, state] of clients) {
      if (
        (!state.pong && !rooms.loading(state.peer, now)) ||
        ws.bufferedAmount > 512 * 1024 ||
        (now - state.active > 120_000 && !rooms.linked(state.peer))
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
    ticks.close()
    clearInterval(heartbeat)
    sockets.close()
  })
  return {
    server,
    close: async () => {
      await new Promise<void>((done) => {
        for (const ws of clients.keys()) ws.terminate()
        server.close(() => done())
        server.closeAllConnections()
      })
      await history.flush()
    },
  }
}
