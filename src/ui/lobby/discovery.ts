import { readBuild, type CheckBuild } from '../../build.ts'
import { isPages, parseLan } from './address.ts'

/** One bounded request for both entry screens. A remote address never receives a probe. */
export async function discoverLan(controller: AbortController, check?: CheckBuild) {
  const timeout = window.setTimeout(() => controller.abort(), 4000)
  try {
    const response = await fetch('/lan', {
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
    })
    if (response.status === 204 || response.status >= 500) return null
    if (!response.ok) return
    const data = await response.json()
    if (controller.signal.aborted) return
    const hint = readBuild({ version: data?.buildVersion, fingerprint: data?.buildFingerprint })
    if (hint) check?.('discovery', hint)
    return parseLan(data)
  } catch {
    // A busy host may miss the first deadline while loading the game.
    return null
  } finally {
    window.clearTimeout(timeout)
  }
}

/** Poll a known local room server only while the Home card is visible. */
export function observeRooms(update: (count: number) => void, check: CheckBuild) {
  const page = new URL(location.href)
  if (isPages(page) || page.pathname !== '/' || page.searchParams.has('server')) return
  let current: AbortController | undefined
  let timer = 0
  let known = false
  let retry = true
  const stop = () => {
    clearTimeout(timer)
    current?.abort()
    current = undefined
  }
  const refresh = async () => {
    stop()
    if (document.hidden || !navigator.onLine) return update(0)
    const request = (current = new AbortController())
    const lan = await discoverLan(request, check)
    if (request !== current) return
    update(lan?.rooms.length ?? 0)
    if (lan) known = true
    if (known) timer = window.setTimeout(refresh, 6000)
    else if (lan === null && retry) {
      // Bound retries until we know this origin is a room server. A 404 or
      // an unrelated JSON response on a static origin must not start polling.
      retry = false
      timer = window.setTimeout(refresh, 1200)
    }
  }
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('online', refresh)
  window.addEventListener('offline', refresh)
  void refresh()
  return () => {
    stop()
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('online', refresh)
    window.removeEventListener('offline', refresh)
  }
}
