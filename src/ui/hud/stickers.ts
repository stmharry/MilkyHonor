import type { Bridge } from '../../bridge.ts'
import { tx } from '../../i18n.ts'
import { prefs } from '../../prefs.ts'
import { STICKER_COOLDOWN, type StickerId } from '../../sim/stickers.ts'
import type { Frame } from '../../sim/types.ts'
import { rotating } from '../orient.ts'
import { stickerArt } from '../sticker-art.ts'
import { stickerName } from '../sticker-words.ts'
import './stickers.css'

const face = `<svg viewBox="0 0 32 32" aria-hidden="true" stroke="currentColor"
  stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path fill="none" d="M27 19V10a6 6 0 0 0-6-6H10a6 6 0 0 0-6 6v11a6 6 0 0 0 6 6h9z M10 12h2m6 0h2m-9 5q4 5 8 0"/>
  <path d="M19 27v-4a4 4 0 0 1 4-4h4" fill="currentColor"/>
</svg>`

export class Stickers {
  readonly obstacles: { x: number; y: number; w: number; h: number }[] = []
  private shell = document.createElement('div')
  private events = new AbortController()
  private toggle: HTMLButtonElement
  private wheel: HTMLElement
  private slots: HTMLButtonElement[]
  private clock: HTMLElement
  private tenths = 0
  private press?: { id: number; opened: boolean; x: number; y: number }
  private lit?: HTMLButtonElement

  constructor(
    root: HTMLElement,
    private b: Bridge,
    private send: (id: StickerId) => boolean,
    private remaining: () => number,
    private beforeOpen: () => void,
  ) {
    const el = this.shell
    const title = tx(b.lang, '貼圖', 'Stickers', '贴纸')
    el.className = 'mh-stickers'
    el.lang = b.lang === 'tw' ? 'zh-Hant' : b.lang === 'cn' ? 'zh-Hans' : 'en'
    el.innerHTML = `
      <button type="button" data-sticker-toggle aria-label="${title}" title="${title} (T)"
        aria-expanded="false" aria-controls="mh-sticker-wheel" aria-keyshortcuts="T" aria-describedby="mh-sticker-time">
        ${face}<kbd aria-hidden="true">T</kbd><span id="mh-sticker-time" hidden></span>
      </button>
      <div class="mh-sticker-wheel" id="mh-sticker-wheel" role="group" aria-label="${title}" hidden></div>`
    this.toggle = el.querySelector('button')!
    this.clock = this.toggle.querySelector('span')!
    this.wheel = el.querySelector('.mh-sticker-wheel')!
    this.slots = prefs.stickerWheel.map((_, index) => {
      const slot = document.createElement('button')
      slot.type = 'button'
      slot.setAttribute('aria-keyshortcuts', String(index + 1))
      this.wheel.append(slot)
      return slot
    })
    this.refresh()
    root.insertBefore(el, root.querySelector('.mh-shade'))

    const { signal } = this.events
    // A first-blood banner can fill the space above a phone nameplate.
    // Measure HUD bounds on layout changes only, outside the battle draw.
    const blockers = root.querySelectorAll(
      '.mh-announcement,.mh-score,.mh-opening,.mh-map,.mh-supply,.mh-statuses,.mh-feed,.mh-locks,.mh-timers',
    )
    const bounds = new ResizeObserver(() => {
      this.obstacles.length = 0
      for (const node of blockers) {
        const { x, y, width, height } = node.getBoundingClientRect()
        if (width && height) this.obstacles.push({ x, y, w: width, h: height })
      }
    })
    bounds.observe(root)
    for (const node of blockers) bounds.observe(node)
    signal.addEventListener('abort', () => bounds.disconnect(), { once: true })

    const reset = () => this.release()
    window.addEventListener('blur', reset, { signal })
    window.addEventListener('resize', reset, { signal })
    window.addEventListener('keydown', this.key, { capture: true, signal })
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (this.expanded && !this.press && !el.contains(e.target as Node)) reset()
      },
      { capture: true, signal },
    )
    el.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
    el.addEventListener('pointerdown', this.down, { signal })
    el.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== this.press?.id) return
        const slot = this.hit(e)
        if (slot === this.lit) return
        this.lit?.removeAttribute('data-lit')
        this.lit = slot
        slot?.setAttribute('data-lit', '')
      },
      { signal },
    )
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
        if (e.target === el && e.pointerId === this.press?.id) reset()
      },
      { signal },
    )
    el.addEventListener(
      'click',
      (e) => {
        // Physical contacts commit on pointerup, including a second thumb with no click.
        e.stopPropagation()
        if (e.detail || this.press) return
        const button = this.button(e.target)
        if (button === this.toggle && !this.expanded) this.open()
        else if (button) this.choose(button)
      },
      { signal },
    )
  }

  get expanded(): boolean {
    return !this.wheel.hidden
  }

  private refresh() {
    this.slots.forEach((slot, i) => {
      const id = prefs.stickerWheel[i]
      if (slot.dataset.sticker === id) return
      slot.dataset.sticker = id
      const name = stickerName(this.b.lang, id)
      slot.setAttribute('aria-label', name)
      slot.title = `${name} (${i + 1})`
      slot.innerHTML = `${stickerArt(id)}<kbd aria-hidden="true">${i + 1}</kbd>`
    })
  }

  private blocked(f: Frame) {
    const me = this.b.me()
    return (
      f.winner !== null ||
      me.bot ||
      me.hp <= 0 ||
      this.b.reconnecting ||
      this.b.blocked() ||
      rotating() ||
      document.hidden
    )
  }

  private open() {
    if (this.blocked(this.b.frame()) || this.remaining() > 0) return
    this.beforeOpen()
    this.refresh()
    this.wheel.hidden = false
    this.toggle.setAttribute('aria-expanded', 'true')
  }

  private choose(slot?: HTMLButtonElement) {
    const id = slot?.dataset.sticker as StickerId | undefined
    this.release()
    if (id && !this.blocked(this.b.frame()) && this.remaining() <= 0 && this.send(id))
      this.update(this.b.frame())
  }

  private button(target: EventTarget | null) {
    const button = target instanceof Element ? target.closest('button') : null
    if (
      button &&
      !button.disabled &&
      (button === this.toggle || (this.expanded && this.wheel.contains(button)))
    )
      return button
  }

  private hit(e: PointerEvent) {
    const button = this.button(document.elementFromPoint(e.clientX, e.clientY))
    if (button !== this.toggle) return button
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 || this.press) return
    const button = this.button(e.target)
    if (!button) return
    e.preventDefault()
    e.stopPropagation()
    const opened = button === this.toggle && !this.expanded
    if (opened) this.open()
    if (!this.expanded) return
    this.press = { id: e.pointerId, opened, x: e.clientX, y: e.clientY }
    this.shell.setPointerCapture(e.pointerId)
  }

  private up = (e: PointerEvent) => {
    const press = this.press
    if (e.pointerId !== press?.id) return
    // A tap only opens the tray, even if the ARAM hand folded beneath it.
    if (press.opened && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 10) return this.endPress()
    this.choose(this.hit(e))
  }

  private endPress() {
    const id = this.press?.id
    this.press = undefined
    this.lit?.removeAttribute('data-lit')
    this.lit = undefined
    if (id !== undefined && this.shell.hasPointerCapture(id)) this.shell.releasePointerCapture(id)
  }

  private key = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    const toggle = e.code === 'KeyT'
    const slot = this.expanded && /^[1-4]$/.test(e.key) ? this.slots[Number(e.key) - 1] : undefined
    if (!toggle && !slot && !(this.expanded && e.key === 'Escape')) return
    if (
      e.target instanceof Element &&
      e.target.closest('input,select,textarea,[role=combobox],[role=slider],[role=switch],[contenteditable]')
    )
      return
    if (this.blocked(this.b.frame())) return this.release()
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat) return
    // Leave focus on the field so Space and movement still reach combat.
    if (!this.expanded) this.open()
    else this.choose(slot)
  }

  update(f: Frame) {
    const tenths = Math.max(0, Math.ceil(this.remaining() * 10))
    const disabled = tenths > 0 || this.blocked(f)
    if (disabled && this.expanded) this.release()
    if (this.toggle.disabled !== disabled) {
      this.toggle.disabled = disabled
      for (const slot of this.slots) slot.disabled = disabled
      if (!disabled) this.refresh()
    }
    if (this.tenths === tenths) return
    this.tenths = tenths
    this.clock.hidden = !tenths
    this.clock.textContent = tenths ? (tenths / 10).toFixed(1) : ''
    this.clock.style.setProperty('--time', `${(tenths * 36) / STICKER_COOLDOWN}deg`)
  }

  release() {
    this.endPress()
    if (!this.expanded) return
    this.wheel.hidden = true
    this.toggle.setAttribute('aria-expanded', 'false')
    if (this.shell.contains(document.activeElement)) this.toggle.blur()
  }

  dispose() {
    this.events.abort()
    this.release()
    this.shell.remove()
  }
}
