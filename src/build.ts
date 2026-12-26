/** The app release is independent of the WebSocket protocol version. */
export interface Build {
  version: string
  fingerprint: string
}

export function readBuild(value: unknown): Build | undefined {
  if (!value || typeof value !== 'object') return
  const { version, fingerprint } = value as Partial<Build>
  if (
    typeof version === 'string' &&
    /^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(version) &&
    typeof fingerprint === 'string' &&
    /^[a-f0-9]{20}$/.test(fingerprint)
  )
    return { version, fingerprint }
}

export function sameBuild(a: Build | undefined, b: Build) {
  return a?.version === b.version && a.fingerprint === b.fingerprint
}

/** Reject a lagging CDN, but allow a rebuild of the current release. */
export function isUpdate(current: Build, candidate: Build) {
  const before = current.version.split('.').map(Number)
  const after = candidate.version.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (before[i] !== after[i]) return after[i] > before[i]
  return candidate.fingerprint !== current.fingerprint
}

export type CheckBuild = (
  reason: 'open' | 'hello' | 'room' | 'watch' | 'version' | 'discovery',
  hint?: Build,
) => void

export interface BuildMonitor {
  check: CheckBuild
  playing(active: boolean): void
}

/** A socket can request a check, but only the page's own manifest can
 * nominate a new build. A secure client also needs the matching controller. */
export function updateAction(
  local: Build,
  origin: Build | undefined,
  controller: Build | 'no-worker' | undefined,
  playing: boolean,
  rejected: boolean,
) {
  if (!origin || !isUpdate(local, origin)) return rejected && !playing ? 'mismatch' : 'none'
  if (controller !== 'no-worker' && !sameBuild(controller, origin)) return 'install'
  return playing ? 'queued' : 'reload'
}

export const reloadKey = 'honor-of-milky.reloadTarget'
const cooldown = 60_000

/** Record before navigation. Keep all recent targets so alternating stale
 * edges cannot bounce a tab between two builds. With storage disabled the
 * safe fallback is a user-initiated reload. */
export function reserveReload(target: Build, storage: Pick<Storage, 'getItem' | 'setItem'>, now: number) {
  try {
    const saved = JSON.parse(storage.getItem(reloadKey) || '{}')
    const recent: Record<string, number> = {}
    for (const [key, at] of Object.entries(saved)) {
      if (typeof at === 'number' && now - at < cooldown) recent[key] = at
    }
    const id = target.version + '@' + target.fingerprint
    if (Object.hasOwn(recent, id)) return false
    recent[id] = now
    const value = JSON.stringify(recent)
    storage.setItem(reloadKey, value)
    return storage.getItem(reloadKey) === value
  } catch {
    return false
  }
}
