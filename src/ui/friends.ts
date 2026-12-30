import { tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import type { Lang } from '../sim/types.ts'
import { icon } from './icons.ts'
import './friends.css'

/** Only authenticated seats on the account host get a result key. No lookup by typed nickname. */
export function mountTeammates(footer: HTMLElement, lang: Lang, match: string) {
  const user = account.state.user
  if (!user) return
  const row = document.createElement('div')
  row.className = 'outcome-friends'
  row.setAttribute('data-scroll', '')
  const add = tx(lang, '加好友', 'Add Friend', '加好友')
  const done = tx(lang, '已加好友', 'Added', '已加好友')
  const retry = tx(lang, '重試', 'Retry', '重试')
  let active = true
  function clear() {
    active = false
    row.remove()
  }
  const stop = account.subscribe((state) => {
    if (state.user?.id !== user!.id || state.phase === 'signing-in') clear()
  })
  void account.teammates(match).then((players) => {
    if (!active || !players.length) return
    for (const { seat, name } of players) {
      const button = document.createElement('button')
      button.className = 'ui-btn ui-btn--secondary'
      button.type = 'button'
      button.dataset.addFriend = String(seat)
      button.innerHTML = `${icon('plus', 16)}<bdi></bdi><span></span>`
      button.querySelector('bdi')!.textContent = name
      const label = button.querySelector('span')!
      label.textContent = add
      button.onclick = async () => {
        if (!active || button.disabled) return
        button.disabled = true
        const ok = await account.changeFriend({ match, seat }).catch(() => false)
        if (!active) return
        label.textContent = ok ? done : retry
        if (ok) {
          button.querySelector('svg')!.outerHTML = icon('check', 16)
          button.removeAttribute('data-add-friend')
          button.dataset.friendAdded = String(seat)
        } else button.disabled = false
      }
      row.append(button)
    }
    footer.prepend(row)
  }).catch(() => { /* An unavailable account host cannot block Continue or Play Again. */ })
  return () => {
    stop()
    clear()
  }
}

/** Fetch on demand. A server upgrade or a lost connection must not block account settings. */
export function mountFriends(host: HTMLElement, lang: Lang) {
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'ui-btn ui-btn--ghost'
  toggle.dataset.friends = ''
  toggle.setAttribute('aria-expanded', 'false')
  toggle.textContent = tx(lang, '我的好友', 'My friends', '我的好友')
  const list = document.createElement('div')
  list.className = 'friend-list'
  list.hidden = true
  const unavailable = tx(lang, '無法更新，請重試', 'Can’t update. Try again.', '无法更新，请重试')
  const empty = tx(lang, '可在對戰結束時加入隊友。', 'Add teammates after a match.', '可在对战结束时添加队友。')
  let revision = 0
  toggle.onclick = async () => {
    const key = ++revision
    list.hidden = !list.hidden
    toggle.setAttribute('aria-expanded', String(!list.hidden))
    if (list.hidden) return
    list.textContent = tx(lang, '載入中…', 'Loading…', '加载中…')
    const names = await account.friends().catch(() => undefined)
    if (key !== revision) return
    if (!names?.length) {
      list.textContent = names ? empty : unavailable
      return
    }
    list.replaceChildren()
    for (const name of names) {
      const row = document.createElement('div')
      const label = document.createElement('bdi')
      label.textContent = name
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'ui-btn ui-btn--ghost'
      remove.textContent = tx(lang, '移除', 'Remove', '移除')
      remove.setAttribute('aria-label', remove.textContent + ' ' + name)
      remove.onclick = async () => {
        remove.disabled = true
        const ok = await account.changeFriend({ remove: name }).catch(() => false)
        if (key !== revision) return
        if (ok) {
          row.remove()
          if (!list.childElementCount) list.textContent = empty
        } else {
          remove.disabled = false
          remove.textContent = tx(lang, '重試', 'Retry', '重试')
        }
      }
      row.append(label, remove)
      list.append(row)
    }
  }
  host.replaceChildren(toggle, list)
  return () => {
    revision++
    host.replaceChildren()
  }
}
