import { tr, tx } from '../i18n.ts'
import {
  lookNames,
  lookTabs,
  outfits,
  owns,
  rarity,
  setPiece,
  slotNames,
  type LookTab,
} from '../meta/cosmetics.ts'
import { pin, tint } from '../meta/graphics.ts'
import type { Profile } from '../meta/profile.ts'
import { heroes } from '../sim/heroes.ts'
import { copyLook, lookItems, sameLook } from '../sim/looks.ts'
import { SKINS, SLOT_ITEMS, SLOTS, type HeroId, type Lang, type Look } from '../sim/types.ts'
import { promptBox } from './dialog.ts'
import './quick-look.css'
import '../meta/progression.css'

function outfitIcons(look: Look) {
  return tint(look.skin ?? 'classic') + SLOTS.map((slot) => pin(look[slot] ?? 'none')).join('')
}

// Keep the underlying draft mounted. Only the Apply gesture may persist a change,
// and it can only equip pieces already unlocked in the full wardrobe.
export function quickLook(hero: HeroId, lang: Lang, profile: Profile) {
  let look = copyLook(profile.loadout(hero))
  const title = tr(lang, heroes[hero].name) + ' · ' + tx(lang, '造型', 'Looks')
  const tabs = lookTabs
    .map((tab) => `<button class="ui-action" data-look-slot="${tab}">${tr(lang, slotNames[tab])}</button>`)
    .join('')
  const dialog = promptBox(
    title,
    `
    <nav class="tabs ui-segmented">${tabs}</nav>
    <div class="quick-pieces"></div>
    <footer>
      <div class="quick-current" role="status"></div>
      <button class="ui-btn--primary" data-look-apply>${tx(lang, '裝備', 'Equip', '装备')}</button>
    </footer>`,
    'quick-look',
  )
  dialog.dataset.quickLook = ''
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
    for (const button of buttons) button.setAttribute('aria-pressed', String(tab === button.dataset.lookSlot))
    shelf.replaceChildren()
    shelf.scrollTop = 0
    shelf.classList.toggle('quick-sets', tab === 'presets')
    const choices: { button: HTMLButtonElement; selected: () => boolean }[] = []
    function refresh() {
      for (const { button, selected } of choices) button.setAttribute('aria-pressed', String(selected()))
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
    if (tab === 'presets') {
      for (const set of outfits) {
        if (owns(owned, set.look))
          add(set.id, tr(lang, set.name), outfitIcons(set.look), () => copyLook(set.look))
      }
      if (!choices.length) {
        const empty = document.createElement('p')
        empty.textContent = tx(
          lang,
          '在造型間集齊一套後，就能在這裡裝備。',
          'Unlock a complete set in the Wardrobe to equip it here.',
          '在造型间集齐一套后，就能在这里装备。',
        )
        shelf.append(empty)
      }
    } else if (tab === 'skin') {
      for (const id of SKINS) {
        if (owned.includes(id))
          add(id, tr(lang, lookNames[id]), tint(id), () => setPiece(look, tab, id), rarity[id])
      }
    } else {
      add('none', tr(lang, lookNames.none), pin('none'), () => setPiece(look, tab, 'none'))
      for (const id of SLOT_ITEMS[tab]) {
        if (owned.includes(id))
          add(id, tr(lang, lookNames[id]), pin(id), () => setPiece(look, tab, id), rarity[id])
      }
    }
    refresh()
    const active = shelf.querySelector<HTMLElement>('[aria-pressed=true]')
    if (active) active.scrollIntoView({ block: 'nearest' })
  }
  for (const [i, button] of buttons.entries()) {
    button.onclick = () => show(lookTabs[i])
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
