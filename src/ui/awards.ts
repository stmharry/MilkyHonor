import { tr, tx } from '../i18n.ts'
import type { Medal, Award } from '../meta/performance.ts'
import type { Lang, Words } from '../sim/types.ts'

type Prize = 'MVP' | 'SVP' | 'winner'
type Style = 'full' | 'row' | 'tiny'

const names: Record<Medal, Words> = {
  damage: ['輸出機器', 'Glass Cannon', '输出机器'],
  tank: ['銅牆鐵壁', 'Unkillable', '铜墙铁壁'],
  tower: ['拆塔狂魔', 'Tower Melter', '拆塔狂魔'],
  assist: ['團隊大腦', 'Assist Machine', '团队大脑'],
  first: ['一血首殺', 'First Blood', '一血首杀'],
  ace: ['團滅製造機', 'Ace', '团灭制造机'],
  legendary: ['超神連殺', 'Legendary', '超神连杀'],
}

export function medalName(lang: Lang, key: Medal): string {
  return tr(lang, names[key])
}

// Flat facets keep the glints sharp when small. No shared paint IDs, even with
// every player on screen or when a single crest is exported on its own.
function crown(gold: boolean) {
  const [shine, light, metal, bevel, shade, jewel, cut] = gold
    ? ['#fffde1', '#ffec95', '#ffbd38', '#cd7023', '#752f19', '#ff5747', '#af1035']
    : ['#ffffff', '#dbf8ff', '#a3c9e4', '#6386b9', '#2c426c', '#4cdfff', '#1754be']
  return `
    <path fill="${bevel}" stroke="${light}" stroke-width="2" stroke-linejoin="round"
      d="M2 12 15 21 24 3 33 21 46 12 40 38 24 44 8 38Z"/>
    <path fill="${metal}" d="M2 12 16 26 24 3 32 26 46 12 39 32 24 37 9 32Z"/>
    <path fill="${shine}" d="M2 12 15 21 11 26ZM15 21 24 3 24 20 17 28ZM33 21 46 12 37 26Z"/>
    <path fill="${light}" d="M2 12 11 26 9 32ZM24 3 33 21 31 28 24 20ZM46 12 40 32 37 26Z"/>
    <path fill="${shade}" d="M7 28 24 33 41 28 39 38 24 44 9 38Z"/>
    <path fill="${metal}" d="M8 31 24 35 40 31 39 36 24 41 9 36Z"/>
    <path fill="${shine}" d="M8 31 24 35 40 31 28 37 24 41 20 37 9 35Z"/>
    <path fill="${jewel}" stroke="${shade}" stroke-width="2" d="M24 15 32 26 24 37 16 26Z"/>
    <path fill="${cut}" d="M24 17 31 26 24 35 17 26 24 28Z"/>
    <path fill="${shine}" d="M17 26 24 17 22 24Z"/>
    <path fill="${light}" d="M1 12 4 8 7 12 4 16ZM41 12 44 8 47 12 44 16Z"/>`
}

const art: Record<Medal | Prize, string> = {
  MVP: crown(true),
  SVP: crown(false),
  // Duel cup, with a jade star cut into the bowl.
  winner: `
    <path fill="none" stroke="#ffdf83" stroke-width="4" d="M12 10H3Q3 26 19 26M36 10H45Q45 26 29 26"/>
    <path fill="#fbb338" stroke="#fff3af" stroke-width="2" d="M10 5H38Q38 26 27 30L28 37 36 40V44H12V40L20 37 21 30Q10 26 10 5Z"/>
    <path fill="#bb5f23" d="M37 7Q37 26 26 29L27 37 24 39V27Q33 24 37 7M13 41H35V44H13Z"/>
    <path fill="#fff6bf" d="M10 5H38V9H16L18 24Q12 19 10 5M21 31H24V37L13 40 21 36Z"/>
    <path fill="#086064" d="M24 9 27 15 34 16 29 21 30 27 24 24 18 27 19 21 14 16 21 15Z"/>
    <path fill="#31e4b6" d="M24 10V19L15 16 21 15ZM24 19 33 16 29 21 30 26Z"/>`,
  // A hot blade and the wake of its swing.
  damage: `
    <path fill="#fd5533" stroke="#ffcb6b" stroke-width="2" d="M4 24Q3 9 23 4L16 13 29 10 12 30ZM19 36 39 19 35 30 44 23Q40 41 21 42Z"/>
    <path fill="#ab2336" d="M4 24 16 13 12 26ZM21 40 35 30 29 38Z"/>
    <path fill="#ffd168" stroke="#622334" stroke-width="2" d="M3 39 15 27 20 32 8 45 3 45Z"/>
    <path fill="#fff9da" stroke="#ff7a33" stroke-width="2" d="M12 26 31 6 46 2 42 17 22 36Z"/>
    <path fill="#ff9c39" d="M17 31 45 3 41 16 22 35Z"/>
    <path fill="#ce3431" d="M19 32 41 16 22 35Z"/>
    <path fill="#ffcf49" stroke="#722335" stroke-width="2" d="M6 20 15 23 25 33 28 42 20 38 10 28Z"/>
    <path fill="#fff7bf" d="M7 21 15 24 25 34 18 31Z"/>`,
  tank: `
    <path fill="#f4c364" stroke="#fff4bf" stroke-width="2" d="M24 2 44 10 42 28Q38 39 24 46 10 39 6 28L4 10Z"/>
    <path fill="#b47135" d="M4 10 24 18 44 10 42 28 24 46 6 28Z"/>
    <path fill="#174379" stroke="#ffe091" stroke-width="2" d="M24 7 39 13 37 27Q34 34 24 40 14 34 11 27L9 13Z"/>
    <path fill="#279dec" d="M24 8 38 14 24 37 12 27 10 14Z"/>
    <path fill="#85ebff" d="M10 14 24 8V37L20 18Z"/>
    <path fill="#1660b6" d="M24 37 38 14 28 18Z"/>
    <path fill="#fffbe0" d="M24 9 28 18 36 20 28 23 24 36 20 23 12 20 20 18Z"/>`,
  tower: `
    <path fill="#e48543" stroke="#ffe4a2" stroke-width="2" d="M6 4H14V11H20V4H28V11H34V4H42V17L37 22 39 37 43 40V44H5V40L9 37 11 22 6 17Z"/>
    <path fill="#ffd47f" d="M6 4H14V11H20V4H27V17H6ZM11 22H24L20 37H9Z"/>
    <path fill="#a23a22" d="M6 17H42L37 22H11ZM30 22H37L39 37H32ZM6 40H42V44H6Z"/>
    <path fill="#68223c" d="M30 6 12 28H22L16 46 37 21H26Z"/>
    <path fill="#fff9ca" d="M34 3 21 22H32L14 46 21 28H10Z"/>
    <path fill="#ffb122" d="M14 46 21 28 32 22Z"/>`,
  assist: `
    <path fill="#3bd4ac" stroke="#cefff1" stroke-width="2" d="M24 44 7 27C-6 12 11-3 24 11 37-3 54 12 41 27Z"/>
    <path fill="#087d78" d="M3 14 24 30 45 14Q46 22 41 27L24 44 7 27Q2 22 3 14Z"/>
    <path fill="#0bb395" d="M24 11Q36 0 44 12L24 42Z"/>
    <path fill="#9fffe1" d="M4 15Q10 0 23 12L13 11 7 21Z"/>
    <path fill="#fffbd9" stroke="#086564" stroke-width="2" d="M20 11H28V19H36V27H28V35H20V27H12V19H20Z"/>
    <path fill="#ffd46b" d="M13 24H23V34H21V26H13ZM27 12V20H35V23H24V12Z"/>`,
  first: `
    <path fill="#fb3755" stroke="#ffd294" stroke-width="2" d="M24 2C22 10 7 18 7 29A17 17 0 0 0 41 29C41 18 26 10 24 2Z"/>
    <path fill="#b70d46" d="M24 4Q42 24 40 32L28 42 15 39 35 30Z"/>
    <path fill="#800f3b" d="M8 30Q24 43 40 30C39 49 9 49 8 30Z"/>
    <path fill="#ffad93" d="M10 29Q8 22 23 9L14 26Z"/>
    <path fill="#fffaca" d="M16 22 24 15H28V33H32V37H16V33H21V23L16 26Z"/>`,
  ace: `
    <path fill="#8951de" stroke="#e2afff" stroke-width="2" d="M1 10 24 18 47 10 43 23 37 26 42 27 30 40H18L6 27 11 26 5 23Z"/>
    <path fill="#c68bff" d="M2 11 10 22 17 24 12 14ZM46 11 38 22 31 24 36 14Z"/>
    <path fill="#fff4d1" stroke="#47236a" stroke-width="2.5" d="M24 4Q40 5 39 21L36 32 31 34 30 43H18L17 34 12 32 9 21Q8 5 24 4Z"/>
    <path fill="#c2a5ee" d="M24 6Q41 8 36 25L30 33 29 41H24L31 25 34 15ZM11 23 18 32 13 31Z"/>
    <path fill="#321849" d="M13 18 23 23Q22 31 15 27ZM35 18 25 23Q26 31 33 27ZM24 27 27 33H21ZM20 37H23V43H20ZM25 37H28V43H25Z"/>`,
  legendary: `
    <path fill="#f47626" stroke="#ffcb48" stroke-width="2" d="M2 9 15 16 13 7 24 16 35 7 33 16 46 9 42 27 36 26 39 35 31 33 24 46 17 33 9 35 12 26 6 27Z"/>
    <path fill="#a92935" d="M3 11 24 22 45 11 36 26 24 45 12 26Z"/>
    <path fill="#ffdf43" stroke="#873224" stroke-linejoin="round" stroke-width="2" d="M24 2 30 16 45 17 33 27 37 42 24 34 11 42 15 27 3 17 18 16Z"/>
    <path fill="#fffdd4" d="M24 3V23L5 18 18 16ZM24 23 44 17 33 27 36 41ZM24 23 24 34 12 41Z"/>
    <path fill="#ffa120" d="M24 23 37 41 24 34ZM24 23 12 41 15 27ZM24 23 30 16 44 17Z"/>`,
}

export function awardIcon(key: Medal | Prize, size = 24): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" stroke-linejoin="round">${art[key]}</svg>`
}

function prizeBadge(lang: Lang, key: Prize, style: Style) {
  const label = key === 'winner' ? tx(lang, '勝者', 'Winner', '胜者') : key
  const size = style === 'full' ? 30 : style === 'tiny' ? 16 : 20
  return `<b class="mh-crown" data-crown="${key}" role="img" title="${label}" aria-label="${label}">${awardIcon(key, size)}${style === 'tiny' ? '' : label}</b>`
}

export function crownBadge(lang: Lang, key: Prize): string {
  return prizeBadge(lang, key, 'row')
}

export function awardBadges(lang: Lang, a: Award, style: Style = 'row'): string {
  const prize = a.winner ? 'winner' : a.medal
  const score = a.rating.toFixed(1)
  const rating = tx(lang, '評分', 'Rating', '评分') + ' ' + score
  const size = style === 'full' ? 24 : style === 'tiny' ? 13 : 18
  const medals = a.medals
    .map((key) => {
      const name = medalName(lang, key)
      return `<b data-medal="${key}" role="img" title="${name}" aria-label="${name}">${awardIcon(key, size)}${style === 'full' ? name : ''}</b>`
    })
    .join('')
  return `<span class="mh-awards" data-style="${style}">
    <span class="mh-prize">${prize ? prizeBadge(lang, prize, style) : ''}<b data-rating="${score}" title="${rating}" aria-label="${rating}">${score}</b></span>
    ${medals ? `<span class="mh-medals">${medals}</span>` : ''}
  </span>`
}
