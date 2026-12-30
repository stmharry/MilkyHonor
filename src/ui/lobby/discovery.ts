import { readBuild, type CheckBuild } from '../../build.ts'
import { parseLan } from './address.ts'
import { roomOrigin } from './origin.ts'

/** Discover rooms only on the page's room service, without forwarding login or invite details. */
export async function discoverLan(controller: AbortController, check?: CheckBuild) {
  const page = new URL(location.href)
  const origin = roomOrigin(page)
  const timeout = window.setTimeout(() => controller.abort(), 4000)
  try {
    const response = await fetch(origin + '/lan', {
      cache: 'no-store',
      mode: origin === page.origin ? 'same-origin' : 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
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

/** Home owns the subscription. Pause while hidden or offline. */
export function observeRooms(update: (count: number) => void, check: CheckBuild) {
  let current: AbortController | undefined
  let timer = 0
  let retry = true
  const stop = () => {
    window.clearTimeout(timer)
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
    if (lan) {
      retry = true
      timer = window.setTimeout(refresh, 6000)
    } else if (lan === null && retry) {
      // One retry for a transient failure. Stop polling on a permanent miss.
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
