import {
  type Enamel,
  blade,
  bottle,
  crescent,
  cup,
  dot,
  droplet,
  egg,
  gem,
  gold,
  ink,
  iris,
  jade,
  lake,
  leaf,
  lime,
  line,
  metal,
  mirror,
  path,
  paw,
  place,
  pot,
  ring,
  rose,
  ruby,
  shield,
  sphere,
  star,
  steel,
  timepiece,
  white,
  wing,
} from './enamel.ts'

const tilted = (art: string, scale = 1.06) => place(art, 30, 34, scale, 40)
const shaft = line('M32 15V57', ink, 10) + line('M32 15V57', gold[1], 7) + line('M30 15V55', gold[3], 2)
const straw = (c: Enamel) =>
  tilted(
    metal(c, 'M25 16 39 4V52L25 60Z', 'M36 9 39 4V52L32 56Z', 'M25 16 30 12V57L25 60Z', 'M25 16 39 4 26 22Z') +
      path('M25 30 39 20V26L25 36ZM25 43 39 33V39L25 49Z', white)
  )
const whisk = tilted(
  line('M32 37C-16 -3 80 -3 32 37', steel[3], 4) +
    line('M32 37Q20 7 32 7T32 37', white, 3) +
    line('M32 40V56', ruby[1], 10) +
    line('M32 40V54', ruby[3], 5) +
    line('M26 37H38', gold[3])
)
const book = (c: Enamel) =>
  place(
    metal(
      c,
      'M10 12 48 6 54 48 15 57 10 49Z',
      'M10 12 19 10 21 48 54 40 54 48 15 57 10 49Z',
      'M19 10 48 6 46 10 21 15Z'
    ) +
      path('M15 48 51 41V46L16 53Z', gold[4]) +
      line('M12 20H19M13 38H20', gold[3], 4) +
      gem(gold, 34, 27, 13) +
      star(34, 24, 7),
    32,
    32,
    0.99,
    -12
  )
const lid =
  metal(
    steel,
    'M5 42Q8 22 26 19L25 13H39L38 19Q56 22 59 42Q32 52 5 42Z',
    'M34 19Q47 29 37 44L59 42Q54 24 34 19Z',
    'M7 39Q13 21 31 21L24 39Z',
    'M12 35 18 26 24 24 18 35Z'
  ) +
  line('M25 15H39', gold[3], 5) +
  line('M6 43Q32 50 58 43', steel[3], 5)
const mitt =
  metal(
    ruby,
    'M16 48V21C16 0 43 0 43 21V30Q55 19 55 32L43 49V56H16Z',
    'M16 44Q39 40 40 13L43 30 55 28 43 49 16 55Z',
    'M20 34Q15 9 33 10L25 18Z'
  ) +
  line('M16 52H42', gold[3], 8) +
  star(29, 29, 11)
const cutter = (c: Enamel) =>
  tilted(
    shaft +
      metal(
        c,
        'M11 6 25 11H46V39H20L11 33Z',
        'M11 6 20 14V31L46 32V39H20L11 33Z',
        'M20 14 42 11 20 29Z',
        'M11 6 15 17V32L25 38 20 38 11 33Z'
      ) +
      dot(38, 19, 4, ink) +
      line('M24 40H40', gold[3], 5),
    0.92
  )
const flipper = (c: Enamel) =>
  metal(
    c,
    'M25 9Q33 3 42 12L49 35 44 51 33 46 23 55 15 45 5 45Z',
    'M42 12 49 35 44 51 33 46 23 55 34 32Z',
    'M5 45 25 9 30 8 20 34 15 45Z',
    'M5 45 25 9 19 31Z'
  ) +
  path('M25 17Q34 5 40 16L38 30 21 27Z', ink) +
  line('M21 28 39 31', gold[3], 4)
const boot = (c: Enamel) =>
  metal(
    c,
    'M21 7 51 12 42 34 47 46 39 55H7Q6 43 20 40L27 29Z',
    'M51 12 42 34 47 46 39 55H7L8 49 30 45 35 32Z',
    'M21 7 51 12 39 19 24 17ZM8 47Q12 40 23 40L27 44Z',
    'M21 7 51 12 25 13Z'
  ) +
  line('M26 24 39 27M24 31 37 34', gold[3], 4) +
  gem(gold, 40, 36, 8)
const vial = (c: Enamel) => place(bottle(c), 32, 33, 1, 18)
const axe = tilted(
  shaft +
    metal(
      steel,
      'M7 6Q28 21 53 12L50 28Q27 23 13 42Q3 24 7 6Z',
      'M7 6Q28 21 53 12L50 28Q30 21 17 32Z',
      'M7 6 17 32 13 42Q3 24 7 6Z',
      'M7 6 13 42Q3 24 7 6Z'
    ) +
    gem(ruby, 32, 21, 10),
  0.86
)
const heart = metal(
  lake,
  'M32 56 6 33 9 17 20 10 32 19 44 10 55 17 58 33Z',
  'M32 56V19L44 10 58 33Z',
  'M6 33 20 10 32 19 19 25 32 56Z M32 19 44 10 55 17Z',
  'M9 17 20 10 14 26 6 33Z'
)
const staff = (c: Enamel) =>
  tilted(
    shaft +
      mirror(metal(gold, 'M10 10 31 26 31 39 16 29Z', 'M10 10 31 26V39Z', 'M10 10 20 22 16 29Z')) +
      gem(c, 32, 19, 15) +
      star(30, 15, 7),
    0.96
  )
const flame = metal(
  ruby,
  'M28 59Q-4 49 16 19L22 34Q32 24 26 4Q47 15 42 34L52 20Q65 52 35 59Z',
  'M28 59Q3 53 11 29L20 45 27 30 29 46 54 33Q56 54 35 59Z',
  'M28 59Q14 49 22 34L27 42 35 21 40 43 49 36Q48 52 35 59Z',
  'M27 54 34 36 39 50 34 56Z'
)
const armour = (c: Enamel) =>
  mirror(
    metal(
      c,
      'M3 26 10 12 23 7 32 17V58L14 49 16 33Z',
      'M3 26 18 17 32 26V58L14 49 22 44 16 33Z',
      'M3 26 10 12 23 7 18 17Z M17 35 32 42V49Z',
      'M4 24 10 12 23 7 13 15Z'
    )
  ) +
  gem(gold, 32, 29, 14) +
  star(31, 26, 7)
const shell =
  path('M11 31 22 38 30 27 39 36 51 29Q57 58 32 58Q8 58 11 31Z', gold[3], gold[0]) +
  path('M14 47Q37 54 51 29 53 58 32 58L21 55Z', gold[2]) +
  star(21, 42, 7)
const art = {
  knife: tilted(
    metal(
      steel,
      'M27 36 24 14Q31 -2 41 12L37 36Z',
      'M36 8 41 12 37 36 32 36Z',
      'M27 36 24 14 34 7Z',
      'M24 14 34 7 28 18Z'
    ) +
      line('M32 39V55', gold[1], 11) +
      line('M32 39V53', gold[3], 5)
  ),
  whisk,
  pearl: sphere(iris, 32, 32, 22) + dot(34, 34, 14, ink) + star(21, 20, 8),
  straw: straw(rose),
  page: place(
    metal(gold, 'M14 7H40L51 19V56H14Z', 'M40 7 51 19 39 21Z', 'M14 7H40L39 21 51 19V52H14Z', 'M14 7H40L14 34Z') +
      line('M22 27H42M22 36H36M22 45H40', gold[0], 4),
    32,
    32,
    0.95,
    18
  ),
  timer: line('M25 6H39', steel[3], 7) + place(timepiece, 32, 35, 0.92),
  bun:
    metal(
      gold,
      'M7 37C5 5 57 4 57 37Q57 53 32 53Q7 53 7 37',
      'M7 37Q31 54 57 37 57 53 32 53Q7 53 7 37',
      'M7 37C5 5 57 4 57 37Q31 54 7 37',
      'M12 36Q14 15 31 18Z'
    ) + path('M22 15 32 21 45 16 37 26H27Z', gold[2]),
  lid: place(lid, 32, 33, 1, -20),
  mitt: place(mitt, 32, 32, 1, 15),
  cleaver: cutter(steel),
  mixer: place(whisk, 35, 29, 0.97) + sphere(iris, 18, 30, 10) + sphere(rose, 33, 44, 8) + star(15, 16, 8),
  drill: tilted(
    shaft +
      metal(steel, 'M32 3 50 39H14Z', 'M32 3 50 39H32Z', 'M32 3 32 39H14Z') +
      line('M25 20 41 15M20 30 44 23M15 39 48 31', gold[3], 4)
  ),
  notes: book(jade),
  kettle:
    line('M15 30C12 0 49 0 47 29', gold[3]) +
    path('M40 35 60 18 55 39 41 46Z', jade[2]) +
    place(pot(jade), 28, 36, 0.83),
  loaf: place(loaf(), 32, 32, 1, -15),
  pot: place(pot(steel), 32, 38, 0.88) + place(lid, 32, 19, 0.72),
  cosy: cup(ruby) + path('M14 25 50 25 48 48 16 48Z', rose[2], ruby[1]) + star(32, 36, 11, gold[3]),
  flippers: flipper(jade),
  grip: flipper(iris) + gem(jade, 33, 21, 10),
  treads: boot(steel) + line('M10 53H40', steel[3], 6),
  pedals: boot(ruby) + place(wing(gold), 45, 24, 0.64),
  slippers: boot(lake) + place(timepiece, 43, 24, 0.52),
  yogurt: boot(iris) + place(droplet(lime), 44, 23, 0.51),

  axe,
  volt:
    place(blade(lake), 31, 32, 1.15, 34) + path('M41 6 12 31H28L10 54 50 24H34Z', gold[3], gold[1]) + star(32, 26, 8),
  edge: place(blade(ruby), 32, 32, 1.17, 45) + star(48, 13, 9, gold[3]),
  chin: place(mitt, 32, 38, 0.79, -17) + place(crescent(iris), 33, 18, 0.73, -44) + star(34, 19, 9),
  glaive: tilted(
    shaft +
      metal(
        ruby,
        'M22 4 49 22 40 37 22 39 27 24Z',
        'M22 4 49 22 40 37 35 20Z',
        'M22 4 35 20 22 39 27 24Z',
        'M22 4 31 22 27 24Z'
      ) +
      gem(gold, 32, 36, 9)
  ),
  refill: place(droplet(ruby), 25, 33, 0.96, -18) + straw(gold) + star(44, 20, 10),
  sour: place(blade(lime), 32, 32, 1.16, -43) + place(droplet(iris), 39, 26, 0.51),
  dawn: tilted(
    metal(gold, 'M16 6H48L43 37 32 51 21 37Z', 'M39 6H48L43 37 32 51Z', 'M16 6H28L25 37Z', 'M17 6H22L21 27Z') +
      line('M14 9H50M17 33H47', gold[3], 6) +
      sphere(steel, 32, 44, 14) +
      gem(ruby, 32, 44, 9),
    0.94
  ),
  hammer: tilted(
    shaft +
      metal(steel, 'M7 9H57V34H7Z', 'M7 24H57V34H7Z', 'M7 9H57L49 16H12Z', 'M7 9H28L7 16Z') +
      line('M13 8V35M51 8V35', gold[2], 6) +
      gem(jade, 32, 21, 13),
    0.87
  ),
  sky: mirror(place(wing(lake), 20, 32, 0.61, -92)) + gem(gold, 32, 33, 21) + star(32, 28, 11),
  preserve: place(timepiece, 26, 30, 0.76) + place(blade(jade), 35, 34, 1.06, 45),
  tome: book(lake) + place(paw(jade), 33, 26, 0.43),
  cap:
    metal(
      iris,
      'M5 42 15 35 25 12 49 5 38 15 49 35 59 42Q32 60 5 42',
      'M49 5 38 15 49 35 59 42Q32 60 5 42L32 39 31 16Z',
      'M15 35 25 12 49 5 30 15 24 32Z',
      'M24 16 31 10 21 27Z'
    ) +
    line('M17 33Q32 37 47 33', gold[3], 5) +
    gem(rose, 32, 34, 9) +
    star(45, 15, 7),
  boba: book(rose) + sphere(iris, 29, 29, 9) + sphere(iris, 42, 39, 8),
  stasis: egg + place(timepiece, 32, 34, 0.68) + star(40, 12, 10),
  echo: staff(rose) + place(ring(iris), 43, 16, 0.73, 12),
  mask:
    metal(
      iris,
      'M6 9 23 22 32 12 41 22 58 9 51 41 32 56 13 41Z',
      'M32 12 41 22 58 9 51 41 32 56Z',
      'M6 9 23 22 32 12 24 29 13 27Z M32 56 22 39 32 45Z'
    ) +
    mirror(path('M12 26 28 31 26 38 17 35Z', gold[3])) +
    gem(rose, 32, 22, 7),
  void: place(crescent(iris), 40, 24, 0.76, 70) + staff(iris) + dot(41, 22, 7, ink) + star(40, 20, 5),
  ice: cup(lake) + gem(steel, 32, 32, 15) + star(32, 31, 10),
  oven:
    metal(steel, 'M9 15H55V56H9Z', 'M9 49H48V15H55V56H9Z', 'M9 15H55L47 20H9Z') +
    path('M15 49V24H48V49Z', ink) +
    place(flame, 32, 31, 0.71),
  heart: heart + star(31, 32, 12),
  foam: armour(jade) + sphere(lake, 45, 14, 9) + sphere(steel, 30, 10, 6),
  mirror: shield(steel) + sphere(lake, 32, 28, 16) + star(39, 26, 10),
  double: place(shield(iris), 24, 26, 0.76, -22) + place(shield(jade), 41, 35, 0.76, 21),
  spill: armour(lake) + place(droplet(steel), 32, 31, 0.56),
  ferment: armour(gold) + place(leaf(lime), 35, 27, 0.66),
  shell: shell + place(wing(jade), 32, 24, 0.72),
  empty: shell + path('M15 27Q25 -1 45 15L38 28 30 21 23 31Z', gold[3], gold[1]),
  scoop: tilted(shaft + sphere(jade, 32, 22, 17) + dot(34, 20, 12, jade[0]) + star(26, 15, 7)),
  juicer:
    place(droplet(ruby), 22, 22, 0.7, -28) + place(droplet(lake), 43, 22, 0.7, 28) + place(pot(lime), 32, 44, 0.64),
  churn: cutter(lime) + place(leaf(jade), 34, 23, 0.5) + star(38, 24, 7),
  bottle: vial(rose),
  horn: place(
    metal(
      gold,
      'M6 27Q33 26 49 8V54Q33 36 6 37Z',
      'M6 34 49 31V54Q33 36 6 37Z',
      'M6 27Q33 26 49 8L44 21 21 29Z',
      'M32 20 49 8 41 18Z'
    ) +
      line('M7 25V39M49 9V54', gold[3], 6) +
      gem(jade, 31, 31, 10),
    32,
    32,
    0.97,
    -29
  ),
  bucket: line('M11 28Q32 -15 53 28', gold[3]) + place(pot(gold), 32, 33, 1) + place(shield(jade), 32, 37, 0.61),
}
function loaf() {
  return (
    metal(
      gold,
      'M9 15 42 11 55 21V46L22 53 9 43Z',
      'M9 15 22 25V53L9 43Z',
      'M9 15 42 11 55 21 22 25Z',
      'M9 15 42 11 18 20Z'
    ) +
    path('M27 31 49 27V42L27 46Z', gold[4]) +
    gem(gold, 38, 37, 7)
  )
}
export const equipment = Object.fromEntries(Object.entries(art).map(([id, svg]) => ['item-' + id, svg]))
