import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { items, itemList, quickBuy, quote, recommended } from '../../sim/items.ts'
import type { Frame, Lang, Unit, Words } from '../../sim/types.ts'
import { discount } from '../../sim/units.ts'
import { icon } from '../icons.ts'
import { escapeText, label } from './markup.ts'

const groups: Record<string, Words> = {
  plan: ['推薦', 'Build', '推荐'],
  boots: ['移動', 'Boots', '移动'],
  physical: ['物攻', 'Attack', '物攻'],
  magic: ['法術', 'Magic', '法术'],
  defense: ['防禦', 'Defense', '防御'],
  jungle: ['打野', 'Jungle', '打野'],
  support: ['輔助', 'Support', '辅助'],
  parts: ['配件', 'Parts', '配件'],
}

function name(l: Lang, id: string) {
  return escapeText(tr(l, items[id].name))
}

function art(id: string) {
  return icon('item-' + id, 36)
}

export class Shop {
  private group = 'plan'
  private selected = ''
  private slot = -1
  private inventory = ''
  private offers = ''
  private back: string[] = []

  private buttons: HTMLButtonElement[]
  constructor(
    private b: Bridge,
    quick: HTMLElement,
  ) {
    this.buttons = Array.from({ length: 2 }, () => {
      const button = quick.ownerDocument.createElement('button')
      button.hidden = true
      quick.append(button)
      return button
    })
  }

  updateQuick(f: Frame, u: Unit) {
    const sale = discount(f, u.team)
    const ids = quickBuy(u, sale).slice(0, 2)
    const key = ids.join() + '|' + u.items.join() + '|' + sale
    if (this.offers === key) return
    this.offers = key
    const l = this.b.lang
    this.buttons.forEach((button, index) => {
      const id = ids[index]
      button.hidden = !id
      if (!id) {
        delete button.dataset.buy
        return
      }
      const cost = quote(u, id, sale).cost
      if (button.dataset.buy !== id) {
        button.dataset.buy = id
        button.innerHTML = art(id) + '<span></span>'
      }
      const hint = tx(l, '購買', 'Buy', '购买') + ' ' + tr(l, items[id].name) + ' · ' + cost
      if (button.title !== hint) {
        button.title = hint
        button.setAttribute('aria-label', hint)
      }
      label(button.querySelector('span')!, cost)
    })
  }

  private list(u: Unit) {
    if (this.group === 'plan') {
      const plan = u.build.filter((id) => items[id] && id !== 'empty')
      return plan.length ? plan : recommended(u.hero!)
    }
    return itemList.filter((it) => it.group === this.group && it.id !== 'empty').map((it) => it.id)
  }

  open(panel: HTMLElement) {
    const l = this.b.lang
    this.group = 'plan'
    this.selected = this.list(this.b.me())[0] || itemList[0].id
    this.slot = -1
    this.inventory = ''
    this.back = []
    panel.innerHTML = `<div class="mh-market">
      <nav>${Object.entries(groups)
        .map(([group, w]) => `<button data-group="${group}">${tr(l, w)}</button>`)
        .join('')}</nav>
      <div class="mh-shelf"></div>
      <section><div class="mh-details"></div><button class="mh-trade"></button></section>
      <footer><strong>${icon('coin', 18)}<span></span></strong><div></div></footer>
    </div>`
    this.update(panel)
  }

  handle(panel: HTMLElement, data: DOMStringMap) {
    const u = this.b.me()
    if (data.slot !== undefined && !u.items[Number(data.slot)]) return
    if (data.group) {
      this.group = data.group
      this.selected = this.list(u)[0]
      this.slot = -1
      this.back = []
      panel.querySelector('.mh-shelf')!.scrollTop = 0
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
      if (u.items[this.slot] === this.selected) this.b.send({ action: { type: 'sell', index: this.slot } })
      this.slot = -1
    } else return
    this.inventory = ''
    panel.querySelector('.mh-details')!.scrollTop = 0
    this.update(panel)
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

  update(panel: HTMLElement) {
    const { lang: l } = this.b
    const u = this.b.me(),
      sale = discount(this.b.frame(), u.team)
    const ids = u.items,
      key = ids.join() + '|' + sale
    const id = this.selected,
      it = items[id]
    if (this.slot !== -1 && ids[this.slot] !== id) this.slot = -1
    const selling = this.slot !== -1
    const q = quote(u, id, sale)
    const btn = panel.querySelector<HTMLButtonElement>('.mh-trade')!
    label(panel.querySelector('footer span')!, Math.floor(u.gold))
    btn.disabled = !selling && !q.ok
    if (this.inventory === key) return
    this.inventory = key
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-group]'))
      button.setAttribute('aria-pressed', String(button.dataset.group === this.group))
    panel.querySelector('.mh-shelf')!.innerHTML = this.list(u)
      .map((k) => {
        const cost = quote(u, k, sale).cost
        return `<button data-item="${k}" aria-pressed="${!selling && id === k}">
        ${art(k)}<span>${name(l, k)}</span><strong>${ids.includes(k) ? icon('check', 13) : ''}${cost}</strong></button>`
      })
      .join('')
    const parts = q.consume.map((i) => ids[i])
    const upgrades = itemList.filter((p) => p.parts.includes(id)).map((it) => it.id)
    panel.querySelector('.mh-details')!.innerHTML = `
      <header>${this.back.length ? `<button data-parent="1" aria-label="${tx(l, '返回', 'Back')}">${icon('back', 18)}</button>` : ''}
        ${art(id)}<b>${name(l, id)}</b></header>
      <p>${tr(l, it.desc)}</p>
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
      <em>${tr(l, it.flavor)}</em>`
    panel.querySelector('footer div')!.innerHTML = Array.from({ length: 6 }, (_, i) =>
      ids[i]
        ? `<button data-slot="${i}" aria-pressed="${i === this.slot}" title="${name(l, ids[i])}" aria-label="${name(l, ids[i])}">${art(ids[i])}</button>`
        : '<i></i>',
    ).join('')
    delete btn.dataset.buy
    delete btn.dataset.sell
    if (selling) {
      btn.dataset.sell = '1'
      btn.innerHTML = tx(l, '出售', 'Sell') + ' ' + icon('coin', 18) + Math.floor(it.price * 0.6)
    } else {
      btn.dataset.buy = id
      btn.innerHTML = tx(l, '購買', 'Buy', '购买') + ' ' + icon('coin', 18) + q.cost
    }
  }
}
