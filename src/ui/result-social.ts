import { handleKey } from '../handle.ts'
import { tr, tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import type { Receipt } from '../meta/profile.ts'
import { social } from '../meta/social.ts'
import type { MatchHonors } from '../net/team-play.ts'
import type { Lang, Words } from '../sim/types.ts'
import type { SocialError } from '../social.ts'
import { dot, gold, jade, metal, star, steel } from './icons/enamel.ts'
import { socialIcon } from './social-art.ts'
import { messages } from './social/messages.ts'

function thumb(lit: boolean) {
  const hand = metal(
    lit ? gold : steel,
    'M16 28Q29 22 31 7C32 1 44 4 42 16L40 23H54Q62 23 60 32L55 50Q54 57 45 57H31L16 53Z',
    'M17 42Q33 53 54 47L58 36 55 50Q54 57 45 57H31L16 53Z',
    'M19 30Q31 23 33 7Q39 8 36 18L33 27H56L22 36Z',
    'M33 7Q39 6 39 13L34 11ZM35 26H56L43 30Z',
  )
  const cuff = metal(jade, 'M4 27H18V57H4Z', 'M4 49 18 44V57H4Z', 'M5 28H16L5 38Z')
  return `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 64 64">${hand + cuff + dot(11, 50, 3, gold[3])}${lit ? star(50, 12, 10) : ''}</svg>`
}

type Player = MatchHonors['players'][number]
const thumbs = [thumb(false), thumb(true)]
const friendLabels = {
  add: [socialIcon('add'), ['加好友', 'Add friend', '加好友']],
  incoming: [socialIcon('sent'), ['接受', 'Accept', '接受']],
  sending: [socialIcon('invite'), ['傳送中…', 'Sending…', '发送中…']],
  requested: [socialIcon('mail'), ['已申請', 'Requested', '已申请']],
  friends: [socialIcon('friends'), ['已是好友', 'Friends', '已是好友']],
} satisfies Record<string, [string, Words]>

function relation(name: string) {
  const key = handleKey(name)
  const same = (other: string) => handleKey(other) === key
  const state = social.current
  if (state?.friends.some((friend) => same(friend.name))) return 'friends'
  if (state?.outgoing.some(same)) return 'requested'
  if (state?.incoming.some(same)) return 'incoming'
  return 'add'
}

// The report can outlive a connection or a sign-in. Use the original human
// seats for honors and only the host's verified handle for a friend request.
export function resultSocial(root: HTMLDialogElement, receipt: Receipt, honors: MatchHonors, language: () => Lang) {
  const owner = receipt.resultKey ? account.state.user?.id : undefined
  const player = (id: number) => honors.players.find((p) => p.id === id)
  const t = (tw: string, en: string, cn = tw) => tx(language(), tw, en, cn)
  let sending: number | undefined
  let failure: { id: number; error: SocialError; action: 'like' | 'friend' } | undefined
  let disposed = false
  const pending = new Map<number, number>()

  function friendName(id: number) {
    const { user, handle, phase } = account.state
    if (!owner || user?.id !== owner || !handle || phase === 'signing-in' || id === receipt.me.id) return
    const viewer = player(receipt.me.id)?.handle
    if (viewer && handleKey(viewer) !== handleKey(handle)) return
    const name = player(id)?.handle
    if (name && handleKey(name) !== handleKey(handle)) return name
  }

  async function request(id: number) {
    const name = friendName(id)
    if (!name || disposed || sending !== undefined) return
    const status = relation(name)
    if (status === 'friends' || status === 'requested') return
    sending = id
    failure = undefined
    refresh()
    // A request in the opposite direction accepts an incoming invitation.
    const reply = await social.act({ kind: 'request', name })
    sending = undefined
    if (disposed) return
    if (!reply.ok && name === friendName(id)) {
      failure = { id, error: reply.error, action: 'friend' }
      if (reply.error !== 'rate_limited') void social.refresh()
    }
    refresh()
  }

  function like(id: number) {
    const seat = player(id)
    if (disposed || !seat || seat.liked || pending.has(id) || id === receipt.me.id) return
    // Suppress double taps across tab changes, but allow a retry on a lost acknowledgement.
    const retry = () => {
      window.clearTimeout(pending.get(id))
      pending.delete(id)
      if (!player(id)?.liked) failure = { id, error: 'unavailable', action: 'like' }
      refresh()
    }
    failure = undefined
    pending.set(id, window.setTimeout(retry, 5000))
    try {
      honors.like(id)
    } catch {
      return retry()
    }
    refresh()
  }

  function paintLikes(cell: HTMLElement, { id, likes, liked }: Player) {
    if (liked) {
      if (failure?.action === 'like' && failure.id === id) failure = undefined
      if (pending.has(id)) {
        window.clearTimeout(pending.get(id))
        pending.delete(id)
      }
    }
    const self = id === receipt.me.id
    if (!cell.firstElementChild) {
      cell.innerHTML = self
        ? '<span class="own-likes" role="img"></span>'
        : `<button type="button" class="ui-btn--secondary" data-like="${id}"></button>`
      if (!self) cell.querySelector('button')!.onclick = () => like(id)
    }
    const badge = cell.firstElementChild as HTMLElement
    const lit = self ? likes > 0 : liked
    if (badge.dataset.lit !== String(lit)) {
      badge.dataset.lit = String(lit)
      badge.innerHTML = thumbs[+lit] + `<b data-likes="${id}"></b>`
    }
    const count = badge.querySelector('b')!
    if (count.textContent !== String(likes)) count.textContent = String(likes)
    const name = cell.parentElement!.querySelector('bdi')!.textContent
    const action = self
      ? t('收到的讚', 'Likes received', '收到的赞')
      : liked ? t('已讚', 'Liked', '已赞') : t('按讚', 'Like', '点赞')
    badge.title = `${action} · ${name} · ${likes}`
    badge.setAttribute('aria-label', badge.title)
    if (badge instanceof HTMLButtonElement) {
      badge.disabled = liked || pending.has(id)
      badge.setAttribute('aria-pressed', String(liked))
      badge.setAttribute('aria-busy', String(pending.has(id)))
    }
  }

  function paintFriend(cell: HTMLElement, id: number) {
    const handle = friendName(id)
    let friend = cell.querySelector<HTMLButtonElement>('[data-friend-seat]')
    if (!handle) {
      friend?.remove()
      return
    }
    if (!friend) {
      friend = root.ownerDocument.createElement('button')
      friend.type = 'button'
      friend.className = 'ui-btn--secondary'
      friend.dataset.friendSeat = String(id)
      friend.setAttribute('aria-live', 'polite')
      friend.onclick = () => void request(id)
      cell.append(friend)
    }
    const state = sending === id ? 'sending' : relation(handle)
    const done = state === 'friends' || state === 'requested'
    if (done && failure?.action === 'friend' && failure.id === id) failure = undefined
    friend.disabled = sending !== undefined || done
    const [icon, label] = friendLabels[state]
    const text = tr(language(), label)
    if (friend.dataset.friendState !== state) {
      friend.dataset.friendState = state
      friend.innerHTML = icon + text
    }
    const action = state === 'incoming' ? t('接受好友申請', 'Accept friend request', '接受好友申请') : text
    friend.title = `${action} · ${handle}`
    friend.setAttribute('aria-label', friend.title)
  }

  // Update controls in place. Neither a presence poll nor a like should
  // rebuild the table under a pointer or interrupt a native scroll.
  function refresh() {
    const board = root.querySelector('.board')
    if (!board || disposed) return
    for (const cell of board.querySelectorAll<HTMLElement>('[data-result-seat]')) {
      const seat = player(Number(cell.dataset.resultSeat))
      if (!seat) {
        if (cell.firstChild) cell.replaceChildren()
        continue
      }
      paintLikes(cell, seat)
      paintFriend(cell, seat.id)
    }
    const warning = root.querySelector<HTMLElement>('[data-social-error]')!
    const code = failure && (failure.action === 'like' || friendName(failure.id)) && failure.error
    const error = code === 'unavailable'
      ? t('傳送失敗，請重試', 'Couldn’t send. Try again.', '发送失败，请重试')
      : code ? tr(language(), messages[code]) : ''
    warning.hidden = !error
    if (warning.textContent !== error) warning.textContent = error
  }

  const stopLikes = honors.subscribe(refresh)
  const stopSocial = owner ? social.subscribe(refresh) : undefined
  const stopAccount = owner ? account.subscribe(refresh) : undefined
  if (honors.players.some(({ id }) => friendName(id))) void social.refresh()
  return {
    refresh,
    isHuman: (id: number) => !!player(id),
    dispose() {
      disposed = true
      stopLikes()
      stopSocial?.()
      stopAccount?.()
      for (const timer of pending.values()) window.clearTimeout(timer)
    },
  }
}
