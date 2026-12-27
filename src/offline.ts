import { isUpdate, readBuild, reserveReload, sameBuild, updateAction } from './build.ts'
import type { Build, BuildMonitor, CheckBuild } from './build.ts'
import { readInstallProgress, type InstallProgress } from './install-progress.ts'
import { version } from './release.ts'

export type UpdateNotice = 'queued' | 'mismatch' | 'retry' | 'blocked' | 'downloading' | 'none'

interface Install {
  build: Build
  worker?: ServiceWorker
  progress?: InstallProgress
}

function serviceWorkers() {
  try {
    if (globalThis.isSecureContext) return navigator.serviceWorker
  } catch {
    // Some privacy modes disable workers. The origin check still works.
  }
}

/** A remote room is a notification source, never a download location. */
async function originBuild() {
  const response = await fetch('./version.json?check=' + Date.now(), {
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 200) return readBuild(await response.json())
}

export function offline(
  ready: (available: boolean) => void,
  notice: (status: UpdateNotice, percent?: number) => void,
): BuildMonitor & { retry(): void } {
  const stamp = readBuild({
    version,
    fingerprint: document.querySelector<HTMLMetaElement>('meta[name="milky-build"]')?.content,
  })
  if (!import.meta.env.PROD || !stamp) return { check() {}, playing() {}, retry() {} }
  const local = stamp
  const sw = serviceWorkers()
  let controller: ServiceWorker | undefined
  let installed: Build | undefined
  let activated = false
  let origin: Build | undefined
  let playing = false
  let rejected = false
  let navigating = false
  let running = false
  let again = false
  let installFailed = false
  let status: UpdateNotice = 'none'
  let shownPercent: number | undefined
  let pending: Install | undefined
  let installTimer = 0
  const blocked = new Set<string>()

  function show(next: UpdateNotice, percent?: number) {
    if (next === status && percent === shownPercent) return
    status = next
    shownPercent = percent
    notice(next, percent)
  }

  function decide() {
    if (navigating) return
    const active = !sw ? 'no-worker' : activated && controller === sw.controller ? installed : undefined
    const action = updateAction(local, origin, active, playing, rejected)
    if (action === 'install' || action === 'none') {
      if (action === 'install' && installFailed && !playing) return show('retry')
      return pending?.progress ? show('downloading', pending.progress.percent) : show('none')
    }
    if (action !== 'reload') return show(action)
    if (!origin) return
    // A stale document must stay on the manual fallback even when left
    // open beyond the session guard's time window.
    if (blocked.has(origin.fingerprint)) return show('blocked')
    try {
      if (reserveReload(origin, sessionStorage, Date.now())) {
        navigating = true
        if (status === 'downloading') show('none')
        location.reload()
        return
      }
    } catch {
      // Access to sessionStorage itself can throw in an embedded browser.
    }
    blocked.add(origin.fingerprint)
    show('blocked')
  }

  function ask() {
    const worker = sw?.controller
    if (!worker) return
    // WebKit can retain an "activating" wrapper on a document navigated
    // during clients.claim(). Ask the controller itself as well.
    if (worker.state === 'activating') worker.addEventListener('statechange', ask, { once: true })
    else if (worker.state !== 'activated') return
    // Cache Storage may preserve a ?release= suffix on this module's URL.
    // Identify the running document so its lazy chunks survive an upgrade.
    worker.postMessage({ type: 'using', ...local, entry: import.meta.url.split('?')[0] })
    worker.postMessage('version')
  }

  sw?.addEventListener('message', (e) => {
    if (e.data?.type === 'offline-progress') {
      // The installer can reach an uncontrolled tab or one still using the old pack.
      if (!pending?.worker || e.source !== pending.worker || pending.worker.state === 'redundant') return
      const progress = readInstallProgress(e.data, pending.build, pending.progress)
      if (!progress) return
      pending.progress = progress
      decide()
      return
    }
    if (e.data?.type !== 'offline' || !sw.controller || e.source !== sw.controller) return
    const build = readBuild(e.data)
    if (!build) return
    const changed = controller !== sw.controller
    controller = sw.controller
    installed = build
    activated = sw.controller.state === 'activated' || e.data.activated === true
    if (activated && sameBuild(pending?.build, build)) {
      // Activation can win the race against the installer’s last postMessage.
      if (status === 'downloading') show('downloading', 100)
      clearTimeout(installTimer)
      pending = undefined
      installFailed = false
    }
    // An exact match is already serving this page from the verified
    // inventory. Only a navigation to another release needs activation.
    ready(sameBuild(build, local))
    // A second tab can activate a worker. Confirm it against our own
    // version.json before deciding whether to navigate this tab.
    if (changed && isUpdate(local, build) && !sameBuild(origin, build)) void check()
    decide()
  })
  sw?.addEventListener('controllerchange', ask)
  // On WebKit a document can start while the new controller is claiming
  // clients. The ready promise covers an early or missed state change.
  if (sw) void sw.ready.then(ask)

  async function install(build: Build) {
    if (!sw) return
    if (sw.controller === controller && sameBuild(installed, build)) {
      if (!activated) ask()
      return
    }
    if (sameBuild(pending?.build, build)) return
    const scope = new URL('./', document.baseURI).href
    const path = new URL('sw.js?release=' + build.fingerprint, scope).href
    const retrying = installFailed
    installFailed = false
    const attempt: Install = { build }
    pending = attempt
    const failed = () => {
      if (pending !== attempt) return
      clearTimeout(installTimer)
      pending = undefined
      installFailed = true
      decide()
    }
    clearTimeout(installTimer)
    installTimer = window.setTimeout(failed, 75_000)
    // A cached worker can have the desired URL yet describe an earlier
    // release during a CDN rollout. Always confirm its actual inventory.
    if (sw.controller?.scriptURL === path && !retrying && !installed) return ask()
    try {
      const registration = await sw.register(path, { scope: './', updateViaCache: 'none' })
      if (pending !== attempt) return
      if (sw.controller?.scriptURL === path && !registration.installing) await registration.update()
      if (pending !== attempt) return
      const worker = registration.installing
      if (worker) {
        if (registration.scope === scope && worker.scriptURL === path) attempt.worker = worker
        worker.addEventListener('statechange', () => {
          if (worker.state === 'redundant') failed()
        })
        if (worker.state === 'redundant') failed()
      } else if (!registration.waiting && registration.active?.scriptURL !== path) failed()
      ask()
    } catch {
      failed()
    }
  }

  async function check() {
    if (navigating) return
    if (running) {
      // A room or visibility event can land just after an earlier request
      // read the old manifest. Coalesce it into one trailing request.
      again = true
      return
    }
    running = true
    try {
      if (sw && (!activated || sw.controller !== controller)) ask()
      // A LAN can be reachable even when the device has no Internet.
      const next = sw && !navigator.onLine ? undefined : await originBuild().catch(() => undefined)
      if (next) {
        if (!sameBuild(origin, next)) {
          clearTimeout(installTimer)
          pending = undefined
          installFailed = false
        }
        origin = sameBuild(local, next) || isUpdate(local, next) ? next : undefined
        if (sw && origin) void install(origin)
      }
      decide()
    } finally {
      running = false
      if (again) {
        again = false
        void check()
      }
    }
  }

  let lastRoomCheck = -Infinity
  const signal: CheckBuild = (reason, hint) => {
    if (reason === 'discovery' && (!hint || !isUpdate(local, hint))) return
    if (reason === 'version') rejected = true
    if (reason === 'room' || reason === 'watch' || reason === 'hello') {
      if (rejected) {
        rejected = false
        decide()
      }
      // A pick or ready toggle can produce a burst of room snapshots.
      if (performance.now() - lastRoomCheck < 2000) return
      lastRoomCheck = performance.now()
    }
    void check()
  }
  const resume = () => {
    if (!document.hidden) void check()
  }
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('online', resume)
  window.addEventListener('pageshow', resume)
  // An always-on desk or idle phone may never change visibility or reconnect.
  window.setInterval(resume, 30_000)
  void check()
  return {
    check: signal,
    playing(value) {
      playing = value
      decide()
    },
    retry() {
      if (playing || navigating) return
      if (status === 'retry') {
        show('none')
        void check()
      } else if (status === 'blocked' || status === 'mismatch') {
        // Explicit user action only. A mismatch alone never auto-refreshes.
        navigating = true
        location.reload()
      }
    },
  }
}
