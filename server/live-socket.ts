import { WebSocket, WebSocketServer } from 'ws'
import type { Rooms } from './rooms.ts'
import type { RequestLimits } from './limits.ts'
import type { SpeechCache } from './speech-core.ts'
import { maxSpeechBytes } from './speech-body.ts'
import { liveSession, protocol } from './live-session.ts'
export { liveGrant } from './live-session.ts'

export class LiveSockets {
  readonly server = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    maxPayload: maxSpeechBytes,
    maxFragments: 16,
    maxBufferedChunks: 64,
    perMessageDeflate: false,
    handleProtocols: () => protocol,
  })
  private clients = new Map<WebSocket, { pong: boolean; last: number }>()

  constructor(
    private speech: SpeechCache,
    private limits: RequestLimits,
    private follow?: Rooms['followBooth'],
  ) {}

  get size() {
    return this.clients.size
  }

  attach(ws: WebSocket, ip: string, authorized: () => boolean) {
    const state = { pong: true, last: performance.now() }
    this.clients.set(ws, state)
    const session = liveSession({
      get readyState() { return ws.readyState },
      get bufferedAmount() { return ws.bufferedAmount },
      send: (data) => ws.send(data),
      drop: () => ws.terminate(),
    }, ip, this.speech, authorized, () => !!this.limits.check(ip), (at) => { state.last = at }, this.follow)
    ws.on('pong', () => { state.pong = true })
    ws.on('error', session.drop)
    ws.on('close', () => {
      session.stop()
      this.clients.delete(ws)
      if (!this.clients.size) this.speech.closeIdle?.()
    })
    ws.on('message', (data, binary) => binary ? session.drop() : session.receive(data.toString()))
  }

  heartbeat(now: number) {
    for (const [ws, state] of this.clients) {
      if (!state.pong || now - state.last > 120_000) ws.terminate()
      else if (ws.readyState === WebSocket.OPEN) {
        state.pong = false
        ws.ping()
      }
    }
  }

  close() {
    for (const ws of this.clients.keys()) ws.terminate()
    this.server.close()
  }
}
