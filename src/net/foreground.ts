import type { Reply } from './protocol.ts'

// A suspended browser can still report OPEN long after losing the transport.
// Quiet subscriptions have no request/reply probe. Allow the host's 10 s
// heartbeat, with a little time for suspended event delivery on return.
const grace = 1500
type Probe = number | 'stream' | 'heartbeat'

export function watchForeground(ws: WebSocket, probe: () => Probe | undefined, stalled: () => void) {
  const doc = globalThis.document
  const win = globalThis.window
  if (!doc?.addEventListener || !win?.addEventListener) return
  let lastReceived = Date.now()
  let lastCheck = -Infinity
  let pending: Probe | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  function finish() {
    clearTimeout(timer)
    timer = undefined
    pending = undefined
  }
  function cancel() {
    finish()
    lastCheck = -Infinity
  }
  function check() {
    if (doc.hidden) return cancel()
    // pageshow can follow a visibilitychange even after the reply has arrived.
    const now = performance.now()
    if (pending !== undefined || now - lastCheck < grace) return
    if (ws.readyState === undefined || ws.readyState !== WebSocket.OPEN) return
    pending = probe()
    if (pending === undefined) return
    lastCheck = now
    const age = Math.max(0, Date.now() - lastReceived)
    timer = setTimeout(() => {
      cancel()
      if (!doc.hidden) stalled()
    }, grace + (pending === 'heartbeat' ? Math.max(0, 10_000 - age) : 0))
  }
  doc.addEventListener('visibilitychange', check)
  win.addEventListener('pageshow', check)
  win.addEventListener('pagehide', cancel)
  return {
    cancel,
    received(reply: Reply) {
      lastReceived = Date.now()
      if (pending === undefined) return
      // Old queued messages and normal RTT samples cannot answer a new ping.
      if (typeof pending === 'number' && (reply.type !== 'pong' || reply.nonce !== pending)) return
      if (pending === 'stream' && (reply.type === 'alive' || reply.type === 'hello')) return
      finish()
    },
    dispose() {
      cancel()
      doc.removeEventListener('visibilitychange', check)
      win.removeEventListener('pageshow', check)
      win.removeEventListener('pagehide', cancel)
    },
  }
}
