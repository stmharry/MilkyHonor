import { showLegend } from './pad-legend.ts'
import { prefs } from '../prefs.ts'
import { menuKeys, type PadLayout } from './control/pad.ts'
import type { PadFrame } from './control/pad-driver.ts'
import {
  activate,
  adjust,
  adjustable,
  back,
  controls,
  entry,
  identity,
  initial,
  neighbour,
  primary,
  scrollMenu,
  tabs,
} from './control/pad-surface.ts'

type Anchor = { key: string; index: number }
const chosen = '[aria-pressed="true"],[aria-selected="true"],[aria-current="true"]'

/** Keep one cursor per surface, even when a modal covers another modal.
 * Layout is sampled on navigation or redraw, never on an idle frame. */
export class PadNavigation {
  private memory = new WeakMap<HTMLElement, Anchor>()
  private root?: HTMLElement
  private focus?: HTMLElement
  private enabled = false
  private label = document.createElement('div')
  private lastTime = 0
  private lastLayout?: PadLayout
  private lastLang = ''
  private dirty = false

  constructor() {
    this.label.className = 'pad-legend'
    this.label.setAttribute('aria-hidden', 'true')
    for (const event of ['pointerdown', 'touchstart', 'wheel'])
      window.addEventListener(event, () => this.reset(), { capture: true, passive: true })
    window.addEventListener(
      'keydown',
      (e) => {
        // The keyboard supplies characters during A-initiated text editing.
        // Keep the return path to the control that opened this dialog.
        if (e.key !== 'Tab' && this.focus === e.target && this.focus?.matches(entry)) return
        this.reset()
      },
      true,
    )
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.reset()
      },
      { passive: true },
    )
    window.addEventListener('resize', () => {
      this.dirty = true
    })
  }

  private clear() {
    this.focus?.removeAttribute('data-pad-focus')
    this.focus = undefined
    this.root = undefined
    this.label.remove()
    document.body.classList.remove('pad-nav')
  }

  reset() {
    if (!this.enabled) return
    this.enabled = false
    this.memory = new WeakMap()
    this.clear()
  }

  suspend(active: boolean) {
    // The combat HUD and its shop own their own cursor. Remember controller
    // activity so the next dialog (e.g. settlement) can appear focused.
    if (this.root) this.clear()
    if (active) this.enabled = true
  }

  private mark(
    root: HTMLElement,
    list: HTMLElement[],
    node: HTMLElement | undefined,
    layout: PadLayout,
  ) {
    this.focus?.removeAttribute('data-pad-focus')
    this.focus = node
    if (node) {
      this.memory.set(root, { key: identity(node), index: list.indexOf(node) })
      node.setAttribute('data-pad-focus', '')
      // Highlight a text box without bringing up its software keyboard.
      if (node.matches(entry)) {
        const active = document.activeElement
        if (active instanceof HTMLElement && active !== node && root.contains(active)) active.blur()
      } else node.focus({ preventScroll: true })
      node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    }
    showLegend(this.label, root, list, this.focus, layout)
  }

  private restore(root: HTMLElement, list: HTMLElement[], layout: PadLayout) {
    const saved = this.memory.get(root)
    let node = initial(list)
    if (saved) {
      const same = list.filter((el) => identity(el) === saved.key)
      node = same.includes(list[saved.index]) ? list[saved.index] : (same[0] ?? node)
    }
    this.mark(root, list, node, layout)
  }

  private tab(root: HTMLElement, list: HTMLElement[], layout: PadLayout, step: number) {
    const rail = tabs(list)
    if (rail.length) {
      const at = rail.findIndex((n) => n.matches(chosen))
      const next =
        rail[(at < 0 ? (step > 0 ? 0 : rail.length - 1) : at + step + rail.length) % rail.length]
      this.mark(root, list, next, layout)
      next.click()
      return
    }
    if (root.matches('#menu')) {
      root.querySelector<HTMLElement>(step < 0 ? '[data-act="draft"]' : '[data-act="rooms"]')?.click()
      return
    }
    // Non-tab rails only move focus. A shoulder must never buy an item,
    // change a save or activate a report action.
    const bands = root.matches('.mh-wardrobe') ? ['.dyes', '.pins'] : []
    if (bands.length) {
      const at = bands.findIndex((sel) => this.focus?.closest(sel))
      const band = bands[at < 0 ? (step > 0 ? 0 : 1) : 1 - at]
      const options = list.filter((n) => n.closest(band))
      const next = options.find((n) => n.matches(chosen)) ?? options[0]
      if (next) this.mark(root, list, next, layout)
      return
    }
    const nav = list.filter((n) => n.matches('header nav button:not(.pad-badge)'))
    if (nav.length) {
      const i = nav.indexOf(this.focus!)
      this.mark(
        root,
        list,
        nav[i < 0 ? (step > 0 ? 0 : nav.length - 1) : (i + step + nav.length) % nav.length],
        layout,
      )
    } else scrollMenu(root, this.focus, 0, 210 * step)
  }

  tick(root: HTMLElement, pad: PadFrame, time: number) {
    const { layout, pressed, right, direction: d } = pad
    const input = !!(pressed.size || d || right)
    const elapsed = Math.min(50, Math.max(0, time - this.lastTime))
    this.lastTime = time
    if (!this.enabled && !input) return
    if (this.root !== root) {
      this.clear()
      this.root = root
      this.enabled = true
      document.body.classList.add('pad-nav')
      this.dirty = true
    }
    if (
      (this.focus &&
        (!this.focus.isConnected ||
          this.focus.matches(':disabled') ||
          this.focus.closest('[hidden],[inert]'))) ||
      layout !== this.lastLayout ||
      prefs.lang !== this.lastLang
    )
      this.dirty = true
    if (!this.dirty && !input) return

    const keys = menuKeys(layout)
    const active = document.activeElement
    if (active instanceof HTMLElement && active.matches(entry) && root.contains(active)) {
      if (pressed.has(keys.back)) {
        active.blur()
        this.mark(root, controls(root), active, layout)
      }
      return
    }
    this.lastLang = prefs.lang
    this.lastLayout = layout
    const list = this.dirty || pressed.size || d ? controls(root) : []
    if (this.dirty || ((pressed.size || d) && (!this.focus || !list.includes(this.focus)))) {
      this.dirty = false
      this.restore(root, list, layout)
    }
    if (!input) return
    const current = this.focus
    // An action may reuse a root while replacing its content or hiding
    // the active control via CSS (e.g. switching from scores to skills).
    // Rescan once after the action, without polling layout on idle frames.
    if (
      pressed.has(keys.ok) ||
      pressed.has(keys.shop) ||
      pressed.has(keys.order) ||
      pressed.has(4) ||
      pressed.has(5)
    )
      this.dirty = true
    if (
      pressed.has(keys.back) ||
      (root.matches('.mh-dialog') && (pressed.has(keys.shop) || pad.triggered.has(11)))
    ) {
      const exit =
        list.find((n) => n.matches('[data-bc-history][aria-expanded=true]')) ??
        list.find((n) => n.matches(back))
      if (exit) exit.click()
      else if (root instanceof HTMLDialogElement) root.close()
      return
    }
    if (pressed.has(keys.shop)) {
      list.find((n) => n.matches(primary))?.click()
      return
    }
    if (pressed.has(4) || pressed.has(5)) {
      this.tab(root, list, layout, pressed.has(4) ? -1 : 1)
      return
    }
    if (pressed.has(keys.order) && root.matches('#menu,.aram-draft,.ml-lobby')) {
      root.querySelector<HTMLElement>('[data-act="skills"],[data-aram-reroll]')?.click()
      return
    }
    if (pressed.has(keys.ok) && current) {
      activate(current)
      return
    }
    if (d) {
      const delta = d === 'up' || d === 'left' ? -1 : 1
      const vertical = d === 'up' || d === 'down'
      if (!vertical && current?.matches(adjustable)) adjust(current, delta)
      else {
        const next = current && neighbour(list, current, d)
        if (!next || next === current) scrollMenu(root, current, 0, delta * 84)
        else this.mark(root, list, next, layout)
      }
    }
    if (right) scrollMenu(root, this.focus, right.x * elapsed * 0.85, right.y * elapsed * 0.85)
  }
}
