// Each enamel has a dark edge, shadow, body, reflected light and specular edge.
// Flat facets keep the SVGs self-contained even when the HUD repeats an icon.
export type Enamel = readonly [string, string, string, string, string]
export const gold: Enamel = ['#70302a', '#ce641c', '#ffb42d', '#ffe581', '#fffbd6']
export const ruby: Enamel = ['#650d41', '#b71149', '#ff424b', '#ff9272', '#fff2bc']
export const rose: Enamel = ['#65165e', '#bd267a', '#ff67ab', '#ffb6ce', '#fffae8']
export const iris: Enamel = ['#32186c', '#6738bb', '#a16eff', '#e0acff', '#fff3ff']
export const lake: Enamel = ['#132860', '#2058bb', '#20baff', '#7af3ff', '#e9ffff']
export const jade: Enamel = ['#073956', '#008c89', '#14dca9', '#9bffcb', '#f5ffec']
export const lime: Enamel = ['#104537', '#259453', '#8be143', '#deff79', '#ffffdc']
export const steel: Enamel = ['#152a4a', '#3f5885', '#80a5c6', '#c9e6ff', '#ffffff']
export const ink = '#0a1931'
export const white = '#fffef0'
export const path = (d: string, fill = 'currentColor', outline?: string, width = 2) =>
  `<path d="${d}" fill="${fill}"${outline ? ` stroke="${outline}" stroke-width="${width}" stroke-linejoin="round"` : ''}/>`
export const line = (d: string, color = 'currentColor', width = 5) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
export const dot = (x: number, y: number, r: number, fill = 'currentColor') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
export const place = (art: string, x = 32, y = 32, s = 1, angle = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s}) translate(-32 -32)">${art}</g>`
export const mirror = (art: string) => art + `<g transform="translate(64 0) scale(-1 1)">${art}</g>`
export const star = (x: number, y: number, r: number, color = white) =>
  path(
    `M${x} ${y - r}l${r * 0.25} ${r * 0.75} ${r * 0.75} ${r * 0.25} -${r * 0.75} ${r * 0.25} -${r * 0.25} ${r * 0.75} -${r * 0.25} -${r * 0.75} -${r * 0.75} -${r * 0.25} ${r * 0.75} -${r * 0.25}Z`,
    color
  )
export const gem = (c: Enamel, x = 32, y = 32, r = 9) =>
  place(
    path('M32 4 54 29 32 60 10 29Z', c[2], c[0], 3) +
      path('M10 29H54L32 60 39 30 32 40Z', c[1]) +
      path('M10 29 32 4 28 23 39 30 21 31Z', c[3]) +
      path('M32 4 28 23 18 23Z', c[4]),
    x,
    y,
    r / 25
  )
export const metal = (c: Enamel, shape: string, shade: string, light: string, glint = '') =>
  path(shape, c[2], c[0], 2.5) + path(shade, c[1]) + path(light, c[3]) + (glint ? path(glint, c[4]) : '')
export const comet = (c: Enamel) =>
  path('M6 45 40 11 53 23 15 58 24 40Z', c[1]) +
  path('M3 38 34 15 17 32ZM13 54 40 20 46 31Z', c[3]) +
  path('M28 55 49 30 44 43Z', c[2])
export const shock = (c: Enamel) =>
  path('M32 60 17 53 19 48 4 41 17 42 8 24 27 42 32 27 38 41 57 23 49 40 61 38 44 49 49 54Z', c[1]) +
  path('M32 58 10 43 25 48 18 33 33 44 51 33 43 46 55 42Z', c[3]) +
  path('M23 49 32 43 44 48 32 53Z', white)
export const ring = (c: Enamel) =>
  path('M5 39Q5 29 26 26 12 31 12 37C12 50 53 48 53 37Q53 31 38 26 59 28 59 39C59 59 5 59 5 39', c[1]) +
  path('M5 38Q4 29 25 26 10 31 10 37C10 49 54 48 54 36Q54 30 39 26 60 29 59 38C57 54 7 55 5 38', c[3]) +
  path('M5 38Q13 49 34 48 7 51 5 38', white)
export const crescent = (c: Enamel) =>
  metal(
    c,
    'M39 6C9 24 31 54 56 36A26 26 0 1 1 39 6Z',
    'M10 20Q11 53 50 44C26 72 -5 42 10 20',
    'M39 6Q13 20 29 38 17 31 21 18L10 26Q17 9 39 6',
    'M12 23Q17 13 28 11Z'
  )
export const droplet = (c: Enamel) =>
  metal(
    c,
    'M32 5C27 19 11 26 12 40A20 19 0 0 0 52 40Q52 31 32 5',
    'M32 5Q45 30 37 39T13 44C22 69 62 56 49 30Z',
    'M32 8Q13 31 16 41L24 47Q20 35 29 27Z',
    'M28 19Q15 33 19 39Z'
  ) + star(39, 44, 7)
export const leaf = (c: Enamel) =>
  metal(
    c,
    'M8 56C17 45 0 18 34 14Q45 13 55 6C54 42 43 52 19 49Z',
    'M8 56 46 20Q37 35 24 43L39 41 20 49Z',
    'M14 39Q10 19 33 16L52 9 37 23 26 21 29 26Z',
    'M15 33Q17 21 33 19Z'
  )
export const paw = (c: Enamel) =>
  metal(
    c,
    'M12 43C14 37 22 35 25 29Q32 21 39 29C42 35 51 38 52 43Q55 58 39 54Q32 51 25 54Q9 59 12 43Z',
    'M12 43Q18 52 28 47L40 48Q48 49 51 42 55 57 39 54Q32 51 25 54Q9 59 12 43',
    'M16 42 29 28Q33 26 36 30L28 37Z'
  ) + mirror(dot(24, 15, 7, c[2]) + dot(11, 27, 6, c[3]) + dot(22, 13, 3, c[4]))
export const coin =
  dot(32, 32, 26, gold[0]) +
  dot(32, 31, 24, gold[1]) +
  dot(32, 29, 23, gold[3]) +
  dot(32, 29, 18, gold[1]) +
  dot(32, 31, 17, gold[2]) +
  path('M9 30Q22 5 46 11Q13 -3 9 30M18 45Q35 60 49 40Q32 52 18 45', gold[4]) +
  path('M32 13 44 29 32 45 20 29Z', gold[1]) +
  path('M32 14 44 29H20Z', gold[4]) +
  path('M32 19 39 29 32 39 25 29Z', gold[0]) +
  star(49, 16, 8)
export const blade = (c: Enamel) =>
  line('M32 38V57', ink, 10) +
  line('M32 38V57', gold[1], 6) +
  metal(
    c,
    'M32 3 42 17 38 42H26L22 17Z',
    'M32 3 42 17 38 42 32 37Z',
    'M32 3 32 37 26 42 22 17Z',
    'M32 3 26 19 27 38 22 17Z'
  ) +
  metal(
    gold,
    'M12 32 32 39 52 32 46 44 32 49 18 44Z',
    'M18 44 32 41 46 44 32 49Z',
    'M12 32 32 39 19 39Z M52 32 44 39 32 39Z'
  ) +
  gem(c, 32, 42, 7) +
  gem(gold, 32, 56, 5)
export const shield = (c: Enamel) =>
  metal(
    gold,
    'M32 4Q44 12 55 12Q57 45 32 60 7 45 9 12 20 12 32 4Z',
    'M32 4Q44 12 55 12Q57 45 32 60Z',
    'M9 12 32 4 13 19 16 38Z',
    'M9 12 32 4 15 15Z'
  ) +
  metal(c, 'M32 11 49 17Q50 38 32 53 14 38 15 17Z', 'M32 11 49 17Q50 38 32 53Z', 'M15 17 32 11 20 22 21 34Z') +
  star(32, 30, 14)
export const sphere = (c: Enamel, x = 32, y = 32, r = 24) =>
  place(
    dot(32, 32, 25, c[0]) +
      dot(32, 32, 23, c[1]) +
      dot(29, 28, 19, c[2]) +
      path('M11 37Q13 6 42 13Q12 4 11 37M26 53Q47 55 52 33Q41 49 26 53', c[3]) +
      path('M16 30Q17 15 32 16L24 25Z', c[4]) +
      dot(34, 18, 2, c[4]),
    x,
    y,
    r / 24
  )
export const timepiece =
  dot(32, 32, 26, gold[1]) +
  dot(32, 31, 24, gold[3]) +
  dot(32, 31, 20, lake[0]) +
  path('M13 31Q19 10 42 15Q22 20 25 41Z', lake[1]) +
  line('M32 16V31L21 39', white, 5) +
  mirror(dot(16, 31, 2, gold[3])) +
  gem(gold, 32, 31, 6) +
  star(48, 15, 7)
export const wing = (c: Enamel) =>
  metal(
    c,
    'M12 55C6 15 40 24 55 5L50 23 39 29 52 26 42 39 28 40 40 43 26 50Z',
    'M12 55 50 15 39 29 52 26 31 36 28 40 40 43 26 50Z',
    'M12 55Q8 28 33 22L54 7 38 25Q20 30 12 55',
    'M16 34 20 25 44 16Z M33 35 49 28 42 34Z'
  )
export const cup = (c: Enamel) =>
  line('M34 23 40 7', gold[3], 6) +
  metal(
    c,
    'M12 18H52L46 55Q32 61 18 55Z',
    'M40 18H52L46 55Q32 61 18 55L37 51Z',
    'M12 18H25L26 53 20 48Z',
    'M15 21 21 25 22 44Z'
  ) +
  line('M11 18H53', gold[3], 6) +
  dot(25, 48, 4, ink) +
  dot(34, 44, 4, ink) +
  dot(42, 49, 4, ink) +
  star(32, 31, 10)
export const pot = (c: Enamel) =>
  mirror(line('M19 39Q0 32 9 26H14', gold[3], 4)) +
  metal(c, 'M12 21H52Q60 55 36 55H28Q4 55 12 21', 'M50 21Q44 52 17 50Q56 69 52 21Z', 'M13 23H26L19 44Z') +
  line('M10 21H54', gold[3], 5) +
  gem(gold, 32, 37, 10)
export const egg = metal(
  gold,
  'M32 5C15 5 -5 57 32 57S49 5 32 5Z',
  'M42 10Q58 48 17 51C36 68 64 48 42 10',
  'M32 5C19 5 5 36 17 50Q55 49 39 8Z',
  'M32 8Q14 11 17 40L24 23Z'
)
export const bottle = (c: Enamel) =>
  metal(
    c,
    'M24 13H40V22L49 31V50Q49 57 41 57H23Q15 57 15 50V31L24 22Z',
    'M40 22 49 31V50L43 56H21L36 50Z',
    'M24 22 17 31V47L23 50 26 28 34 23Z',
    'M18 31 24 26 19 42Z'
  ) +
  path('M21 12 27 9Q27 1 32 2Q37 1 37 9L43 12Z', gold[3]) +
  line('M21 16H43', white, 6) +
  star(33, 38, 12)
