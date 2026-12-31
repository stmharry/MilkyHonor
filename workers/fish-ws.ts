import type { ConnectFish, FishEvents } from '../server/fish-stream.ts'

// One upgrade per take. Never transfer a live socket to another Worker request.
export const connectFish: ConnectFish = (_, { headers }) => {
  const events: Partial<FishEvents> = {}
  const controller = new AbortController()
  let socket: WebSocket | undefined
  let closed = false

  function fail() {
    if (!closed) events.error?.()
  }
  function message({ data }: MessageEvent) {
    if (closed) return
    if (!(data instanceof ArrayBuffer)) return fail()
    events.message?.(new Uint8Array(data), true)
  }
  function close(ws: WebSocket) {
    ws.removeEventListener('message', message)
    ws.removeEventListener('close', fail)
    ws.removeEventListener('error', fail)
    try {
      ws.close(1000)
    } catch {
      // The peer may have already closed the socket.
    }
  }
  async function upgrade() {
    const response = await fetch('https://api.fish.audio/v1/tts/live', {
      headers: { ...headers, Upgrade: 'websocket' },
      redirect: 'manual',
      signal: controller.signal,
    })
    const ws = response.webSocket
    if (!ws) {
      if (!closed) events['unexpected-response']?.(undefined, { statusCode: response.status })
      await response.body?.cancel()
      return
    }
    socket = ws
    ws.binaryType = 'arraybuffer'
    ws.accept()
    if (closed) return close(ws) // A late upgrade raced with cancellation.
    if (response.status !== 101) return fail()
    ws.addEventListener('message', message)
    ws.addEventListener('close', fail)
    ws.addEventListener('error', fail)
    events.open?.()
  }

  upgrade().catch(fail)
  return {
    get readyState() {
      return socket?.readyState ?? 0
    },
    on(event, listener) {
      events[event] = listener
    },
    send(data) {
      if (!socket || closed || socket.readyState !== 1) throw Error('Speech unavailable')
      socket.send(data)
    },
    terminate() {
      if (closed) return
      closed = true
      if (socket) close(socket)
      else controller.abort()
    },
  }
}
