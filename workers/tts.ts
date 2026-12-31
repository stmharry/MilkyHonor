import { liveGrant, liveSession, protocol } from '../server/live-session.ts'
import { RequestLimits } from '../server/limits.ts'
import { maxSpeechBytes } from '../src/broadcast/voice-line.ts'
import { readLine, workerSpeech } from './speech.ts'
import {
  call,
  close,
  deny,
  privateRequest,
  service,
  upgrade,
  type RoomServices,
  type SpeechGrant,
} from './transport.ts'
import type { Route } from './transport.ts'

interface Env extends RoomServices {
  LOBBY: Fetcher
  BUCKET: R2Bucket
  FISH_AUDIO_API_KEY?: string
  SPEECH: RateLimit
}

async function lineFrom(request: Request) {
  if (Number(request.headers.get('Content-Length')) > maxSpeechBytes) return 413
  if (!request.body) return 400
  const reader = request.body.getReader()
  const bytes = new Uint8Array(maxSpeechBytes)
  let used = 0
  let expired = false
  const timeout = setTimeout(() => {
    expired = true
    void reader.cancel().catch(() => {})
  }, 5000)
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (expired) return 408
      if (done)
        return readLine(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used)))) ?? 400
      if (value.byteLength > bytes.length - used) {
        void reader.cancel().catch(() => {})
        return 413
      }
      bytes.set(value, used)
      used += value.byteLength
    }
  } catch {
    return 400
  } finally {
    clearTimeout(timeout)
  }
}

export async function serveSpeech(req: Request, env: Env, ctx: ExecutionContext, ip: string) {
  const streaming = new URL(req.url).pathname === '/tts/live'
  const origin = req.headers.get('Origin')
  if (!origin) return deny()
  if (streaming) {
    if (req.method !== 'GET' || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return deny(426)
  } else {
    if (req.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type, X-TTS-Token, X-TTS-Fallback',
          'Access-Control-Max-Age': '600',
        },
      })
    if (req.method !== 'POST') return deny(405)
  }
  const token = streaming
    ? liveGrant(req.headers.get('Sec-WebSocket-Protocol') ?? undefined)
    : req.headers.get('X-TTS-Token')
  if (!token || !/^\d{4}[\w-]{28}$/.test(token)) return deny()
  const route = await call<Route | null>(env.LOBBY, '/route', { code: token.slice(0, 4) })
  if (!route) return deny()
  const grant: SpeechGrant = { ip, token, origin }
  const owner = service(env, route)
  const authorized = async () => {
    const response = await owner.fetch(privateRequest('/speech', grant, route))
    await response.body?.cancel()
    return response.status === 204
  }
  if (!(await authorized())) return deny()
  if (!(await env.SPEECH.limit({ key: ip })).success) return deny(429)
  const speech = workerSpeech(env, ctx)
  if (!streaming) {
    if (req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return deny(415)
    const line = await lineFrom(req)
    if (typeof line === 'number') return deny(line)
    if (!(await authorized())) return deny()
    try {
      const clip = await speech.say(line, req.headers.get('X-TTS-Fallback') === 'edge')
      return new Response(new Uint8Array(clip.bytes), {
        headers: {
          'Content-Type': 'audio/mpeg',
          'X-Voice': clip.voice,
          'Cache-Control': 'no-store',
          'Access-Control-Expose-Headers': 'X-Voice',
        },
      })
    } catch {
      return deny(503)
    }
  }

  const [client, ws] = Object.values(new WebSocketPair())
  ws.accept()
  const requests = new RequestLimits(12, 1.2)
  let active = true
  let timer: ReturnType<typeof setTimeout>
  function renew() {
    clearTimeout(timer)
    timer = setTimeout(() => close(ws), 120_000)
  }
  renew()
  const session = liveSession(
    {
      get readyState() {
        return ws.readyState
      },
      get bufferedAmount() {
        return ws.bufferedAmount || 0
      },
      send: (bytes) => ws.send(bytes),
      drop: () => close(ws, 4002),
    },
    ip,
    speech,
    () => active,
    () => !!requests.check(ip),
    renew,
    (key, _, listener, lang) => {
      let disposed = false
      let upstream: WebSocket | undefined
      const attach = async () => {
        const response = await owner.fetch(privateRequest('/booth', { ...grant, key, lang }, route, true))
        const socket = response.webSocket
        if (!socket) return
        socket.accept()
        if (disposed) return close(socket)
        upstream = socket
        socket.addEventListener('message', ({ data }) => {
          if (disposed || typeof data !== 'string') return
          const { tick, lead } = JSON.parse(data)
          if (lead) listener.offer(tick, lead)
          else listener.release(tick)
        })
        socket.addEventListener('close', () => listener.detach())
        socket.addEventListener('error', () => listener.detach())
      }
      void attach().catch(() => listener.detach())
      return () => {
        disposed = true
        if (upstream) close(upstream)
      }
    },
  )
  // Preserve the order of append / close / cancel, even if a binding resolves
  // out of order. A request owns its WebSockets and any unfinished synthesis.
  let chain = Promise.resolve()
  let pending = 0
  ws.addEventListener('message', ({ data }) => {
    if (
      !active ||
      typeof data !== 'string' ||
      data.length > maxSpeechBytes ||
      Buffer.byteLength(data) > maxSpeechBytes ||
      ++pending > 32
    )
      return session.drop()
    chain = chain
      .then(async () => {
        if (!active || !(await authorized())) return session.drop()
        if (active) session.receive(data)
      })
      .catch(session.drop)
      .finally(() => {
        pending--
      })
  })
  const stop = () => {
    active = false
    clearTimeout(timer)
    session.stop()
    speech.closeIdle()
  }
  ws.addEventListener('close', stop)
  ws.addEventListener('error', stop)
  return upgrade(client, protocol)
}
