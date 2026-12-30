import { tr, tx } from '../../i18n.ts'
import { lookNames, rarity, rarityNames } from '../../meta/cosmetics.ts'
import { cosmeticIcon } from '../../meta/graphics.ts'
import type { Lang } from '../../sim/types.ts'
import { COIN_GIFT, DAILY_CLAIMS, type Gift } from '../../social.ts'
import { socialIcon } from '../social-art.ts'
import type { SocialPane } from '../social-core.ts'
import './giftbox.css'

function attribution(gift: Gift, lang: Lang, sent = false) {
  const line = document.createElement('div')
  line.className = 'soc-gift-from'
  const name = document.createElement('bdi')
  name.textContent = gift.name
  line.append(sent ? tx(lang, '送給 ', 'To ', '送给 ') : tx(lang, '來自 ', 'From ', '来自 '), name)
  return line
}

function appendNote(host: HTMLElement, gift: Gift) {
  if (gift.kind !== 'cosmetic' || !gift.note) return
  const note = document.createElement('blockquote')
  note.className = 'soc-gift-note'
  note.dir = 'auto'
  note.textContent = gift.note
  host.append(note)
}

export function renderGiftBox(host: HTMLElement, ui: SocialPane): void {
  const {
    lang,
    state: { received, sent, claimsLeft },
  } = ui
  const wrapped = received.filter((g) => !g.opened && g.kind === 'cosmetic')
  const coins = received.filter((g) => !g.opened && g.kind === 'coins')
  // The feed is newest first. Collect older gifts first when the daily quota binds.
  const ids = coins
    .slice()
    .reverse()
    .slice(0, claimsLeft)
    .map((g) => g.id)
  const date = new Intl.DateTimeFormat({ tw: 'zh-TW', en: 'en', cn: 'zh-CN' }[lang], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
  const box = document.createElement('div')
  box.className = 'soc-gift-box'

  function row(gift: Gift, outgoing = false) {
    const pending = !outgoing && !gift.opened
    const coin = gift.kind === 'coins'
    const title = coin
      ? `+${COIN_GIFT} ${tx(lang, '金幣', 'coins', '金币')}`
      : pending
        ? tx(lang, '造型禮盒', 'Wrapped gift', '造型礼盒')
        : tr(lang, lookNames[gift.item])
    const art = coin ? socialIcon('coins') : pending ? socialIcon('gift') : cosmeticIcon(gift.item)
    const entry = document.createElement('article')
    entry.className = 'soc-gift-row'
    entry.innerHTML = `<span class="soc-gift-art" aria-hidden="true">${art}</span>
      <div class="soc-gift-detail"><strong>${title}</strong></div>`
    const detail = entry.querySelector<HTMLElement>('.soc-gift-detail')!
    detail.append(attribution(gift, lang, outgoing))
    const time = document.createElement('time')
    time.dateTime = new Date(gift.at).toISOString()
    time.textContent = date.format(gift.at)
    detail.append(time)
    if (!pending) {
      appendNote(entry, gift)
      return entry
    }

    const button = document.createElement('button')
    button.type = 'button'
    button.className = coin ? 'ui-btn--secondary' : 'ui-btn--primary'
    button.dataset.socialKey = `gift-${gift.id}`
    button.disabled = ui.busy || (coin && claimsLeft === 0)
    if (coin) {
      button.dataset.socialClaim = gift.id
      button.textContent = tx(lang, '領取', 'Claim', '领取')
      button.onclick = () => void ui.run({ kind: 'claim', id: gift.id })
    } else {
      button.dataset.socialOpen = gift.id
      button.textContent = tx(lang, '拆禮物', 'Open', '拆礼物')
      button.onclick = async () => {
        const reply = await ui.run({ kind: 'open', id: gift.id })
        if (reply.ok) ui.reveal(gift)
      }
    }
    button.setAttribute('aria-label', `${button.textContent} · ${title} · ${gift.name}`)
    entry.append(button)
    return entry
  }

  for (const gift of wrapped) box.append(row(gift))

  const daily = document.createElement('div')
  daily.className = 'soc-gift-daily'
  daily.innerHTML = `<div>
    <strong>${socialIcon('coins', 20)}${tx(lang, '每日金幣', 'Daily coins', '每日金币')}</strong>
    <div>+${COIN_GIFT} ${tx(lang, '／份', 'each', '／份')} · ${tx(lang, '今日剩餘', 'Left today', '今日剩余')} ${claimsLeft}/${DAILY_CLAIMS}</div>
    </div>
    <button type="button" class="ui-btn--secondary" data-social-claim-all data-social-key="claim-all">
      ${tx(lang, '全部領取', 'Claim all', '全部领取')}${ids.length ? ` +${COIN_GIFT * ids.length}` : ''}
    </button>
    <small>${tx(lang, '每日 00:00 UTC 重設，未領取的金幣會保留。', 'Resets at 00:00 UTC. Unclaimed coins carry over.', '每日 00:00 UTC 重置，未领取的金币会保留。')}</small>`
  const claimAll = daily.querySelector('button')!
  claimAll.disabled = ui.busy || !ids.length
  claimAll.onclick = () => void ui.run({ kind: 'claimAll', ids })
  box.append(daily)
  for (const gift of coins) box.append(row(gift))

  const history = document.createElement('div')
  history.className = 'soc-gift-history'
  function log(gifts: Gift[], outgoing: boolean) {
    const section = document.createElement('section')
    const title = outgoing
      ? tx(lang, '最近送出', 'Recently sent', '最近送出')
      : tx(lang, '最近收到', 'Recently received', '最近收到')
    section.innerHTML = `<h3>${socialIcon(outgoing ? 'sent' : 'open', 20)}${title}</h3>`
    if (!gifts.length) {
      const empty = document.createElement('p')
      empty.textContent = outgoing
        ? tx(lang, '還沒送過禮物。', 'No gifts sent yet.', '还没送过礼物。')
        : tx(
            lang,
            '拆開或領取的禮物會顯示在這裡。',
            'Gifts you open or claim appear here.',
            '拆开或领取的礼物会显示在这里。',
          )
      section.append(empty)
    }
    for (const gift of gifts) section.append(row(gift, outgoing))
    history.append(section)
  }
  log(
    received.filter((g) => g.opened),
    false,
  )
  log(sent, true)
  box.append(history)
  host.replaceChildren(box)
}

export function renderReveal(host: HTMLElement, ui: SocialPane, gift: Gift): void {
  if (gift.kind !== 'cosmetic') return renderGiftBox(host, ui)
  const { item } = gift
  const grade = rarity[item]
  const reveal = document.createElement('section')
  reveal.className = 'soc-gift-reveal'
  if (host.querySelector<HTMLElement>('[data-social-reveal]')?.dataset.socialReveal !== gift.id) {
    reveal.classList.add('soc-gift-unboxing')
  }
  reveal.dataset.socialReveal = gift.id
  reveal.dataset.rarity = grade
  reveal.innerHTML = `<div class="soc-gift-stage" aria-hidden="true">
      <span class="soc-gift-wrap">${socialIcon('gift')}</span>
      <span class="soc-gift-art">${cosmeticIcon(item)}</span>
    </div>
    <div class="soc-gift-copy">
      <strong>${tr(ui.lang, rarityNames[grade])}</strong>
      <h3>${tr(ui.lang, lookNames[item])}</h3>
    </div>
    <button type="button" class="ui-btn--primary" data-social-equip data-social-key="gift-equip">
      ${tx(ui.lang, '裝備', 'Equip', '装备')}
    </button>`
  const copy = reveal.querySelector<HTMLElement>('.soc-gift-copy')!
  copy.append(attribution(gift, ui.lang))
  appendNote(copy, gift)
  const equip = reveal.querySelector('button')!
  equip.disabled = ui.busy
  equip.onclick = () => ui.equip(item)
  host.replaceChildren(reveal)
}
