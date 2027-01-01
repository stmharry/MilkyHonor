import { validUser, type AccountUser } from '../src/account-types.ts'

export type SessionIdentity = AccountUser & { emailDigest?: string }

/** Persistent sessions expose only the public account projection to callers. */
export interface SessionStore {
  issue(user: SessionIdentity): Promise<string>
  lookup(token: string | undefined): Promise<AccountUser | undefined>
  revoke(token: string): Promise<void>
}

export const sessionLifetime = 30 * 24 * 60 * 60_000
export const sessionToken = /^[\w-]{43}\.[\w-]{43}$/
export const sessionMacPrefix = 'session-v1:token:'

export function sessionIdentity({ id, name, picture }: AccountUser): AccountUser {
  const user = { id, name, picture }
  if (!validUser(user)) throw Error('Invalid session identity')
  return user
}
