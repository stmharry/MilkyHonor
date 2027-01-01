/** Only this public projection may cross the account API. It is never a room pick. */
export interface AccountUser {
  id: string
  name: string
  picture: string
}

export interface AccountState {
  enabled: boolean
  user: AccountUser | null
  handle?: string
  needsHandle?: boolean
  nameSuggestions?: readonly string[]
  welcomeCoins?: number
  rewardCoins?: number
  phase: 'guest' | 'signing-in' | 'syncing' | 'synced' | 'offline' | 'error'
  updatedAt: number
  reason?: 'login' | 'network' | 'storage' | 'session' | 'conflict'
}

export const accountHost = 'https://honor-of-naiwa.stmharry.io'
export const stagingHost = 'https://cf.honor-of-naiwa.stmharry.io'
export const accountOrigins: readonly string[] = [accountHost, stagingHost]
export const projectSite = 'https://www.stmharry.io/MilkyHonor/'

export function safePicture(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    !/^https:\/\/lh3\.googleusercontent\.com\/[^#\s\\]+$/.test(value)
  )
    return ''
  try {
    return new URL(value).href === value ? value : ''
  } catch {
    return ''
  }
}

export function validUser(value: unknown): value is AccountUser {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const user = value as AccountUser
  return (
    Object.keys(user).length === 3 &&
    typeof user.id === 'string' &&
    /^[a-f0-9]{24}$/.test(user.id) &&
    typeof user.name === 'string' &&
    [...user.name].length <= 80 &&
    !/[@\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(user.name) &&
    user.picture === safePicture(user.picture)
  )
}
