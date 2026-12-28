import { accountHost, projectSite, validUser, type AccountUser } from '../account-types.ts'
import { decode, type Save } from './profile.ts'
import type { CloudTransport } from './cloud.ts'

const proofKey = 'honor-of-milky.login.v1'
const sessionKey = 'honor-of-milky.tab.v1'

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

export class AccountAPI {
  private bearer?: string
  readonly origin: string
  private readonly cross: boolean

  constructor(private page: URL) {
    this.origin = accountOrigin(page) ?? ''
    this.cross = page.origin !== this.origin
    const raw = tab(sessionKey)
    if (isToken(raw)) this.bearer = raw
  }

  private async request(endpoint: string, method = 'GET', data?: object, expected?: string) {
    if (!this.origin) throw error(404)
    const headers = new Headers()
    if (data) headers.set('Content-Type', 'application/json')
    if (expected) headers.set('X-Milky-Account', expected)
    if (this.bearer && endpoint !== '/auth/exchange') headers.set('Authorization', 'Bearer ' + this.bearer)
    const response = await fetch(this.origin + endpoint, {
      method,
      headers,
      body: data ? JSON.stringify(data) : undefined,
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'strict-origin',
      signal: AbortSignal.timeout(endpoint === '/auth/room' ? 4000 : 10_000),
    })
    if (!response.ok && !(method === 'PUT' && response.status === 409)) throw error(response.status)
    const payload = await response.json()
    if (!payload || typeof payload !== 'object') throw error(422)
    return { payload, conflict: response.status === 409 }
  }

  async status(prior?: string): Promise<{ enabled: boolean; user: AccountUser | null }> {
    const { payload } = await this.request('/auth/status', 'GET', undefined, prior)
    if (typeof payload.enabled !== 'boolean' || (payload.user !== null && !validUser(payload.user)))
      throw error(422)
    if (!payload.user) this.forget()
    return { enabled: payload.enabled, user: payload.enabled ? payload.user : null }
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
      if (tab(proofKey, verifier) !== verifier) throw error(400)
      url.searchParams.set('challenge', base64url(digest))
    }
    return url.href
  }

  async exchange(code: string): Promise<AccountUser> {
    const verifier = tab(proofKey)
    tab(proofKey, null)
    if (!verifier || !/^[\w-]{43}$/.test(code)) throw error(403)
    const { payload } = await this.request('/auth/exchange', 'POST', { code, verifier })
    if (!isToken(payload.token) || !validUser(payload.user)) throw error(422)
    this.bearer = payload.token
    tab(sessionKey, this.bearer)
    return payload.user
  }

  forget() {
    this.bearer = undefined
    tab(sessionKey, null)
    tab(proofKey, null)
  }

  async logout(id: string) {
    await this.request('/auth/logout', 'POST', undefined, id)
    this.forget()
  }

  roomAccess(id: string) {
    if (!this.cross && !this.bearer) return
    return async () => {
      const { payload } = await this.request('/auth/room', 'POST', undefined, id)
      if (typeof payload.ticket !== 'string') throw error(422)
      return payload.ticket
    }
  }

  transport(id: string): CloudTransport {
    const transfer = async (profile?: Save, baseRevision?: number) => {
      const { payload, conflict } = await this.request(
        '/api/profile',
        profile ? 'PUT' : 'GET',
        profile ? { profile, baseRevision } : undefined,
        id,
      )
      const { user, revision, updatedAt } = payload
      if (!validUser(user) || user.id !== id) throw error(401)
      if (
        !Number.isSafeInteger(revision) ||
        revision < 0 ||
        !Number.isSafeInteger(updatedAt) ||
        updatedAt < 0 ||
        updatedAt > 8.64e15 ||
        (payload.profile === null) !== (revision === 0)
      )
        throw error(422)
      const save = payload.profile === null ? null : decode(JSON.stringify(payload.profile))
      if (save === undefined) throw error(422)
      return { profile: save, revision, updatedAt, conflict }
    }
    return { read: () => transfer(), write: transfer }
  }
}
