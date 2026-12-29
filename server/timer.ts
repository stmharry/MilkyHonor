import { SampleWindow } from '../src/net/samples.ts'

// One monotonic, absolute deadline for the whole host. Lobby mutations can
// move it either way. Input packets never need to touch the timer.
export function roomTimer(update: (now: number) => number, clock = () => performance.now()) {
  const eventLoopDelayMs = new SampleWindow()
  let pending: NodeJS.Timeout | undefined
  let deadline = Infinity
  let closed = false

  function schedule(at: number) {
    if (pending && at === deadline) return
    clearTimeout(pending)
    deadline = at
    pending = undefined
    if (at === Infinity) return
    // Start the wait on the near side of the deadline. Recheck the
    // monotonic clock on wake. No spinning or polling between ticks.
    const start = clock()
    const wait = Math.max(1, Math.floor(at - start))
    pending = setTimeout(() => {
      pending = undefined
      const now = clock()
      // Observe actual timer wake delay, separately from simulation lateness.
      // Reuse the room timer so an idle host never wakes just to take samples.
      eventLoopDelayMs.add(Math.max(0, now - start - wait))
      if (now < deadline) schedule(deadline)
      else schedule(update(now))
    }, wait)
    pending.unref()
  }

  function refresh() {
    if (!closed) schedule(update(clock()))
  }

  return {
    refresh,
    diagnostics: () => ({ eventLoopDelayMs: eventLoopDelayMs.snapshot() }),
    close() {
      closed = true
      clearTimeout(pending)
    },
  }
}
