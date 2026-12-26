// One monotonic, absolute deadline for the whole host. Lobby mutations can
// move it either way. Input packets never need to touch the timer.
export function roomTimer(update: (now: number) => number, clock = () => performance.now()) {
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
    pending = setTimeout(
      () => {
        pending = undefined
        if (clock() < deadline) schedule(deadline)
        else refresh()
      },
      Math.max(1, Math.floor(at - clock())),
    )
    pending.unref()
  }

  function refresh() {
    if (!closed) schedule(update(clock()))
  }

  return {
    refresh,
    close() {
      closed = true
      clearTimeout(pending)
    },
  }
}
