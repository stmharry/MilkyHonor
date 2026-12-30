import { tr, tx } from '../../i18n.ts'
import type { Member, Room } from '../../net/api.ts'
import type { Lang } from '../../sim/types.ts'
import { promptBox } from '../dialog.ts'
import { icon } from '../icons.ts'
import { words } from './words.ts'

export function waitingForReady(room: Room, member: Member) {
  return !room.queue && room.phase === 'lobby' && !room.draft && member.key !== room.host &&
    member.connected && !member.pending && !member.ready
}

const marks = {
  shuffle: 'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-3.5m4-5C16 7 17 6 19 6h2m-3-3 3 3-3 3',
  nudge: 'M5 11a7 7 0 0 1 14 0v3l2 3H3l2-3Zm5 9q2 3 4 0M2 8q.5-3 3-5m14 0q2.5 2 3 5',
}

export function hostTool(lang: Lang, action: keyof typeof marks, run: () => void) {
  const shuffle = action === 'shuffle'
  const label = shuffle ? tx(lang, '隨機分隊', 'Shuffle', '随机分队') : tx(lang, '提醒準備', 'Remind', '提醒准备')
  const hint = shuffle
    ? tx(lang, '隨機分隊並取消所有人的準備', 'Shuffle teams and reset readiness', '随机分队并取消所有人的准备')
    : tx(lang, '提醒尚未準備的玩家', 'Remind players to ready up', '提醒尚未准备的玩家')
  const tool = document.createElement('button')
  tool.type = 'button'
  tool.className = 'ml-btn ml-host-tool ui-btn--secondary'
  tool.dataset.hostAction = action
  tool.title = hint
  tool.setAttribute('aria-label', hint)
  tool.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${marks[action]}"/></svg>
    <span>${label}</span>`
  tool.onkeydown = (event) => {
    if (event.repeat && event.key === 'Enter') event.preventDefault()
  }
  tool.onclick = run
  return tool
}

type SeatAction = 'kick' | 'transfer'

/** Keep the confirmation bound to the player, even when a new packet rebuilds the table. */
export function manageSeat(lang: Lang, member: Member, position: string, send: (action: SeatAction) => void) {
  const kick = tx(lang, '移出房間', 'Remove player', '移出房间')
  const transfer = tx(lang, '移交房主', 'Make host', '移交房主')
  const dialog = promptBox(tx(lang, '管理玩家', 'Manage player'),
    `<div class="ml-host-member">${icon('account', 34)}<div><bdi></bdi><p></p></div></div>
     <p role="status"></p>`, 'ml-host-dialog')
  dialog.onkeydown = (event) => {
    if (event.repeat && event.key === 'Enter') event.preventDefault()
  }
  const name = dialog.querySelector('bdi')!
  name.textContent = member.name
  const status = dialog.querySelector('p')!
  const message = dialog.querySelector('[role="status"]')!
  const footer = document.createElement('footer')
  dialog.append(footer)
  const choice = (action: SeatAction, label: string, glyph: string) => {
    const b = document.createElement('button')
    b.className = action === 'kick' ? 'ui-btn--danger' : 'ui-btn--secondary'
    b.dataset.hostAction = action
    b.innerHTML = icon(glyph, 20)
    b.append(label)
    b.onclick = () => {
      message.textContent = action === 'kick'
        ? tx(lang, '確定要將這位玩家移出房間嗎？', 'Remove this player from the room?', '确定要将这位玩家移出房间吗？')
        : tx(lang, '移交後，你將不再是房主。', 'You’ll give this player control of the room.', '移交后，你将不再是房主。')
      const cancel = document.createElement('button')
      cancel.className = 'ui-btn--secondary'
      cancel.textContent = tr(lang, words.cancel)
      cancel.onclick = () => {
        message.textContent = ''
        footer.replaceChildren(remove, handoff)
        b.focus()
      }
      const confirm = document.createElement('button')
      confirm.dataset.hostConfirm = action
      confirm.className = action === 'kick' ? 'ui-btn--danger' : 'ui-btn--primary'
      confirm.textContent = label
      confirm.onclick = () => {
        if (!dialog.open || b.disabled) return
        dialog.close()
        send(action)
      }
      footer.replaceChildren(cancel, confirm)
      cancel.focus()
    }
    return b
  }
  const remove = choice('kick', kick, 'exit')
  const handoff = choice('transfer', transfer, 'ranked')
  footer.append(remove, handoff)
  const update = (current?: Member) => {
    if (!current || current.name !== member.name || current.team !== member.team || current.lane !== member.lane)
      return dialog.close()
    status.textContent = position + ' · ' + tr(lang, words[current.pending ? 'pending' : current.connected ? 'open' : 'closed'])
    handoff.disabled = !current.connected || !!current.pending
    const confirm = dialog.querySelector<HTMLButtonElement>('[data-host-confirm="transfer"]')
    if (confirm) confirm.disabled = handoff.disabled
  }
  update(member)
  return { dialog, key: member.key, update }
}
