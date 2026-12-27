import { tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { icon } from './icons.ts'
import { nextOption, rangeStep } from './control/spatial.ts'

// Values and labels come from the game's catalogues. Decorations are trusted
// SVG or an already escaped portrait. No profile or room text is interpolated.
export type Choice = { value: string; label: string; mark?: string; lang?: string; detail?: string }
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
const emit = (el: HTMLElement, type: string) => el.dispatchEvent(new Event(type, { bubbles: true }))

export function picker(label: string, attrs: string, choices: Choice[], value: string, face = '') {
  const current = choices.find((c) => c.value === value) ?? choices[0]
  const options = choices
    .map(
      (c) => `<button type="button" tabindex="-1" role="option" value="${escape(c.value)}"
    aria-selected="${c === current}" ${c.lang ? `lang="${c.lang}"` : ''}>
    ${c.mark ?? ''}<span>${escape(c.label)}${c.detail ? `<small>${escape(c.detail)}</small>` : ''}</span><i aria-hidden="true">${icon('check', 18)}</i>
  </button>`,
    )
    .join('')
  return `<button class="game-picker${face ? ' music-choice' : ''}" type="button" role="combobox" aria-haspopup="listbox"
    aria-expanded="false" aria-label="${escape(label)}" value="${escape(current.value)}" ${attrs}>
    ${face || `<span class="field-value">${escape(current.label)}</span>`}<template>${options}</template>
  </button>`
}

export const isPicker = (el: EventTarget | null): el is HTMLButtonElement & { role: 'combobox' } =>
  el !== null && el instanceof HTMLButtonElement && el.matches('.game-picker')
const choices = (trigger: HTMLButtonElement) => [
  ...trigger.querySelector('template')!.content.querySelectorAll<HTMLButtonElement>('[role=option]'),
]

export function showChoice(trigger: HTMLButtonElement, value: string) {
  if (trigger.value === value) return
  const options = choices(trigger)
  const option = options.find((el) => el.value === value)
  if (!option) return
  trigger.value = value
  for (const el of options) el.setAttribute('aria-selected', String(el === option))
  const text = trigger.querySelector('.field-value')
  if (text) text.textContent = option.querySelector('span')!.firstChild?.textContent ?? ''
}
function commit(trigger: HTMLButtonElement, value: string) {
  if (trigger.value === value || !trigger.isConnected || trigger.disabled) return
  const scope = trigger.closest('dialog') || document
  const restore = document.activeElement === trigger && trigger.name
  showChoice(trigger, value)
  emit(trigger, 'input')
  emit(trigger, 'change')
  // The draft and home scene can replace the entire row on a change.
  if (restore && !trigger.isConnected && document.activeElement === document.body) {
    scope
      .querySelector<HTMLElement>(`.game-picker[name="${CSS.escape(restore)}"]`)
      ?.focus({ preventScroll: true })
  }
}

let dismiss: (() => void) | undefined
export const dismissPicker = () => dismiss?.()

function openPicker(trigger: HTMLButtonElement, step = 0) {
  if (trigger.disabled || !trigger.isConnected) return
  dismissPicker()
  const owner = trigger.closest('dialog')
  const label = trigger.getAttribute('aria-label')!
  const popup = document.createElement('dialog')
  popup.className = 'field-popup'
  popup.setAttribute('aria-label', label)
  popup.innerHTML = `<div class="field-sheet">
    <header><strong>${escape(label)}</strong>
    <button class="ui-close" data-dismiss aria-label="${tx(prefs.lang, '關閉', 'Close', '关闭')}">${icon('close', 20)}</button></header>
    <div id="field-options" role="listbox" aria-label="${escape(label)}" class="scroll"></div></div>`
  const list = popup.querySelector<HTMLElement>('[role=listbox]')!
  list.append(trigger.querySelector('template')!.content.cloneNode(true))
  const sheet = popup.firstElementChild as HTMLElement
  const items = [...list.querySelectorAll<HTMLButtonElement>('[role=option]')]
  const grid = trigger.hasAttribute('data-hero-grid')
  let columns = 1
  if (grid) sheet.classList.add('hero-grid')
  const realign = () => {
    if (!trigger.isConnected || (owner && !owner.open)) return close()
    const bounds = trigger.getBoundingClientRect()
    const inset = getComputedStyle(popup)
    const top = parseFloat(inset.paddingTop),
      left = parseFloat(inset.paddingLeft)
    const right = popup.clientWidth - parseFloat(inset.paddingRight)
    const bottom = popup.clientHeight - parseFloat(inset.paddingBottom)
    if (grid) {
      const width = Math.min(right - left, 980)
      columns = Math.max(2, Math.min(5, Math.floor(width / 133)))
      list.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`
      sheet.style.width = width + 'px'
      sheet.style.maxHeight = bottom - top + 'px'
      sheet.style.left = left + (right - left - width) / 2 + 'px'
      sheet.style.top = top + (bottom - top - sheet.offsetHeight) / 2 + 'px'
      if (list.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: 'nearest' })
      return
    }
    const width = Math.min(
      right - left,
      Math.max(bounds.width, Math.min(360, Math.max(252, popup.clientWidth * 0.26))),
    )
    const below = bottom - bounds.bottom - 6
    const above = bounds.top - 6 - top
    sheet.style.width = width + 'px'
    const preferred = Math.min(460, bottom - top)
    const natural = Math.min(preferred, 58 + items.length * 48)
    const room = Math.max(above, below)
    // Float a long list when the anchor would otherwise leave fewer
    // than five visible rows. Lanes then fit in full on short phones.
    const float = room < Math.min(300, natural)
    const up = below < natural && above > below
    sheet.style.maxHeight = (float ? preferred : Math.min(preferred, room)) + 'px'
    sheet.style.left =
      Math.max(left, Math.min(bounds.left + bounds.width / 2 - width / 2, right - width)) + 'px'
    const y = float
      ? top + (bottom - top - sheet.offsetHeight) / 2
      : up
        ? bounds.top - sheet.offsetHeight - 6
        : bounds.bottom + 6
    sheet.style.top = Math.max(top, Math.min(y, bottom - sheet.offsetHeight)) + 'px'
    if (list.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: 'nearest' })
  }
  const focus = (at: number) => {
    const next = items[(at + items.length) % items.length]
    for (const item of items) item.tabIndex = item === next ? 0 : -1
    next.focus({ preventScroll: true })
    next.scrollIntoView({ block: 'nearest' })
  }
  const observer = new MutationObserver(() => {
    if (!trigger.isConnected || (owner && !owner.open)) close()
  })
  function close() {
    if (dismiss !== close) return
    dismiss = undefined
    observer.disconnect()
    window.removeEventListener('resize', realign)
    window.removeEventListener('pagehide', close)
    owner?.removeEventListener('close', close)
    trigger.setAttribute('aria-expanded', 'false')
    trigger.removeAttribute('aria-controls')
    list.removeAttribute('id')
    popup.inert = true
    if (popup.open) popup.close()
    // Release the modal immediately. Only keep its outgoing paint for the
    // short fade in browsers that support discrete transitions.
    const outgoing = popup.getAnimations()
    if (outgoing.length)
      void Promise.allSettled(outgoing.map((anim) => anim.finished)).then(() => popup.remove())
    else popup.remove()
    if (trigger.isConnected && (!owner || owner.open)) trigger.focus({ preventScroll: true })
  }
  dismiss = close
  trigger.setAttribute('aria-expanded', 'true')
  trigger.setAttribute('aria-controls', list.id)
  popup.oncancel = (event) => {
    event.preventDefault()
    close()
  }
  popup.onclose = close
  popup.onclick = (e) => {
    const target = e.target as Element
    if (target === popup || target.closest('[data-dismiss]')) return close()
    const option = target.closest<HTMLButtonElement>('[role=option]:enabled')
    if (!option) return
    close()
    commit(trigger, option.value)
  }
  popup.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
      return
    }
    if (!arrows.includes(e.key) && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    e.stopPropagation()
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const stride = e.key === 'ArrowDown' || e.key === 'ArrowUp' ? columns : 1
    focus(
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : at + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? stride : -stride),
    )
  }
  document.body.append(popup)
  popup.showModal()
  realign()
  focus(
    Math.max(
      0,
      items.findIndex((c) => c.value === trigger.value),
    ) + step,
  )
  observer.observe(document.body, { childList: true, subtree: true })
  owner?.addEventListener('close', close)
  window.addEventListener('resize', realign)
  window.addEventListener('pagehide', close)
}

export function toggle(label: string, attrs: string, active: boolean, disabled = false) {
  return `<button type="button" role="switch" aria-label="${escape(label)}" aria-checked="${active}"
    class="game-switch" ${attrs} ${disabled ? 'disabled' : ''}><i></i></button>`
}
export function volume(label: string, key: 'music' | 'effects', value: number) {
  return `<div class="pref-volume"><span>${escape(label)}</span>
    <div class="game-slider" role="slider" tabindex="0" aria-label="${escape(label)}"
      data-level="${key}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"
      aria-valuetext="${value}%" style="--value:${value}%"><i></i></div>
    <output aria-hidden="true">${value}%</output></div>`
}
function slide(node: HTMLElement, value: number) {
  const n = Math.min(100, Math.max(0, Math.round(value)))
  if (!Number.isFinite(n) || node.getAttribute('aria-valuenow') === String(n)) return
  node.style.setProperty('--value', n + '%')
  node.setAttribute('aria-valuenow', String(n))
  node.setAttribute('aria-valuetext', n + '%')
  node.parentElement!.querySelector('output')!.textContent = n + '%'
  emit(node, 'input')
}
export function adjustField(node: HTMLElement, step: number) {
  if (isPicker(node)) {
    const options = choices(node)
    const at = options.findIndex((o) => o.value === node.value)
    commit(
      node,
      options[
        nextOption(
          options.map((o) => !o.disabled),
          at,
          step,
        )
      ].value,
    )
  } else if (node.matches('.game-slider')) {
    slide(node, rangeStep(0, 100, 1, Number(node.getAttribute('aria-valuenow')), step))
    emit(node, 'change')
  }
}

export function installFields() {
  document.addEventListener(
    'click',
    (e) => {
      const button = (e.target as Element)?.closest<HTMLButtonElement>('.game-picker,.game-switch')
      if (!button || button.disabled) return
      e.stopPropagation()
      if (isPicker(button)) openPicker(button)
      else {
        button.setAttribute('aria-checked', String(button.getAttribute('aria-checked') !== 'true'))
        emit(button, 'input')
        emit(button, 'change')
      }
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      const target = e.target
      if (!(target instanceof HTMLElement) || e.isComposing || e.ctrlKey || e.metaKey) return
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1
      if (isPicker(target) && arrows.includes(e.key)) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') openPicker(target, -delta)
        else adjustField(target, delta)
      } else if (target.matches('.game-slider')) {
        if (arrows.includes(e.key)) adjustField(target, delta)
        else if (e.key === ' ' || e.key === 'Enter') adjustField(target, 1)
        else if (e.key === 'Home' || e.key === 'End') {
          slide(target, e.key === 'Home' ? 0 : 100)
          emit(target, 'change')
        } else return
      } else if (target.matches('.game-switch') && arrows.includes(e.key)) {
        if (delta > 0 !== (target.getAttribute('aria-checked') === 'true')) target.click()
      } else return
      e.preventDefault()
      e.stopPropagation()
    },
    true,
  )
  document.addEventListener(
    'pointerdown',
    (e) => {
      const slider = (e.target as Element)?.closest<HTMLElement>('.game-slider')
      if (!slider || e.button !== 0 || slider.hasAttribute('data-drag')) return
      e.preventDefault()
      const id = e.pointerId
      const move = (event: PointerEvent) => {
        if (event.pointerId !== id) return
        const track = slider.firstElementChild!.getBoundingClientRect()
        slide(slider, (100 * (event.clientX - track.left)) / Math.max(1, track.width))
      }
      const finish = (event: PointerEvent) => {
        if (event.pointerId !== id) return
        delete slider.dataset.drag
        slider.removeEventListener('pointermove', move)
        slider.removeEventListener('lostpointercapture', finish)
        emit(slider, 'change')
      }
      slider.focus({ preventScroll: true })
      slider.setPointerCapture(id)
      slider.dataset.drag = String(id)
      slider.addEventListener('pointermove', move)
      slider.addEventListener('lostpointercapture', finish)
      move(e)
    },
    true,
  )
}
