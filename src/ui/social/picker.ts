import { tr, tx } from '../../i18n.ts'
import { lookNames, prices, rarity, type Cosmetic } from '../../meta/cosmetics.ts'
import { cosmeticIcon } from '../../meta/graphics.ts'
import { heroes } from '../../sim/heroes.ts'
import { signatureOf } from '../../sim/looks.ts'
import { HERO_IDS, type Lang, type Words } from '../../sim/types.ts'
import { cleanNote, DAILY_GIFTS, giftItems, NOTE_LIMIT, type Presence } from '../../social.ts'
import { icon } from '../icons.ts'
import { socialIcon } from '../social-art.ts'
import type { SocialPane } from '../social-core.ts'
import './picker.css'

type Choice = { name: string; owned: Cosmetic[] } | { item: Cosmetic; owners: string[] }
const presence: Record<Presence, Words> = {
  online: ['線上', 'Online', '在线'],
  lobby: ['房間中', 'In room', '房间中'],
  queue: ['配對中', 'Finding Match', '匹配中'],
  match: ['對戰中', 'In battle', '对战中'],
  offline: ['離線', 'Offline', '离线'],
}

function allowance({ lang, state }: SocialPane, coins: number) {
  return `<div class="soc-pick-funds">
    <span>${tx(lang, '今日還可送', 'Gifts left today', '今日还可送')} <b>${state.giftsLeft}/${DAILY_GIFTS}</b></span>
    <span>${tx(lang, '餘額', 'Balance', '余额')} ${icon('coin', 16)}<b>${coins}</b></span>
  </div>`
}

function piece(lang: Lang, item: Cosmetic) {
  const hero = HERO_IDS.find((id) => signatureOf(id) === item)
  return `<span class="soc-pick-art" data-rarity="${rarity[item]}" aria-hidden="true">${cosmeticIcon(item)}</span>
    <span class="soc-pick-title">${hero ? `<small>${tr(lang, heroes[hero].name)}</small>` : ''}
      <strong>${tr(lang, lookNames[item])}</strong></span>`
}

function price(item: Cosmetic) {
  return `<span class="soc-pick-price">${icon('coin', 16)}${prices[item]}</span>`
}

export function renderPicker(
  host: HTMLElement,
  ui: SocialPane,
  choice: Choice,
  coins: number,
  select: (name: string, item: Cosmetic) => void,
): void {
  const { lang, state } = ui
  const byName = 'name' in choice
  const heading = byName
    ? `${socialIcon('gift', 24)}<h3>${tx(lang, '挑選禮物送給', 'Choose a gift for', '挑选礼物送给')} <bdi></bdi></h3>`
    : `${piece(lang, choice.item)}${price(choice.item)}`
  host.innerHTML = `<div class="soc-pick-banner">${heading}</div>
    ${allowance(ui, coins)}
    ${byName ? '' : `<h3>${tx(lang, '選擇收禮好友', 'Choose a recipient', '选择收礼好友')}</h3>`}
    <div class="soc-pick-grid ${byName ? 'soc-pick-items' : 'soc-pick-friends'}"></div>`
  const grid = host.querySelector<HTMLElement>('.soc-pick-grid')!
  const ownedLabel = tx(lang, '已擁有', 'Owned', '已拥有')

  function option(name: string, item: Cosmetic, owned: boolean) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ui-action'
    button.dataset.owned = String(owned)
    button.dataset.socialKey = byName ? 'item-' + item : 'to-' + encodeURIComponent(name)
    button.disabled = owned || ui.busy
    button.onclick = () => select(name, item)
    grid.append(button)
    return button
  }

  if (byName) {
    host.querySelector('bdi')!.textContent = choice.name
    for (const item of giftItems) {
      const owned = choice.owned.includes(item)
      const button = option(choice.name, item, owned)
      button.dataset.giftItem = item
      button.innerHTML = `${piece(lang, item)}
        <span class="soc-pick-cost">${price(item)}${owned ? `<small>${ownedLabel}</small>` : ''}</span>`
    }
    return
  }

  if (!state.friends.length) {
    grid.textContent = tx(lang, '加好友後就能送禮。', 'Add a friend to send a gift.', '加好友后就能送礼。')
  }
  for (const { name, status } of state.friends) {
    const owned = choice.owners.includes(name)
    const button = option(name, choice.item, owned)
    button.dataset.giftTo = name
    button.innerHTML = `<span class="soc-pick-title"><bdi></bdi><small>${tr(lang, presence[status])}</small></span>
      ${owned ? `<small>${ownedLabel}</small>` : icon('right', 16)}`
    button.querySelector('bdi')!.textContent = name
  }
}

export function renderSend(
  host: HTMLElement,
  ui: SocialPane,
  name: string,
  item: Cosmetic,
  coins: number,
  sent: () => void,
): void {
  const { lang, state } = ui
  const cost = prices[item]
  const reason =
    state.giftsLeft <= 0
      ? tx(lang, '今日送禮已達上限', 'Daily gift limit reached', '今日送礼已达上限')
      : coins < cost
        ? tx(lang, '金幣不足', 'Not enough coins', '金币不足')
        : ''
  host.innerHTML = `<div class="soc-pick-confirm">
    <div>
      <h3>${tx(lang, '送給', 'Gift for', '送给')} <bdi></bdi></h3>
      <div class="soc-pick-banner">${piece(lang, item)}${price(item)}</div>
      ${allowance(ui, coins)}
    </div>
    <div>
      <label class="soc-pick-note">
        ${tx(lang, '留言（選填）', 'Personal note (optional)', '留言（选填）')}
        <small>${tx(lang, `最多 ${NOTE_LIMIT} 字`, `${NOTE_LIMIT} characters max`, `最多 ${NOTE_LIMIT} 字`)}</small>
        <input type="text" data-gift-note data-social-key="note" autocomplete="off" enterkeyhint="done">
      </label>
      ${reason ? `<div class="soc-pick-warning">${reason}</div>` : ''}
      <button type="button" class="ui-btn--primary" data-gift-send data-social-key="send">
        ${socialIcon('gift', 20)}
        ${tx(lang, `花費 ${cost} 金幣送禮`, `Send for ${cost} coins`, `花费 ${cost} 金币送礼`)}
      </button>
    </div>
  </div>`
  host.querySelector('bdi')!.textContent = name
  const input = host.querySelector<HTMLInputElement>('[data-gift-note]')!
  const send = host.querySelector<HTMLButtonElement>('[data-gift-send]')!
  input.disabled = ui.busy
  function limit() {
    const next = cleanNote(input.value)
    if (next !== input.value) input.value = next
  }
  input.addEventListener('compositionend', limit)
  input.oninput = (event) => {
    if (!event.isComposing) limit()
  }
  send.disabled = ui.busy || !!reason
  send.onclick = async () => {
    if (send.disabled) return
    send.disabled = true
    const note = cleanNote(input.value).trim() || undefined
    const reply = await ui.run(
      { kind: 'gift', name, item, note },
      tx(lang, '禮物已送出', 'Gift sent', '礼物已送出'),
    )
    if (reply.ok) sent()
    else send.disabled = false
  }
}
