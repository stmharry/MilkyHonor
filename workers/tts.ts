import { createHash, createHmac } from 'node:crypto'
import { liveGrant, liveSession, protocol } from '../server/live-session.ts'
import { RequestLimits } from '../server/limits.ts'
import { maxSpeechBytes } from '../src/broadcast/voice-line.ts'
import { speechRoom } from '../src/room-code.ts'
import { database, type DatabaseEnv } from './db.ts'
import { fishPolicy, refreshFish, type FishSettings } from './fish-access.ts'
import { postBudget, readLine, workerSpeech } from './speech.ts'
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

interface Env extends RoomServices, FishSettings, DatabaseEnv {
  LOBBY: Fetcher
  BUCKET: R2Bucket
  FISH_AUDIO_API_KEY?: string
  SPEECH: RateLimit
}

function speechClient(env: Env, network: string) {
  const secret = env.AUTH_SESSION_SECRET?.trim() || env.FISH_AUDIO_API_KEY?.trim()
  const digest = secret ? createHmac('sha256', secret) : createHash('sha256')
  return digest.update('milky-honor:speech-client:v1\0').update(network).digest('hex')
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

export async function serveSpeech(req: Request, env: Env, ctx: ExecutionContext, ip: string, network: string) {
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
  const code = speechRoom(token)
  if (!token || !code) return deny()
  const route = await call<Route | null>(env.LOBBY, '/route', { code })
  if (!route) return deny()
  const policy = env.FISH_AUDIO_API_KEY?.trim() ? fishPolicy(env) : undefined
  const grant: SpeechGrant = { ip, token, origin, policy: policy?.version }
  const owner = service(env, route)
  // A valid audience ticket always permits free commentary. A missing
  // entitlement header (including from an older draining slot) never pays.
  const authorized = async (): Promise<boolean | undefined> => {
    let response = await owner.fetch(privateRequest('/speech', grant, route))
    await response.body?.cancel()
    if (response.status !== 204) return
    const keys = response.headers.get('X-Fish-Refresh')
    if (keys && policy) {
      const refresh = await refreshFish(database(env), policy, keys).catch(() => undefined)
      if (!refresh?.length) return false
      response = await owner.fetch(privateRequest('/speech', { ...grant, refresh }, route))
      await response.body?.cancel()
      if (response.status !== 204) return
    }
    return !!policy && response.headers.get('X-Fish-Allowed') === '1'
  }
  const initial = await authorized()
  if (initial === undefined) return deny()
  if (!(await env.SPEECH.limit({ key: network })).success) return deny(429)
  const client = speechClient(env, network)
  const provider = (paid: boolean) =>
    workerSpeech(paid ? env : { BUCKET: env.BUCKET, LOBBY: env.LOBBY }, ctx, client)
  if (!streaming) {
    if (req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return deny(415)
    const line = await lineFrom(req)
    if (typeof line === 'number') return deny(line)
    const paid = await authorized()
    if (paid === undefined) return deny()
    try {
      const edgeOnly = !paid || req.headers.get('X-TTS-Fallback') === 'edge'
      const speech = provider(!edgeOnly)
      const job = speech.say(line, edgeOnly)
      // Keep a paid request and its cache write alive if the viewer leaves.
      if (!edgeOnly && env.FISH_AUDIO_API_KEY) ctx.waitUntil(job.catch(() => {}))
      const clip = await job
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

  const id = crypto.randomUUID()
  const permit = (op: 'acquire' | 'renew' | 'release') =>
    postBudget(env.LOBBY, '/budget/permit', { client, id, op }, AbortSignal.timeout(10_000))
  if ((await permit('acquire')) !== true) return deny(429)
  let ws: WebSocket
  let response: Response
  try {
    const pair = new WebSocketPair()
    ws = pair[1]
    ws.accept()
    response = upgrade(pair[0], protocol)
  } catch {
    ctx.waitUntil(permit('release'))
    return deny(503)
  }
  const requests = new RequestLimits(12, 1.2)
  let active = true
  let timer: ReturnType<typeof setTimeout>
  function resetIdle() {
    clearTimeout(timer)
    timer = setTimeout(() => stop(1000), 120_000)
  }
  // Renew independently of activity. Leave ample headroom under the 150 s
  // durable expiry even if a binding stalls or fails to honor cancellation.
  async function refreshPermit() {
    refresh = setTimeout(() => stop(4002), 30_000)
    const renewed = await permit('renew')
    clearTimeout(refresh)
    if (!active) return
    if (renewed !== true) return stop(4002)
    refresh = setTimeout(refreshPermit, 60_000)
  }
  let refresh = setTimeout(refreshPermit, 60_000)
  resetIdle()
  const speech = provider(initial)
  const session = liveSession(
    {
      get readyState() {
        return ws.readyState
      },
      get bufferedAmount() {
        return ws.bufferedAmount || 0
      },
      send: (bytes) => ws.send(bytes),
      drop: () => stop(4002),
    },
    ip,
    speech,
    () => active,
    () => !!requests.check(network),
    resetIdle,
    (key, _, listener, lang) => {
      if (!initial) return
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
        // Close the old provider and cancel retained fight clauses on a
        // host change. A fresh socket or HTTP fallback checks the new host.
        if (!active || (await authorized()) !== initial) return session.drop()
        if (active) session.receive(data)
      })
      .catch(session.drop)
      .finally(() => {
        pending--
      })
  })
  function stop(code?: number) {
    if (!active) return
    active = false
    clearTimeout(timer)
    clearTimeout(refresh)
    ctx.waitUntil(permit('release'))
    session.stop()
    speech.closeIdle()
    if (code) close(ws, code)
  }
  ws.addEventListener('close', () => stop())
  ws.addEventListener('error', () => stop(4002))
  return response
}
