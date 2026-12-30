import type { Bridge } from '../../bridge.ts'
import { tr } from '../../i18n.ts'
import { heroes } from '../../sim/heroes.ts'
import { dummyName } from '../../sim/units.ts'
import { icon } from '../icons.ts'
import type { Unit } from '../../sim/types.ts'

// Only trusted SVG, translations and catalogue identifiers are interpolated directly.
export function escapeText(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function displayName(b: Bridge, u: Unit) {
  if (u.dummy) return tr(b.lang, dummyName)
  const names = u.hero && heroes[u.hero].name
  return escapeText(names && u.name === names[0] ? tr(b.lang, names) : u.name)
}

export function portrait(b: Bridge, u: Unit) {
  if (u.dummy) return icon('last', 32)
  if (!u.hero) return ''
  return `<img alt="" draggable="false" src="${escapeText(b.portrait(u.hero))}">`
}

export function label(node: HTMLElement, value: string | number) {
  if (node.textContent !== String(value)) node.textContent = String(value)
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}
