import type { MasteryLevel } from '../career.ts'
import { tr } from '../i18n.ts'
import type { Lang, Words } from '../sim/types.ts'

const names: Record<MasteryLevel, Words> = {
  1: ['翡翠新手', 'Emerald Novice', '翡翠新手'],
  2: ['藍寶石熟手', 'Sapphire Adept', '蓝宝石熟手'],
  3: ['紫水晶專家', 'Amethyst Expert', '紫水晶专家'],
  4: ['耀金大師', 'Radiant Gold Master', '耀金大师'],
}

export function masteryTitle(lang: Lang, level: MasteryLevel): string {
  return `Lv.${level} · ${tr(lang, names[level])}`
}

// Cut the numerals into the artwork so they stay legible at 18px without font
// metrics or hinting. Solid facets need no shared paint IDs in a full roster.
const crests: Record<MasteryLevel, string> = {
  // Emerald cut with clipped corners.
  1: `
    <path fill="#19cb91" stroke="#abffe0" stroke-width="2" d="M15 4H33L41 12V34L31 44H17L7 34V12Z"/>
    <path fill="#058777" d="M7 34 14 29H34L41 12V34L31 44H17Z"/>
    <path fill="#7bffbb" d="M7 12 15 4H33L30 11 13 15ZM17 44 14 32 24 38 31 44Z"/>
    <path fill="#edfff3" d="M7 12 15 4 12 14 7 24ZM15 4H33L29 7Z"/>
    <path fill="#034943" d="M17 10H31L36 15V32L30 38H18L12 32V15Z"/>
    <path fill="#f2fff0" d="M16 19 23 14H27V29H32V34H16V29H21V21L16 25Z"/>`,
  // Sapphire shield with swept fins and a split keel.
  2: `
    <path fill="#278dff" stroke="#b9f5ff" stroke-width="2" d="M24 2 38 9 46 6 41 26 35 37 24 46 13 37 7 26 2 6 10 9Z"/>
    <path fill="#164fbd" d="M2 6 15 18 13 37 7 26ZM46 6 41 26 35 37 32 18ZM13 37H35L24 46Z"/>
    <path fill="#5edfff" d="M2 6 14 11 11 22ZM46 6 37 22 34 11ZM7 26 24 39V46L13 37Z"/>
    <path fill="#e2ffff" d="M2 6 10 9 24 2 19 9 11 14ZM46 6 40 16 38 9ZM24 46V39L35 36Z"/>
    <path fill="#08285f" d="M24 7 38 14 36 34 24 40 12 34 10 14Z"/>
    <path fill="#f2fcff" d="M15 19Q16 13 24 13C32 13 35 20 29 25L24 29H32V34H16V30L25 22C29 18 22 16 20 21Z"/>`,
  // A crown of three amethyst points over a hanging crystal.
  3: `
    <path fill="#ac61ff" stroke="#f7cbff" stroke-width="2" d="M2 8 15 13 24 2 33 13 46 8 40 29 43 33 32 38 24 46 16 38 5 33 8 29Z"/>
    <path fill="#6533ba" d="M2 8 13 20 8 29ZM46 8 40 29 35 20ZM5 33 24 31 43 33 32 38 24 46 16 38Z"/>
    <path fill="#e49dff" d="M2 8 15 13 13 22ZM24 2 33 13H24ZM46 8 38 23 33 13ZM5 33 16 29 24 46 16 38Z"/>
    <path fill="#fff2ff" d="M2 8 15 13 10 16ZM15 13 24 2V10ZM33 13 46 8 38 16ZM24 46V37L32 38Z"/>
    <path fill="#381561" d="M24 9 38 16 36 33 24 40 12 33 10 16Z"/>
    <path fill="#fff6ff" d="M15 17Q18 13 24 13C32 13 35 20 29 24C36 27 32 36 24 36Q18 36 15 32L19 28C22 33 30 30 25 27L21 26V22C31 22 25 14 19 21Z"/>`,
  // A sunburst with a polished gold bezel.
  4: `
    <path fill="#ffb624" stroke="#fff2a0" stroke-width="2" d="M24 1 30 10 42 6 38 18 47 24 38 30 42 42 30 38 24 47 18 38 6 42 10 30 1 24 10 18 6 6 18 10Z"/>
    <path fill="#d17113" d="M24 1 30 10 24 18ZM42 6 38 18 31 17ZM47 24 38 30 34 24ZM42 42 30 38 31 31ZM24 47 18 38 24 32ZM6 42 10 30 17 31ZM1 24 10 18 14 24ZM6 6 18 10 17 17Z"/>
    <path fill="#fffad2" d="M24 1V16L18 10ZM42 6 31 17 30 10ZM47 24H33L38 18ZM42 42 31 31 38 30ZM24 47V32L30 38ZM6 42 17 31 18 38ZM1 24H15L10 30ZM6 6 17 17 10 18Z"/>
    <circle cx="24" cy="24" r="16" fill="#612707" stroke="#ffce39" stroke-width="3"/>
    <path fill="#88410d" d="M9.5 24a14.5 14.5 0 0 1 29 0L24 29Z"/>
    <path fill="#fffde2" d="M6.5 24A17.5 17.5 0 0 1 24 6.5L17 11Q11 14 6.5 24ZM24 41.5 31 37Q37 34 41.5 24A17.5 17.5 0 0 1 24 41.5Z"/>
    <path fill="#fffbd3" d="M24 13H31V26H34V31H31V35H25V31H14V26ZM25 20 20 26H25Z" fill-rule="evenodd"/>`,
}

export function masteryCrest(lang: Lang, level: MasteryLevel): string {
  const title = masteryTitle(lang, level)
  return `<span class="mastery-crest" data-mastery-level="${level}" role="img" title="${title}" aria-label="${title}">
    <svg viewBox="0 0 48 48" aria-hidden="true" stroke-linejoin="round">${crests[level]}</svg>
  </span>`
}
