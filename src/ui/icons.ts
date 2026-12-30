import {
  blade,
  coin,
  comet,
  crescent,
  dot,
  gem,
  gold,
  ink,
  iris,
  jade,
  lake,
  lime,
  line,
  metal,
  mirror,
  path,
  place,
  ring,
  rose,
  ruby,
  shield,
  shock,
  star,
  steel,
  white,
} from './icons/enamel.ts'
import { abilities } from './icons/abilities.ts'
import { equipment } from './icons/equipment.ts'

const brass = '#f9ce72'
const outline = (d: string) => line(d, 'currentColor', 4.5)
const arc = (r: number) => outline(`M32 ${32 - r}a${r} ${r} 0 1 0 0 ${2 * r}a${r} ${r} 0 1 0 0 -${2 * r}`)
const point = path('M32 3 38 17 35 42H29L26 17ZM19 38 32 41 45 38 43 45 35 46V57H29V46L21 45Z')
const tower =
  path('M11 9H21V18H27V9H37V18H43V9H53V26L46 32 49 49H15L18 32 11 26ZM10 53H54V59H10Z') +
  path('M32 23 39 33 32 43 25 33Z', ink) +
  star(32, 33, 7, brass)
const crown =
  path('M5 16 21 28 32 9 43 28 59 16 51 45H13ZM14 49H50V55H14Z') +
  path('M32 23 39 34 32 42 25 34Z', ink) +
  star(32, 33, 7, brass)
const head = dot(32, 18, 10) + path('M13 54Q13 33 32 33T51 54Z')
const speaker = path('M5 23H16L31 10V54L16 41H5Z')
const arrow = line('M39 11 18 32 39 53', 'currentColor', 7)
const bag = outline('M13 22H51L56 55H8ZM22 27V18A10 10 0 0 1 42 18V27') + star(32, 39, 10, brass)
const navigation = {
  account: head,
  close: line('M14 14 50 50M50 14 14 50', 'currentColor', 7),
  settings:
    path(
      'M26 4H38L40 12 46 15 54 13 60 24 54 30V35L60 41 54 51 45 49 40 52 38 60H26L24 52 19 49 10 51 4 41 10 35V30L4 24 10 13 18 15 24 12ZM32 18A14 14 0 1 0 32 46A14 14 0 1 0 32 18Z'
    ) + star(32, 32, 11, brass),
  sound: speaker + outline('M40 22Q50 32 40 42M48 13Q67 32 48 51'),
  skip: path('M10 11L43 32 10 53ZM46 11H54V53H46Z', 'currentColor'),
  mute: speaker + line('M40 24 56 40M56 24 40 40', brass),
  exit: outline('M30 9H10V55H30M23 32H55L43 19M55 32 43 45'),
  shop:
    path('M6 24 13 8H51L58 24Q56 39 45 29Q39 38 32 29Q25 38 19 29Q8 39 6 24Z') +
    outline('M12 37V55H52V37') +
    path('M26 55V40H38V55', brass),
  coin,
  score: path('M8 28H20V55H8ZM26 17H38V55H26ZM44 35H56V55H44Z') + star(32, 9, 7, brass),
  lock: line('M19 30V20A13 13 0 0 1 45 20V30') + path('M11 26H53V56H11ZM32 33 26 39 30 50H34L38 39Z'),
  duel:
    place(point, 32, 32, 1.12, 45) +
    line('M19 19 44 44', ink, 14) +
    place(point, 32, 32, 1.12, -45) +
    star(32, 32, 7, brass),
  classic: outline('M8 41V10H39M25 54H56V23M15 49 49 15') + dot(11, 53, 7, brass) + dot(53, 11, 7, brass),
  gallery: path('M32 1 45 14 32 27 19 14ZM1 32 14 19 27 32 14 45ZM37 32 50 19 63 32 50 45ZM32 37 45 50 32 63 19 50Z'),
  ranked: crown,
  room: mirror(place(head, 14, 35, 0.62)) + line('M18 52Q18 35 32 35T46 52', ink, 11) + head,
  share: outline('M48 12 14 32 48 52') + dot(48, 12, 9, brass) + dot(14, 32, 10) + dot(48, 52, 9, brass),
  play: path('M17 7 57 32 17 57Z'),
  back: arrow + line('M21 32H56', 'currentColor', 7),
  left: arrow,
  right: place(arrow, 32, 32, 1, 180),
  clash: line('M10 50V13H48', 'currentColor', 9) + path('M11 57 57 11V22L22 57Z', brass),
  mid: line('M12 52 52 12', 'currentColor', 9) + path('M7 34V7H34L28 13H13V28ZM57 30V57H30L36 51H51V36Z', brass),
  farm: line('M54 14V51H16', 'currentColor', 9) + path('M53 7 7 53V42L42 7Z', brass),
  jungle: mirror(path('M29 56Q9 49 6 18Q22 24 25 38L17 32Z')) + path('M32 50Q17 21 32 4Q47 21 32 50Z', brass),
  roam: mirror(path('M29 36Q24 17 4 12L10 26 19 30 10 29 16 38 24 40 18 42 29 51Z')) + star(32, 24, 13, brass),
  crystal: path('M32 4 48 25 32 56 16 25ZM4 23 28 58 9 45ZM60 23 36 58 55 45Z') + path('M32 4V56L48 25Z', brass),
  tower,
  skull: path(
    'M19 54V45Q7 42 8 28C10 -2 54 -2 56 28Q57 42 45 45V54L39 58V51H35V59H29V51H25V58ZM15 26Q16 44 28 35V31ZM49 26 36 31V35Q48 44 49 26ZM32 36 28 45H36Z'
  ),
  shield: path('M32 5Q44 12 54 12Q56 44 32 59Q8 44 10 12Q20 12 32 5ZM32 12 16 17Q16 39 32 51Z'),
  sword: place(point, 32, 32, 1.12, 45),
  star: path('M32 4 40 22 60 25 45 39 49 59 32 49 15 59 19 39 4 25 24 22Z', brass),
  rune: outline('M32 5 54 21 46 48 32 58 18 48 10 21Z') + star(32, 30, 16, brass),
  bag,
  wardrobe: outline('M21 9 6 21 12 33 19 29V55H45V29L52 33 58 21 43 9Q32 26 21 9Z') + star(32, 34, 10, brass),
  check: line('M9 32 25 48 55 15', 'currentColor', 8),
  plus: line('M11 32H53M32 11V53', 'currentColor', 6),
  minus: line('M11 32H53', 'currentColor', 6),
  info: arc(24) + dot(32, 20, 3.5, brass) + line('M32 30V45', 'currentColor', 6),
  save: outline('M10 36V53H54V36M32 8V40L20 28M32 40 44 28'),
  load: outline('M10 36V53H54V36M32 41V9L20 21M32 9 44 21'),
  fullscreen: mirror(line('M10 24V10H24M10 40V54H24')),
  help: arc(24) + outline('M23 24C23 12 42 13 41 24 41 31 32 30 32 37') + dot(32, 46, 3, brass),
  eye: outline('M5 32Q32 -5 59 32Q32 69 5 32Z') + dot(32, 32, 10) + dot(35, 29, 3, ink),
  clock: arc(24) + line('M32 17V33L43 40'),
  pause: path('M14 11H26V53H14ZM38 11H50V53H38Z'),
  heart: path('M32 56C-23 23 21 -6 32 19C43 -6 87 23 32 56Z'),
}
const combat = {
  attack: place(crescent(gold), 31, 32, 1, -12) + place(blade(steel), 33, 32, 1.16, 45) + star(44, 12, 8),
  last:
    arc(21) +
    mirror(path('M3 29H17V35H3Z', gold[3])) +
    path('M29 4H35V17H29ZM29 47H35V60H29Z', gold[3]) +
    gem(ruby, 32, 32, 11),
  push: `<g color="${gold[3]}">${place(tower, 32, 30, 0.86)}</g>` + mirror(path('M7 29 29 47 29 58 9 42Z', ruby[2])),
  active: place(shield(iris), 32, 32, 1, 0) + gem(jade, 32, 30, 15),
  heal:
    mirror(path('M31 58Q5 51 5 26L18 36 10 35 29 48Z', jade[2])) +
    metal(
      lime,
      'M24 6H40V19H53V35H40V48H24V35H11V19H24Z',
      'M11 35 24 29 34 31 53 19V35H40V48H24L30 35Z',
      'M24 6H40L34 12H29V23H16L11 19H24Z',
      'M24 6H40L24 10Z'
    ) +
    star(31, 26, 10),
  recall:
    ring(lake) +
    path('M32 4 53 22 46 25 46 41 36 43 36 30H28V43L18 41V25L11 22Z', lake[2], lake[0]) +
    path('M11 22 32 4 53 22 46 25 32 13 18 25Z', lake[4]) +
    path('M18 25 32 13 28 30V43L18 41Z', jade[3]) +
    star(49, 11, 6),
  flash:
    comet(gold) +
    metal(
      gold,
      'M36 6 11 35H28L20 59 55 23H37L48 6Z',
      'M28 35 20 59 55 23 32 30Z',
      'M36 6 11 35 33 29 48 6Z',
      'M36 6 11 35 23 28 41 6Z'
    ) +
    star(47, 23, 9),
  smite: shock(gold) + place(blade(lake), 32, 25, 0.8, 180) + star(32, 45, 10),
  execute:
    place(crescent(ruby), 32, 32, 1.08, -20) + place(blade(ruby), 32, 32, 1.12, -135) + star(16, 46, 10, gold[3]),
  cleanse:
    mirror(
      metal(jade, 'M31 48Q11 46 5 15L21 26 14 11Q29 15 31 48', 'M31 48 9 25 20 30Z', 'M5 15 21 26 14 11 26 26 23 33Z')
    ) +
    gem(lake, 32, 31, 21) +
    star(32, 24, 13),
  weaken:
    mirror(metal(iris, 'M29 56Q4 38 7 9L20 24 16 20 18 41 25 36Z', 'M29 56 11 30 18 41 25 36Z', 'M7 9 12 28 20 24Z')) +
    path('M24 8H40L37 28H45L32 45 19 28H27Z', rose[3]) +
    star(31, 15, 7),
}

// Callers can pass wire IDs. Only table entries and finite numeric dimensions reach markup.
const catalog = new Map(Object.entries({ ...navigation, ...combat, ...equipment, ...abilities }))
const fallback = ring(jade) + gem(gold, 32, 26, 18) + star(32, 23, 8, white)
export function icon(name: string, size = 24): string {
  const pixels = Number.isFinite(size) && size > 0 ? size : 24
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" viewBox="0 0 64 64" width="${pixels}" height="${pixels}">${catalog.get(name) ?? fallback}</svg>`
}
