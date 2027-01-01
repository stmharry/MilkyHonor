import { isCareer, isMasteryReceipt, type MissionId } from '../career.ts'
import { accountHost, accountOrigins, projectSite, validUser, type AccountUser } from '../account-types.ts'
import { parseHandle, type HandleAvailability, type HandleClaim } from '../handle.ts'
import type { Claim, Ladder, LadderRow, RankedStatus } from '../progression.ts'
import { copyLook, validLook } from '../sim/looks.ts'
import { HERO_IDS, type HeroId, type Look } from '../sim/types.ts'
import type { SocialAction, SocialReply } from '../social.ts'
import { nickname, roomCode } from '../ui/lobby/address.ts'
import { isPremium } from './cosmetics.ts'
import { entitled, isChange, isOnlineProgress, isRanked } from './entitlements.ts'
import { decode, type Save } from './profile.ts'
import { validSocialAction, validSocialReply } from './social-validation.ts'
import type { CloudSnapshot, CloudTransport } from './cloud.ts'

const proofKey = 'honor-of-milky.login.v1'
const sessionKey = 'honor-of-milky.tab.v1'
const friendsPath = '/api/account/friends'
const publicName = (value: unknown): value is string =>
  typeof value === 'string' && !!value && parseHandle(value) === value

export interface Teammate { seat: number; name: string }
export type FriendAction = { match: string; seat: number } | { remove: string }

function tab(key: string, value?: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key)
    else if (value !== undefined) sessionStorage.setItem(key, value)
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function base64url(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

function error(status: number) {
  return Object.assign(Error('Account request failed'), { status })
}

export function accountOrigin(page: URL) {
  if (page.origin === new URL(projectSite).origin)
    return page.href.startsWith(projectSite) ? accountHost : undefined
  if (page.hostname.endsWith('.github.io') || !/^https?:$/.test(page.protocol)) return
  return page.origin
}

function isToken(token: unknown): token is string {
  return typeof token === 'string' && /^[\w-]{43}\.[\w-]{43}$/.test(token)
}

function count(value: number) {
  return Number.isSafeInteger(value) && value >= 0
}

function validRow(row: LadderRow) {
  return (
    row &&
    typeof row === 'object' &&
    Object.keys(row).length === 7 &&
    count(row.position) &&
    row.position > 0 &&
    count(row.stars) &&
    count(row.wins) &&
    count(row.losses) &&
    count(row.mvps) &&
    HERO_IDS.includes(row.avatar) &&
    !!nickname(row.name) &&
    !/[@\uff20\ufe6b\p{Cf}]|[a-f\d]{24}|\d{16}/iu.test(row.name)
  )
}

function validRanked(rank: unknown) {
  return isRanked(rank) && Object.keys(rank).length === (rank.activeMatchCode === undefined ? 10 : 11)
}

type HandleFields = Pick<CloudSnapshot, 'handle' | 'needsHandle'>

function handleFields({ handle, needsHandle }: HandleFields, user: AccountUser | null): HandleFields {
  if (handle !== undefined && handle !== null) {
    if (!handle || parseHandle(handle) !== handle || user?.name !== handle) throw error(422)
  }
  if (needsHandle !== undefined) {
    if (typeof needsHandle !== 'boolean' || (needsHandle && !user)) throw error(422)
    if (handle !== undefined && needsHandle !== (user !== null && handle === null)) throw error(422)
  }
  return {
    ...(handle !== undefined && { handle }),
    ...(needsHandle !== undefined && { needsHandle }),
  }
}

function snapshot(
  payload: CloudSnapshot & { user?: unknown },
  id: string,
  mutation?: 'initialize' | 'claim',
): CloudSnapshot {
  const { user, revision, updatedAt, ranked, online, welcomeGranted, lastRanked } = payload
  const { welcomeCoins, rewardCoins, career, lastMastery } = payload
  if (!validUser(user) || user.id !== id) throw error(401)
  if (
    (career !== undefined && (!revision || !isCareer(career))) ||
    (lastMastery !== undefined && !isMasteryReceipt(lastMastery, career)) ||
    !count(revision) ||
    !count(updatedAt) ||
    updatedAt > 8.64e15 ||
    (payload.profile === null) !== (revision === 0) ||
    (ranked !== undefined && !validRanked(ranked)) ||
    (online !== undefined && !isOnlineProgress(online)) ||
    (welcomeGranted !== undefined && typeof welcomeGranted !== 'boolean') ||
    (welcomeCoins !== undefined && (!mutation || revision !== 1 || welcomeCoins !== 300)) ||
    (rewardCoins !== undefined &&
      (mutation !== 'claim' || !revision || !count(rewardCoins) || rewardCoins < 1 || rewardCoins > 100)) ||
    (lastRanked !== undefined && (!isChange(lastRanked) || Object.keys(lastRanked).length !== 5))
  )
    throw error(422)
  const profile = payload.profile === null ? null : decode(JSON.stringify(payload.profile))
  if (profile === undefined) throw error(422)
  return {
    profile,
    revision,
    updatedAt,
    ...handleFields(payload, user),
    ...(ranked && { ranked }),
    ...(online && { online }),
    ...(career && { career }),
    ...(lastMastery && { lastMastery }),
    ...(welcomeGranted !== undefined && { welcomeGranted }),
    ...(welcomeCoins !== undefined && { welcomeCoins }),
    ...(rewardCoins !== undefined && { rewardCoins }),
    ...(lastRanked && { lastRanked }),
  }
}

export class AccountAPI {
  private bearer?: string
  private retired = false

  readonly origin: string
  private readonly cross: boolean

  constructor(private page: URL) {
    this.origin = accountOrigin(page) ?? ''
    this.cross = page.origin !== this.origin
    const raw = tab(sessionKey)
    if (isToken(raw)) this.bearer = raw
  }

  // Invalidate late callbacks without clearing a newer login's tab proof.
  retire() {
    this.retired = true
  }

  private async send(endpoint: string, method: string, data?: object, expected?: string) {
    const publicRead = endpoint === '/api/ranked/status' || endpoint === '/api/ranked/leaderboard'
    const origin = this.origin || (publicRead && /^https?:$/.test(this.page.protocol) && this.page.origin)
    if (!origin || this.retired) throw error(404)
    const anonymous = publicRead && (!expected || !this.origin)
    const headers = new Headers()
    if (data) headers.set('Content-Type', 'application/json')
    if (expected && !anonymous) headers.set('X-Milky-Account', expected)
    if (!anonymous && this.bearer && endpoint !== '/auth/exchange')
      headers.set('Authorization', 'Bearer ' + this.bearer)
    return fetch(origin + endpoint, {
      method,
      headers,
      body: data ? JSON.stringify(data) : undefined,
      credentials: anonymous ? 'omit' : 'include',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'strict-origin',
      signal: AbortSignal.timeout(endpoint === '/auth/room' ? 4000 : 10_000),
    })
  }

  private async request(endpoint: string, method = 'GET', data?: object, expected?: string) {
    const response = await this.send(endpoint, method, data, expected)
    const conflict =
      response.status === 409 &&
      (method === 'PUT' || endpoint === '/api/wardrobe/unlock' || endpoint === '/api/profile/migrate')
    if (!response.ok && !conflict) throw error(response.status)
    const payload = await response.json()
    if (!payload || typeof payload !== 'object') throw error(422)
    return { payload, conflict }
  }

  async status(prior?: string): Promise<{ enabled: boolean; user: AccountUser | null } & HandleFields> {
    const { payload } = await this.request('/auth/status', 'GET', undefined, prior)
    if (typeof payload.enabled !== 'boolean' || (payload.user !== null && !validUser(payload.user)))
      throw error(422)
    // Account.load clears credentials only after checking its generation.
    // An earlier status response must never erase a new OAuth verifier.
    const user = payload.enabled ? payload.user : null
    return { enabled: payload.enabled, user, ...handleFields(payload, user) }
  }

  async authorize(standalone: boolean) {
    const target = this.cross ? projectSite : this.page.origin + '/'
    const url = new URL('/auth/google', this.origin)
    url.searchParams.set('return', target)
    if (standalone) url.searchParams.set('standalone', '1')
    if (this.cross || standalone) {
      // Independent of Google's PKCE verifier. A copied fragment must not
      // sign another tab into the sender's account.
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)).buffer)
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
      if (this.retired || tab(proofKey, verifier) !== verifier) throw error(400)
      url.searchParams.set('challenge', base64url(digest))
    }
    return url.href
  }

  async exchange(code: string): Promise<AccountUser> {
    return (await this.exchangeAccount(code)).user
  }

  async exchangeAccount(code: string): Promise<{ user: AccountUser } & HandleFields> {
    const verifier = tab(proofKey)
    tab(proofKey, null)
    if (!verifier || !/^[\w-]{43}$/.test(code)) throw error(403)
    const { payload } = await this.request('/auth/exchange', 'POST', { code, verifier })
    if (this.retired || !isToken(payload.token) || !validUser(payload.user)) throw error(422)
    const fields = handleFields(payload, payload.user)
    this.bearer = payload.token
    tab(sessionKey, this.bearer)
    return { user: payload.user, ...fields }
  }

  forget() {
    if (this.retired) return
    this.bearer = undefined
    tab(sessionKey, null)
    tab(proofKey, null)
  }

  async logout(id: string) {
    await this.request('/auth/logout', 'POST', undefined, id)
    this.forget()
  }

  async friends(id: string): Promise<string[]> {
    const { payload: { names } } = await this.request(friendsPath, 'GET', undefined, id)
    if (!Array.isArray(names) || names.length > 100 || !names.every(publicName) || new Set(names).size !== names.length)
      throw error(422)
    return names
  }

  async teammates(id: string, match: string): Promise<Teammate[]> {
    const { payload: { players } } = await this.request(friendsPath, 'POST', { match }, id)
    if (!Array.isArray(players) || players.length > 4) throw error(422)
    const seats = new Set<number>()
    return players.map((player) => {
      const { seat, name } = player ?? {}
      if (!Number.isSafeInteger(seat) || seat < 1 || !publicName(name) || seats.has(seat)) throw error(422)
      seats.add(seat)
      return { seat, name }
    })
  }

  async changeFriend(id: string, action: FriendAction): Promise<boolean> {
    const { payload } = await this.request(friendsPath, 'POST', action, id)
    if (typeof payload.ok !== 'boolean') throw error(422)
    return payload.ok
  }

  async social(id: string, action?: SocialAction): Promise<SocialReply> {
    if (!id) throw error(401)
    if (action !== undefined && !validSocialAction(action)) throw error(422)
    const response = await this.send('/api/account/social', action ? 'POST' : 'GET', action, id)
    if (response.status === 429) return { ok: false, error: 'rate_limited' }
    if (!response.ok && response.status !== 400) throw error(response.status)
    const payload = await response.json().catch(() => null)
    if (!validSocialReply(payload, action) || (!response.ok && (payload.ok || payload.error !== 'invalid')))
      throw error(response.ok ? 422 : response.status)
    return payload
  }

  async checkHandle(id: string, value: string): Promise<HandleAvailability> {
    const endpoint = '/api/account/name?value=' + encodeURIComponent(value)
    const { payload } = await this.request(endpoint, 'GET', undefined, id)
    const { available, valid, reason } = payload
    if (
      typeof available !== 'boolean' ||
      typeof valid !== 'boolean' ||
      (available && !valid) ||
      (reason !== undefined && (available || reason !== (valid ? 'taken' : 'invalid'))) ||
      Object.keys(payload).some((key) => !['available', 'valid', 'reason'].includes(key))
    )
      throw error(422)
    return payload
  }

  async claimHandle(id: string, value: string): Promise<HandleClaim> {
    const response = await this.send('/api/account/name', 'POST', { name: value }, id)
    if (!response.ok) {
      const reason = response.status === 409 ? 'taken' : response.status === 400 ? 'invalid' : undefined
      if (reason) {
        const body = await response.json().catch(() => null)
        if (body?.ok === false && body.error === reason && Object.keys(body).length === 2)
          return { error: reason }
      }
      throw error(response.status)
    }
    const body = await response.json()
    const handle = parseHandle(value)
    if (!handle || body?.handle !== handle || Object.keys(body).length !== 1) throw error(422)
    return { handle }
  }

  roomAccess(id?: string) {
    // A direct Pages TV opens without loading the player profile. Its
    // tab can still exchange a saved proof for a single-use ticket.
    if (!id && !(this.cross && this.origin === accountHost && this.bearer)) return
    // Each routed upgrade needs its own ticket, including the hop from queue to room.
    if (!this.cross && !this.bearer && !accountOrigins.includes(this.origin)) return
    return async () => {
      const { payload } = await this.request('/auth/room', 'POST', undefined, id)
      if (typeof payload.ticket !== 'string') throw error(422)
      return payload.ticket
    }
  }

  async rankedStatus(id?: string): Promise<RankedStatus> {
    const { payload } = await this.request('/api/ranked/status', 'GET', undefined, id)
    const { queues, activeMatchCode, ranked } = payload
    if (
      !queues ||
      Object.keys(queues).length !== 2 ||
      !count(queues.ranked) ||
      !count(queues.aram) ||
      (activeMatchCode !== undefined && !roomCode(activeMatchCode)) ||
      (ranked !== undefined && !validRanked(ranked)) ||
      Object.keys(payload).some((key) => !['queues', 'activeMatchCode', 'ranked'].includes(key))
    )
      throw error(422)
    return payload
  }

  async leaderboard(id?: string): Promise<Ladder> {
    const { payload } = await this.request('/api/ranked/leaderboard', 'GET', undefined, id)
    const { season, top, me } = payload
    if (
      season !== 1 ||
      !Array.isArray(top) ||
      top.length > 50 ||
      !top.every((row, i) => validRow(row) && row.position === i + 1) ||
      (me !== undefined && !validRow(me)) ||
      Object.keys(payload).some((key) => !['season', 'top', 'me'].includes(key))
    )
      throw error(422)
    return payload
  }

  async unlock(id: string, hero: HeroId, look: Look, baseRevision: number) {
    if (!HERO_IDS.includes(hero) || !validLook(look, hero)) throw error(422)
    const { payload, conflict } = await this.request(
      '/api/wardrobe/unlock',
      'POST',
      { hero, look: copyLook(look), baseRevision },
      id,
    )
    return { ...snapshot(payload, id, !conflict && baseRevision === 0 ? 'initialize' : undefined), conflict }
  }

  async claimDaily(user: string, day: number, id: MissionId) {
    const { payload } = await this.request('/api/rewards/daily', 'POST', { day, id }, user)
    return snapshot(payload, user, 'claim')
  }

  async claim(id: string, claim: Claim) {
    const { payload } = await this.request('/api/rewards/claim', 'POST', claim, id)
    return snapshot(payload, id, 'claim')
  }

  transport(id: string, legacy?: (save: Save) => boolean): CloudTransport {
    let empty = false
    const transfer = async (profile?: Save, baseRevision?: number) => {
      // A v1 guest save can seed legacy pieces only. Strip the corresponding
      // selections too, without changing the guest or an offline account cache.
      if (profile && baseRevision === 0 && profile.owned.some(isPremium))
        profile = entitled(profile, {
          coins: profile.coins,
          owned: profile.owned.filter((item) => !isPremium(item)),
        })
      const migrate = profile && empty && baseRevision === 0 && legacy?.(profile)
      const { payload, conflict } = await this.request(
        migrate ? '/api/profile/migrate' : '/api/profile',
        migrate ? 'POST' : profile ? 'PUT' : 'GET',
        profile ? { profile, baseRevision } : undefined,
        id,
      )
      const result = snapshot(payload, id, !conflict && baseRevision === 0 ? 'initialize' : undefined)
      empty = !profile && result.profile === null
      return { ...result, conflict }
    }
    return { read: () => transfer(), write: transfer }
  }
}
