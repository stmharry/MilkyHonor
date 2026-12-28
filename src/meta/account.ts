import { validUser, type AccountState, type AccountUser } from '../account-types.ts'
import { bindRoomAccount } from '../net/room-auth.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { nickname } from '../ui/lobby/address.ts'
import { AccountAPI } from './account-api.ts'
import { CloudSync } from './cloud.ts'
import { SAVE_KEY, type Profile } from './profile.ts'

const activeKey = 'honor-of-milky.active.v1'
const nicknameKey = 'honor-of-milky.nickname'
const guest: AccountState = { enabled: false, user: null, phase: 'guest', updatedAt: 0 }
const profileKey = (id: string) => SAVE_KEY + '.' + id

function cachedUser() {
  try {
    const saved = JSON.parse(localStorage.getItem(activeKey) ?? 'null')
    if (validUser(saved) && localStorage.getItem(profileKey(saved.id)) !== null) return saved
  } catch {
    /* A browser can still support cookie sign-in without storage. */
  }
}

function remember(user?: AccountUser) {
  try {
    if (user) localStorage.setItem(activeKey, JSON.stringify(user))
    else localStorage.removeItem(activeKey)
  } catch {
    /* Keep the session in memory. */
  }
}

function suggestName(user: AccountUser) {
  const marker = profileKey(user.id) + '.named'
  try {
    if (localStorage.getItem(marker)) return
    localStorage.setItem(marker, '1')
    if (prefs.name || nickname(localStorage.getItem(nicknameKey))) return
    const value = nickname(user.name.slice(0, 14).replace(/[\ud800-\udbff]$/, ''))
    if (!value) return
    prefs.name = value
    savePrefs()
    localStorage.setItem(nicknameKey, value)
  } catch {
    /* A blocked write cannot prevent local play. */
  }
}

type Listener = (state: Readonly<AccountState>) => void

class Account {
  private current: AccountState = guest
  private listeners = new Set<Listener>()
  private api?: AccountAPI
  private profile?: Profile
  private syncer?: CloudSync
  private generation = 0
  private selected?: string

  get state(): Readonly<AccountState> {
    return this.current
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    fn(this.current)
    return () => {
      this.listeners.delete(fn)
    }
  }

  private show(next: AccountState) {
    this.current = next
    for (const fn of this.listeners) fn(this.current)
  }

  start(profile: Profile, result?: string) {
    this.disconnect()
    this.profile = profile
    this.selected = undefined
    this.api = new AccountAPI(new URL(location.href))
    if (!this.api.origin) return
    const last = cachedUser()
    if (last && profile.switchCache(profileKey(last.id))) {
      this.selected = last.id
      this.show({ enabled: true, user: last, phase: 'offline', updatedAt: 0 })
    }
    window.addEventListener('online', this.restore)
    if (result) this.show({ ...guest, enabled: true, phase: 'signing-in' })
    void this.load(result)
  }

  private restore = () => {
    if (!this.syncer && this.current.phase !== 'signing-in') void this.load()
  }

  private disconnect() {
    this.generation++
    this.syncer?.stop()
    this.syncer = undefined
    bindRoomAccount()
  }

  private asGuest(enabled: boolean, reason?: AccountState['reason']) {
    this.disconnect()
    this.api?.forget()
    if (this.selected && !this.profile?.resumeGuest()) reason = 'storage'
    this.selected = undefined
    remember()
    this.show({ ...guest, enabled, phase: reason ? 'error' : 'guest', reason })
  }

  private async load(result?: string) {
    const api = this.api!,
      profile = this.profile!
    const generation = ++this.generation
    try {
      if (result === 'failed') return this.asGuest(true, 'login')
      if (result === 'done') api.forget()
      const status =
        result && result !== 'done'
          ? { enabled: true, user: await api.exchange(result) }
          : await api.status(this.selected)
      if (generation !== this.generation) return
      const { user, enabled } = status
      if (!user) return this.asGuest(enabled, result ? 'login' : undefined)

      // Guest progress is the seed only for the first visit on this browser.
      // Reapplying it on every launch would restore spent coins. Never seed
      // one account with the preceding signed-in player's progress.
      if (this.selected !== user.id) {
        if (
          (this.selected && !profile.switchCache(SAVE_KEY)) ||
          profile.status === 'corrupt' ||
          !profile.switchCache(profileKey(user.id), profile.save)
        ) {
          this.show({ enabled, user, phase: 'error', reason: 'storage', updatedAt: 0 })
          return
        }
        this.selected = user.id
      }
      remember(user)
      suggestName(user)
      bindRoomAccount(api.origin, api.roomAccess(user.id))
      this.show({ enabled, user, phase: 'syncing', updatedAt: 0 })
      this.syncer = new CloudSync(
        profile,
        api.transport(user.id),
        (state) => {
          if (generation !== this.generation) return
          if (state.reason === 'session') return this.asGuest(true, 'session')
          this.show({ enabled, user, ...state })
        },
        { accountId: user.id },
      )
      await this.syncer.start()
    } catch {
      if (generation !== this.generation) return
      if (result) this.asGuest(true, 'login')
      else if (this.current.user) this.show({ ...this.current, phase: 'offline', reason: 'network' })
    }
  }

  signIn() {
    if (!this.api || !this.current.enabled || this.current.user || this.current.phase === 'signing-in') return
    const standalone =
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    this.show({ ...guest, enabled: true, phase: 'signing-in' })
    void this.api
      .authorize(standalone)
      .then((url) => location.assign(url))
      .catch(() => {
        this.show({ ...guest, enabled: true, phase: 'error', reason: 'login' })
      })
  }

  async sync() {
    if (!this.current.user) return
    if (this.syncer) await this.syncer.sync()
    else await this.load()
  }

  async signOut() {
    const user = this.current.user
    if (!this.api || !user) return
    this.disconnect()
    try {
      await this.api.logout(user.id)
      this.asGuest(true)
    } catch {
      // Do not report a successful logout while the HttpOnly cookie remains valid.
      this.show({ ...this.current, phase: 'error', reason: 'network' })
    }
  }
}

export const account = new Account()
