import { tx } from '../../i18n.ts'
import type { Lang } from '../../sim/types.ts'
import { inviteLink, roomCode, suppliedServer, type Lan } from './address.ts'

type Party = 'ranked' | 'aram'

// The auth provider only accepts fixed return paths. Carry just the ranked
// code through this tab's redirect, never a URL or an external host.
const loginInvite = 'honor-of-milky.ranked-invite'
export function rememberParty(code: string) {
  if (!roomCode(code)) return
  try {
    sessionStorage.setItem(loginInvite, JSON.stringify({ code, expires: Date.now() + 600_000 }))
  } catch { /* Private browsing may disable tab storage. */ }
}

export function returningParty(login?: string): string | undefined {
  try {
    const value = sessionStorage.getItem(loginInvite)
    sessionStorage.removeItem(loginInvite)
    if (!login || login === 'failed' || !value) return
    const { code, expires } = JSON.parse(value)
    if (typeof code === 'string' && roomCode(code) && Number.isSafeInteger(expires) && expires > Date.now()) return code
  } catch { /* A missing or invalid handoff must not interrupt sign-in. */ }
}

/** Consume even invalid invites so a refresh can't retry them or open a conflicting room. */
export function takeJoin(
  page: URL,
  history: Pick<History, 'state' | 'replaceState'>,
): { code: string; party?: Party; page: URL } | undefined {
  const query = page.searchParams
  const codes = query.getAll('join')
  if (!codes.length) return

  const clean = new URL(page.href)
  for (const key of ['join', 'party', 'room', 'server']) clean.searchParams.delete(key)
  history.replaceState(history.state, '', clean.href)

  const [code] = codes
  if (codes.length !== 1 || !roomCode(code) || query.has('room') || query.getAll('spectate').includes('1')) return
  const party = query.get('party')
  if (query.getAll('party').length > 1 || (party !== null && party !== 'ranked' && party !== 'aram')) return
  const server = query.get('server')
  if (server !== null && (party || !suppliedServer(page))) return

  // The lobby uses the presence of an explicit server to require host confirmation.
  const entry = new URL(clean.href)
  entry.username = entry.password = ''
  entry.searchParams.set('room', code)
  if (server !== null) entry.searchParams.set('server', server)
  return party ? { code, party, page: entry } : { code, page: entry }
}

export function joinLink(page: URL, code: string, server: string | null, lan?: Lan): string {
  if (!roomCode(code)) throw Error('code')
  if (!['http:', 'https:'].includes(page.protocol)) throw Error('address')
  const url = new URL(inviteLink(page, code, server, lan))
  url.username = url.password = ''
  url.search = url.search.replace(/^\?room=/, '?join=')
  return url.href
}

export function partyLink(page: URL, code: string, mode: Party, lan?: Lan): string {
  if (mode !== 'ranked' && mode !== 'aram') throw Error('party')
  const url = new URL(joinLink(page, code, null, lan))
  url.searchParams.set('party', mode)
  return url.href
}

export async function shareInvite(
  lang: Lang,
  code: string,
  url: string,
  nav: Pick<Navigator, 'share' | 'clipboard'> = navigator,
): Promise<'shared' | 'copied' | 'cancelled' | 'manual'> {
  // Invoke share in the original user gesture, before yielding to any promise.
  try {
    if (nav.share) {
      await nav.share({
        title: tx(lang, '奶蛙榮耀 · Honor of Naiwa', 'Honor of Naiwa', '奶蛙荣耀 · Honor of Naiwa'),
        text: tx(lang, `邀請碼 ${code}`, `Join my game with code ${code}`, `邀请码 ${code}`),
        url,
      })
      return 'shared'
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return 'cancelled'
  }
  try {
    if (!nav.clipboard?.writeText) return 'manual'
    await nav.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'manual'
  }
}
