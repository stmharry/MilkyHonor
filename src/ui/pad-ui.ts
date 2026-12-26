import { tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { gamepads, PadReader, rumble, type PadFrame } from './control/pad-driver.ts'
import { menuKeys, type PadLayout } from './control/pad.ts'
import { PadCheck } from './pad-check.ts'
import { padName } from './pad-guide.ts'
import './pad.css'

const icon =
  '<svg viewBox="0 0 32 24" width="26" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 4h16q4 0 5 7l1 7c0 4-4 4-7 0l-2-2H11l-2 2c-3 4-7 4-7 0l1-7q1-7 5-7Z"/><path d="M7 10h6m-3-3v6"/><circle cx="21" cy="11" r="1" fill="currentColor"/><circle cx="25" cy="8" r="1" fill="currentColor"/></svg>'
const button = (selector: string, root: ParentNode = document) =>
  root.querySelector<HTMLButtonElement>(selector)
const press = (selector: string, root?: ParentNode) => button(selector, root)?.click()
function cycle(selector: string, step: number, click = true, root: ParentNode = document) {
  const options = [...root.querySelectorAll<HTMLButtonElement>(selector)].filter(
    (b) => !b.disabled && !b.hidden,
  )
  if (!options.length) return
  let i = options.findIndex((b) => b.matches('[aria-pressed="true"]'))
  if (!click || i < 0) i = options.indexOf(document.activeElement as HTMLButtonElement)
  const next =
    options[i < 0 ? (step > 0 ? 0 : options.length - 1) : (i + step + options.length) % options.length]
  if (click) next.click()
  else next.focus({ preventScroll: true })
  if (next.isConnected) next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function navigate(page: string, pad: PadFrame, dialog: HTMLDialogElement | null) {
  const key = menuKeys(pad.layout),
    taps = pad.pressed
  const confirm = taps.has(key.ok) || taps.has(key.shop)
  const back = taps.has(key.back)
  const d = pad.direction
  const delta = d === 'right' || d === 'down' ? 1 : -1
  const horizontal = d === 'left' || d === 'right'
  if (dialog) {
    if (back) {
      const close = button('[data-dismiss],button.close,.ml-back', dialog)
      if (close) close.click()
      else dialog.close()
    } else if (dialog.classList.contains('mh-result')) {
      if (confirm) press('[data-rematch]', dialog)
      else if (d) cycle('header nav button', delta, true, dialog)
    } else if (dialog.classList.contains('pad-guide')) {
      if (confirm) dialog.close()
      else if (d) dialog.querySelector('section')?.scrollBy(0, delta * 84)
    } else if (d) {
      const list = 'button:not([data-dismiss],.close,:disabled)'
      if (button(list, dialog)) cycle(list, delta, false, dialog)
      else dialog.querySelector('section')?.scrollBy(0, delta * 90)
    } else if (confirm) {
      const active = document.activeElement
      if (active instanceof HTMLButtonElement && dialog.contains(active)) active.click()
      else if (!button('button:not([data-dismiss],.close)', dialog)) dialog.close()
    }
    return
  }
  if (document.activeElement?.matches('input,select,textarea,[contenteditable]')) {
    if (back) (document.activeElement as HTMLElement).blur()
    return
  }
  if (page === 'home') {
    if (confirm) press('#menu .launch')
    else if (d) cycle(horizontal ? '#menu [data-pick]' : '#menu [data-mode]', delta)
    else if (taps.has(4)) press('#menu [data-act="draft"]')
    else if (taps.has(5)) press('#menu [data-act="rooms"]')
    else if (taps.has(key.order)) press('#menu [data-act="skills"]')
  } else if (page === 'lobby') {
    if (back) press('.ml-head .ml-back')
    else if (confirm) press('.ml-foot .ml-gold,.ml-actions .ml-gold')
    else if (d) {
      if (button('.ml-hero')) cycle(horizontal ? '.ml-hero' : '[data-tier]', delta)
      else cycle(horizontal ? '.ml-lobby [data-mode]' : '.ml-lobby [data-tier]', delta)
    }
  } else if (page === 'draft') {
    if (back) press('[data-exit]')
    else if (confirm) press('[data-confirm]')
    else if (d) cycle(horizontal ? '[data-card]' : '[data-filter]', delta)
  } else if (page === 'aram-draft') {
    if (back) press('[data-aram-back]')
    else if (confirm) press('[data-aram-start]')
    else if (taps.has(key.order)) press('[data-aram-reroll]')
    else if (d) cycle('[data-aram-bench]', delta)
  }
}

export class PadUI {
  private reader = new PadReader()
  private check?: PadCheck
  private connected?: PadFrame
  private badge = document.createElement('button')
  private page = ''
  private lang = ''
  private next = 0
  game: PadFrame | null = null
  constructor(private notice: (text: string) => void) {
    this.badge.type = 'button'
    this.badge.className = 'pad-badge'
    this.badge.addEventListener('click', (e) => {
      e.stopPropagation()
      if (!this.connected || this.check?.panel.open) return
      const check = (this.check = new PadCheck(this.connected))
      check.panel.addEventListener(
        'close',
        () => {
          if (this.check === check) this.check = undefined
          this.reader.reset()
        },
        { once: true },
      )
    })
  }
  get motor() {
    try {
      return !!this.connected?.devices.some((p) => typeof p.vibrationActuator?.playEffect === 'function')
    } catch {
      return false
    }
  }
  pulse(strength: number, duration: number) {
    if (this.game) rumble(this.game.devices, strength, duration)
  }
  reset() {
    this.game = null
    this.reader.reset()
    this.next = 0
  }
  private label(layout: PadLayout) {
    const l = (this.lang = prefs.lang)
    const name = padName(layout, this.connected?.devices[0].id)
    this.badge.dataset.layout = layout
    this.badge.title = name + ' · ' + tx(l, '手把指南', 'Button guide', '手柄指南')
    this.badge.setAttribute('aria-label', this.badge.title)
    const caption = name.startsWith('Joy-Con') && !['left', 'right'].includes(layout) ? 'Joy-Con' : name
    this.badge.innerHTML = icon + '<span>' + caption + '</span>'
  }
  private attach(page: string) {
    this.badge.remove()
    this.page = page
    if (page === 'home') document.querySelector('#menu .utility')?.prepend(this.badge)
    else if (page === 'lobby') document.querySelector('.ml-head .ml-back')?.after(this.badge)
    else if (page === 'battle') document.querySelector('.mh-root .mh-left')?.append(this.badge)
  }
  tick(time: number, reconnect: boolean) {
    if (!reconnect && time < this.next) return
    const pad = this.reader.read(gamepads(), time),
      old = this.connected
    this.connected = pad ?? undefined
    this.game = null
    if (!pad) {
      this.next = time + 500
      if (old) {
        this.badge.remove()
        this.check?.panel.close()
        this.notice('🎮 ' + tx(prefs.lang, '手把已中斷連線', 'Controller disconnected', '手柄已断开连接'))
      }
      return
    }
    this.next = 0
    const page = document.body.dataset.page || ''
    if (old?.identity !== pad.identity) {
      this.notice(
        '🎮 ' +
          padName(pad.layout, pad.devices[0].id) +
          ' ' +
          tx(prefs.lang, '已連線', 'connected', '已连接'),
      )
    }
    if (old?.layout !== pad.layout || prefs.lang !== this.lang) this.label(pad.layout)
    if (
      page !== this.page ||
      (!this.badge.isConnected && (page === 'home' || page === 'battle' || page === 'lobby'))
    )
      this.attach(page)
    // A confirmation may be stacked over another modal.
    const first = document.querySelector<HTMLDialogElement>('dialog[open]')
    const dialog = first ? [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)! : null
    if (this.check && this.check.panel === dialog && this.check.paint(pad)) return
    if (page === 'battle' && !dialog) this.game = pad
    else if (pad.pressed.size || pad.direction) navigate(page, pad, dialog)
  }
}
