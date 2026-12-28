import { mergeSaves } from './merge.ts'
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
  ) {}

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
    if (this.running) return this.running
    clearTimeout(this.retry)
    // Coalesce synchronous loadout edits and claim the queue before notifying listeners.
    this.running = Promise.resolve().then(() => this.flush(pull))
    return this.running
  }

  private remember(snapshot: CloudSnapshot) {
    this.initial = undefined
    this.revision = snapshot.revision
    this.updatedAt = snapshot.updatedAt
    this.pending = undefined
    const raw = snapshot.profile ? JSON.stringify(snapshot.profile) : undefined
    if (raw === this.base) return
    this.base = raw
    if (this.cache && this.profile.status === 'saved') {
      try {
        ;(this.cache.storage ?? window.localStorage).setItem(this.key, raw ?? '')
      } catch {
        /* Keep the baseline in memory even when storage is full. */
      }
    }
  }

  private reconcile(snapshot: CloudSnapshot) {
    const remote = snapshot.profile
    const local = this.profile.encode()
    const incoming = JSON.stringify(remote)
    // A one-sided change can decrease coins or rank, or clear an equipped slot.
    // A lost PUT response may also be acknowledged by the next successful GET.
    if (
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

  private async flush(pull: boolean) {
    if (this.stopped) return
    this.notify({ phase: 'syncing', updatedAt: this.updatedAt })
    if (this.stopped) return
    if (this.profile.status === 'corrupt') return this.finish('error', 'storage')
    try {
      if (pull || this.revision === undefined) {
        const snapshot = await this.transport.read()
        if (this.stopped) return
        if (!this.reconcile(snapshot)) return this.finish('error', 'storage')
      }

      let conflicts = 0
      while (!this.stopped) {
        const raw = this.profile.encode()
        if (raw === this.base) {
          this.delay = 2000
          return this.finish('synced')
        }
        if (conflicts >= 3) return this.finish('error', 'conflict')
        const save = decode(raw)
        if (!save || this.revision === undefined) return this.finish('error', 'storage')
        this.pending = raw
        const result = await this.transport.write(save, this.revision)
        if (this.stopped) return
        if (result.conflict) {
          conflicts++
          if (!this.reconcile(result)) return this.finish('error', 'storage')
        } else {
          // Only the detached snapshot was acknowledged. Recheck the live profile
          // without replaying that snapshot over edits made during the request.
          if (JSON.stringify(result.profile) !== raw) return this.finish('error', 'storage')
          this.remember(result)
        }
      }
    } catch (error) {
      if (this.stopped) return
      this.revision = undefined
      const status = (error as { status?: number } | null)?.status
      if (status === 401 || status === 403) return this.finish('error', 'session')
      if (status && status < 500 && status !== 408 && status !== 429) return this.finish('error', 'storage')
      this.retry = setTimeout(this.online, this.delay)
      this.retry.unref?.()
      this.delay = Math.min(this.delay * 2, 60000)
      this.finish('offline', 'network')
    }
  }
}
