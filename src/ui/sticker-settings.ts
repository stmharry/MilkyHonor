import { tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { stickerIds, type StickerId, type StickerWheel } from '../sim/stickers.ts'
import type { Lang } from '../sim/types.ts'
import { toggle } from './fields.ts'
import { stickerArt } from './sticker-art.ts'
import { stickerName } from './sticker-words.ts'
import './sticker-settings.css'

export function stickerSettings(lang: Lang) {
  const t = (tw: string, en: string, cn = tw) => tx(lang, tw, en, cn)
  const auto = t('自動表情', 'Auto-emote', '自动表情')
  const wheel: StickerWheel = [...prefs.stickerWheel]
  const slotName = (i: number) => t(`第 ${i + 1} 格`, `Slot ${i + 1}`)
  const html = `
    <label class="pref-row">
      <span>${auto}<small id="prefs-emote-tip">${t(
        '拿下一血、團滅對手或獲勝時自動發送表情，冷卻中除外。',
        'Sends a sticker on first blood, an ace or victory unless on cooldown.',
        '拿下一血、团灭对手或获胜时自动发送表情，冷却中除外。',
      )}</small></span>
      ${toggle(auto, 'data-auto-emote aria-describedby="prefs-emote-tip"', prefs.autoEmote)}
    </label>
    <small class="pref-emote-hint">${t(
      '先選位置，再選表情。選擇已裝備的表情會交換位置。',
      'Pick a slot, then a sticker. Pick an equipped sticker to swap slots.',
      '先选位置，再选表情。选择已装备的表情会交换位置。',
    )}</small>
    <div class="pref-emotes">
      <div class="ui-segmented" role="group" aria-label="${t('已裝備', 'Equipped', '已装备')}">
        ${wheel.map((_, i) => `<button type="button" data-sticker-slot="${i}"><b>${i + 1}</b><span></span></button>`).join('')}
      </div>
      <div class="pref-stickers" role="group" aria-label="${t('選擇表情', 'Choose a sticker', '选择表情')}">
        ${stickerIds
          .map(
            (id) => `<button type="button" class="ui-action" data-sticker-choice="${id}">
          <b></b>${stickerArt(id, 48)}<span>${stickerName(lang, id)}</span>
        </button>`,
          )
          .join('')}
      </div>
    </div>`

  function bind(panel: HTMLDialogElement) {
    const toggleAuto = panel.querySelector<HTMLButtonElement>('[data-auto-emote]')!
    toggleAuto.onchange = () => {
      prefs.autoEmote = toggleAuto.ariaChecked === 'true'
      savePrefs()
    }

    const slots = [...panel.querySelectorAll<HTMLButtonElement>('[data-sticker-slot]')]
    const choices = [...panel.querySelectorAll<HTMLButtonElement>('[data-sticker-choice]')]
    let selected = 0
    function update() {
      slots.forEach((button, i) => {
        const id = wheel[i]
        button.ariaPressed = String(i === selected)
        if (button.value === id) return
        button.value = id
        button.ariaLabel = `${slotName(i)} · ${stickerName(lang, id)}`
        button.querySelector('span')!.innerHTML = stickerArt(id, 48)
      })
      choices.forEach((button, i) => {
        const id = stickerIds[i]
        const slot = wheel.indexOf(id)
        const name = stickerName(lang, id)
        button.ariaPressed = String(slot === selected)
        button.ariaLabel = slot < 0 ? name : `${name} · ${slotName(slot)}`
        button.querySelector('b')!.textContent = slot < 0 ? '' : String(slot + 1)
      })
    }
    function equip(id: StickerId) {
      if (wheel[selected] === id) return
      const other = wheel.indexOf(id)
      if (other >= 0) wheel[other] = wheel[selected]
      wheel[selected] = id
      prefs.stickerWheel = wheel
      savePrefs()
      update()
    }

    slots.forEach((button, i) => {
      button.onclick = () => {
        selected = i
        update()
      }
    })
    choices.forEach((button, i) => {
      button.onclick = () => equip(stickerIds[i])
    })

    const buttons = [...slots, ...choices]
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -slots.length,
      ArrowDown: slots.length,
    }
    buttons.forEach((button, i) => {
      button.onkeydown = (event) => {
        const step = steps[event.key]
        if (!step || event.altKey || event.metaKey || event.ctrlKey) return
        event.preventDefault()
        buttons[i + step]?.focus()
      }
    })
    update()
  }
  return { html, bind }
}
