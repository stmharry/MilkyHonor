import { validUser, type AccountState, type AccountUser } from '../account-types.ts'
import { parseHandle } from '../handle.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { nickname } from '../ui/lobby/address.ts'
import { SAVE_KEY } from './profile.ts'

export const activeKey = 'honor-of-milky.active.v1'
const nicknameKey = 'honor-of-milky.nickname'
const guestKey = 'honor-of-milky.guest-names.v1'
type Names = { name: string; room: string }
let memory: Names | undefined

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value?: string) {
  try {
    if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // A locked-down device can play using the current session.
  }
}

function previousGuest(): Names | undefined {
  try {
    const raw = JSON.parse(read(guestKey) ?? 'null')
    if (raw) return { name: nickname(raw.name), room: nickname(raw.room) }
  } catch {
    // Ignore malformed local preferences.
  }
  return memory
}

function use({ name, room }: Names) {
  if (prefs.name !== name) {
    prefs.name = name
    savePrefs()
  }
  if (read(nicknameKey) !== room) write(nicknameKey, room || undefined)
}

export function resumeGuestNames() {
  const previous = previousGuest()
  if (!previous) return
  use(previous)
  memory = undefined
  write(guestKey)
}

function clearLegacyDefault(user: AccountUser) {
  // A previous release copied a truncated Google name to both public fields.
  // Remove only that automatic default. Never assign a provider name on login.
  const marker = SAVE_KEY + '.' + user.id + '.named'
  const old = nickname(user.name.slice(0, 14).replace(/[\ud800-\udbff]$/, ''))
  if (old && read(marker)) {
    write(marker)
    const room = nickname(read(nicknameKey))
    use({ name: prefs.name === old ? '' : prefs.name, room: room === old ? '' : room })
  }
}

export function cachedIdentity() {
  try {
    const saved = JSON.parse(read(activeKey) ?? 'null')
    // v2.7 and v2.8 cached the provider's user projection directly.
    const user = validUser(saved) ? saved : saved?.user
    if (!validUser(user) || read(SAVE_KEY + '.' + user.id) === null) return
    if (validUser(saved)) {
      clearLegacyDefault(saved)
      return { user: { ...saved, name: '' } }
    }
    const handle = parseHandle(saved.handle)
    if (handle && user.name === handle) return { user, handle, needsHandle: false }
    return { user, ...(saved?.handle === null && { needsHandle: true }) }
  } catch {
    return
  }
}

export function forgetIdentity() {
  write(activeKey)
  resumeGuestNames()
}

/** Only a confirmed server response may replace both public name preferences. */
export function identity(
  user: AccountUser,
  handle?: string | null,
): Pick<AccountState, 'user' | 'handle' | 'needsHandle' | 'nameSuggestions'> {
  if (handle) {
    if (!previousGuest()) {
      memory = { name: prefs.name, room: nickname(read(nicknameKey)) }
      write(guestKey, JSON.stringify(memory))
    }
    use({ name: handle, room: handle })
    const player = { ...user, name: handle }
    write(activeKey, JSON.stringify({ user: player, handle }))
    return { user: player, handle, needsHandle: false }
  }
  resumeGuestNames()
  clearLegacyDefault(user)
  const player = { ...user, name: '' }
  write(activeKey, JSON.stringify({ user: player, handle }))
  if (handle === undefined) return { user }
  const local = parseHandle(prefs.name) || parseHandle(read(nicknameKey))
  const first = user.name === 'Player' ? '' : parseHandle(user.name.trim().split(/\s+/)[0])
  return { user: player, needsHandle: true, nameSuggestions: [...new Set([local, first].filter(Boolean))] }
}
