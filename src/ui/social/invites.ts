import { tr, tx } from '../../i18n.ts'
import { social } from '../../meta/social.ts'
import { prefs } from '../../prefs.ts'
import { INVITE_MS, type Destination, type RoomInvite, type SocialState } from '../../social.ts'
import { icon } from '../icons.ts'
import { socialIcon } from '../social-art.ts'
import type { SocialPane } from '../social-core.ts'
import { modes } from '../words.ts'
import { messages } from './messages.ts'

let launch: (invite: RoomInvite) => void
let notice: (text: string) => void
export function bindInvitations(join: typeof launch, toast: typeof notice) {
  launch = join
  notice = toast
}

export async function acceptInvite(id: string, dialog?: HTMLDialogElement) {
  const { lang } = prefs
  const home = () => document.body.dataset.page === 'home' && !document.body.hasAttribute('data-queuing')
  if (!home()) return notice(tr(lang, messages.busy))
  const reply = await social.act({ kind: 'join', id })
  if (!reply.ok) {
    notice(tr(lang, messages[reply.error]))
    if (reply.error === 'expired') void social.refresh()
    return
  }
  if (!reply.invite || !home() || (dialog && !dialog.open)) return
  // Only the server's authenticated, freshly resolved destination can enter
  // this route. Share links continue to use the normal confirmation screen.
  for (const popup of document.querySelectorAll<HTMLDialogElement>('dialog.prompt[open]')) popup.close()
  launch(reply.invite)
}

export function showInvitation(host: HTMLElement, state?: SocialState) {
  const { lang } = prefs
  const current = host.querySelector<HTMLElement>('[data-invite-banner]')
  const offer = state?.invites.find((entry) => entry.expires > Date.now())
  if (!offer) return current?.remove()
  if (
    current?.dataset.inviteBanner === offer.id &&
    current.dataset.inviteGame === offer.mode &&
    current.querySelector('bdi')?.textContent === offer.name
  )
    return
  current?.remove()
  const banner = document.createElement('aside')
  banner.dataset.inviteBanner = offer.id
  banner.dataset.inviteGame = offer.mode
  banner.setAttribute('aria-live', 'polite')
  const mode = offer.mode === 'ranked' ? tx(lang, '排位賽', 'Ranked', '排位赛') : tr(lang, modes[offer.mode])
  const label = offer.kind === 'room' ? tx(lang, '房間', 'Room', '房间') : tx(lang, '組隊', 'Party', '组队')
  banner.innerHTML = `${socialIcon('invite', 26)}
    <div><bdi></bdi><small><span data-invite-mode>${mode} · </span><span data-invite-label>${label} </span>${offer.code}</small></div>
    <button data-invite-join class="ui-btn--primary">${tx(lang, '加入', 'Join')}</button>
    <button data-invite-dismiss class="ui-close" aria-label="${tx(lang, '忽略', 'Dismiss')}">${icon('close', 16)}</button>`
  banner.querySelector('bdi')!.textContent = offer.name
  const [join, dismiss] = banner.querySelectorAll('button')
  join.setAttribute('aria-label', `${join.textContent} · ${offer.name} · ${mode} · ${label} ${offer.code}`)
  join.onclick = () => void acceptInvite(offer.id)
  dismiss.onclick = async () => {
    const result = await social.act({ kind: 'dismiss', id: offer.id })
    if (!result.ok) notice(tr(lang, messages[result.error]))
  }
  host.querySelector('.home-head')?.append(banner)
}

export type InviteTarget = Pick<Destination, 'kind' | 'code'>

export function renderInvitations(
  host: HTMLElement,
  ui: SocialPane,
  target: InviteTarget,
  sent: Map<string, number>,
) {
  const { state, lang } = ui
  const ready = state.destination?.kind === target.kind && state.destination.code === target.code
  const list = document.createElement('div')
  list.className = 'soc-people'
  const label = target.kind === 'room' ? tx(lang, '房間', 'Room', '房间') : tx(lang, '組隊', 'Party', '组队')
  const title = document.createElement('h3')
  title.className = 'soc-request-heading'
  title.textContent = label + ' ' + target.code
  list.append(title)
  const available = state.friends.filter((friend) => friend.status === 'online')
  if (!ready || !available.length) {
    const none = document.createElement('p')
    none.textContent = !ready
      ? tr(lang, messages.no_room)
      : tx(
          lang,
          '目前沒有可邀請的線上好友',
          'No friends are available to join right now.',
          '目前没有可邀请的在线好友',
        )
    list.append(none)
  } else
    for (const { name } of available) {
      const row = document.createElement('article')
      row.className = 'soc-person soc-request'
      row.innerHTML = `<div class="soc-person-info">${socialIcon('friends', 24)}<bdi></bdi></div>`
      row.querySelector('bdi')!.textContent = name
      const send = document.createElement('button')
      send.className = 'ui-btn--secondary'
      send.dataset.inviteTo = name
      send.dataset.socialKey = 'invite-' + encodeURIComponent(name)
      send.disabled = ui.busy || sent.has(name)
      send.textContent = sent.has(name)
        ? tx(lang, '已邀請', 'Invited', '已邀请')
        : tx(lang, '邀請', 'Invite', '邀请')
      send.onclick = async () => {
        const reply = await ui.run({ kind: 'invite', name, target: target.kind, code: target.code })
        if (reply.ok || reply.error === 'already_sent') {
          sent.set(
            name,
            window.setTimeout(() => {
              sent.delete(name)
              ui.refresh()
            }, INVITE_MS),
          )
          ui.refresh()
        }
      }
      row.append(send)
      list.append(row)
    }
  host.replaceChildren(list)
}
