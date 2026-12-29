const activePages = new Set(['lobby', 'draft', 'aram-draft', 'battle', 'broadcast'])

/** Keep one screen lock across matchmaking, play and the entire TV session. */
export function watchWakeLock(win = window): () => void {
  let wake: WakeLock
  try {
    wake = win.navigator.wakeLock
    if (!wake?.request) return () => {}
  } catch {
    return () => {}
  }

  const doc = win.document
  const events = new AbortController()
  const { signal } = events
  let shown = true
  let lock: WakeLockSentinel | undefined
  let busy = false
  let generation = 0

  function wanted() {
    if (signal.aborted || !shown || doc.hidden) return false
    return doc.body.hasAttribute('data-queuing') || activePages.has(doc.body.dataset.page ?? '')
  }

  async function sync() {
    const needed = wanted()
    // A request cannot be cancelled. Invalidate it even for a brief trip away.
    if (!needed) generation++
    if (busy) return
    // The system can revoke a lock. Wait for a lifecycle event before retrying.
    if (lock?.released) lock = undefined
    if (needed === !!lock) return

    busy = true
    const attempt = generation
    try {
      if (lock) {
        const previous = lock
        lock = undefined
        await previous.release()
      } else {
        const next = await wake.request('screen')
        if (next.released) return
        if (attempt !== generation || !wanted()) await next.release()
        else lock = next
      }
    } catch {
      // Permission and power policy can change at any time.
    } finally {
      busy = false
      // Only an intervening return to play can warrant another request.
      if ((!needed || attempt !== generation) && wanted()) void sync()
    }
  }

  const observer = new win.MutationObserver(sync)
  observer.observe(doc.body, { attributes: true, attributeFilter: ['data-page', 'data-queuing'] })
  doc.addEventListener('visibilitychange', sync, { signal })
  function onPage(event: Event) {
    shown = event.type === 'pageshow'
    void sync()
  }
  win.addEventListener('pagehide', onPage, { signal })
  win.addEventListener('pageshow', onPage, { signal })
  void sync()
  return () => {
    events.abort()
    observer.disconnect()
    void sync()
  }
}
