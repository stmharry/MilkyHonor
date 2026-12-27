import { tr } from '../i18n.ts'
import { augments, capName, type Augment } from '../sim/augments.ts'
import type { Lang, Unit } from '../sim/types.ts'

// A single path per sigil keeps the same artwork legible on the stat rows.
const sigils: Record<Augment, string> = {
  goose: 'M21 6h-4a3 3 0 1 0-5 2q4 6-4 5L3 10q0 10 9 10 8 0 6-8l-1-6M5 16l5 1M15 5h.1',
  thorn: 'M4 5l8-3 8 3v7q-1 6-8 10-7-4-8-10zM12 17V8l-4 4m4-4 4 4M2 3l3 4m17-4-3 4',
  frost:
    'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l3-2-1-4M20 13l-3 2 1 4M4 13l3 2-1 4M20 11l-3-2 1-4',
  fountain: 'M12 2Q0 15 9 20a7 7 0 0 0 10-6Q19 11 12 2ZM9 14q0 3 3 3M2 6l3 3m17-3-2 3',
  shredder: 'M3 3l7 2 9 10-4 4L5 9zM12 21l9-9m-4 5 5 5M14 3v4m4 0 3-3',
  drift: 'M3 4h15l-6 6h8l-12 11 3-8H4l5-5H2m1 9h3M2 21h3',
  cheer: 'M3 10h5l10-6v14L8 14H3zM7 14l2 6h4l-3-5M21 8v6',
  colossus: 'M6 6h12v12H6zM3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M9 10h.2m5.6 0h.2m-6 4h6',
  micro: 'M3 8l5-5M3 3l5 5m13 0-5-5m5 0-5 5M3 16l5 5m-5 0 5-5m13 0-5 5m5 0-5-5M10 10h4v4h-4z',
  bomber: 'M10 7q-5 1-6 9 0 6 7 6t7-6q-1-7-6-9Zm2 0 1-4 3-1m2 4 3-2m-2 4 3 1M8 16l2-3 1 3 2-2',
  surge: 'M12 1l2 7 7-4-4 7 6 3-8 1-1 7-4-6-8 4 5-8-5-5 8 2z',
  overdrive: 'M4 13l8-10 8 10-8-5zM4 21l8-10 8 10-8-5z',
  chain: 'M3 6h6v6H3zM15 12h6v6h-6zM9 9h5l-4 6h5M6 2V1m12 21v1',
  barrier: 'M12 2 3 5v6q0 6 9 11 9-5 9-11V5zM8 12h8m-4-4v8',
  last: 'M12 21 4 13Q-2 3 8 4l4 4 4-4q10-1 4 9zM3 12h6l2-3 2 7 2-4h6',
  tempo: 'M2 17l5-6-5-6m7 12 5-6-5-6m7 12 5-6-5-6',
  hatter: 'M3 18q9 4 18 0M7 17 4 5q8-3 16 0l-3 12M7 13h10M12 6v5M10 8h4',
  blood: 'M20 16A10 10 0 0 1 8 3a10 10 0 1 0 12 13ZM16 3q-6 7 0 8 6-1 0-8Z',
  reload: 'M4 8a9 9 0 1 1 0 8M4 3v6h6M14 7l-4 6h5l-3 4',
  phantom: 'M4 4h4l8 9-3 3-9-8zM10 19l9-9m-4 5 6 6M11 3l8 8M3 12l8 8',
  comet: 'M12 10l9-8-4 12M4 9l8-6M2 15l6-6a7 7 0 1 1-6 6Zm4 1 3 2 2-4',
  refill: 'M4 8h12l-1 12H5zM16 10q8 0 3 5l-3 1M8 5V2m4 3V2M7 14h6m-3-3v6',
  bunker: 'M4 4h16v16H4zM8 12a4 4 0 1 1 8 0 4 4 0 0 1-8 0ZM12 8V6m0 12v-2M6 12h2m8 0h2',
}

export function sigil(id: Augment) {
  return `<svg class="ma-sigil" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${sigils[id]}"/></svg>`
}

export function capIcon() {
  return `<svg viewBox="0 0 40 40" class="ma-cappa" aria-hidden="true">
    <path fill="#472f57" stroke="#ffdb85" stroke-width="2" d="M8 8Q20 1 32 8l-3 20H11Z"/>
    <path fill="#8d61bc" d="M10 8q11-5 19-1l-4 16H13z"/>
    <path fill="#ffd368" d="M10 20q10 3 20 0l-1 7H11Z"/>
    <ellipse cx="20" cy="29" rx="18" ry="6" fill="#37223c" stroke="#ffdb85" stroke-width="2"/>
    <path fill="#55f3c0" d="m20 18 5 6-5 6-5-6z"/><path fill="#fff9ca" d="m29 1 2 5 6 2-6 2-2 5-2-5-6-2 6-2z"/>
    <path stroke="#caa3fe" stroke-linecap="round" stroke-width="2.2" d="m14 10 1 6"/></svg>`
}

export function paintLoadout(node: HTMLElement | null, u: Unit, l: Lang) {
  if (!node || !u.augments) return
  const key = u.hats + '|' + u.augments.join()
  if (key === node.dataset.kit) return
  node.dataset.kit = key
  const caps = tr(l, capName) + ' ×' + u.hats
  const caption = [caps, ...u.augments.map((id) => tr(l, augments[id].name))].join(' · ')
  node.setAttribute('aria-label', caption)
  node.title = caption
  node.innerHTML =
    `<span>${capIcon()}×${u.hats}</span>` +
    u.augments
      .map((id) => {
        const card = augments[id]
        const text = tr(l, card.name) + ' · ' + tr(l, card.desc)
        return `<span data-rank="${card.rank}" title="${text}" aria-label="${text}">${sigil(id)}</span>`
      })
      .join('')
}
