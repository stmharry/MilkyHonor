import { adjustField } from '../fields.ts'
import { spatialLinks, type FocusBox } from './spatial.ts'
import type { Direction } from './pad-driver.ts'

// Combat and the market have their own bindings. Only the visible,
// modal part of the HUD participates in ordinary menu navigation.
export function currentSurface(page: string): HTMLElement | null {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
  if (dialogs.length) {
    const active = document.activeElement?.closest<HTMLDialogElement>('dialog[open]')
    return active ?? dialogs[dialogs.length - 1]
  }
  const panels = document.getElementById('panels')
  if (panels?.lastElementChild) {
    const overlays = panels.querySelectorAll<HTMLElement>(
      ':is([role="dialog"],[aria-modal="true"],[data-overlay]):not([aria-modal="false"],dialog)',
    )
    for (let i = overlays.length - 1; i >= 0; --i) if (visible(overlays[i])) return overlays[i]
    // A report can be mounted above an existing TV desk. Prefer the most
    // recently appended surface, even when the previous one is still mounted.
    for (let child: Element | null = panels.lastElementChild; child; child = child.previousElementSibling) {
      if (!(child instanceof HTMLElement) || child.matches('dialog,[hidden],[inert],[aria-hidden="true"]'))
        continue
      if (child.matches('.br-report,.bc-hud,.bd-desk,.bp,.aram-draft,.ml-lobby') || visible(child))
        return child
    }
  }
  if (page === 'battle')
    return document.querySelector('#match .mh-shade:not([hidden]) .mh-dialog[aria-modal="true"]')
  if (page === 'battlefields') return document.querySelector('#menu:not([hidden]) .battlefields')
  if (page === 'home') return document.querySelector('#menu:not([hidden])')
  return null
}

const interactive = [
  'button',
  'a[href]',
  'input:not([type="hidden"])',
  'textarea',
  'summary',
  '[role="button"]',
  '[role="tab"]',
  '[role="switch"]',
  '[tabindex="0"]',
].join(',')
const ignored = '[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],dialog:not([open])'
export const entry =
  'textarea,input:is(:not([type]),[type="text"],[type="number"],[type="tel"],[type="url"],[type="email"],[type="search"],[type="password"])'
export const adjustable = '[role="combobox"],[role="slider"]'
export const heroCenter = '#menu .hero-reel [data-step="0"]'
export const back =
  '[data-dismiss],button.close,.ml-qr-details button,[data-close],[data-back],.ml-head .ml-back,[data-exit],[data-aram-back],[data-report-back],[data-report-exit],[data-bc-exit],[data-cast-exit]'
export const primary =
  '[data-act=battlefields],.launch,[data-rematch],.ml-foot .ml-gold,.ml-actions .ml-gold,.ml-join .ml-jade,[data-confirm],[data-aram-start],[data-cast-join],[data-watch-next]'

function visible(node: HTMLElement) {
  if (node.matches(':disabled,[disabled]') || node.closest(ignored)) return false
  const style = getComputedStyle(node)
  if (style.visibility !== 'visible' || (!node.offsetParent && style.position !== 'fixed')) return false
  const rect = node.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}
export const controls = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(interactive)].filter(
    (node) => !node.matches('.hero-reel [data-step]:not([data-step="0"])') && visible(node),
  )

export function initial(list: HTMLElement[]): HTMLElement | undefined {
  for (const choice of [
    '[data-continue]',
    '.hub-maps [aria-pressed=true]',
    '.ml-join .ml-input',
    '[data-act=battlefields],.launch,[data-rematch],.ml-foot .ml-gold,[data-aram-start],[data-confirm]',
    '[aria-selected="true"],.tabs [aria-pressed="true"],[data-spell][aria-pressed="true"]',
    '[data-cast-voice],[data-bc-vision][aria-pressed="true"],[data-pad-check],.ml-actions .ml-gold',
    '[aria-pressed="true"],[aria-current="true"]',
    primary,
    back,
  ]) {
    const first = list.find((node) => node.matches(choice))
    if (first) return first
  }
  return list[0]
}

// A profile edit, locale change or network update can replace the entire
// subtree. Use stable action IDs, then the occurrence within an equal group.
export function identity(node: HTMLElement) {
  if (node.matches(heroCenter)) return 'hero-center'
  if (node.matches('.funds[data-meta]')) return 'funds'
  const action = [...node.attributes].find((a) => a.name.startsWith('data-') && a.name !== 'data-pad-focus')
  const label = action
    ? action.name + '=' + action.value
    : node.id || node.getAttribute('name') || node.classList[0] || node.getAttribute('type')
  return node.localName + ':' + label
}

function box(node: HTMLElement): FocusBox {
  const { left, top, width, height } = node.getBoundingClientRect()
  return {
    x: left + width / 2,
    y: top + height / 2,
    w: width,
    h: height,
    // Reserve horizontal input before building paths to the other controls.
    adjust: node.matches(adjustable) || node.matches(heroCenter),
  }
}

export function neighbour(list: HTMLElement[], node: HTMLElement, direction: Direction) {
  return list[spatialLinks(list.map(box))[list.indexOf(node)][direction]]
}

export const adjust = adjustField

export function activate(node: HTMLElement) {
  if (node.matches(entry)) node.focus({ preventScroll: true })
  else if (node.matches('[role="slider"]')) adjust(node, 1)
  else node.click()
}

export function tabs(list: HTMLElement[]) {
  for (const selector of [
    '.hub-maps [data-mode]',
    '[role="tab"]',
    '.tabs button',
    '[data-filter]',
    '[data-party]',
    '[data-bc-vision]',
    'header nav button[aria-pressed]',
    '[data-category]',
    '[data-group]',
  ]) {
    const rail = list.filter((node) => node.matches(selector))
    if (rail.length > 1) return rail
  }
  return []
}

function scrollable(node: HTMLElement, x: boolean) {
  return (
    (x ? node.scrollWidth > node.clientWidth + 1 : node.scrollHeight > node.clientHeight + 1) &&
    /auto|scroll/.test(x ? getComputedStyle(node).overflowX : getComputedStyle(node).overflowY)
  )
}
export function scrollMenu(root: HTMLElement, current: HTMLElement | undefined, dx: number, dy: number) {
  const x = Math.abs(dx) > Math.abs(dy)
  const scroll = (node: HTMLElement) => {
    if (!scrollable(node, x)) return false
    const before = x ? node.scrollLeft : node.scrollTop
    node.scrollBy({ left: x ? dx : 0, top: x ? 0 : dy, behavior: 'instant' })
    return (x ? node.scrollLeft : node.scrollTop) !== before
  }
  // Keep the tab rail and footer in place when reading the selected pane
  // with the right stick, even while focus is outside the pane.
  if (!x && root.matches('.preferences')) {
    const pane = root.querySelector<HTMLElement>('.pref-pane:not([hidden])')
    if (pane) {
      scroll(pane)
      return
    }
  }
  for (
    let node: HTMLElement | null = current ?? null;
    node && root.contains(node);
    node = node.parentElement
  )
    if (scroll(node)) return
  const regions = root.querySelectorAll<HTMLElement>(
    '.mh-board,.mh-skills,.mh-details,[data-scroll],.scroll,section,main,[role="log"],[tabindex="0"],.bp-content,.roster-grid,.ml-nearby',
  )
  for (const region of regions) if (!region.contains(current ?? null) && scroll(region)) return
}
