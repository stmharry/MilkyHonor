import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { emoteIds, isCooldownSignal, quickIds, signalColor, signalFits, signalWords } from '../../sim/signals.ts'
import type { Frame, Signal, SignalId } from '../../sim/types.ts'
import { escapeText } from './markup.ts'
import './signals.css'

const paths = {
  signals: 'M5 17a9 8 0 1 1 5 2l-6 3z M8 11h.1m3.9 0h.1m3.9 0h.1',
  close: 'M6 6l12 12M6 18 18 6',
  back: 'M11 5 4 12l7 7M5 12h15',
  emotes: 'M21 12a9 9 0 1 1-9-9M8 14q4 6 8 0M8.5 10h.1 M16 2v6m-3-3h6',
  gather: 'M4 4l5 5M4 9h5V4m11 0-5 5m5 0h-5V4M4 20l5-5m-5 0h5v5m11 0-5-5m5 0h-5v5',
  retreat: 'M12 5l-8 7 8 7m8-14-8 7 8 7',
  tyrant: 'M3 3l5 5 4-3 4 3 5-5-2 10-7 8-7-8z M7 12l2 1m8-1-2 1m-3 4v3',
  overlord: 'M3 6l5 5 4-8 4 8 5-5-3 11H6zM7 21h10M12 12v1',
  missing: 'M4 8a9 9 0 1 0 4-4M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.1',
  shoes: 'M5 4h8v6l3 4 4 1q2 0 1 5H3l2-9z M4 17h16M10 8h3m-3 3h3',
  red: 'M13 2C14 9 4 8 5 15a7 7 0 0 0 14-1l-2-6-2 3q1-5-2-9zM12 14l-2 4 2 3 2-3z',
  treat: 'M12 21 4 13C-2 7 6 0 12 6 18 0 26 7 20 13ZM6 9q0-2 2-2',
  wait: 'M8 11V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-12 5l-5-6q-1-3 2-2l3 3z',
  nice: 'M3 10h4v10H3z M7 11q5-4 5-9 4 0 2 7h5q3 0 1 5l-2 6H7',
  ult: 'M14 2 4 14h7l-1 8 10-13h-7z',
}

function glyph(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
    stroke-linejoin="round" stroke-linecap="round"><path fill="none" d="${paths[name]}"/></svg>`
}

type Page = 'closed' | 'quick' | 'wheel'
type Press = { id: number; x: number; y: number; opened: boolean }

export class Signals {
  private shell = document.createElement('div')
  private events = new AbortController()
  private toggle: HTMLButtonElement
  private emotes: HTMLButtonElement
  private quick: HTMLElement
  private wheel: HTMLElement
  private page: Page = 'closed'
  private press?: Press
  private lit?: HTMLButtonElement

  constructor(
    root: HTMLElement,
    private b: Bridge,
    private send: (s: Signal) => void,
    private beforeOpen?: () => void,
  ) {
    const l = b.lang
    const title = tx(l, '隊伍訊號', 'Team signals', '队伍信号')
    const phrases = tx(l, '快訊', 'Chat', '快讯')
    const back = tx(l, '返回訊號', 'Back to signals', '返回信号')
    const choice = (id: SignalId) => {
      if (id === 'beacon' || isCooldownSignal(id) || !signalFits({ id }, b.mode)) return ''
      const text = escapeText(tr(l, signalWords[id]))
      return `<button data-signal="${id}" style="--accent:${signalColor[id]}">${glyph(id)}<span>${text}</span></button>`
    }
    const el = this.shell
    el.className = 'mh-signals'
    el.lang = l === 'en' ? 'en' : l === 'tw' ? 'zh-Hant' : 'zh-Hans'
    el.innerHTML = `
      <button data-signals-toggle aria-expanded="false" aria-keyshortcuts="P" aria-label="${title}" title="${title} (P)">
        ${glyph('signals')}${glyph('close')}<kbd aria-hidden="true">P</kbd>
      </button>
      <div class="mh-pings" role="group" aria-label="${title}" hidden>
        ${quickIds.map(choice).join('')}
        <button data-emotes>${glyph('emotes')}<span>${phrases}</span></button>
      </div>
      <div class="mh-emote-wheel" role="group" aria-label="${phrases}" hidden>
        ${emoteIds.map(choice).join('')}
        <button data-signals-back aria-label="${back}" title="${back}">${glyph('back')}</button>
      </div>`
    this.toggle = el.querySelector<HTMLButtonElement>('[data-signals-toggle]')!
    this.emotes = el.querySelector<HTMLButtonElement>('[data-emotes]')!
    this.quick = el.querySelector<HTMLElement>('.mh-pings')!
    this.wheel = el.querySelector<HTMLElement>('.mh-emote-wheel')!
    root.insertBefore(el, root.querySelector('.mh-shade'))

    const { signal } = this.events
    const reset = () => this.release()
    window.addEventListener('keydown', this.key, { signal, capture: true })
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.press && this.page !== 'closed' && !el.contains(e.target as Node)) reset()
      },
      { signal, capture: true },
    )
    window.addEventListener('blur', reset, { signal })
    window.addEventListener('resize', reset, { signal })
    el.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
    el.addEventListener('pointerdown', this.down, { signal })
    el.addEventListener('pointermove', this.move, { signal })
    el.addEventListener('pointerup', this.up, { signal })
    el.addEventListener(
      'pointercancel',
      (e) => {
        if (e.pointerId === this.press?.id) reset()
      },
      { signal },
    )
    el.addEventListener(
      'lostpointercapture',
      (e) => {
        if (e.pointerId === this.press?.id && e.target === el) reset()
      },
      { signal },
    )
    el.addEventListener(
      'click',
      (e) => {
        // Pointerup owns physical presses, including secondary touches with no click.
        e.stopPropagation()
        e.preventDefault()
        if (e.detail === 0 && !this.press && e.target !== el) this.activate(this.button(e.target), true)
      },
      { signal },
    )
  }

  get expanded() {
    return this.page !== 'closed'
  }

  private show(page: Page, keyboard = false) {
    if (page !== 'closed' && this.page === 'closed') this.beforeOpen?.()
    this.page = page
    this.quick.hidden = page !== 'quick'
    this.wheel.hidden = page !== 'wheel'
    this.toggle.setAttribute('aria-expanded', String(page !== 'closed'))
    if (page === 'closed') {
      // Return Space to the attack control after keyboard selection.
      this.toggle.blur()
    } else if (keyboard) {
      const panel = page === 'wheel' ? this.wheel : this.quick
      panel.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
    }
  }

  private button(target: EventTarget | null) {
    const button = target instanceof Element ? target.closest('button') : null
    return button && this.shell.contains(button) && !button.disabled && !button.closest('[hidden]')
      ? button
      : undefined
  }

  private activate(button?: HTMLButtonElement, keyboard = false) {
    if (!button || this.b.blocked() || this.b.frame().winner !== null) return this.release()
    if (button === this.toggle) return this.show(this.page === 'closed' ? 'quick' : 'closed', keyboard)
    if (button === this.emotes) return this.show('wheel', keyboard)
    if (!button.dataset.signal) return this.show('quick', keyboard)
    this.show('closed', keyboard)
    this.send({ id: button.dataset.signal as SignalId })
  }

  private down = (e: PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (e.button !== 0 || this.press || this.b.blocked()) return
    const button = this.button(e.target)
    if (!button) return this.release()
    // Capture on the permanent shell. Opening the wheel hides its launcher.
    this.shell.setPointerCapture(e.pointerId)
    const opened = (button === this.toggle && this.page === 'closed') || button === this.emotes
    this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, opened }
    if (opened) this.activate(button)
    else this.highlight(button)
  }

  private hit(e: PointerEvent, press: Press) {
    // A tap on the launcher must never choose a newly revealed phrase underneath.
    if (press.opened && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 10) return null
    return this.button(document.elementFromPoint(e.clientX, e.clientY))
  }

  private highlight(button?: HTMLButtonElement) {
    if (button === this.lit) return
    this.lit?.removeAttribute('data-lit')
    this.lit = button
    button?.setAttribute('data-lit', '')
  }

  private move = (e: PointerEvent) => {
    const press = this.press
    if (press?.id === e.pointerId) this.highlight(this.hit(e, press) ?? undefined)
  }

  private up = (e: PointerEvent) => {
    const press = this.press
    if (press?.id !== e.pointerId) return
    const button = this.hit(e, press)
    this.endPress()
    if (button !== null) this.activate(button)
  }

  private endPress() {
    const id = this.press?.id
    this.press = undefined
    this.highlight()
    if (id !== undefined && this.shell.hasPointerCapture(id)) this.shell.releasePointerCapture(id)
  }

  private key = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || this.b.blocked()) return
    if (e.target instanceof Element && e.target.closest('input,textarea,[role=combobox],[role=slider],[role=switch],[contenteditable]')) return
    if (e.code === 'KeyP' || (this.page !== 'closed' && e.key === 'Escape')) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) {
        this.endPress()
        this.activate(this.toggle, true)
      }
      return
    }
    if (this.page === 'closed' || !['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key))
      return
    // Handle Tab before the scoreboard shortcut while the palette is open.
    e.preventDefault()
    e.stopImmediatePropagation()
    const panel = this.page === 'wheel' ? this.wheel : this.quick
    const buttons = [...panel.querySelectorAll<HTMLButtonElement>('button:enabled'), this.toggle]
    const step =
      e.key === 'ArrowUp' ? -2 : e.key === 'ArrowDown' ? 2 : e.shiftKey || e.key === 'ArrowLeft' ? -1 : 1
    const index = buttons.findIndex((button) => button === document.activeElement)
    const next = index < 0 ? 0 : (index + buttons.length + step) % buttons.length
    buttons[next].focus({ preventScroll: true })
  }

  update(f: Frame) {
    const dead = this.b.me().hp <= 0
    if (this.emotes.disabled !== dead) this.emotes.disabled = dead
    if (this.page !== 'closed' && (this.b.blocked() || f.winner !== null || (dead && this.page === 'wheel')))
      this.release()
  }

  release() {
    this.endPress()
    if (this.page !== 'closed') this.show('closed')
  }

  dispose() {
    this.release()
    this.events.abort()
    this.shell.remove()
  }
}
