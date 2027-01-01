import { tx } from '../../i18n.ts'
import type { Lang } from '../../sim/types.ts'
import { inviteLink, partyCode, roomCode, type Lan } from './address.ts'

type Party = 'ranked' | 'aram'

// The auth provider only accepts fixed return paths. Carry just the ranked
// code through this tab's redirect, never a URL or an external host.
const loginInvite = 'honor-of-milky.ranked-invite'
export function rememberParty(code: string) {
  if (!partyCode(code)) return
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
    if (partyCode(code) && Number.isSafeInteger(expires) && expires > Date.now()) return code
  } catch { /* A missing or invalid handoff must not interrupt sign-in. */ }
}

/** Consume even invalid invites so a refresh can't retry them or open a conflicting room. */
export function takeJoin(
  page: URL,
  history: Pick<History, 'state' | 'replaceState'>,
): { code: string; party?: Party } | undefined {
  const query = page.searchParams
  const codes = query.getAll('join')
  const tv = query.get('spectate') === '1'
  if (!codes.length && (tv || !query.has('server'))) return

  const clean = new URL(page.href)
  // Direct QR and TV links use the room parameter on the page itself.
  if (!tv) clean.searchParams.delete('server')
  if (codes.length) {
    clean.searchParams.delete('join')
    clean.searchParams.delete('party')
    if (!tv) clean.searchParams.delete('room')
  }
  history.replaceState(history.state, '', clean.href)

  const [code] = codes
  if (codes.length !== 1 || query.has('room') || query.getAll('spectate').includes('1')) return
  const parties = query.getAll('party')
  if (!parties.length) return roomCode(code) ? { code } : undefined
  const [party] = parties
  if (parties.length === 1 && (party === 'ranked' || party === 'aram') && partyCode(code))
    return { code, party }
}

export function joinLink(page: URL, code: string, lan?: Lan): string {
  const url = new URL(inviteLink(page, code, lan))
  url.search = '?join=' + code
  return url.href
}

export function partyLink(page: URL, code: string, mode: Party, lan?: Lan): string {
  if (mode !== 'ranked' && mode !== 'aram') throw Error('party')
  if (!partyCode(code)) throw Error('code')
  const url = new URL(joinLink(page, code, lan))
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
