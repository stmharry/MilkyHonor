import { capName, capStats, CAPPA_COST } from '../../sim/augments.ts'
import { capIcon } from '../bridge-art.ts'
import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { lanePresets } from '../../sim/items/lane.ts'
import {
  buildSteps,
  items,
  itemList,
  preorders,
  quickOffer,
  quote,
  replacements,
  swapQuote,
} from '../../sim/items.ts'
import { canShop } from '../../sim/rules.ts'
import type { Frame, Lang, Unit, Words } from '../../sim/types.ts'
import { discount } from '../../sim/units.ts'
import { icon } from '../icons.ts'
import { itemDetails } from '../item-details.ts'
import { statText } from '../stat-text.ts'
import { escapeText, label } from './markup.ts'
import { buyDelta } from './buy-delta.ts'
import { bindStats, liveStats } from './live-stats.ts'
import { attributes, attributeBar, attrTag, matching, value, type Attribute } from './attributes.ts'

const upgradesByPart = new Map<string, string[]>()
for (const item of itemList)
  for (const id of new Set(item.parts)) {
    const targets = upgradesByPart.get(id) ?? []
    targets.push(item.id)
    upgradesByPart.set(id, targets)
  }

const shelfNodes = (shelf: HTMLElement) =>
  Array.from(shelf.querySelectorAll<HTMLButtonElement>('[data-item]'), (button) => ({
    button,
    price: button.querySelector('strong')!,
    badge: button.querySelector('i')!,
  }))
const shelves = new WeakMap<HTMLElement, ReturnType<typeof shelfNodes>>()

const groups: Record<string, Words> = {
  plan: ['出裝', 'Build', '出装'],
  boots: ['移動', 'Boots', '移动'],
  physical: ['物攻', 'Attack', '物攻'],
  magic: ['法術', 'Magic', '法术'],
  defense: ['防禦', 'Defense', '防御'],
  jungle: ['打野', 'Jungle', '打野'],
  support: ['輔助', 'Support', '辅助'],
  parts: ['配件', 'Parts', '配件'],
}

const groupIcons: Record<string, string> = {
  plan: 'star',
  boots: 'item-flippers',
  physical: 'sword',
  magic: 'rune',
  defense: 'shield',
  jungle: 'jungle',
  support: 'roam',
  parts: 'bag',
}

const swapNames: Record<(typeof replacements)[number], Words> = {
  preserve: ['保鮮名刀', 'Preserver', '保鲜名刀'],
  shell: ['復活殼', 'Eggshell', '复活壳'],
  bloodrage: ['鼓氣囊', 'Puff Sac', '鼓气囊'],
  stasis: ['小金身', 'Egg Timer', '小金身'],
}

// Consumable, kept outside all equipment catalogues and saved builds.
const shake = {
  name: capName, desc: capStats, price: CAPPA_COST, parts: [],
  flavor: ['這頂不佔格，只佔樓上。','Unlimited headroom.','这顶不占格，只占楼上。'] as Words,
}
const entry = (id: string) => id === 'cappa' ? shake : items[id]

function name(l: Lang, id: string) {
  return escapeText(tr(l, entry(id).name))
}

function art(id: string) {
  return id === 'cappa' ? capIcon() : icon('item-' + id, 36)
}

export class Shop {
  private group = 'plan'
  private filters: Attribute[] = []
  private get plan() {
    return !this.filters.length && this.group === 'plan'
  }
  private presets: { index: number; name: Words; build: string[] }[] = []
  private preset?: number
  private selected = ''
  private slot = -1
  private inventory = ''
  private updateStrip?: (u: Unit, id: string, locked: boolean) => void
  private swapAccess = ''
  private offers = ''
  private back: string[] = []
  private orders: string[] = []
  private lastPurchase = 0
  private lastQuick = ''
  private get badge() {
    return tx(this.b.lang, '預購', 'PRE', '预购')
  }
  private get orderLabel() {
    return tx(this.b.lang, '預購', 'Pre-order', '预购')
  }
  private get cancelLabel() {
    return tx(this.b.lang, '取消預購', 'Cancel order', '取消预购')
  }

  private buttons: HTMLButtonElement[]
  constructor(
    private b: Bridge,
    quick: HTMLElement,
    private windowLabel?: HTMLElement,
  ) {
    this.buttons = Array.from({ length: 2 }, () => {
      const button = quick.ownerDocument.createElement('button')
      button.hidden = true
      quick.append(button)
      return button
    })
  }

  // A captured stick can cross the base boundary with the shop open.
  // Recheck the current hero on every trade path, even between HUD paints.
  buy(item: string, quick = false) {
    const u = this.b.me()
    if (canShop(this.b.arena, u) && quote(u, item, discount(this.b.frame(), u.team)).ok) {
      if (quick) {
        this.b.sound('quickBuy')
        this.b.tip?.('buy')
      }
      this.b.send({ action: { type: 'buy', item } })
    }
  }

  // The chosen route belongs to this HUD. Never overwrite an authoritative snapshot.
  private planned(u: Unit): Unit {
    const route = this.presets.find((p) => p.index === this.preset)
    return route ? { ...u, build: route.build } : u
  }

  updateQuick(f: Frame, u: Unit) {
    const locked = this.b.mode === 'aram' && !canShop(this.b.arena, u)
    if (this.windowLabel) {
      const state = locked ? 'locked' : u.hp <= 0 ? 'dead' : 'base'
      if (this.windowLabel.dataset.window !== state) {
        this.windowLabel.dataset.window = state
        const l = this.b.lang
        label(
          this.windowLabel,
          locked
            ? tx(l, '陣亡後可買賣', 'Shop on death', '阵亡后可买卖')
            : state === 'dead'
              ? tx(l, '可購買裝備', 'Shop now', '可购买装备')
              : tx(l, '出發前購裝', 'Gear up now', '出发前购装'),
        )
      }
    }
    const sale = discount(f, u.team)
    // An order might be bought and used in a combine between two snapshots.
    // Consume each newly acknowledged purchase once even if it no longer
    // occupies an inventory slot. Failed orders never emit this event.
    for (const e of f.events ?? []) {
      if (e.type !== 'buy' || e.source !== u.id || e.id <= this.lastPurchase) continue
      this.lastPurchase = e.id
      if (e.amount === 1 && this.orders.includes(e.tag!))
        this.orders = this.orders.filter((id) => id !== e.tag)
    }
    const stamp = [
      locked,
      u.gold,
      u.items.join(),
      u.state.shellUses,
      this.preset ?? u.build.join(),
      sale,
      this.orders.join(),
    ].join('|')
    if (stamp === this.lastQuick) return
    this.lastQuick = stamp
    if (this.orders.length) this.orders = preorders(u, this.orders)
    const { ids, order } = locked
      ? { ids: [], order: undefined }
      : quickOffer(this.planned(u), sale, this.orders)
    const key = locked + '|' + ids.join() + '|' + u.items.join() + '|' + sale + '|' + order
    if (this.offers === key) return
    this.offers = key
    const l = this.b.lang
    this.buttons.forEach((button, index) => {
      const id = ids[index]
      button.disabled = locked
      button.hidden = !id
      if (!id) {
        delete button.dataset.buy
        delete button.dataset.order
        return
      }
      const cost = quote(u, id, sale).cost
      if (button.dataset.buy !== id || button.dataset.order !== order) {
        button.dataset.buy = id
        if (order) button.dataset.order = order
        else delete button.dataset.order
        button.innerHTML =
          art(id) +
          '<b>' +
          name(l, id) +
          '</b><span></span>' +
          (order ? '<i>' + this.badge + '</i>' : '')
      }
      const hint =
        tx(l, '購買', 'Buy', '购买') +
        ' ' +
        tr(l, entry(id).name) +
        ' · ' +
        cost +
        (order ? ' · ' + this.orderLabel + ' ' + tr(l, items[order].name) : '')
      if (button.title !== hint) {
        button.title = hint
        button.setAttribute('aria-label', hint)
      }
      label(button.querySelector('span')!, cost)
    })
  }

  private list(u: Unit) {
    if (this.filters.length) return matching(this.filters).map((item) => item.id)
    if (this.plan) {
      const route = buildSteps(this.planned(u))
        .map((step) => step.id)
        .filter((id) => Object.hasOwn(items, id) && id !== 'empty')
      return this.b.mode === 'aram' ? ['cappa', ...route] : route
    }
    return itemList.filter((it) => it.group === this.group && it.id !== 'empty').map((it) => it.id)
  }

  close() {
    this.updateStrip = undefined
  }

  open(panel: HTMLElement) {
    const l = this.b.lang
    const u = this.b.me()
    if (u.hero && !this.presets.length) {
      this.presets = lanePresets(u.hero, this.b.mode, u.lane).map((p, index) => ({ ...p, index }))
      this.preset = u.build.length ? this.presets.findIndex((p) => p.build.join() === u.build.join()) : 0
      if (this.preset === -1)
        this.presets.push({ index: -1, name: ['自訂', 'Custom', '自定义'], build: [...u.build] })
    }
    this.group = 'plan'
    this.filters = []
    this.selected =
      this.orders[0] ??
      buildSteps(this.planned(u)).find((s) => !s.owned)?.id ??
      this.list(u)[0] ??
      itemList[0].id
    this.slot = -1
    this.inventory = ''
    this.back = []
    panel.innerHTML = `<div class="mh-market">
      <div class="mh-filter-row">
        <aside class="mh-order-queue" hidden></aside>
        <div class="mh-filter-title">${icon('shop', 21)}${tx(l, '商店', 'Shop', '商店')}</div>
        <div class="mh-filter-dock">${attributeBar(l)}</div>
      </div>
      ${liveStats(l, 'shop')}
      <nav>${Object.entries(groups)
        .map(
          ([group, w]) =>
            `<button data-group="${group}">${icon(groupIcons[group], 22)}${tr(l, w)}</button>`,
        )
        .join('')}</nav>
      <div class="mh-presets" role="group" aria-label="${tx(l, '出裝方案', 'Build plan', '出装方案')}">
        ${this.presets.map((p) => `<button data-preset="${p.index}">${escapeText(tr(l, p.name))}</button>`).join('')}
      </div>
      <div class="mh-shelf"></div>
      <section><div class="mh-details"></div>
      ${this.b.mode === 'aram' ? '<div class="mh-shop-rule" role="status"></div>' : ''}
      <div class="mh-shop-actions"><button class="mh-order" data-order-toggle="1"></button><button class="mh-trade"></button></div></section>
      <footer><strong>${icon('coin', 18)}<span></span></strong><div>${'<i></i>'.repeat(6)}</div></footer>
    </div>`
    const strip = panel.querySelector<HTMLElement>('.mh-shop-stats')!
    strip.addEventListener('wheel', (event) => {
      if (event.ctrlKey || event.deltaX || strip.scrollWidth <= strip.clientWidth) return
      event.preventDefault()
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1
      strip.scrollLeft += event.deltaY * scale
    }, { passive: false })
    const paint = bindStats(strip)
    let previous = ''
    let inspected: string | undefined
    this.updateStrip = (me, id, locked) => {
      // A full inventory can replace the selected slot in a single order.
      // Include both the sale and any consumed parts in the preview.
      const slot = this.slot
      const swap = !id && !locked && slot >= 0 && me.items.length === 6
        ? (panel.querySelector<HTMLElement>('[data-swap][data-pad-focus], [data-swap]:focus-visible') ??
           panel.querySelector<HTMLElement>('[data-swap]:hover'))?.dataset.swap
        : undefined
      // Ignore gold ticks and movement. Temporary stat changes, recipes,
      // capped bonuses and a newly opened ARAM window can change the quote.
      const key = [id, locked, slot, swap, me.hp > 0, me.level, me.items, me.hats, me.state.shellUses,
        me.buffs.polar?.source, me.buffs.banner?.source,
        me.augments, Object.values(me.stats)].join('|')
      if (key === previous) return
      previous = key
      const delta = swap
        ? buyDelta(me, swap, { index: slot, from: this.selected })
        : id && !locked ? buyDelta(me, id) : undefined
      paint(me.stats, delta)
      if (inspected !== undefined && inspected !== id) strip.scrollLeft = 0
      inspected = id
    }
    this.update(panel)
  }

  handle(panel: HTMLElement, data: DOMStringMap) {
    const u = this.b.me()
    const slotFocus =
      data.slot !== undefined && panel.ownerDocument?.activeElement?.matches('[data-slot]')
    if (data.slot !== undefined && !u.items[Number(data.slot)]) return
    if (data.orderToggle || data.cancelOrder) {
      const toggle = data.cancelOrder || this.selected
      if (data.cancelOrder && !this.orders.includes(toggle)) return
      this.orders = preorders(u, this.orders, toggle)
      this.b.sound('click')
      this.updateQuick(this.b.frame(), u)
    } else if (data.swap) {
      const id = data.swap
      if (
        !Object.hasOwn(swapNames, id) ||
        !canShop(this.b.arena, u) ||
        u.items.length !== 6 ||
        u.items[this.slot] !== this.selected ||
        !swapQuote(u, this.slot, id, discount(this.b.frame(), u.team)).ok
      )
        return
      this.b.send({ action: { type: 'swap', index: this.slot, item: id, from: this.selected } })
      return
    } else if (data.attr) {
      const a = data.attr as Attribute
      if (data.attr !== 'clear' && !attributes.includes(a)) return
      const next =
        data.attr === 'clear'
          ? []
          : this.filters.includes(a)
            ? this.filters.filter((other) => other !== a)
            : [...this.filters, a]
      if (!matching(next).length || (!next.length && !this.filters.length)) return
      this.filters = next
      this.b.sound('click')
      this.selectFirst(u)
    } else if (data.group || data.preset !== undefined) {
      if (
        !this.filters.length &&
        (data.group === this.group || (this.plan && Number(data.preset) === this.preset))
      )
        return
      if (data.preset !== undefined) {
        const index = Number(data.preset)
        if (!this.presets.some((p) => p.index === index)) return
        this.preset = index
        this.b.sound('click')
        this.updateQuick(this.b.frame(), u)
      }
      this.filters = []
      this.group = data.group ?? 'plan'
      this.selectFirst(u)
    } else if (data.part) {
      this.back.push(this.selected)
      this.selected = data.part
      this.slot = -1
    } else if (data.parent) {
      this.selected = this.back.pop()!
    } else if (data.item || data.slot !== undefined) {
      this.slot = data.slot === undefined ? -1 : Number(data.slot)
      this.selected = data.item || u.items[this.slot]
      this.back = []
    } else if (data.sell) {
      if (!canShop(this.b.arena, u) || u.items[this.slot] !== this.selected) return
      this.b.send({ action: { type: 'sell', index: this.slot } })
      // Keep the ARAM selection until the inventory confirms the sale.
      if (this.b.mode === 'aram') return
      this.slot = -1
    } else return
    this.update(panel)
    if (slotFocus)
      panel
        .querySelector<HTMLElement>('.mh-swaps, [data-slot][aria-pressed="true"]')
        ?.focus({ preventScroll: true })
  }

  private selectFirst(u: Unit) {
    const next = this.plan ? buildSteps(this.planned(u)).find((s) => !s.owned) : undefined
    this.selected = next?.id ?? this.list(u)[0]
    this.slot = -1
    this.back = []
  }

  // A branch can contain the same ingredient twice. Mark each consumed slot at most once.
  private tree(id: string, owned: string[]): string {
    const { lang: l } = this.b
    const slot = owned.indexOf(id)
    const have = slot >= 0
    if (have) owned.splice(slot, 1)
    const parts = items[id].parts
    return `<div><button data-part="${id}" title="${name(l, id)}" aria-label="${name(l, id)}">${art(id)}
      ${have ? icon('check', 14) : ''}</button>
      ${!have && parts.length ? `<div class="mh-branches">${parts.map((k) => this.tree(k, owned)).join('')}</div>` : ''}</div>`
  }

  private swapButtons(u: Unit, sale: boolean, locked: boolean, refund: number) {
    const l = this.b.lang
    const swap = tx(l, '換裝', 'Swap', '换装')
    const credit = tx(l, '出售折抵 60%', '60% sale credit', '出售抵扣 60%') + ' +' + refund
    const buttons = replacements
      .map((id) => {
        const { cost, ok } = swapQuote(u, this.slot, id, sale)
        const unavailable = u.items.includes(id)
          ? tx(l, '已擁有', 'Owned', '已拥有')
          : id === 'shell' && u.state.shellUses >= 2
            ? tx(l, '已耗盡', 'Spent', '已耗尽')
            : items[id].active && u.items.some((owned, i) => i !== this.slot && items[owned].active)
              ? tx(l, '限一主動', 'Active limit', '限一主动')
              : ''
        const net = cost < 0 ? tx(l, '返還', 'Gain', '返还') : tx(l, '補差額', 'Net cost', '补差额')
        const hint = `${swap} · ${name(l, id)} · ${unavailable || net + ' ' + Math.abs(cost)} · ${credit}`
        const action = unavailable || swap + ' ' + (cost < 0 ? '+' + Math.abs(cost) : cost)
        return `<button data-swap="${id}" data-cost="${cost}" ${locked || !ok ? 'disabled' : ''} title="${hint}" aria-label="${hint}">
          ${art(id)}<span>${tr(l, swapNames[id])}</span><strong>${action}</strong></button>`
      })
      .join('')
    return `<div class="mh-swaps" role="group" tabindex="-1" aria-label="${swap}">
      <small>${credit}</small>${buttons}</div>`
  }

  // Keep the actual hit targets alive across taps and authoritative inventory updates.
  // Writing scrollTop, even to the same value, can interrupt a WebKit fling.
  private prepareShelf(shelf: HTMLElement, u: Unit, sale: boolean) {
    const l = this.b.lang
    const plan = this.plan ? buildSteps(this.planned(u)) : []
    const by = this.filters.at(-1)
    const cap = this.plan && this.b.mode === 'aram' ? 1 : 0
    const pending = plan.findIndex((step) => !step.owned)
    const next = pending < 0 ? -1 : pending + cap
    const list = this.list(u)
    const tab = [this.group, this.preset, ...this.filters].join('|')
    const key = tab + '|' + list.join()
    const rebuild = shelf.dataset.list !== key
    // A fresh scroller starts at zero. Even a redundant assignment can
    // force a synchronous layout mid-build on a phone.
    const restore = rebuild && shelf.dataset.tab !== undefined
    const top = restore && shelf.dataset.tab === tab ? shelf.scrollTop : 0
    return () => {
      if (rebuild) {
        shelf.dataset.list = key
        shelf.dataset.tab = tab
        shelf.classList.toggle('mh-plan', this.plan)
        shelf.classList.toggle('mh-filtered', !!by)
        shelf.innerHTML = list
          .map(
            (id, i) => `<button data-item="${id}">
          ${id === 'cappa' ? '<b class="mh-step" data-caps></b>' : plan.length ? '<b class="mh-step">' + (i + 1 - cap) + '</b>' : ''}
          ${art(id)}<span>${name(l, id)}</span>${by ? attrTag(l, items[id], by) : ''}<strong></strong><i hidden></i></button>`,
          )
          .join('')
        shelves.set(shelf, shelfNodes(shelf))
      }
      shelves.get(shelf)!.forEach(({ button, price, badge }, i) => {
        const id = list[i]
        const owned = plan[i - cap]?.owned ?? u.items.includes(id)
        if (id === 'cappa') label(button.querySelector('[data-caps]')!, '×' + (u.hats ?? 0))
        const n = this.orders.indexOf(id)
        const pressed = String(this.slot === -1 && this.selected === id)
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed)
        if (i === next) button.setAttribute('aria-current', 'step')
        else button.removeAttribute('aria-current')
        button.toggleAttribute('data-owned', owned)
        button.toggleAttribute('data-queued', n !== -1)
        const cost = quote(u, id, sale).cost
        const state = (owned ? 'owned' : i === next ? 'next' : '') + cost
        if (price.dataset.price !== state) {
          price.dataset.price = state
          const marker = owned
            ? icon('check', 15)
            : i === next
              ? '<small>' + tx(l, '下一件', 'Next', '下一件') + '</small>'
              : ''
          price.innerHTML = marker + cost
        }
        badge.hidden = n === -1
        label(badge, n === -1 ? '' : this.badge + ' ' + (n + 1))
      })
      if (restore) shelf.scrollTop = top
    }
  }

  private updateSlots(tray: HTMLElement, ids: string[]) {
    tray.querySelectorAll<HTMLElement>(':scope > *').forEach((cell, i) => {
      const id = ids[i]
      if (!id) {
        if (cell.dataset.slot !== undefined) cell.outerHTML = '<i></i>'
        return
      }
      if (cell.dataset.slot === undefined) {
        const button = tray.ownerDocument.createElement('button')
        button.dataset.slot = String(i)
        cell.replaceWith(button)
        cell = button
      }
      if (cell.dataset.equipped !== id) {
        cell.dataset.equipped = id
        cell.title = tr(this.b.lang, items[id].name)
        cell.setAttribute('aria-label', cell.title)
        cell.innerHTML = art(id)
      }
      cell.setAttribute('aria-pressed', String(i === this.slot))
    })
  }

  update(panel: HTMLElement) {
    const { lang: l } = this.b
    const u = this.b.me(),
      sale = discount(this.b.frame(), u.team)
    const ids = u.items
    const id = this.selected,
      it = entry(id)
    if (this.slot !== -1 && ids[this.slot] !== id) this.slot = -1
    const key = [
      ids.join(),
      u.hats,
      sale,
      this.orders.join(),
      u.state.shellUses,
      this.group,
      this.filters.join(),
      this.preset,
      id,
      this.slot,
      this.back.length,
      this.plan ? u.build.join() : '',
    ].join('|')
    const selling = this.slot !== -1
    const q = quote(u, id, sale)
    // Only a changed inventory needs scroll measurements. Read them together
    // before any writes. The category rail stays mounted and needs no reset.
    const swapping = selling && ids.length === 6
    const dirty = this.inventory !== key
    const paintShelf = dirty ? this.prepareShelf(panel.querySelector('.mh-shelf')!, u, sale) : undefined
    let content
    if (dirty) {
      const parts = q.consume.map((i) => ids[i])
      const details = panel.querySelector<HTMLElement>('.mh-details')!
      const detailKey = [
        id,
        this.back.length > 0,
        parts.join(),
        swapping ? [this.slot, ids.join(), sale, u.state.shellUses].join() : '',
      ].join('|')
      const top =
        details.dataset.view !== detailKey && details.dataset.itemId === id ? details.scrollTop : 0
      content = { details, parts, detailKey, top }
    }
    const btn = panel.querySelector<HTMLButtonElement>('.mh-trade')!
    label(panel.querySelector('footer span')!, Math.floor(u.gold))
    const locked = !canShop(this.b.arena, u)
    this.updateStrip?.(u, selling ? '' : id, locked)
    btn.disabled = locked || (!selling && !q.ok)
    if (this.b.mode === 'aram') {
      const rule = panel.querySelector<HTMLElement>('.mh-shop-rule')!
      label(
        rule,
        locked
          ? tx(
              l,
              '已離開基地，陣亡後可買賣',
              'Left base · Buy or sell after death',
              '已离开基地，阵亡后可买卖',
            )
          : tx(
              l,
              '陣亡時或離開基地前可買賣',
              'Buy or sell while dead or before leaving base',
              '阵亡时或离开基地前可买卖',
            ),
      )
    }
    const access = swapping ? locked + '|' + Math.floor(u.gold) : ''
    if (!content || !paintShelf) {
      // Keep the scroll position and button targets stable as gold or ARAM access changes.
      if (swapping && this.swapAccess !== access) {
        this.swapAccess = access
        for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-swap]'))
          button.disabled = locked || !swapQuote(u, this.slot, button.dataset.swap!, sale).ok
      }
      return
    }
    this.swapAccess = access
    this.inventory = key
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-group]'))
      button.setAttribute(
        'aria-pressed',
        String(!this.filters.length && button.dataset.group === this.group),
      )
    const strip = panel.querySelector<HTMLElement>('.mh-attributes')
    if (strip && strip.dataset.filters !== this.filters.join()) {
      const hadFilters = !!strip.dataset.filters
      strip.dataset.filters = this.filters.join()
      const available = matching(this.filters)
      for (const button of strip.querySelectorAll<HTMLButtonElement>('[data-attr]')) {
        const a = button.dataset.attr as Attribute
        button.setAttribute('aria-pressed', String(this.filters.includes(a)))
        button.toggleAttribute('data-sort', this.filters.at(-1) === a)
        button.disabled =
          button.dataset.attr === 'clear'
            ? !this.filters.length
            : !available.some((item) => value(item, a) > 0)
      }
      // A pad user may be toggling the last icon on a narrow screen.
      // Keep the focused button in view even when it was the last filter.
      if (hadFilters && !this.filters.length && !strip.querySelector('[data-pad-focus]:enabled')) strip.scrollLeft = 0
    }
    panel.querySelector<HTMLElement>('.mh-presets')!.hidden = !this.plan || !this.presets.length
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-preset]'))
      button.setAttribute('aria-pressed', String(Number(button.dataset.preset) === this.preset))
    const ordered = this.orders.includes(id)
    const orderButton = panel.querySelector<HTMLButtonElement>('.mh-order')!
    orderButton.hidden =
      selling || id === 'cappa' || ids.includes(id) || id === 'empty' || (id === 'shell' && u.state.shellUses >= 2)
    orderButton.textContent = ordered ? this.cancelLabel : this.orderLabel
    orderButton.setAttribute('aria-pressed', String(ordered))
    const queue = panel.querySelector<HTMLElement>('.mh-order-queue')!
    queue.hidden = !this.orders.length
    if (queue.dataset.queue !== this.orders.join()) {
      queue.dataset.queue = this.orders.join()
      queue.innerHTML =
        '<b>' +
        this.orderLabel +
        '</b>' +
        this.orders
          .map((goal, i) => {
            const label = this.cancelLabel + ' ' + name(l, goal)
            return `<button data-cancel-order="${goal}" title="${label}" aria-label="${label}">${art(goal)}<i>${i + 1}</i>${icon('close', 12)}</button>`
          })
          .join('')
    }
    paintShelf()
    this.updateSlots(panel.querySelector('footer div')!, ids)
    const refund = Math.floor(it.price * 0.6)
    const { details, parts, detailKey, top } = content
    if (details.dataset.view !== detailKey) {
      const restore = details.dataset.view !== undefined
      details.dataset.itemId = id
      details.dataset.view = detailKey
      const upgrades = upgradesByPart.get(id) ?? []
      details.innerHTML = `
      <header>${this.back.length ? `<button data-parent="1" aria-label="${tx(l, '返回', 'Back')}">${icon('back', 18)}</button>` : ''}
        ${art(id)}<b>${name(l, id)}</b></header>
      ${swapping ? this.swapButtons(u, sale, locked, refund) : ''}
      ${id === 'cappa' ? `<p class="ui-item-effect">${statText(tr(l, it.desc))}</p>` : itemDetails(items[id], l)}
      ${it.parts.length ? `<div class="mh-branches">${it.parts.map((k) => this.tree(k, parts)).join('')}</div>` : ''}
      ${
        upgrades.length
          ? `<small>${tx(l, '合成為', 'Builds into', '合成为')}</small><div class="mh-upgrades">${upgrades
              .map(
                (k) =>
                  `<button data-part="${k}" title="${name(l, k)}" aria-label="${name(l, k)}">${art(k)}</button>`,
              )
              .join('')}</div>`
          : ''
      }
      <em>${escapeText(tr(l, it.flavor))}</em>`
      if (restore) details.scrollTop = top
    }
    delete btn.dataset.buy
    delete btn.dataset.sell
    if (selling) {
      btn.dataset.sell = '1'
      btn.innerHTML = tx(l, '出售', 'Sell') + ' ' + icon('coin', 18) + refund
    } else {
      btn.dataset.buy = id
      btn.innerHTML = tx(l, '購買', 'Buy', '购买') + ' ' + icon('coin', 18) + q.cost
    }
  }
}
