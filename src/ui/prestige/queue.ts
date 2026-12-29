import { tx } from '../../i18n.ts'
import { account } from '../../meta/account.ts'
import type { Lang } from '../../sim/types.ts'

// Only a visible Home on a matchmaking host needs a headcount.
// A reconnect offer, an offline client or a failed request shows the rank.
export function watchRankedQueue(home: HTMLElement, lang: Lang) {
  const card = home.querySelector<HTMLButtonElement>('.entry-rank')!
  const count = document.createElement('span')
  count.className = 'rank-queue'
  let revision = 0
  let timer = 0
  async function refresh() {
    clearTimeout(timer)
    const key = ++revision
    if (document.hidden || !navigator.onLine || !account.canPollRanked) {
      count.remove()
      return
    }
    const status = await account.rankedStatus().catch(() => undefined)
    if (revision !== key) return
    const n = status?.queues.ranked
    if (n && !card.disabled) {
      count.textContent = tx(lang, `${n} 人配對中`, `${n} in queue`, `${n} 人匹配中`)
      if (!count.isConnected) card.querySelector('.entry-copy')?.append(count)
    } else count.remove()
    timer = window.setTimeout(refresh, 10_000)
  }
  let enabled: boolean | undefined
  const unsubscribe = account.subscribe(() => {
    if (account.canPollRanked === enabled) return
    enabled = account.canPollRanked
    void refresh()
  })
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('online', refresh)
  window.addEventListener('offline', refresh)
  return () => {
    unsubscribe()
    ++revision
    clearTimeout(timer)
    count.remove()
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('online', refresh)
    window.removeEventListener('offline', refresh)
  }
}
