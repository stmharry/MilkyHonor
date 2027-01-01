import type { AccountState } from '../account-types.ts'
import type { SocialAction, SocialReply, SocialState } from '../social.ts'
import { account } from './account.ts'

type Listener = (state?: SocialState) => void
type Request = (action?: SocialAction) => Promise<SocialReply>
const login = { ok: false, error: 'login' } as const
const activeMs = 4000
// Even two idle intervals fit inside the host's 25 s presence lease.
const idleMs = 10_000

// This cache is private to the signed-in session. In particular, never put
// another player's messages in the local profile or the worker's offline cache.
export class SocialStore {
  private owner?: string
  private currentData?: SocialState
  private previous?: string
  private listeners = new Set<Listener>()
  private read?: Promise<SocialReply>
  private write?: Promise<SocialReply>
  private serial = 0
  private activity?: () => void

  constructor(private request: Request) {}

  get current() {
    return this.currentData
  }

  private publish(state?: SocialState) {
    const next = JSON.stringify(state)
    if (next === this.previous) return
    this.previous = next
    this.currentData = state
    for (const listener of this.listeners) listener(state)
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    fn(this.current)
    return () => {
      this.listeners.delete(fn)
    }
  }

  identify({ user, handle, phase }: Readonly<AccountState>) {
    const id = user && handle && phase !== 'signing-in' ? user.id : undefined
    if (id === this.owner) return false
    this.serial++
    this.read = this.write = undefined
    this.owner = id
    this.publish()
    return !!id
  }

  unread(state = this.current) {
    if (!state) return 0
    let gifts = 0,
      coins = 0
    for (const mail of state.received) {
      if (!mail.opened) mail.kind === 'coins' ? coins++ : gifts++
    }
    return (
      gifts +
      Math.min(coins, state.claimsLeft) +
      state.incoming.length +
      state.invites.filter((entry) => entry.expires > Date.now()).length
    )
  }

  private async send(serial: number, action?: SocialAction): Promise<SocialReply> {
    try {
      const result = await this.request(action)
      if (serial !== this.serial) return login
      if (result.ok) this.publish(result.state)
      if (!result.ok && (result.error === 'login' || result.error === 'handle_required')) this.publish()
      return result
    } catch (error) {
      const code = (error as { status?: number })?.status
      if (serial !== this.serial) return login
      if (code === 401) {
        this.publish()
        return login
      }
      return { ok: false, error: code === 422 ? 'invalid' : 'unavailable' }
    }
  }

  refresh(): Promise<SocialReply> {
    this.activity?.()
    return this.poll()
  }

  private poll(): Promise<SocialReply> {
    if (!this.owner) return Promise.resolve(login)
    if (this.write || this.read) return this.write ?? this.read!
    const serial = ++this.serial
    const work = this.send(serial).finally(() => {
      if (this.read === work) this.read = undefined
    })
    return (this.read = work)
  }

  act(action: SocialAction): Promise<SocialReply> {
    if (!this.owner) return Promise.resolve(login)
    if (this.write) return Promise.resolve({ ok: false, error: 'busy' })
    this.activity?.()
    // A late poll must not restore a dismissed invite or a claimed envelope.
    this.read = undefined
    const work = this.send(++this.serial, action).finally(() => {
      if (this.write === work) this.write = undefined
    })
    return (this.write = work)
  }

  startPolling(session: Pick<typeof account, 'subscribe' | 'canPollRanked'>) {
    if (this.activity) return
    let timer: number | undefined
    let generation = 0
    let interval = 0
    let last = -Infinity
    let enabled = false
    let away = false
    const visible = () => enabled && !away && !document.hidden && navigator.onLine !== false
    const schedule = (delay: number) => {
      window.clearTimeout(timer)
      const key = ++generation
      if (!visible()) return
      timer = window.setTimeout(async () => {
        if (!visible()) return
        // Sockets cover live matches. Keep wallet merges out of solo combat.
        const page = document.body.dataset.page
        if (page === 'battle' || page === 'broadcast' || page === 'draft' || page === 'aram-draft') {
          interval = 0
          return schedule(activeMs)
        }
        const before = this.current
        last = performance.now()
        await this.poll()
        if (key !== generation) return
        // publish retains the same object for identical snapshots. Friend
        // presence and invitations can change without a profile revision.
        if (!interval || before !== this.current || this.current?.invites.some((i) => i.expires > Date.now()))
          interval = activeMs
        else interval = Math.min(idleMs, interval + 2000)
        // Count request time toward the lease, including a 10 s timeout.
        // Leave a small gap after slow replies instead of catching up in a burst.
        const remaining = interval - (performance.now() - last)
        const jitter = interval === activeMs ? 0 : Math.random() * 1000
        schedule(Math.max(1000, remaining) + jitter)
      }, delay)
    }
    this.activity = () => {
      last = performance.now()
      interval = activeMs
      schedule(activeMs)
    }
    const wake = () => {
      // Spread reconnects and coalesce focus, visibility and pageshow even
      // when the first request has already finished.
      interval = 0
      schedule(Math.max(activeMs - (performance.now() - last), Math.random() * 500))
    }
    session.subscribe((state) => {
      const changed = this.identify(state)
      const ready = !!this.owner && session.canPollRanked
      if (!changed && ready === enabled) return
      enabled = ready
      last = -Infinity
      wake()
    })
    const foreground = () => {
      away = false
      wake()
    }
    document.addEventListener('visibilitychange', foreground)
    window.addEventListener('pageshow', foreground)
    window.addEventListener('pagehide', () => {
      away = true
      wake()
    })
    window.addEventListener('focus', wake)
    window.addEventListener('online', wake)
    window.addEventListener('offline', wake)
  }
}

export const social = new SocialStore((action) => account.social(action))

export function startSocial() {
  social.startPolling(account)
}
