import { timingSafeEqual } from 'node:crypto'
import { validUser, type AccountUser } from '../src/account-types.ts'
import {
  type SessionIdentity,
  sessionLifetime,
  sessionMacPrefix,
  sessionToken,
  type SessionStore,
} from '../server/session-store.ts'
import type { AccountRow } from './accounts.ts'
import type { D1Connection } from './db.ts'

const encoder = new TextEncoder()

function base64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
}

function base64url(bytes: Uint8Array) {
  return base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export const randomKey = () => base64url(crypto.getRandomValues(new Uint8Array(32)))
export const keyPattern = /^[\w-]{43}$/

function sha256(value: string) {
  return crypto.subtle.digest('SHA-256', encoder.encode(value))
}

async function digest(value: string) {
  return Array.from(new Uint8Array(await sha256(value)), (b) => b.toString(16).padStart(2, '0')).join('')
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  // The Worker extension is absent from the Node Web Crypto implementation.
  if ('timingSafeEqual' in crypto.subtle && typeof crypto.subtle.timingSafeEqual === 'function')
    return crypto.subtle.timingSafeEqual(a, b)
  return timingSafeEqual(a, b)
}

export async function equalSecrets(a: string, b: string) {
  const [left, right] = await Promise.all([sha256(a), sha256(b)])
  return equalBytes(new Uint8Array(left), new Uint8Array(right))
}

function splitIdentity(value: unknown): { user: AccountUser; emailDigest?: string } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { emailDigest, ...user } = value as SessionIdentity
  if (!validUser(user) || /@|%(?:25)*40/.test(user.picture) || /%(?:25)*40/.test(user.name)) return
  if (!Object.hasOwn(value, 'emailDigest')) return { user }
  if (typeof emailDigest === 'string' && /^[a-f0-9]{64}$/.test(emailDigest)) return { user, emailDigest }
}

export function readSessionIdentity(data: string) {
  try {
    return splitIdentity(JSON.parse(data))
  } catch {
    return
  }
}

interface SessionRow {
  expires: number
  identity: string
}

function live<T extends { expires: number }>(row: T | null, now: number, lifetime: number): row is T {
  return !!row && Number.isSafeInteger(row.expires) && row.expires > now && row.expires <= now + lifetime
}

// A first login can precede account creation. Join handles independently so
// a dangling registry entry still fails the account consistency check.
const socketSession = `SELECT s.identity, s.expires, s.account_id, a.id, a.data, a.revision, h.key, h.name
  FROM (SELECT data AS identity, expires,
      CASE WHEN json_valid(data) THEN json_extract(data, '$.id') END AS account_id
    FROM sessions WHERE key = ?) s
  LEFT JOIN accounts a ON a.id = s.account_id
  LEFT JOIN handles h ON h.account_id = s.account_id`

export class D1Sessions implements SessionStore {
  constructor(
    private db: D1Connection,
    private secret: string,
    private now = Date.now,
  ) {
    if (!secret.trim()) throw Error('Missing session secret')
  }

  private async mac(nonce: string) {
    const key = await crypto.subtle.importKey(
      'raw', encoder.encode(this.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
    )
    const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(sessionMacPrefix + nonce))
    return base64url(new Uint8Array(signed))
  }

  private async verify(token: string | undefined) {
    if (!token || token.length !== 87 || !sessionToken.test(token)) return
    const expected = await this.mac(token.slice(0, 43))
    if (equalBytes(encoder.encode(token.slice(44)), encoder.encode(expected)))
      return digest(token)
  }

  async issue(user: SessionIdentity): Promise<string> {
    const identity = splitIdentity(user)
    if (!identity) throw Error('Invalid session identity')
    const data = JSON.stringify({ ...identity.user, emailDigest: identity.emailDigest })
    const nonce = randomKey()
    const token = nonce + '.' + await this.mac(nonce)
    const key = await digest(token)
    const now = this.now()
    await this.db.batch([
      this.db.prepare('DELETE FROM sessions WHERE key IN (SELECT key FROM sessions WHERE expires <= ? LIMIT 64)')
        .bind(now),
      this.db.prepare('INSERT INTO sessions (key, expires, data) VALUES (?, ?, ?)')
        .bind(key, now + sessionLifetime, data),
    ])
    return token
  }

  private async inspect<T extends SessionRow>(token: string | undefined, query: string) {
    const key = await this.verify(token)
    if (!key) return
    const row = await this.db.prepare(query).bind(key).first<T>()
    if (!live(row, this.now(), sessionLifetime)) return
    const identity = readSessionIdentity(row.identity)
    if (identity) return { ...identity, key, row }
  }

  async inspectSocket(token: string | undefined) {
    const session = await this.inspect<SessionRow & AccountRow & { account_id: string | null }>(token, socketSession)
    // SQLite and JSON.parse can disagree on duplicate keys. Never use a
    // joined account for a different identity than the validated session.
    if (session && session.row.account_id === session.user.id) return session
  }

  async lookup(token: string | undefined): Promise<AccountUser | undefined> {
    return (await this.inspect(token, 'SELECT data AS identity, expires FROM sessions WHERE key = ?'))?.user
  }

  async revoke(token: string): Promise<void> {
    const key = await this.verify(token)
    if (key) await this.db.prepare('DELETE FROM sessions WHERE key = ?').bind(key).run()
  }
}

interface Grants {
  oauth: { binder: string; nonce: string; verifier: string; target: string; handoff: boolean; proof?: string }
  handoff: { token: string; origin: string; proof?: string }
  room: { token: string; origin: string }
}

const lifetime = { oauth: 600_000, handoff: 60_000, room: 20_000 }

/** D1 holds only a grant digest and sealed payload. Even a pending handoff
 * must never leave a reusable bearer or PKCE verifier in a database export. */
export class D1Grants {
  constructor(
    private db: D1Connection,
    private secret: string,
    private origin: string,
  ) {}

  private async key(code: string) {
    const material = await crypto.subtle.importKey('raw', encoder.encode(this.secret), 'HKDF', false, ['deriveKey'])
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(code), info: encoder.encode('mh-grant-v1') },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
    )
  }

  private algorithm(kind: keyof Grants, expires: number, iv: Uint8Array<ArrayBuffer>) {
    const additionalData = encoder.encode([this.origin, kind, expires].join('\n'))
    return { name: 'AES-GCM', iv, additionalData }
  }

  async issue<K extends keyof Grants>(kind: K, value: Grants[K]) {
    const code = randomKey()
    const now = Date.now()
    const expires = now + lifetime[kind]
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ciphertext = await crypto.subtle.encrypt(
      this.algorithm(kind, expires, iv), await this.key(code), encoder.encode(JSON.stringify(value)),
    )
    const data = JSON.stringify({ v: 1, iv: base64(iv), sealed: base64(new Uint8Array(ciphertext)) })
    const [, inserted] = await this.db.batch([
      this.db.prepare('DELETE FROM grants WHERE key IN (SELECT key FROM grants WHERE expires <= ? LIMIT 64)')
        .bind(now),
      this.db.prepare(`INSERT INTO grants (key, kind, expires, data)
        SELECT ?, ?, ?, ? WHERE (SELECT count(*) FROM grants WHERE kind = ? AND expires > ?) < 2048`)
        .bind(await digest(code), kind, expires, data, kind, now),
    ])
    if (inserted.meta.changes === 1) return code
  }

  async take<K extends keyof Grants>(kind: K, code: string): Promise<Grants[K] | undefined> {
    if (!keyPattern.test(code)) return
    // Consume before checking the binder, client proof or origin. Only one
    // request can obtain this row, including across isolates and restarts.
    const row = await this.db.prepare('DELETE FROM grants WHERE key = ? AND kind = ? RETURNING data, expires')
      .bind(await digest(code), kind).first<{ data: string; expires: number }>()
    if (!live(row, Date.now(), lifetime[kind])) return
    try {
      const { v, iv, sealed } = JSON.parse(row.data)
      if (v !== 1 || typeof iv !== 'string' || typeof sealed !== 'string') return
      const bytes = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
      const clear = await crypto.subtle.decrypt(
        this.algorithm(kind, row.expires, bytes(iv)), await this.key(code), bytes(sealed),
      )
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(clear))
    } catch {
      // Malformed records and grants from another signing key fail closed.
    }
  }
}
