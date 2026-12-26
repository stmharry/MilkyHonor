import { version } from './release.ts'

function newer(candidate: string) {
  return /^\d+\.\d+\.\d+$/.test(candidate) && candidate.localeCompare(version, 'en', { numeric: true }) > 0
}

/** An intermediary can retain a bare .js URL for hours, even with updateViaCache
 * set to none. Check for new releases independently of the installed script.
 * A failed or partial deployment keeps the current offline game intact. */
export function offline(ready: (state: 'ready' | 'upgrade') => void) {
  if (!import.meta.env.PROD || !globalThis.isSecureContext) return
  let sw:ServiceWorkerContainer
  try {
    if (!navigator.serviceWorker) return
    sw=navigator.serviceWorker
  } catch { return }
  // Older workers only understand the string. Keep the version query
  // compatible, and identify this document to workers with split bundles.
  const ask = () => {
    const worker = sw.controller
    // Cache Storage preserves the response URL used to populate a record,
    // including the worker's ?release=… suffix on the script.
    worker?.postMessage({ type: 'using', version, entry: import.meta.url.split('?')[0] })
    worker?.postMessage('version')
  }
  let running = false
  sw.addEventListener('message', (e) => {
    if (e.data?.type !== 'offline' || e.source !== sw.controller) return
    const current = e.data.version
    if (current === version) ready('ready')
    else if (typeof current === 'string' && newer(current)) ready('upgrade')
  })
  sw.addEventListener('controllerchange', ask)
  async function check() {
    ask()
    if (running || !navigator.onLine) return
    running = true
    try {
      const response = await fetch('./build.json?check=' + Date.now(), {
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok || response.status === 204) return
      const release = await response.json()
      if (
        typeof release.version !== 'string' ||
        (release.version !== version && !newer(release.version)) ||
        !/^[0-9a-f]{20}$/.test(release.fingerprint)
      )
        return
      const path = './sw.js?release=' + release.fingerprint
      const active = await sw.getRegistration('./')
      if (active?.active?.scriptURL === new URL(path, document.baseURI).href && sw.controller) return
      await sw.register(path, { scope: './', updateViaCache: 'none' })
      ask()
    } catch {
      // The next return to the game or reconnection tries again.
    } finally {
      running = false
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void check()
  })
  window.addEventListener('online', () => void check())
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void check()
  })
  void check()
}
