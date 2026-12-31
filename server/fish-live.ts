import WebSocket from 'ws'
import type { FishEvents, FishPool, FishSocket } from './fish-stream.ts'

export { FishFeed, FishResponseError, streamFish, type FishSocket } from './fish-stream.ts'

export type ConnectFish = (url: string, options: WebSocket.ClientOptions) => FishSocket
export const connectFish: ConnectFish = (url, options) => new WebSocket(url, options)

// Fish permits a fresh StartEvent after a successful FinishEvent. Reuse at
// most two clean connections per account (lead and analyst), never open one
// speculatively and never let an idle connection own a synthesis listener.
export class FishSessions implements FishPool {
  private idle = new Map<WebSocket, () => void>()

  take() {
    for (const [socket, detach] of this.idle) {
      detach()
      if (socket.readyState === WebSocket.OPEN) return socket
      socket.on('error', () => {})
    }
  }

  release(socket: FishSocket, events: FishEvents) {
    if (!(socket instanceof WebSocket)) return socket.terminate()
    socket.off('open', events.open).off('message', events.message)
    socket.off('unexpected-response', events['unexpected-response'])
    socket.off('error', events.error).off('close', events.close)
    this.keep(socket)
  }

  keep(socket: WebSocket) {
    if (this.idle.size === 2 || socket.readyState !== WebSocket.OPEN) {
      socket.on('error', () => {})
      return socket.close(1000)
    }
    const detach = () => {
      this.idle.delete(socket)
      clearTimeout(timer)
      socket.off('message', discard).off('error', discard).off('close', detach)
    }
    const discard = () => {
      detach()
      socket.on('error', () => {})
      socket.terminate()
    }
    const timer = setTimeout(() => socket.close(1000), 45_000)
    timer.unref()
    this.idle.set(socket, detach)
    socket.on('message', discard).on('error', discard).on('close', detach)
  }

  close() {
    for (const [socket, detach] of this.idle) {
      detach()
      socket.on('error', () => {})
      socket.close(1000)
    }
  }
}
