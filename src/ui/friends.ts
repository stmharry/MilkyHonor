import { tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import { social } from '../meta/social.ts'
import type { Lang } from '../sim/types.ts'
import { icon } from './icons.ts'
import { openSocial } from './social.ts'
import { socialIcon } from './social-art.ts'
import './friends.css'

/** Use the result key and seat to identify a teammate even if their nickname changes. */
export function mountTeammates(footer: HTMLElement, lang: Lang, match: string) {
  const user = account.state.user
  if (!user) return
  const row = document.createElement('div')
  row.className = 'outcome-friends'
  row.setAttribute('data-scroll', '')
  const add = tx(lang, '加好友', 'Add friend', '加好友')
  const sent = tx(lang, '已送出申請', 'Request sent', '已发送请求')
  const friends = tx(lang, '已成為好友', 'Friends', '已成为好友')
  const done = tx(lang, '已完成', 'Done', '已完成')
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
      button.innerHTML = `${icon('plus', 16)}<bdi></bdi><span aria-live="polite"></span>`
      button.querySelector('bdi')!.textContent = name
      const label = button.querySelector('span')!
      label.textContent = add
      button.onclick = async () => {
        if (!active || button.disabled) return
        button.disabled = true
        label.textContent = tx(lang, '傳送中…', 'Sending…', '发送中…')
        const ok = await account.changeFriend({ match, seat }).catch(() => false)
        if (!ok) {
          if (!active) return
          label.textContent = retry
          button.disabled = false
          return
        }
        // A crossed request makes the pair friends. Refresh even if the player moved on.
        const update = await social.refresh()
        if (!active) return
        label.textContent = done
        if (update.ok) {
          if (update.state.friends.some((friend) => friend.name === name)) label.textContent = friends
          else if (update.state.outgoing.includes(name)) label.textContent = sent
        }
        button.querySelector('svg')!.outerHTML = icon('check', 16)
        button.removeAttribute('data-add-friend')
        button.dataset.friendAdded = String(seat)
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

export function mountFriends(host: HTMLElement, lang: Lang) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'ui-btn ui-btn--secondary'
  button.dataset.friends = ''
  button.setAttribute('aria-haspopup', 'dialog')
  button.innerHTML = `${socialIcon('friends', 28)}
    <span class="friend-summary"><strong></strong><small></small></span>
    <span class="friend-unread" hidden></span>${icon('right', 16)}`
  const title = button.querySelector('strong')!
  const detail = button.querySelector('small')!
  const badge = button.querySelector<HTMLElement>('.friend-unread')!
  const heading = tx(lang, '我的好友', 'My friends', '我的好友')
  button.onclick = () => openSocial()
  host.replaceChildren(button)
  const stop = social.subscribe((state) => {
    title.textContent = state ? heading + ' · ' + state.friends.length : heading
    const online = state?.friends.filter((friend) => friend.status !== 'offline').length
    detail.textContent = state?.friends.length
      ? tx(lang, `${online} 人在線`, `${online} online`, `${online} 人在线`)
      : tx(lang, '好友申請與禮物', 'Requests & gifts', '好友申请与礼物')
    const unread = social.unread(state)
    badge.hidden = !unread
    badge.textContent = unread ? tx(lang, `${unread} 則未讀`, `${unread} unread`, `${unread} 条未读`) : ''
  })
  if (!social.current) void social.refresh()
  return () => {
    stop()
    host.replaceChildren()
  }
}
