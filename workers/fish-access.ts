import { createHmac, timingSafeEqual } from 'node:crypto'
import { emailDigest } from '../server/google.ts'
import { readSessionIdentity } from './sessions.ts'
import type { SpeechGrant } from './transport.ts'
import type { D1Connection } from './db.ts'

export interface FishSettings {
  AUTH_SESSION_SECRET?: string
  FISH_AUDIO_ALLOWED_EMAILS?: string
  FISH_AUDIO_ALLOWED_ACCOUNTS?: string
}

const entries = (raw = '') => raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)

// The allowlist, its digests and the signing key stay on the public edge.
// Room attachments keep only a decision and an opaque policy version.
export function fishPolicy(env: FishSettings) {
  const secret = env.AUTH_SESSION_SECRET?.trim()
  if (!secret) return
  const emails = entries(env.FISH_AUDIO_ALLOWED_EMAILS)
    .filter((s) => /^[^@\s]+@[^@\s]+$/.test(s))
    .map((s) => Buffer.from(emailDigest(secret, s), 'hex'))
  const accounts = entries(env.FISH_AUDIO_ALLOWED_ACCOUNTS)
    .filter((s) => /^[0-9a-f]{24}$/.test(s))
    .map((s) => Buffer.from(s, 'hex'))
  if (!emails.length && !accounts.length) return
  const mac = createHmac('sha256', secret).update('milky-honor:fish-policy:v1\0')
  mac.update(String(emails.length) + ':')
  for (const value of emails) mac.update(value)
  for (const value of accounts) mac.update(value)
  return {
    version: mac.digest('base64url'),
    allows(id: string, digest?: string) {
      const account = Buffer.from(id, 'hex')
      const email = digest ? Buffer.from(digest, 'hex') : Buffer.alloc(32)
      if (account.length !== 12 || email.length !== 32) return false
      let match = 0
      for (const item of accounts) match |= Number(timingSafeEqual(account, item))
      for (const item of emails) match |= Number(timingSafeEqual(email, item) && !!digest)
      return match !== 0
    },
  }
}

// Only a policy rotation requires this extra read. The room requests at
// most two private session references, then verifies the binding again
// before accepting a refreshed decision. No credentials cross services.
export async function refreshFish(
  db: D1Connection,
  policy: NonNullable<ReturnType<typeof fishPolicy>>,
  keys: string,
): Promise<SpeechGrant['refresh']> {
  if (!/^[a-f0-9]{64}(?:,[a-f0-9]{64})?$/.test(keys)) return
  const rows = await db.prepare(
    'SELECT key, data FROM sessions WHERE expires > ? AND key IN (SELECT value FROM json_each(?))',
  ).bind(Date.now(), JSON.stringify(keys.split(','))).all<{ key: string; data: string }>()
  return rows.results.flatMap(({ key, data }) => {
    const identity = readSessionIdentity(data)
    if (!identity) return []
    const id = identity.user.id
    return [{ key, id, allowed: policy.allows(id, identity.emailDigest) }]
  })
}
