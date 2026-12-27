import { glyphs, menuKeys, type PadLayout } from './pad.ts'
import type { Direction, PadFrame } from './pad-driver.ts'

type Button = HTMLButtonElement
const marked = '[aria-pressed="true"]'
const selected = '[data-item]' + marked
const equipped = '[data-slot]' + marked
const hot = '[data-pad-focus]'
const move = (d: Direction) => (d === 'left' || d === 'up' ? -1 : 1)
const vertical = (d: Direction) => d === 'up' || d === 'down'
const wrap = (n: number, length: number) => (n + length) % length
const buttons = (root: Element, sel: string) => [...root.querySelectorAll<Button>(sel)]
function focus(element?: Button | null) {
  if (!element) return
  element.setAttribute('data-pad-focus', '')
  if (!element.disabled) element.focus({ preventScroll: true })
  element.scrollIntoView({
    block: 'nearest',
    inline: element.dataset.attr ? 'center' : 'nearest',
    behavior: 'instant',
  })
}

export function padMenuAction(pad: PadFrame, active?: 'shop' | 'score' | 'skills') {
  const keys = menuKeys(pad.layout)
  const shop = pad.pressed.has(keys.shop)
  const board = pad.triggered.has(11)
  if (active) {
    if (shop || pad.pressed.has(keys.back) || (active === 'score' && board)) return 'close'
    return 'browse'
  }
  if (shop) return 'shop'
  if (board) return 'board'
  if (pad.triggered.has(8)) return 'first'
  if (pad.triggered.has(10)) return 'second'
  return null
}

// Keep keyboard/touch and pad transactions on the same validation path.
// Hints are decoration only and never become targets in the input tree.
function hint(element: Element | null, key: string) {
  if (!element) return
  if (element.lastElementChild?.classList.contains('pad-key')) {
    if (element.lastElementChild.textContent !== key) element.lastElementChild.textContent = key
    return
  }
  const badge = document.createElement('kbd')
  badge.setAttribute('aria-hidden', 'true')
  badge.className = 'pad-key'
  badge.textContent = key
  element.append(badge)
}

export class PadShop {
  private layout?: PadLayout
  private shelfId?: string
  private market?: Element | null
  private quick: Button[]
  private board: Button
  private shop: Button
  constructor(
    private root: HTMLElement,
    private panel: HTMLElement,
  ) {
    this.quick = buttons(root, '.mh-quick button')
    this.board = root.querySelector('.mh-score')!
    this.shop = root.querySelector('.mh-wallet')!
  }
  private find(s: string) {
    return this.panel.querySelector<Button>(s)
  }
  private clear() {
    this.root.querySelectorAll('.pad-key').forEach((k) => k.remove())
    this.find(hot)?.removeAttribute('data-pad-focus')
    this.market = null
    this.shelfId = undefined
  }
  attach(layout?: PadLayout) {
    if (this.layout === layout) return
    this.clear()
    this.layout = layout
    if (layout) {
      const g = glyphs(layout)
      hint(this.shop, g.shop)
      hint(this.board, g.board)
      this.paint()
    }
  }
  // Called after the existing shop paint. Quick offers and trade buttons
  // change their contents in place, sometimes without a player gesture.
  paint() {
    if (!this.layout) return
    const g = glyphs(this.layout)
    hint(this.quick[0], g.quickBuy1)
    hint(this.quick[1], g.quickBuy2)
    const market = this.panel.firstElementChild
    if (!market?.classList.contains('mh-market')) {
      if (this.market) this.root.querySelector('.mh-dialog [data-close] kbd.pad-key')?.remove()
      this.market = null
      return
    }
    if (this.market !== market) {
      this.market = market
      this.shelfId = undefined
      hint(market.querySelector('nav'), g.prev + ' / ' + g.next)
      hint(market.querySelector('footer strong'), g.inventory)
      hint(this.root.querySelector('.mh-dialog [data-close]'), g.back)
      this.follow(this.find(equipped) || this.find(selected) || this.find('[data-item]'))
    }
    const picked = this.find(equipped) || this.find(selected)
    const current = this.find(hot)
    const swap = current?.dataset.swap ? current : null
    // A tap, an acknowledged sale or an atomic replacement can change the
    // selection without a stick event. Keep the ring on the actual trade.
    const filtering = !!current?.dataset.attr && !current.disabled
    if (!swap && !filtering && current !== picked) this.follow(picked)
    const order = this.find('.mh-order')
    if (filtering) {
      order?.querySelector('kbd.pad-key')?.remove()
      hint(current, g.ok)
    } else hint(order, g.order)
    const trade = this.find('.mh-trade')
    if (filtering) trade?.querySelector('kbd.pad-key')?.remove()
    else if (swap) {
      trade?.querySelector('kbd.pad-key')?.remove()
      hint(swap, g.ok)
    } else hint(trade, g.ok)
  }
  quickBuy(n: 0 | 1) {
    const offer = this.quick[n]
    if (offer && !offer.hidden && !offer.disabled && offer.dataset.buy) offer.click()
  }
  private follow(el?: Button | null) {
    const old = this.find(hot)
    if (old === el) return
    if (old?.dataset.swap || old?.dataset.attr) old.querySelector('kbd.pad-key')?.remove()
    old?.removeAttribute('data-pad-focus')
    if (el?.dataset.item) this.shelfId = el.dataset.item
    focus(el)
  }
  private pick(el?: Button | null) {
    if (!el || el.disabled) return
    el.click()
    this.follow(el.isConnected ? el : this.find(equipped) || this.find(selected))
  }
  private onShelf() {
    const cells = buttons(this.panel, '[data-item]')
    return this.find(selected) ?? cells.find((b) => b.dataset.item === this.shelfId) ?? cells[0]
  }
  private tab(step: number) {
    const groups = buttons(this.panel, '[data-group]')
    const index = groups.findIndex((b) => b.matches(marked))
    const group = groups[wrap(index < 0 ? (step > 0 ? 0 : -1) : index + step, groups.length)]
    if (!group) return
    group.click()
    group.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    this.follow(this.onShelf())
  }
  private shift(dir: Direction, slot: Button | null) {
    const step = move(dir)
    if (slot) {
      const swaps = buttons(this.panel, '[data-swap]')
      const swap = this.find('[data-swap]' + hot)
      if (swap) {
        const idx = swaps.indexOf(swap) + (vertical(dir) ? 2 : 1) * step
        if (idx < 0 || idx >= swaps.length) this.follow(slot)
        else this.follow(swaps[idx])
      } else if (vertical(dir)) {
        if (swaps.length) this.follow(swaps[0])
        else this.pick(this.onShelf())
      } else {
        const slots = buttons(this.panel, '[data-slot]')
        this.pick(slots[wrap(slots.indexOf(slot) + step, slots.length)])
      }
      return
    }
    const cells = buttons(this.panel, '[data-item]')
    const start = this.onShelf()
    if (!start) return
    const i = cells.indexOf(start)
    const columns = cells.findIndex((b) => b.offsetTop !== cells[0].offsetTop)
    if (dir === 'up' && (columns < 1 || i < columns)) {
      const filter = this.find('[data-attr][data-sort]') ?? this.find('[data-attr]:enabled')
      if (filter) this.follow(filter)
      return
    }
    const next = i + step * (vertical(dir) ? (columns < 1 ? cells.length : columns) : 1)
    // Clamp a downward move into an incomplete final row to its last item.
    if (
      vertical(dir) &&
      (columns < 1 || (step > 0 && Math.floor(i / columns) === Math.floor((cells.length - 1) / columns)))
    )
      return
    const target = Math.max(0, Math.min(cells.length - 1, next))
    if (target !== i) this.pick(cells[target])
    else this.follow(start)
  }
  handle(pad: PadFrame) {
    if (!pad.pressed.size && !pad.direction) return
    const p = pad.pressed,
      keys = menuKeys(pad.layout)
    const slot = this.find(equipped)
    const filter = this.find('[data-attr]' + hot)
    if (p.has(4) || p.has(5)) this.tab(p.has(5) ? 1 : -1)
    else if (p.has(keys.inventory)) this.pick(slot ? this.onShelf() : this.find('[data-slot]'))
    else if (filter) {
      if (p.has(keys.ok) || p.has(keys.trigger)) filter.click()
      else if (pad.direction === 'down') this.pick(this.onShelf())
      else if (pad.direction === 'left' || pad.direction === 'right') {
        const list = buttons(this.panel, '[data-attr]:enabled')
        this.follow(list[wrap(list.indexOf(filter) + move(pad.direction), list.length)])
      }
    } else if (p.has(keys.order)) {
      const order = this.find('.mh-order')
      if (order && !order.hidden && !order.disabled) order.click()
    } else if (p.has(keys.ok) || p.has(keys.trigger)) {
      const swap = this.find('[data-swap]' + hot)
      // A disabled swap must not fall through to selling its source item.
      const trade = swap || this.find('.mh-trade')
      if (trade && !trade.hidden && !trade.disabled) trade.click()
    } else if (pad.direction) this.shift(pad.direction, slot)
    this.paint()
  }
}
