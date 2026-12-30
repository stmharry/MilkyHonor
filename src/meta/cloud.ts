import type { Career, MasteryReceipt } from '../career.ts'
import type { OnlineProgress, Ranked, RankedChange } from '../progression.ts'
import { entitled } from './entitlements.ts'
import { mergeSaves, rebaseSave } from './merge.ts'
import { decode, type Profile, type Save } from './profile.ts'

export { mergeSaves }

export interface CloudState {
  phase: 'syncing' | 'synced' | 'offline' | 'error'
  updatedAt: number
  reason?: 'network' | 'storage' | 'session' | 'conflict'
}

export interface CloudSnapshot {
  profile: Save | null
  revision: number
  updatedAt: number
  handle?: string | null
  needsHandle?: boolean
  ranked?: Ranked
  online?: OnlineProgress
  career?: Career
  lastMastery?: MasteryReceipt
  welcomeGranted?: boolean
  welcomeCoins?: 300
  rewardCoins?: number
  lastRanked?: RankedChange
}

export interface CloudTransport {
  read(): Promise<CloudSnapshot>
  write(profile: Save, baseRevision: number): Promise<CloudSnapshot & { conflict?: boolean }>
}

interface Cache {
  accountId: string
  storage?: Pick<Storage, 'getItem' | 'setItem'>
}

export class CloudSync {
  private base?: string
  private initial?: string
  private pending?: string
  private revision?: number
  private authority?: Pick<Save, 'coins' | 'owned'>
  private pullRequested = false
  private updatedAt = 0
  private running?: Promise<void>
  private unsubscribe?: () => void
  private retry?: ReturnType<typeof setTimeout>
  private delay = 2000
  private stopped = false

  constructor(
    private profile: Profile,
    private transport: CloudTransport,
    private notify: (state: CloudState) => void,
    private cache?: Cache,
    private onSnapshot?: (snapshot: CloudSnapshot) => void,
  ) {}

  get currentRevision(): number | undefined {
    return this.stopped ? undefined : this.revision
  }

  private get key() {
    return `honor-of-milky.cloud.v1.${this.cache?.accountId}`
  }

  start(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    if (!this.unsubscribe) {
      if (this.cache) {
        try {
          const raw = (this.cache.storage ?? window.localStorage).getItem(this.key)
          if (raw && decode(raw)) this.base = raw
        } catch {
          /* Private browsing can deny storage. */
        }
      }
      this.initial = this.profile.encode()
      this.unsubscribe = this.profile.subscribe(() => void this.queue(false))
      if (typeof window !== 'undefined') window.addEventListener('online', this.online)
    }
    return this.sync()
  }

  sync(): Promise<void> {
    return this.queue(true)
  }

  stop() {
    this.stopped = true
    this.unsubscribe?.()
    this.unsubscribe = undefined
    clearTimeout(this.retry)
    if (typeof window !== 'undefined') window.removeEventListener('online', this.online)
  }

  private online = () => void this.sync()

  private queue(pull: boolean): Promise<void> {
    if (this.stopped) return Promise.resolve()
    // A purchase or grant may have landed after an in-flight request began.
    this.pullRequested ||= pull
    if (this.running) return this.running
    clearTimeout(this.retry)
    // Coalesce synchronous loadout edits and claim the queue before notifying listeners.
    this.running = Promise.resolve().then(() => this.flush())
    return this.running
  }

  private remember(snapshot: CloudSnapshot) {
    if (snapshot.profile) this.initial = undefined
    this.revision = snapshot.revision
    this.updatedAt = snapshot.updatedAt
    this.pending = undefined
    const raw = snapshot.profile ? JSON.stringify(snapshot.profile) : undefined
    const changed = raw !== this.base
    this.base = raw
    if (changed && this.cache && this.profile.status === 'saved') {
      try {
        ;(this.cache.storage ?? window.localStorage).setItem(this.key, raw ?? '')
      } catch {
        /* Keep the baseline in memory even when storage is full. */
      }
    }
    this.onSnapshot?.(snapshot)
  }

  private managedSave(remote: Save, acknowledged?: Save) {
    // Even a lost PUT can be recognized after the host corrects its ledger.
    // Replay edits since the submitted save, or since the last shared save
    // when a different writer won the race.
    let base = acknowledged
    if (!base && this.pending) {
      const sent = decode(this.pending)
      if (sent && JSON.stringify(entitled(sent, remote)) === JSON.stringify(remote)) base = sent
    }
    if (!base && this.base) base = decode(this.base)
    if (base) return rebaseSave(this.profile.save, base, remote)

    // No shared baseline on first login. Merge both histories and loadouts
    // before replaying any changes made while waiting for the first read.
    const initial = (this.initial && decode(this.initial)) || this.profile.save
    const merged = mergeSaves(entitled(initial, remote), remote)
    return rebaseSave(this.profile.save, initial, merged)
  }

  private reconcile(snapshot: CloudSnapshot, acknowledged?: Save) {
    const remote = snapshot.profile
    const local = this.profile.encode()
    const incoming = JSON.stringify(remote)
    if (acknowledged && !remote) return false
    this.authority = undefined
    const managed =
      this.profile.managed || snapshot.online !== undefined || snapshot.welcomeGranted !== undefined
    if (remote && managed) {
      this.authority = { coins: remote.coins, owned: [...remote.owned] }
      const unchanged = acknowledged ? local === this.pending : !this.pending && local === this.base
      const next = entitled(
        unchanged || local === incoming ? remote : this.managedSave(remote, acknowledged),
        remote,
      )
      if (JSON.stringify(next) !== local && !this.profile.acceptCloud(next)) return false
    } else if (acknowledged) {
      if (incoming !== this.pending) return false
    } else if (
      // Legacy hosts echo writes and allow local spending and rank loss.
      remote &&
      incoming !== local &&
      incoming !== (this.base ?? this.initial) &&
      incoming !== this.pending
    ) {
      const next = local === this.base ? remote : mergeSaves(this.profile.save, remote)
      if (JSON.stringify(next) !== local && !this.profile.acceptCloud(next)) return false
    }
    this.remember(snapshot)
    return true
  }

  private finish(phase: CloudState['phase'], reason?: CloudState['reason']) {
    this.running = undefined
    if (reason === 'session') this.stop()
    this.notify({ phase, updatedAt: this.updatedAt, ...(reason && { reason }) })
  }

  private async flush(): Promise<void> {
    if (this.stopped) return
    this.notify({ phase: 'syncing', updatedAt: this.updatedAt })
    if (this.stopped) return
    if (this.profile.status === 'corrupt') return this.finish('error', 'storage')
    try {
      let conflicts = 0
      while (!this.stopped) {
        if (this.pullRequested || this.revision === undefined) {
          this.pullRequested = false
          const snapshot = await this.transport.read()
          if (this.stopped) return
          if (!this.reconcile(snapshot)) return this.finish('error', 'storage')
          continue
        }
        let raw = this.profile.encode()
        if (this.authority && raw !== this.base) {
          const allowed = entitled(this.profile.save, this.authority)
          if (JSON.stringify(allowed) !== raw && !this.profile.acceptCloud(allowed))
            return this.finish('error', 'storage')
          raw = this.profile.encode()
        }
        if (raw === this.base) {
          this.delay = 2000
          return this.finish('synced')
        }
        if (conflicts >= 3) return this.finish('error', 'conflict')
        const save = decode(raw)
        if (!save) return this.finish('error', 'storage')
        this.pending = raw
        const result = await this.transport.write(save, this.revision)
        if (this.stopped) return
        if (result.conflict) conflicts++
        if (!this.reconcile(result, result.conflict ? undefined : save))
          return this.finish('error', 'storage')
      }
    } catch (error) {
      if (this.stopped) return
      this.revision = undefined
      const status = (error as { status?: number } | null)?.status
      if (status === 401 || status === 403) return this.finish('error', 'session')
      if (status && status < 500 && status !== 408 && status !== 429) return this.finish('error', 'storage')
      if (this.pullRequested) return this.flush()
      this.retry = setTimeout(this.online, this.delay)
      this.retry.unref?.()
      this.delay = Math.min(this.delay * 2, 60000)
      this.finish('offline', 'network')
    }
  }
}
