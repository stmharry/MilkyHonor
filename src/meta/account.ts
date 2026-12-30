import { accountHost, type AccountState } from '../account-types.ts'
import { freshCareer, utcDay, type MissionId } from '../career.ts'
import { careerResult } from './career-result.ts'
import { GuestCareer, guestCareerKey } from './guest-career.ts'
import { bindRoomAccount } from '../net/room-auth.ts'
import type { Claim, Ladder, RankedStatus } from '../progression.ts'
import { setPiece, type Cosmetic } from './cosmetics.ts'
import type { SocialAction } from '../social.ts'
import { copyLook, validLook } from '../sim/looks.ts'
import { HERO_IDS, LOOK_SLOTS, type Frame, type HeroId, type Look } from '../sim/types.ts'
import { activeKey, cachedIdentity, forgetIdentity, identity, resumeGuestNames } from './account-names.ts'
import { AccountAPI, type FriendAction } from './account-api.ts'
import { CloudSync, type CloudSnapshot } from './cloud.ts'
import { decode, SAVE_KEY, type Profile, type Receipt, type Save } from './profile.ts'
import { offerReward, reward, Rewards, takeReward } from './rewards.ts'

const managedKey = 'honor-of-milky.managed.v1'
const migrationKey = 'honor-of-milky.migration.v1'
const guest: AccountState = { enabled: false, user: null, phase: 'guest', updatedAt: 0 }
const profileKey = (id: string) => SAVE_KEY + '.' + id

function managedByDefault(origin: string) {
  try {
    return origin === accountHost || localStorage.getItem(managedKey) === '1'
  } catch {
    return origin === accountHost
  }
}

// Only a validated original guest cache may supply grandfathered items.
// Reserve it before sending so a lost acknowledgement can't seed a second user.
function originalGuest(id: string) {
  try {
    const previous = localStorage.getItem(migrationKey)
    return !previous || previous === id
  } catch {
    return false
  }
}

function migrate(id: string, seed: Save) {
  try {
    if (!originalGuest(id)) return false
    const original = decode(localStorage.getItem(SAVE_KEY) ?? '')
    if (!original || !seed.owned.every((item) => original.owned.includes(item))) return false
    localStorage.setItem(migrationKey, id)
    return seed.owned.length > 1 && localStorage.getItem(migrationKey) === id
  } catch {
    return false
  }
}

type Listener = (state: Readonly<AccountState>) => void

class Account {
  private current: AccountState = guest
  private hostReady = false
  private listeners = new Set<Listener>()
  private api?: AccountAPI
  private profile?: Profile
  private syncer?: CloudSync
  private generation = 0
  private nameVersion = 0
  private player?: ReturnType<typeof identity>
  private credits: Pick<AccountState, 'welcomeCoins' | 'rewardCoins'> = {}
  private guestClaim?: string
  private checkingIdentity = false
  private renaming = false
  private refreshTimer?: ReturnType<typeof setInterval>
  private selected?: string
  private snapshot?: CloudSnapshot
  private incoming?: CloudSnapshot
  private pending?: Claim
  private rewards?: Rewards
  private handled = new WeakSet<Receipt['match']>()
  private claiming = false
  private local?: GuestCareer
  private readonly emptyCareer = freshCareer(Date.now())
  private midnight?: ReturnType<typeof setTimeout>
  private purchasing = false
  private loggingOut = false
  private retry?: ReturnType<typeof setTimeout>

  get ranked() {
    return this.snapshot?.ranked
  }

  get owned() {
    return this.snapshot?.profile?.owned ?? []
  }

  get online() {
    return this.snapshot?.online
  }

  get career() {
    if (this.current.user) return this.snapshot?.career ?? this.emptyCareer
    return this.local?.current ?? this.emptyCareer
  }

  get lastMastery() {
    return this.current.user ? this.snapshot?.lastMastery : undefined
  }

  // A sleeping phone can miss midnight. Re-read on return and on cross-tab
  // guest writes. Only the account host may advance a signed player's day.
  private scheduleRollover(now: number) {
    clearTimeout(this.midnight)
    this.midnight = setTimeout(this.rollover, (utcDay(now) + 1) * 86_400_000 - now + 100)
    this.midnight.unref?.()
  }

  private rollover = () => {
    if (typeof document !== 'undefined' && document.hidden) return
    const now = Date.now()
    this.scheduleRollover(now)
    if (this.current.user) {
      if (this.syncer && this.snapshot?.career && this.snapshot.career.daily.day < utcDay(now)) void this.sync()
    } else if (this.local) {
      this.local.refresh(now)
      this.show(this.current)
    }
  }

  private guestStorage = (event: StorageEvent) => {
    if (event.key === guestCareerKey && !this.current.user) this.rollover()
  }

  get lastRanked() {
    return this.snapshot?.lastRanked
  }

  get state(): Readonly<AccountState> {
    return this.current
  }

  // A remembered account host still protects offline progress. Wait for an
  // actual status reply before Home polls it for a queue or a reserved seat.
  get canPollRanked() {
    return this.hostReady && this.current.enabled && this.current.phase !== 'offline'
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    fn(this.current)
    return () => {
      this.listeners.delete(fn)
    }
  }

  private show(next: AccountState) {
    if (this.profile) this.profile.managed = next.enabled
    this.current = next
    for (const fn of this.listeners) fn(this.current)
  }

  start(profile: Profile, result?: string) {
    this.disconnect()
    this.hostReady = false
    if (this.profile === profile && this.selected) profile.resumeGuest()
    this.profile = profile
    const now = Date.now()
    this.local = new GuestCareer(now)
    this.scheduleRollover(now)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.rollover)
      window.addEventListener('storage', this.guestStorage)
    }
    this.loggingOut = false
    this.pending = undefined
    this.selected = undefined
    this.api?.retire()
    this.api = new AccountAPI(new URL(location.href))
    const claim = takeReward()
    if (!this.api.origin) {
      resumeGuestNames()
      return this.show(guest)
    }
    // A sign-in callback may belong to someone other than the last cached player.
    const last = result ? undefined : cachedIdentity()
    if (result) this.show({ ...guest, enabled: true, phase: 'signing-in' })
    else if (last && profile.switchCache(profileKey(last.user.id))) {
      this.selected = last.user.id
      this.show({ enabled: true, ...last, phase: 'offline', updatedAt: 0 })
    } else this.show({ ...guest, enabled: managedByDefault(this.api.origin) })
    window.addEventListener('online', this.restore)
    return this.load(result, result ? claim : undefined)
  }

  private restore = () => {
    if (this.api?.origin && !this.loggingOut && !this.syncer && this.current.phase !== 'signing-in')
      void this.load()
  }

  private disconnect() {
    this.generation++
    this.player = undefined
    this.credits = {}
    this.guestClaim = undefined
    this.renaming = this.checkingIdentity = false
    clearInterval(this.refreshTimer)
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.refreshIdentity)
      window.removeEventListener('storage', this.storage)
    }
    this.syncer?.stop()
    this.syncer = undefined
    clearTimeout(this.retry)
    this.retry = undefined
    this.rewards = undefined
    this.claiming = this.purchasing = false
    this.snapshot = this.incoming = undefined
    bindRoomAccount()
  }

  private asGuest(enabled: boolean, reason?: AccountState['reason']) {
    this.disconnect()
    this.api?.forget()
    if (this.selected && !this.profile?.resumeGuest()) reason = 'storage'
    this.selected = undefined
    forgetIdentity()
    this.local?.refresh(Date.now())
    this.show({ ...guest, enabled, phase: reason ? 'error' : 'guest', reason })
  }

  private async bootStatus(api: AccountAPI, generation: number) {
    try {
      return await api.status(this.selected)
    } catch (error) {
      // A slow first frame can outlast the status deadline. Retry this GET
      // once, leaving an offline launch and one-use login exchanges alone.
      if (
        generation !== this.generation ||
        !(error instanceof DOMException && error.name === 'TimeoutError') ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)
      ) throw error
      return api.status(this.selected)
    }
  }

  private async load(result?: string, claim?: Claim) {
    const api = this.api!,
      profile = this.profile!
    const generation = ++this.generation
    try {
      if (result === 'failed') return this.asGuest(true, 'login')
      if (result === 'done') api.forget()
      const status =
        result && result !== 'done'
          ? { enabled: true, ...(await api.exchangeAccount(result)) }
          : await this.bootStatus(api, generation)
      if (generation !== this.generation) return
      const { user, enabled } = status
      this.hostReady = true
      try {
        if (enabled) localStorage.setItem(managedKey, '1')
        else localStorage.removeItem(managedKey)
      } catch {
        // Offline production still defaults to managed.
      }
      profile.managed = enabled
      if (!user) return this.asGuest(enabled, result ? 'login' : undefined)

      // Guest progress is the seed only for the first visit on this browser.
      // Reapplying it on every launch would restore spent coins. Never seed
      // one account with the preceding signed-in player's progress.
      if (this.selected !== user.id) {
        if (this.selected) {
          // Detach the previous cache even when the guest save became unreadable.
          this.selected = undefined
          profile.resumeGuest()
        }
        if (
          profile.status === 'corrupt' ||
          !profile.switchCache(profileKey(user.id), originalGuest(user.id) ? profile.save : undefined)
        ) {
          this.show({ enabled, user, phase: 'error', reason: 'storage', updatedAt: 0 })
          return
        }
        this.rewards = undefined
        this.selected = user.id
      }
      this.pending = undefined
      this.rewards ??= new Rewards(user.id)
      if (claim) {
        this.guestClaim = claim.id
        this.rewards.add(claim)
      }
      this.player = identity(user, status.handle)
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.refreshIdentity)
        window.addEventListener('storage', this.storage)
        this.refreshTimer = setInterval(this.refreshIdentity, 60_000)
      }
      bindRoomAccount(api.origin, api.roomAccess(user.id))
      const transport = api.transport(user.id, (save) => migrate(user.id, save))
      // Ignore stale names from a request that crossed a successful POST.
      // The rest of the response still belongs to the profile revision queue.
      const receive = async <T extends CloudSnapshot>(request: Promise<T>) => {
        const version = this.nameVersion
        const snapshot = await request
        if (
          generation === this.generation &&
          version === this.nameVersion &&
          snapshot.handle &&
          snapshot.handle !== this.player?.handle
        )
          this.adopt(snapshot.handle)
        return snapshot
      }
      this.syncer = new CloudSync(
        profile,
        {
          write: (save, revision) => receive(transport.write(save, revision)),
          read: async () => {
            // A successful purchase or claim already returned a complete GET.
            const incoming = this.incoming
            this.incoming = undefined
            return incoming ?? receive(transport.read())
          },
        },
        (state) => {
          if (generation !== this.generation) return
          if (state.reason === 'session') return this.asGuest(true, 'session')
          this.show({ enabled, ...this.player!, ...this.credits, ...state })
          if (state.phase === 'synced' && generation === this.generation) void this.flushRewards()
        },
        { accountId: user.id },
        (snapshot) => {
          if (generation !== this.generation) return
          this.snapshot = snapshot
          if (snapshot.welcomeCoins) this.credits.welcomeCoins = snapshot.welcomeCoins
          if (this.incoming && this.incoming.revision <= snapshot.revision) this.incoming = undefined
        },
      )
      this.show({ enabled, ...this.player, phase: 'syncing', updatedAt: 0 })
      if (generation === this.generation) await this.syncer.start()
    } catch {
      if (generation !== this.generation) return
      if (result) this.asGuest(true, 'login')
      else if (this.current.user) this.show({ ...this.current, phase: 'offline', reason: 'network' })
    }
  }

  private adopt(handle: string) {
    if (!this.player?.user || handle === this.player.handle) return
    this.nameVersion++
    this.player = identity(this.player.user, handle)
    this.show({ ...this.current, ...this.player, nameSuggestions: undefined })
  }

  private storage = (event: StorageEvent) => {
    if (event.key === activeKey) void this.refreshIdentity()
  }

  // Check a small, authenticated projection on return or while browsing.
  // Do not poll in a match, or trust the contents of another tab's write.
  private refreshIdentity = async () => {
    const { api, generation, nameVersion, selected } = this
    if (
      !selected ||
      !api ||
      !this.syncer ||
      this.checkingIdentity ||
      this.renaming ||
      document.hidden ||
      !['home', 'lobby', 'ranked'].includes(document.body.dataset.page ?? '')
    )
      return
    this.checkingIdentity = true
    try {
      const status = await api.status(selected)
      if (generation !== this.generation || nameVersion !== this.nameVersion) return
      if (!status.user || status.user.id !== selected) return this.asGuest(status.enabled, 'session')
      if (status.handle && status.handle !== this.player?.handle) {
        this.adopt(status.handle)
        await this.sync()
      }
    } catch {
      // The standard profile sync handles expired sessions and offline retries.
    } finally {
      if (generation === this.generation) this.checkingIdentity = false
    }
  }

  private async withPlayer<T>(request: (api: AccountAPI, id: string) => Promise<T>): Promise<T> {
    const { api, selected, generation } = this
    if (!api || !selected || !this.syncer || this.loggingOut) throw Error('Sign in required')
    try {
      const value = await request(api, selected)
      if (generation !== this.generation) throw Error('Account changed')
      return value
    } catch (e) {
      const status = (e as { status?: number })?.status
      if (generation === this.generation && (status === 401 || status === 403)) this.asGuest(true, 'session')
      throw e
    }
  }

  checkHandle(value: string) {
    return this.withPlayer((api, id) => api.checkHandle(id, value))
  }

  async claimHandle(value: string) {
    if (this.renaming) throw Error('Rename pending')
    const generation = this.generation
    this.renaming = true
    try {
      const result = await this.withPlayer((api, id) => api.claimHandle(id, value))
      if (generation !== this.generation) throw Error('Account changed')
      if ('handle' in result) {
        this.adopt(result.handle)
        this.incoming = undefined
        void this.sync()
      }
      return result
    } finally {
      if (generation === this.generation) this.renaming = false
    }
  }

  signIn() {
    this.login()
  }

  claimAndSignIn() {
    this.login(this.pending)
  }

  private login(claim?: Claim) {
    if (!this.api || !this.current.enabled || this.current.user || this.current.phase === 'signing-in') return
    const standalone =
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    const generation = ++this.generation
    offerReward(claim)
    this.show({ ...guest, enabled: true, phase: 'signing-in' })
    void this.api
      .authorize(standalone)
      .then((url) => {
        if (generation === this.generation) location.assign(url)
      })
      .catch(() => {
        if (generation !== this.generation) return
        offerReward()
        this.show({ ...guest, enabled: true, phase: 'error', reason: 'login' })
      })
  }

  async sync() {
    if (!this.current.user || this.loggingOut) return
    if (this.syncer) await this.syncer.sync()
    else await this.load()
  }

  async signOut() {
    const user = this.current.user
    if (!this.api || !user || this.loggingOut) return
    const api = this.api
    this.loggingOut = true
    this.disconnect()
    const generation = this.generation
    try {
      await api.logout(user.id)
      if (generation === this.generation) this.asGuest(true)
    } catch {
      // Do not report a successful logout while the HttpOnly cookie remains valid.
      if (generation === this.generation) this.show({ ...this.current, phase: 'error', reason: 'network' })
    } finally {
      if (this.api === api) this.loggingOut = false
    }
  }

  private async withAccount<T>(request: (api: AccountAPI, id: string) => Promise<T>) {
    const generation = this.generation
    const id = this.current.user?.id
    if (!id || !this.api || this.loggingOut) throw Error('Sign in first')
    const result = await request(this.api, id)
    if (generation !== this.generation || this.current.user?.id !== id) throw Error('Account changed')
    return result
  }

  social(action?: SocialAction) {
    return this.withAccount(async (api, id) => {
      const generation = this.generation
      const reply = await api.social(id, action)
      // The endpoint returns a revision, never a second wallet. Pull through
      // CloudSync so simultaneous loadout edits still go through its merger.
      if (reply.ok && generation === this.generation && this.syncer &&
          reply.state.revision > (this.syncer.currentRevision ?? 0)) await this.sync()
      return reply
    })
  }

  get balance() {
    return this.current.user ? this.profile?.save.coins ?? 0 : 0
  }

  equipGift(hero: HeroId, item: Cosmetic) {
    const profile = this.profile
    const slot = LOOK_SLOTS.find(key => validLook({ [key]: item }, hero))
    if (!profile || !slot || !this.current.user || !this.owned.includes(item) ||
        !profile.save.owned.includes(item)) return false
    return profile.equip(hero, setPiece(profile.loadout(hero), slot, item))
  }

  friends() {
    return this.withAccount((api, id) => api.friends(id))
  }

  teammates(match: string) {
    return this.withAccount((api, id) => api.teammates(id, match))
  }

  changeFriend(action: FriendAction) {
    return this.withAccount((api, id) => api.changeFriend(id, action))
  }

  async rankedStatus(): Promise<RankedStatus> {
    const generation = this.generation
    const status = await this.api!.rankedStatus(this.current.user?.id)
    if (generation !== this.generation) throw Error('Account changed')
    return status
  }

  async leaderboard(): Promise<Ladder> {
    const generation = this.generation
    const ladder = await this.api!.leaderboard(this.current.user?.id)
    if (generation !== this.generation) throw Error('Account changed')
    return ladder
  }

  async claimDaily(day: number, id: MissionId): Promise<boolean> {
    const { current, profile, api, syncer, selected } = this
    if (!profile || this.loggingOut) return false
    if (!current.user) {
      if (selected || current.phase !== 'guest' || !this.local) return false
      const coins = this.local.claim(day, id, Date.now())
      if (coins) profile.creditGuest(coins)
      this.show(current)
      return !!coins
    }
    if (!api || !syncer || current.phase !== 'synced' || current.user.id !== selected) return false
    try {
      const result = await api.claimDaily(selected, day, id)
      if (!(await this.apply(syncer, result))) return false
      return this.career.daily.day === day && this.career.daily.claimed.includes(id)
    } catch (e) {
      if (this.syncer === syncer) {
        const status = (e as { status?: number }).status
        if (status === 401 || status === 403) this.asGuest(true, 'session')
        else await this.sync()
      }
      return false
    }
  }

  afterMatch(receipt: Receipt, remote: boolean, frame?: Frame) {
    if (this.loggingOut || this.handled.has(receipt.match)) return
    this.handled.add(receipt.match)
    const user = this.current.user
    if (!user) {
      if (frame && frame.winner !== null && !frame.roster.some((u) => u.dummy) && this.local && !this.selected) {
        const gain = this.local.finish(careerResult(frame, receipt), Date.now())
        gain.firstWin = this.profile?.creditGuest(gain.firstWin) ?? 0
        receipt.gain = gain
        this.show(this.current)
      }
      // The existing opt-in sign-in offer covers the base match reward
      // alone. Never enqueue any part of the guest career or its bonuses.
      if (this.current.enabled) this.pending = reward(receipt.match)
    } else if (remote) {
      // The room settles signed seats on the host. Never submit a second solo claim.
      void this.settlement(user.id, receipt.onlineId, receipt.resultKey)
    } else if (this.selected === user.id) {
      const claim = reward(receipt.match)
      if (!claim) return
      this.rewards ??= new Rewards(user.id)
      this.rewards.add(claim)
      void this.flushRewards()
    }
  }

  private async settlement(id: string, onlineId?: string, resultKey?: string) {
    const generation = this.generation
    const before = this.online?.matches
    for (const delay of [0, 500, 1500]) {
      if (delay)
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, delay)
          timer.unref?.()
        })
      if (generation !== this.generation || this.current.user?.id !== id) return
      await this.sync()
      if (resultKey && this.lastMastery?.id === resultKey) return
      // Older hosts omit per-match mastery receipts.
      if (onlineId) {
        if (this.lastRanked?.id === onlineId) return
      } else if (before !== undefined && (this.online?.matches ?? 0) > before) return
    }
  }

  private async apply(syncer: CloudSync, result: CloudSnapshot) {
    if (this.syncer !== syncer) return false
    if (result.revision > (this.snapshot?.revision ?? 0) && result.revision > (this.incoming?.revision ?? 0))
      this.incoming = result
    await syncer.sync()
    return this.syncer === syncer && (syncer.currentRevision ?? 0) >= result.revision
  }

  private async flushRewards() {
    const { syncer, rewards, api, selected } = this
    if (
      !api ||
      !syncer ||
      !selected ||
      !rewards ||
      this.claiming ||
      this.retry ||
      this.current.phase !== 'synced'
    )
      return
    const claim = rewards.next()
    if (!claim) return
    this.claiming = true
    let delay = 45_000
    try {
      const result = await api.claim(selected, claim)
      rewards.remove(claim.id)
      if (syncer === this.syncer && claim.id === this.guestClaim) {
        if (result.rewardCoins) this.credits.rewardCoins = result.rewardCoins
        this.guestClaim = undefined
      }
      await this.apply(syncer, result)
    } catch (e) {
      if (syncer !== this.syncer) return
      const status = (e as { status?: number })?.status
      if (status === 401 || status === 403) return this.asGuest(true, 'session')
      // Only the host's invalid-claim response is terminal. A malformed reply
      // (422) may follow a successful credit, so retry the same idempotent ID.
      if (status === 400) {
        rewards.remove(claim.id)
        delay = 0
      } else if (status !== 429) delay = 5000
    } finally {
      if (syncer === this.syncer) {
        this.claiming = false
        if (rewards.next()) {
          this.retry = setTimeout(() => {
            this.retry = undefined
            void this.flushRewards()
          }, delay)
          this.retry.unref?.()
        }
      }
    }
  }

  async unlock(hero: HeroId, outfit: Look): Promise<boolean> {
    const { syncer, api, selected, profile } = this
    if (
      !syncer ||
      !api ||
      !selected ||
      !profile ||
      this.purchasing ||
      !HERO_IDS.includes(hero) ||
      !validLook(outfit, hero)
    )
      return false
    const look = copyLook(outfit)
    this.purchasing = true
    try {
      await syncer.sync()
      for (let attempt = 0; attempt < 2; attempt++) {
        const revision = syncer.currentRevision
        if (syncer !== this.syncer || !revision || this.current.phase !== 'synced') return false
        const cost = profile.cost(look)
        if (!Number.isFinite(cost) || cost > profile.save.coins) return false
        if (cost === 0) return profile.equip(hero, look)
        const result = await api.unlock(selected, hero, look, revision)
        if (!(await this.apply(syncer, result)) || this.syncer !== syncer) return false
        if (!result.conflict) return profile.cost(look) === 0 && profile.equip(hero, look)
      }
    } catch (e) {
      if (syncer !== this.syncer) return false
      const status = (e as { status?: number })?.status
      if (status === 401 || status === 403) this.asGuest(true, 'session')
      else await syncer.sync()
    } finally {
      if (this.syncer === syncer) this.purchasing = false
    }
    return false
  }
}

export const account = new Account()
