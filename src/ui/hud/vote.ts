import type { Bridge } from '../../bridge.ts'
import { tx } from '../../i18n.ts'
import { icon } from '../icons.ts'
import { label } from './markup.ts'
import './vote.css'

/** One ballot follows the player into Pause, where the normal menu cursor
 * can reach both choices without taking any buttons away from combat. */
export class VotePill {
  private pill = document.createElement('div')
  private yes: HTMLButtonElement
  private no: HTMLButtonElement
  private timer: HTMLElement
  private pips: HTMLElement
  private until = 0
  private submitted?: boolean
  private tally = ''

  constructor(
    private root: HTMLElement,
    private b: Bridge,
  ) {
    const l = b.lang
    const title = tx(l, '投降？', 'Surrender?')
    const choice = (key: string, action: string, name: string, glyph: string) =>
      `<button type="button" data-vote="${action}" aria-label="${name}" aria-keyshortcuts="${key}" title="${name} (${key})">
        ${icon(glyph, 22)}<kbd aria-hidden="true">${key}</kbd></button>`
    const el = this.pill
    el.hidden = true
    el.dataset.votePill = ''
    el.setAttribute('role', 'group')
    el.setAttribute('aria-label', title)
    el.innerHTML = `
      <strong>${title}</strong><time role="timer"></time>
      <span role="img"></span>
      ${choice('Y', 'yes', tx(l, '同意投降', 'Vote yes'), 'check')}
      ${choice('N', 'no', tx(l, '拒絕投降', 'Vote no', '拒绝投降'), 'close')}`
    this.timer = el.querySelector('time')!
    this.pips = el.querySelector('span')!
    this.yes = el.querySelector('[data-vote=yes]')!
    this.no = el.querySelector('[data-vote=no]')!
    this.yes.onclick = () => this.cast(true)
    this.no.onclick = () => this.cast(false)
    if (b.teamPlay) {
      root.insertBefore(el, root.querySelector('.mh-shade'))
      window.addEventListener('keydown', this.key)
    }
  }

  private key = (e: KeyboardEvent) => {
    if (
      this.pill.hidden ||
      this.yes.disabled ||
      (e.code !== 'KeyY' && e.code !== 'KeyN') ||
      e.repeat ||
      e.defaultPrevented ||
      e.isComposing ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      this.b.blocked() ||
      (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))
    )
      return
    e.preventDefault()
    this.cast(e.code === 'KeyY')
  }

  private cast(yes: boolean) {
    const play = this.b.teamPlay
    const vote = play?.vote
    const menu = this.pill.closest<HTMLDialogElement>('dialog.preferences[open]')
    if (
      this.pill.hidden ||
      this.submitted !== undefined ||
      !play ||
      !vote ||
      vote.mine !== undefined ||
      this.until !== vote.until ||
      play.now >= vote.until ||
      this.b.reconnecting ||
      this.b.frame().winner !== null ||
      (this.b.blocked() && !menu)
    )
      return
    // Lock immediately, even when another snapshot precedes our acknowledgement.
    this.submitted = yes
    this.yes.disabled = this.no.disabled = true
    play.surrender(yes)
    menu?.close()
  }

  private hide() {
    const el = this.pill
    if (el.hidden) return
    el.hidden = true
    // Release the settings tree if the vote ended while it was open.
    if (el.parentElement !== this.root) this.root.insertBefore(el, this.root.querySelector('.mh-shade'))
  }

  update() {
    const play = this.b.teamPlay
    const vote = play?.vote
    const el = this.pill
    if (!play || !vote || play.now >= vote.until || this.b.frame().winner !== null) return this.hide()
    if (this.until !== vote.until) {
      this.until = vote.until
      this.submitted = undefined
    }
    // A native modal makes the field inert. Dock the same controls in its
    // footer so a vote arriving while Settings is open is still actionable.
    const dock = this.b.blocked() ? document.querySelector('.preferences[open] .pref-surrender') : this.root
    if (!dock) return this.hide()
    if (el.parentElement !== dock) dock.insertBefore(el, dock.querySelector('.mh-shade'))
    if (el.hidden) el.hidden = false
    const seconds = Math.ceil(vote.until - play.now)
    label(this.timer, seconds + tx(this.b.lang, '秒', 's'))
    const mine = vote.mine ?? this.submitted
    const disabled = mine !== undefined || !!this.b.reconnecting
    if (this.yes.disabled !== disabled) this.yes.disabled = this.no.disabled = disabled
    const { yes, no, total } = vote
    const tally = `${yes}/${no}/${total}/${mine}`
    if (this.tally === tally) return
    this.tally = tally
    this.yes.setAttribute('aria-pressed', String(mine === true))
    this.no.setAttribute('aria-pressed', String(mine === false))
    this.pips.setAttribute(
      'aria-label',
      tx(
        this.b.lang,
        `${yes} 票同意，${no} 票拒絕，共 ${total} 票`,
        `${yes} yes, ${no} no, ${total} total`,
        `${yes} 票同意，${no} 票拒绝，共 ${total} 票`,
      ),
    )
    this.pips.innerHTML = Array.from({ length: total }, (_, i) =>
      i < yes ? '<i data-yes></i>' : i < yes + no ? '<i data-no></i>' : '<i></i>',
    ).join('')
  }

  dispose() {
    window.removeEventListener('keydown', this.key)
    this.pill.remove()
  }
}
