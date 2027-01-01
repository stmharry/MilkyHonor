import { watchForeground } from './foreground.ts'
import { decodeReply, expand, encodeCommand, type Failure, type Reply } from './protocol.ts'
import { roomTicket } from './room-auth.ts'
import { projectSite } from '../account-types.ts'
import type { CheckBuild } from '../build.ts'
import type { Room } from './api.ts'
import type { Delay, Timeline } from '../broadcast/types.ts'
import type { Frame } from '../sim/types.ts'
import { roomCode, routedSocket } from '../ui/lobby/address.ts'

export interface WatchEvents {
  checkBuild?: CheckBuild
  ttsToken?(token: string | undefined): void
  status(state: 'connecting' | 'connected' | 'retrying'): void
  error(code: Failure): void
  watch(room?: Room, booth?: string): void
  play(code: string, frame: Frame, timeline: Timeline): void
}

// No path from a spectator to Client.input, room membership or a resume token.
// A new subscription always uses a fresh baseline. Old socket callbacks cannot
// append a live packet to a delayed stream after the operator switches clocks.
export class Watch {
  private socket?: WebSocket
  private connection = 0
  private foreground?: ReturnType<typeof watchForeground>
  private timer?: number
  private failures = 0
  private baseline?: Frame
  private code?: string
  private timeline: Timeline = { gold: [], events: [] }
  constructor(
    private readonly url: string,
    private pin: string | undefined,
    private delay: Delay,
    private events: WatchEvents,
  ) {
    this.connect()
  }

  private connect = async () => {
    const generation = ++this.connection
    this.events.status(this.failures ? 'retrying' : 'connecting')
    if (this.connection !== generation) return
    let protocols: string[] | undefined
    if (globalThis.location?.href?.startsWith(projectSite)) {
      try {
        // Bind each Pages upgrade to the original socket before adding a public room hint.
        const ticket = roomTicket(this.url)
        if (ticket) protocols = await ticket
      } catch {
        // TV is public. Continue as a guest if the optional ticket fails.
      }
      if (this.connection !== generation) return
    }
    this.connectSocket(protocols)
  }

  private connectSocket(protocols?: string[]) {
    let ws: WebSocket
    try {
      const target = routedSocket(this.url, this.pin ? { room: this.pin } : undefined)
      ws = protocols ? new WebSocket(target, protocols) : new WebSocket(target)
    } catch {
      this.events.error('offline')
      return
    }
    ws.binaryType = 'arraybuffer'
    this.socket = ws
    let greeted = false
    const lost = () => {
      if (this.socket !== ws) return
      this.dispose()
      this.timer = window.setTimeout(this.connect, Math.min(8000, 500 * 2 ** Math.min(4, this.failures++)))
      this.events.status('retrying')
    }
    const watchdog = (interval: number) => {
      window.clearTimeout(this.timer)
      this.timer = window.setTimeout(lost, interval)
    }
    // Spectators cannot ping. Expect frames only after tick zero, including
    // on delayed TV where an initial watch can precede the first frame by 10 s.
    this.foreground = watchForeground(ws, () => {
      watchdog(24000)
      return this.baseline?.tick && this.baseline.winner === null ? 'stream' : 'heartbeat'
    }, lost)
    watchdog(8500)
    ws.onopen = () => {
      if (this.socket !== ws) return
      this.events.checkBuild?.('open')
      ws.send(encodeCommand({ type: 'spectate', code: this.pin, delay: this.delay }))
    }
    ws.onclose = lost
    ws.onmessage = (e) => {
      if (this.socket !== ws) return
      watchdog(24000)
      try {
        const result: Reply = decodeReply(e.data)
        this.foreground?.received(result)
        if (result.type === 'alive') return
        if (result.type === 'hello') {
          greeted = true
          this.events.ttsToken?.(result.ttsToken)
          return this.events.checkBuild?.('hello')
        }
        if (result.type === 'error') {
          if (result.code === 'version') this.events.checkBuild?.('version')
          this.dispose()
          this.events.error(result.code)
          return
        }
        if (result.type === 'watch') {
          const room = result.room
          if (
            result.delay !== this.delay ||
            (this.pin && this.pin !== room?.code) ||
            (room &&
              (!roomCode(room.code) ||
                !['duel', 'classic', 'aram'].includes(room.mode) ||
                !Array.isArray(room.members) ||
                !Array.isArray(room.banned)))
          )
            throw Error('Invalid broadcast')
          // Keep finishing calls authorized during a disconnect. Older servers
          // skip hello entirely, so retire the previous token on subscription.
          if (!greeted) this.events.ttsToken?.(undefined)
          this.baseline = undefined
          this.timeline = { gold: [], events: [] }
          this.code = room?.code
          this.failures = 0
          this.events.checkBuild?.('watch')
          this.events.status('connected')
          const key = result.booth
          const booth = this.delay === 10 && typeof key === 'string' && /^[\w-]{32}$/.test(key) ? key : undefined
          this.events.watch(room, booth)
          return
        }
        if (
          (result.type !== 'broadcast' && result.type !== 'broadcast-delta') ||
          !this.code ||
          result.code !== this.code
        )
          throw Error('Unexpected data')
        if (result.type === 'broadcast') {
          this.baseline = result.frame
          this.timeline = result.timeline
        } else {
          if (!this.baseline) throw Error('No baseline')
          this.baseline = expand(this.baseline, result.delta)
          if (result.add) {
            if (this.timeline.gold.length + result.add.gold.length > 16384 ||
              this.timeline.events.length + result.add.events.length > 4096) throw Error('Long timeline')
            this.timeline.gold.push(...result.add.gold)
            this.timeline.events.push(...result.add.events)
          }
        }
        this.events.play(this.code, this.baseline, this.timeline)
      } catch {
        // A JSON parse error can include a fragment of the greeting.
        console.warn('Unable to read broadcast')
        lost()
      }
    }
  }

  dispose() {
    this.connection++
    this.foreground?.dispose()
    this.foreground = undefined
    window.clearTimeout(this.timer)
    const old = this.socket
    this.socket = undefined
    if (old) {
      old.onmessage = old.onopen = old.onclose = null
      old.close()
    }
  }
}
