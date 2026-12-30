import type { AccountState } from '../account-types.ts'
import type { SocialAction, SocialReply, SocialState } from '../social.ts'
import { account } from './account.ts'

type Listener = (state?: SocialState) => void
type Request = (action?: SocialAction) => Promise<SocialReply>
const login = { ok: false, error: 'login' } as const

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
    // A late poll must not restore a dismissed invite or a claimed envelope.
    this.read = undefined
    const work = this.send(++this.serial, action).finally(() => {
      if (this.write === work) this.write = undefined
    })
    return (this.write = work)
  }
}

export const social = new SocialStore((action) => account.social(action))

let started = false
export function startSocial() {
  if (started) return
  started = true
  let timer: number | undefined
  const schedule = (delay: number) => {
    window.clearTimeout(timer)
    timer = undefined
    if (document.hidden || !account.state.user || !account.state.handle) return
    timer = window.setTimeout(() => {
      if (document.hidden) return
      const page = document.body.dataset.page
      // Sockets cover live matches. A player in solo play must not see a
      // request or have a new wallet merged in the middle of combat.
      if (
        page !== 'battle' &&
        page !== 'broadcast' &&
        page !== 'draft' &&
        page !== 'aram-draft' &&
        account.canPollRanked
      )
        void social.refresh()
      schedule(4000)
    }, delay)
  }
  account.subscribe((state) => {
    if (social.identify(state) || !state.user || !state.handle || (timer === undefined && !document.hidden))
      schedule(0)
  })
  document.addEventListener('visibilitychange', () => schedule(0))
  window.addEventListener('pageshow', () => schedule(0))
  window.addEventListener('online', () => schedule(0))
}
