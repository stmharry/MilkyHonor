import { coin, dot, ink, line, metal, mirror, path, place, star, type Enamel } from './icons/enamel.ts'

// Flat facets keep repeated icons independent of document-wide SVG IDs.
const jade: Enamel = [ink, '#147271', '#40c6aa', '#99f3d8', '#e3fff6']
const brass: Enamel = [ink, '#ac642b', '#eab65c', '#ffdf96', '#fff7d2']
const silver: Enamel = [ink, '#608597', '#adcfd6', '#e1f5f3', '#ffffff']

function frog(c: Enamel) {
  return (
    path('M8 28C5 10 20 5 28 16Q32 15 36 16C44 5 59 10 56 28C69 48 50 54 32 54S-5 48 8 28Z', c[2], ink, 5) +
    path('M4 37Q13 48 32 48T54 29Q70 51 32 54Q5 54 4 37Z', c[1]) +
    path('M9 28Q8 8 24 15Q14 15 9 28ZM38 18Q49 6 54 22Q48 15 38 18Z', c[4]) +
    path('M8 39Q32 44 56 39Q51 51 32 51T8 39Z', c[3]) +
    path('M11 22H25C25 35 11 35 11 22ZM39 22H53C53 35 39 35 39 22Z', ink) +
    dot(15, 25, 1.6, c[4]) +
    dot(43, 25, 1.6, c[4]) +
    line('M18 39Q32 42 46 39', ink, 4)
  )
}

const box =
  metal(
    jade,
    'M8 32H56V54L51 59H13L8 54Z',
    'M8 32H56V54L51 59H13L8 54H49L52 51V38H8Z',
    'M10 38H26L10 52Z',
    'M10 38H13L10 49Z',
  ) +
  path('M26 33H38V59H26Z', brass[3], ink, 2) +
  path('M26 33H38V59H26V55H35V38H26Z', brass[1]) +
  path('M28 38H33L28 53Z', brass[4]) +
  mirror(path('M8 47 20 59H13L8 54Z', brass[3]) + path('M8 54H15L20 59H13Z', brass[1]))

const lily =
  path('M32 30Q18 29 17 16Q23 16 27 19Q27 13 32 8Q37 13 37 19Q41 16 47 16Q46 29 32 30Z', brass[4], ink, 2.5) +
  path('M19 18Q29 20 32 29Q35 20 45 18Q42 28 32 29Q22 28 19 18Z', brass[2]) +
  path('M32 12Q27 19 32 25Q37 19 32 12Z', jade[2])

const lid =
  mirror(
    path('M32 21C17 -9 -2 10 14 23Z', brass[3], ink, 3) +
      path('M26 21Q9 5 16 20Z', brass[1]) +
      path('M12 14Q10 4 22 10Q14 9 12 14Z', brass[4]),
  ) +
  metal(
    jade,
    'M4 23 7 20H57L60 23V33H4Z',
    'M4 30H56L60 23V33H4Z',
    'M4 23 7 20H57L53 24H4Z',
    'M7 20H24L14 22H5Z',
  ) +
  path('M24 20H40V33H24Z', brass[3], ink, 2) +
  path('M24 30H40V33H24Z', brass[1]) +
  lily

const open =
  place(lid, 25, 26, 0.76, -15) +
  path('M10 38 17 32H47L54 38 47 43H17Z', ink, jade[3], 2) +
  place(box, 32, 37, 0.9) +
  path('M10 38H54L50 41H14Z', brass[3]) +
  star(40, 29, 11, brass[1]) +
  star(40, 29, 9, brass[4]) +
  star(55, 17, 6, brass[3]) +
  star(25, 34, 4, jade[4])

const mail =
  metal(silver, 'M4 16 8 12H56L60 16V48L56 52H8L4 48Z', 'M4 48 32 25 60 48 56 52H8Z', 'M7 49 32 30 57 49Z') +
  path('M4 16 8 12H56L60 16 32 38Z', jade[2], ink, 4) +
  path('M7 16 9 13H55L32 20Z', jade[3]) +
  path('M32 35 32 20 56 16Z', jade[1]) +
  path('M32 23 43 34 32 45 21 34Z', brass[3], ink, 3) +
  path('M32 26V41L25 34Z', brass[4]) +
  dot(32, 34, 4, brass[1])

const plane = 'M4 25 60 5 44 59 30 42 21 51 20 34Z'
const trail = 'M5 44 13 40M12 55 21 49'
const invite =
  line(trail, ink, 6) +
  line(trail, brass[3], 4) +
  path(plane, silver[3]) +
  path('M20 34 60 5 26 38 21 51Z', jade[1]) +
  path('M26 38 60 5 44 59Z', jade[2]) +
  path('M26 38 60 5 33 40 44 59Z', jade[3]) +
  path('M4 25 60 5 15 26 20 34Z', brass[3]) +
  path('M21 51 26 38 30 42Z', brass[2]) +
  path(plane, 'none', ink, 3)

const coins =
  path('M25 16H60V40C60 50 25 50 25 40Z', brass[1], ink, 3) +
  path('M28 19H56V42Q51 45 28 42Z', brass[2]) +
  line('M34 26Q49 31 59 25M34 36Q49 41 59 35', ink, 3) +
  path('M25 16C25 5 60 5 60 16S25 27 25 16Z', brass[3], ink, 3) +
  path('M31 16Q42 9 54 16Q42 22 31 16Z', brass[1]) +
  place(coin, 24, 39, 0.83)

function action(mark: string, face: string, rim: string) {
  return (
    path('M21 5H43L59 21V43L43 59H21L5 43V21Z', face, ink, 4) +
    path('M21 7H43L57 21V43L43 57H21L7 43V21Z', 'none', rim, 3) +
    path('M8 22 22 8H42L49 15 8 37Z', '#ffffff20') +
    line(mark, ink, 13) +
    line(mark, rim, 9)
  )
}

const icons = {
  friends: place(frog(brass), 43, 22, 0.62) + place(frog(jade), 24, 41, 0.72),
  gift: box + lid,
  mail,
  invite,
  coins,
  add: action('M18 32H46M32 18V46', jade[1], jade[4]),
  sent: action('M17 32 27 42 48 20', jade[1], brass[3]),
  remove: action('M18 32H46', '#7e363d', '#ffb5a1'),
  open,
}

export function socialIcon(id: keyof typeof icons, size = 22): string {
  const pixels = Number.isFinite(size) && size > 0 ? size : 22
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" viewBox="0 0 64 64" width="${pixels}" height="${pixels}">${icons[id]}</svg>`
}
