import type { Item } from '../sim/items/catalog.ts'

export type StatTone =
  | 'ad'
  | 'apen'
  | 'as'
  | 'crit'
  | 'vamp'
  | 'ap'
  | 'mpen'
  | 'hp'
  | 'mp'
  | 'armor'
  | 'mr'
  | 'haste'
  | 'ms'
  | 'tenacity'
  | 'true'

type StatKey = keyof Item['bonus'] | 'interval'
const tones: Record<StatKey, StatTone> = {
  ad: 'ad',
  penetration: 'apen',
  percentPen: 'apen',
  attackSpeed: 'as',
  interval: 'as',
  crit: 'crit',
  critDamage: 'crit',
  lifesteal: 'vamp',
  spellVamp: 'vamp',
  ap: 'ap',
  magicPen: 'mpen',
  percentMagicPen: 'mpen',
  hp: 'hp',
  mp: 'mp',
  armor: 'armor',
  mr: 'mr',
  haste: 'haste',
  speed: 'ms',
  tenacity: 'tenacity',
}

export function statTone(key: StatKey): StatTone {
  return tones[key]
}

// Inline shapes keep the icons self-contained offline. The shared palette supplies currentColor.
const glyphs: Record<StatTone, string> = {
  ad:
    '<path d="m8 13 10-11 4-1-1 5-10 10Z"/>' +
    '<path fill="black" opacity=".24" d="m10 14 11-12-1 4-9 10Z"/>' +
    '<path opacity=".8" d="m5 11 8 8-2 1-3-2-4 5-3-3 5-5-2-2Z"/>',
  apen:
    '<path opacity=".6" d="M12 1q4 3 10 3l-1 9q-1 6-9 10-8-4-9-10L2 4q6 0 10-3Z"/>' +
    '<path d="m1 20 12-12-3-2 13-5-5 13-2-3L4 23Z"/>' +
    '<path fill="white" opacity=".78" d="M3 20 15 8l-2-2 9-4Z"/>',
  as:
    '<path d="M14 1H9L4 13h6L7 23l13-14h-8Z"/>' +
    '<path fill="white" opacity=".78" d="m12 9 2-8H9L6 9Z"/>' +
    '<path d="m17 3 5-1-3 5h-3ZM2 16h5l-4 4Z"/>',
  crit:
    '<path d="m13 0 2 8 7-4-4 7 6 3-8 1 3 8-7-6-6 6 1-8-7 1 6-5-5-6 8 3Z"/>' +
    '<path fill="white" opacity=".78" d="m12 6 1 5 5 2-6 1-2 4-1-6-2-2 4 1Z"/>',
  vamp:
    '<path d="M12 1C10 6 4 10 4 15a8 8 0 0 0 16 0c0-5-6-9-8-14Z"/>' +
    '<path fill="black" opacity=".35" d="m6 14 2-1 2 6 2-5 3-1 1 5 2-6 1 3q-2 7-7 7-5 0-6-8Z"/>' +
    '<path d="m7 13 4 1-1 6Zm10 0-4 1 1 6Z" fill="white" opacity=".78"/>',
  ap:
    '<circle cx="12" cy="10" r="8"/>' +
    '<path fill="black" opacity=".35" d="m12 3 5 7-5 7-5-7Z"/>' +
    '<path fill="white" opacity=".78" d="m12 4 1 5 3 1-3 1-1 4-1-4-3-1 3-1Z"/>' +
    '<path d="M2 12q10 14 20 0l-2 6-6 2 1 3H9l1-3-6-2Z"/>',
  mpen:
    '<path fill="none" stroke="currentColor" stroke-width="3" opacity=".65" d="M18 12a7 7 0 1 1-7-7"/>' +
    '<path d="m1 22 9-12 5-1 3-8 1 5 5 1-8 3-1 5L3 23Z"/>' +
    '<path fill="white" opacity=".85" d="m4 20 7-9 6-3-3 6Z"/>',
  hp:
    '<path d="M12 22 3 13C-4 5 6-2 12 6c6-8 16-1 9 7Z"/>' +
    '<path fill="white" opacity=".78" d="M10.5 8h3v3H17v3h-3.5v3h-3v-3H7v-3h3.5Z"/>',
  mp:
    '<path d="m12 1 9 7-3 10-6 5-6-5L3 8Z"/>' +
    '<path fill="white" opacity=".75" d="M3 8l9-7-3 7 3 15-6-5Z"/>' +
    '<path fill="black" opacity=".25" d="M21 8h-6l-3 15 6-5Z"/>',
  armor:
    '<path d="M12 1q4 3 10 3l-1 9q-1 6-9 10-8-4-9-10L2 4q6 0 10-3Z"/>' +
    '<path fill="black" opacity=".35" d="M12 4v15q6-3 6-7l1-5q-5-1-7-3Z"/>' +
    '<path fill="white" opacity=".78" d="M6 7q3 0 6-3l-2 4-3 6Z"/>',
  mr:
    '<path d="m12 1 9 5-2 10-7 7-7-7L3 6Z"/>' +
    '<path fill="black" opacity=".35" d="m12 4 6 4-1 6-5 6-5-6-1-6Z"/>' +
    '<path fill="white" opacity=".78" d="m12 5 1 5 4 1-4 2-1 5-1-5-4-2 4-1Z"/>',
  haste:
    '<path d="M4 2h16v3H4Zm0 17h16v3H4Z"/>' +
    '<path fill="none" stroke="currentColor" stroke-width="2" d="M6 4Q6 10 12 12Q18 14 18 20M18 4Q18 10 12 12Q6 14 6 20"/>' +
    '<path fill="white" opacity=".78" d="M8 7h8l-4 5ZM7 19l5-4 5 4Z"/>',
  ms:
    '<path d="M10 4h8l-1 9q6 2 6 6H6l4-8Z"/>' +
    '<path fill="white" opacity=".78" d="M2 2q9 1 12 7l-2 4-7-1 4-2Q4 9 2 6l6 1Q3 6 2 2ZM4 20h19v2H3Z"/>',
  tenacity:
    '<path fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" d="m7 12-3 3a3.5 3.5 0 0 0 5 5l3-3M17 12l3-3a3.5 3.5 0 0 0-5-5l-3 3"/>' +
    '<path fill="white" opacity=".85" d="M2 2l5 2v3H4Zm20 20-5-2v-3h3Z"/>',
  true:
    '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="3"/>' +
    '<path d="M11 0h2v7h-2Zm0 17h2v7h-2ZM0 11h7v2H0Zm17 0h7v2h-7Z"/>' +
    '<circle cx="12" cy="12" r="3" fill="white" opacity=".9"/>',
}

export function statIcon(tone: StatTone, size = 16): string {
  return `<svg class="ui-stat-icon" data-stat="${tone}" viewBox="0 0 24 24" aria-hidden="true" width="${size}" height="${size}" fill="currentColor">${glyphs[tone]}</svg>`
}
