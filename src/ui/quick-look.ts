import { tr, tx } from '../i18n.ts'
import {
  lookNames,
  lookTabs,
  outfits,
  owns,
  rarity,
  setPiece,
  slotNames,
  type Cosmetic,
  type LookTab,
} from '../meta/cosmetics.ts'
import { cosmeticIcon } from '../meta/graphics.ts'
import type { Profile } from '../meta/profile.ts'
import { heroes } from '../sim/heroes.ts'
import { copyLook, lookItems, sameLook, signatureOf } from '../sim/looks.ts'
import { RECALLS, SKINS, SLOT_ITEMS, SLOTS, type HeroId, type Lang, type Look } from '../sim/types.ts'
import { promptBox } from './dialog.ts'
import { icon } from './icons.ts'
import './quick-look.css'
import '../meta/progression.css'

function outfitIcons(look: Look) {
  return [
    cosmeticIcon(look.skin ?? 'classic'),
    look.signature && cosmeticIcon(look.signature),
    look.recall && look.recall !== 'classic' ? cosmeticIcon(look.recall) : '',
    ...SLOTS.map((slot) => cosmeticIcon(look[slot] ?? 'none')),
  ].join('')
}

// Keep the underlying draft mounted. Only the Apply gesture may persist a change,
// and it can only equip pieces already unlocked in the full wardrobe.
export function quickLook(
  hero: HeroId,
  lang: Lang,
  profile: Profile,
  preview?: (host: HTMLElement, id: HeroId, look: Look) => void,
) {
  let look = copyLook(profile.loadout(hero))
  const title = tr(lang, heroes[hero].name) + ' · ' + tx(lang, '造型', 'Looks')
  const signature = signatureOf(hero)
  const slots = lookTabs.filter((tab) => tab !== 'signature' || signature)
  const tabs = slots
    .map((tab) => `<button class="ui-action" data-look-slot="${tab}">${tr(lang, slotNames[tab])}</button>`)
    .join('')
  const dialog = promptBox(
    title,
    `
    ${preview ? `<div class="quick-stage" role="img" aria-label="${title}"></div>` : ''}
    <nav class="tabs ui-segmented" aria-label="${title}">${tabs}</nav>
    <div class="quick-pieces" role="group" data-scroll></div>
    <footer>
      <div class="quick-current" role="status"></div>
      <button class="ui-btn--primary" data-look-apply>${tx(lang, '裝備', 'Equip', '装备')}</button>
    </footer>`,
    'quick-look',
  )
  dialog.dataset.quickLook = ''
  const stage = preview && dialog.querySelector<HTMLElement>('.quick-stage')
  const shelf = dialog.querySelector<HTMLElement>('.quick-pieces')!
  const summary = dialog.querySelector<HTMLElement>('.quick-current')!
  const buttons = dialog.querySelectorAll<HTMLButtonElement>('[data-look-slot]')
  const apply = dialog.querySelector<HTMLButtonElement>('[data-look-apply]')!
  apply.onclick = () => {
    if (!dialog.open || !owns(profile.save.owned, look)) return
    if (!sameLook(look, profile.loadout(hero)) && !profile.equip(hero, look)) return
    dialog.close()
  }

  function show(tab: LookTab) {
    // A cloud refresh can replace the inventory while the draft stays open.
    const owned = profile.save.owned
    for (const button of buttons)
      button.setAttribute('aria-pressed', String(tab === button.dataset.lookSlot))
    shelf.replaceChildren()
    shelf.setAttribute('aria-label', tr(lang, slotNames[tab]))
    shelf.scrollTop = 0
    shelf.classList.toggle('quick-sets', tab === 'presets')
    const choices: { button: HTMLButtonElement; selected: () => boolean }[] = []
    function refresh() {
      if (stage) preview?.(stage, hero, look)
      for (const { button, selected } of choices) button.setAttribute('aria-pressed', String(selected()))
      apply.disabled = !owns(profile.save.owned, look)
      summary.innerHTML = outfitIcons(look)
      summary.title = lookItems(look)
        .map((id) => tr(lang, lookNames[id]))
        .join(' · ')
      summary.setAttribute('aria-label', summary.title)
    }
    function add(id: string, label: string, graphic: string, select: () => Look, grade = '') {
      const button = document.createElement('button')
      button.className = 'ui-action'
      button.dataset.lookItem = id
      button.dataset.rarity = grade
      button.innerHTML = `<span aria-hidden="true">${graphic}</span><b>${label}</b>`
      button.onclick = () => {
        look = select()
        refresh()
      }
      choices.push({ button, selected: () => sameLook(select(), look) })
      shelf.append(button)
    }
    function hint(message: string) {
      const empty = document.createElement('p')
      empty.textContent = message
      shelf.append(empty)
    }
    if (tab === 'presets') {
      for (const set of outfits) {
        if (!owns(owned, set.look)) continue
        // Presets replace the coating and accessories, leaving independent effects intact.
        add(set.id, tr(lang, set.name), outfitIcons(set.look), () =>
          copyLook({ signature: look.signature, recall: look.recall, ...set.look }),
        )
      }
      if (!choices.length)
        hint(
          tx(
            lang,
            '在造型間集齊一套後，就能在這裡裝備。',
            'Unlock a complete set in the Wardrobe to equip it here.',
            '在造型间集齐一套后，就能在这里装备。',
          ),
        )
    } else {
      const piece = (id: Cosmetic | 'none') => {
        if (id !== 'none' && !owned.includes(id)) return
        const classic = tab === 'recall' && id === 'classic'
        const label = classic ? tx(lang, '經典回城', 'Classic Recall', '经典回城') : tr(lang, lookNames[id])
        const art = classic ? icon('recall') : cosmeticIcon(id)
        add(id, label, art, () => setPiece(look, tab, id), id === 'none' ? '' : rarity[id])
      }
      if (tab === 'skin') SKINS.forEach(piece)
      else if (tab === 'recall') RECALLS.forEach(piece)
      else if (tab === 'signature') {
        piece('none')
        if (signature) piece(signature)
        if (choices.length === 1)
          hint(
            tx(
              lang,
              '尚未擁有此英雄的專屬造型',
              'No Signature owned for this hero yet',
              '尚未拥有此英雄的专属造型',
            ),
          )
      } else {
        piece('none')
        SLOT_ITEMS[tab].forEach(piece)
      }
    }
    refresh()
    const active = shelf.querySelector<HTMLElement>('[aria-pressed=true]')
    if (active) active.scrollIntoView({ block: 'nearest' })
  }
  for (const [i, button] of buttons.entries()) {
    button.onclick = () => show(slots[i])
    button.onkeydown = (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      const step = event.key === 'ArrowRight' ? 1 : -1
      const next = buttons[(i + step + buttons.length) % buttons.length]
      next.focus()
      next.click()
    }
  }
  show('skin')
  return dialog
}
