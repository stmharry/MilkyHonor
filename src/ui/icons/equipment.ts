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
const frogEyes = mirror(dot(21, 17, 8, lime[0]) + dot(21, 17, 6, lime[3]) + dot(21, 17, 3, ink))
const healingCross = path('M28 20H36V28H44V36H36V44H28V36H20V28H28Z', white, jade[0])
const iceShard = metal(
  lake,
  'M21 31 24 13 32 4 40 13 43 31Z',
  'M32 4 40 13 43 31 32 26Z',
  'M21 31 24 13 32 4 32 26Z',
  'M24 13 32 4 27 20Z'
)
const twilightTier = metal(
  iris,
  'M6 21 32 31 58 21 51 36 32 46 13 36Z',
  'M13 36 32 38 51 36 32 46Z',
  'M6 21 32 31 58 21 49 30 32 35 15 30Z',
  'M6 21 25 29 15 28Z'
)
const milkDrop =
  path('M32 5C29 17 12 28 12 40A20 19 0 0 0 52 40Q52 30 32 5Z', white, steel[0], 3) +
  path('M32 5Q45 32 37 43T13 45C21 70 65 58 48 28Z', steel[3]) +
  star(41, 42, 8, steel[4])
const claw = metal(
  steel,
  'M23 45Q19 16 45 4 32 19 36 43Z',
  'M28 44Q26 23 45 4 32 19 36 43Z',
  'M23 45Q19 16 45 4L28 30Z',
  'M23 37Q22 15 45 4 27 18 23 37'
)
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
  sprint:
    metal(
      jade,
      'M17 11 44 14 39 35 42 49 31 47 21 58 15 48 4 46 20 30Z',
      'M44 14 39 35 42 49 31 47 21 58 29 36Z',
      'M4 46 20 30 17 11 25 16 26 34 15 48Z',
      'M6 45 20 30 18 38Z'
    ) +
    line('M19 19 42 22', lime[2], 9) +
    place(frogEyes, 29, 24, 0.79, 8) +
    line('M8 46 25 36 21 56M25 36 40 47', lime[3], 4) +
    place(wing(steel), 45, 26, 0.72) +
    gem(gold, 33, 37, 7),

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
  shadow:
    path('M5 34Q10 11 39 5L17 21 30 19ZM31 59 48 41 42 42 59 24Q57 50 31 59', iris[2]) +
    metal(
      iris,
      'M5 57Q4 30 34 21L25 32Q44 28 56 6Q54 37 26 44L32 33Q16 40 5 57Z',
      'M5 57Q12 34 34 21L25 32 32 33Q16 40 5 57Z',
      'M26 44Q50 32 56 6Q54 37 26 44Z',
      'M6 47Q11 29 34 21Z'
    ) +
    dot(30, 33, 12, iris[0]) +
    path('M19 35 34 21 32 30 42 29 26 46 29 35Z', rose[2]) +
    star(32, 30, 7),
  punish:
    line('M10 55 26 39', ink, 11) +
    line('M10 55 26 39', ruby[2], 6) +
    metal(
      ruby,
      'M15 34 28 21 29 28 36 14 37 21 45 7 60 4 50 32 26 47Z',
      'M26 47 57 9 50 32Z',
      'M15 34 28 21 29 28 36 14 37 21 45 7 60 4 44 17 22 39Z',
      'M60 4 50 32 29 44 47 28Z'
    ) +
    metal(steel, 'M5 22 31 40 40 58 23 49 12 40Z', 'M5 22 24 44 40 58 23 49 12 40Z', 'M5 22 31 40 19 36Z') +
    gem(ruby, 22, 40, 8) +
    place(droplet(ruby), 53, 47, 0.34),
  sunbow: place(
    line('M21 4 8 32 21 60', gold[3], 3) +
      metal(
        gold,
        'M21 4Q43 10 44 32 43 54 21 60L26 48 34 42V22L26 16Z',
        'M21 60 26 48 34 42V22L26 16 21 4Q52 32 21 60',
        'M21 4Q43 10 44 32L36 19Z',
        'M22 5Q36 8 40 19Z'
      ) +
      line('M6 32H51', gold[0], 7) +
      line('M6 32H51', white, 4) +
      path('M45 21 61 32 45 43 49 32Z', ruby[2], ruby[0]) +
      path('M34 15 39 24 47 19 44 29 51 32 44 36 47 45 38 41 34 49 30 40 20 44 24 35 16 32 24 28 20 20 30 24Z', gold[2], gold[0]) +
      dot(34, 32, 8, gold[3]) +
      star(34, 32, 8),
    32,
    32,
    1.04,
    -35
  ),
  frostspear:
    line('M7 57 40 24', lake[0], 9) +
    line('M7 57 40 24', lake[2], 5) +
    line('M7 55 32 30', lake[4], 2) +
    metal(
      lake,
      'M5 30 28 20 22 13 59 5 51 42 44 36 34 59 29 35Z',
      'M59 5 51 42 44 36 34 59 29 35Z',
      'M5 30 28 20 22 13 59 5 34 20 29 35Z',
      'M22 13 59 5 30 16ZM29 35 59 5 40 32Z'
    ) +
    gem(steel, 29, 35, 9) +
    star(17, 15, 9, lake[3]),
  bloodrage:
    metal(
      ruby,
      'M4 8 21 17 32 5 43 17 60 8 54 40 32 60 10 40Z',
      'M4 8 20 31 32 38 60 8 54 40 32 60 10 40Z',
      'M4 8 21 17 32 5 27 24 17 27Z',
      'M4 8 14 25 12 38Z'
    ) +
    mirror(path('M6 14 27 30 32 53 14 36 23 39 20 29Z', gold[3], ruby[0])) +
    path('M32 13 44 32 32 51 20 32Z', ruby[0]) +
    place(droplet(ruby), 32, 32, 0.52),
  wardblade:
    mirror(path('M4 15 22 25 29 45 10 34Z', iris[1], iris[0]) + path('M4 15 22 25 12 25Z', iris[3])) +
    line('M32 40V57', gold[0], 11) +
    line('M32 40V57', gold[2], 6) +
    metal(jade, 'M32 3 45 16 41 41H23L19 16Z', 'M32 3 45 16 41 41 32 34Z', 'M19 16 32 3V34Z', 'M19 16 32 3 23 22Z') +
    metal(gold, 'M9 28 32 35 55 28 47 44 32 49 17 44Z', 'M17 44 32 40 47 44 32 49Z', 'M9 28 32 35 55 28 32 40Z') +
    path('M32 22 45 28Q45 40 32 48 19 40 19 28Z', jade[0], jade[3], 3) +
    star(32, 34, 10, jade[3]),
  drinker:
    line('M9 55 24 40', ink, 13) +
    line('M9 55 24 40', ruby[1], 8) +
    gem(gold, 9, 55, 6) +
    metal(
      ruby,
      'M8 26 30 4 60 21Q57 42 36 54Z',
      'M8 26 30 4 27 16 51 30 36 54Z',
      'M8 26 30 4 60 21 32 12 15 30Z',
      'M8 26 30 4 18 23Z'
    ) +
    path('M60 21Q57 42 36 54L31 49Q51 39 60 21', steel[3]) +
    path('M60 21Q57 42 36 54L34 52Q53 41 60 21', white) +
    dot(31, 12, 4, ruby[0]) +
    line('M7 32 32 57', gold[0], 8) +
    line('M7 31 32 56', gold[3], 4) +
    path('M29 18 44 24Q44 40 29 49 14 40 14 24Z', ruby[0], gold[2], 4) +
    place(milkDrop, 29, 33, 0.41),
  siphon:
    shaft +
    mirror(
      metal(
        jade,
        'M32 16Q19 17 12 5 0 18 5 34L16 46Q10 24 32 27Z',
        'M32 16Q19 17 12 5L11 21 16 46Q10 24 32 27Z',
        'M12 5Q0 18 5 34L16 46 9 26Z',
        'M12 5Q0 18 5 34L6 21Z'
      ) +
        line('M31 20Q21 20 21 30', gold[0], 9) +
        line('M31 19Q21 19 21 29', gold[3], 5) +
        line('M18 30H24', gold[2], 4) +
        place(milkDrop, 21, 40, 0.22)
    ) +
    gem(ruby, 32, 18, 11) +
    gem(jade, 32, 55, 6),
  fang:
    place(claw, 16, 32, 0.9, -9) +
    place(claw, 33, 32, 1.04) +
    place(claw, 48, 35, 0.82, 4) +
    metal(
      iris,
      'M4 27 21 36 32 33 44 36 59 27 53 50 32 60 11 50Z',
      'M4 27 18 44 32 48 48 43 59 27 53 50 32 60 11 50Z',
      'M4 27 21 36 32 33 18 41Z'
    ) +
    mirror(path('M9 33 20 40 13 43Z', rose[3]) + path('M14 45 24 47 22 51Z', gold[3])) +
    gem(gold, 32, 44, 15) +
    gem(ruby, 32, 44, 12) +
    star(29, 41, 5),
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
  venom:
    metal(
      lime,
      'M11 16Q39 3 50 21 47 52 10 59Q34 38 11 16Z',
      'M41 16 50 21Q47 52 10 59 37 45 41 16',
      'M11 16 29 21Q37 42 10 59 34 38 11 16',
      'M27 29Q30 43 10 59 24 42 21 29Z'
    ) +
    metal(
      iris,
      'M6 20 12 5 28 11 44 4 56 19 46 33 36 22 25 34 20 22Z',
      'M6 20 26 15 45 12 56 19 46 33 36 22 25 34 20 22Z',
      'M6 20 12 5 28 11 16 11Z'
    ) +
    gem(lime, 33, 17, 9) +
    place(droplet(lime), 51, 48, 0.38),
  goldblade:
    line('M11 54 23 39', iris[0], 11) +
    line('M11 54 23 39', iris[2], 6) +
    metal(
      gold,
      'M14 32Q43 19 58 4 58 37 27 48Z',
      'M20 39Q49 25 58 4 58 37 27 48Z',
      'M14 32Q43 19 58 4 43 26 20 39Z',
      'M28 44Q53 26 58 4 55 33 28 44'
    ) +
    metal(gold, 'M9 14 24 36 47 52 25 50 10 36Z', 'M10 36 21 43 47 52 25 50Z', 'M9 14 24 36 16 31Z') +
    gem(iris, 22, 40, 10) +
    star(37, 23, 11) +
    star(53, 39, 7, gold[3]),
  lich: place(
    line('M32 22V61', iris[0], 11) +
      line('M32 22V61', iris[2], 6) +
      mirror(metal(iris, 'M6 7 24 22 32 43 12 30Z', 'M6 7 32 43 12 30Z', 'M6 7 24 22 20 27Z')) +
      metal(
        steel,
        'M16 19C13 2 30 6 32 10 34 6 51 2 48 19L50 27 40 31 40 37H24V31L14 27Z',
        'M48 19 50 27 40 31V37H24L35 28Z',
        'M16 19C13 2 30 6 32 10L48 12V22L14 27Z',
        'M17 16 21 8 29 9Z'
      ) +
      mirror(dot(23, 19, 7, ink) + dot(23, 20, 4, jade[2]) + line('M29 32V37', ink, 3)) +
      gem(jade, 32, 43, 8),
    31,
    34,
    0.87,
    31
  ),
  fiery:
    metal(
      ruby,
      'M30 60Q2 56 5 23L17 32Q12 16 29 3L36 21 48 10 47 31 59 21Q62 56 30 60',
      'M5 23 30 50 59 21Q62 56 30 60 2 56 5 23',
      'M9 36 24 41 26 14 36 31 44 20 41 43 56 33Q32 79 9 36',
      'M19 27 21 15 29 3Z'
    ) +
    sphere(gold, 32, 38, 19) +
    path('M32 23 46 30 44 43 32 53 20 43 18 30Z', ruby[1], gold[4], 3) +
    star(32, 37, 11, gold[3]),
  twilight:
    place(twilightTier, 32, 46, 0.9) +
    place(twilightTier, 32, 34) +
    place(twilightTier, 32, 21, 1.07) +
    path('M32 4 45 23 32 55 19 23Z', iris[0], iris[3], 3) +
    path('M32 7 41 23 32 47 23 23Z', rose[2]) +
    path('M32 7V47L23 23Z', rose[3]) +
    star(32, 22, 11),
  chalice:
    mirror(line('M16 22C-1 12 4 36 22 36', gold[2], 5)) +
    metal(
      gold,
      'M11 16H53Q50 39 36 41V49L49 54V58H15V54L28 49V41Q14 39 11 16',
      'M46 16H53Q50 39 36 41V49L49 54H33V38Z',
      'M11 16H21L27 39Q15 35 11 16M15 54 28 49 32 51Z',
      'M14 17 18 29V17Z'
    ) +
    path('M11 16Q32 5 53 16 32 26 11 16', white, gold[0]) +
    gem(jade, 32, 31, 13) +
    place(healingCross, 32, 30, 0.73) +
    star(32, 10, 8, jade[3]),
  prophecy:
    mirror(metal(iris, 'M4 13 24 25V53L9 39Z', 'M4 13 24 38V53L9 39Z', 'M4 13 24 25V31Z')) +
    metal(
      lake,
      'M15 11H49Q49 24 37 32 49 40 49 53H15Q15 40 27 32 15 24 15 11',
      'M40 11H49Q49 24 37 32 49 40 49 53H39L33 32Z',
      'M15 11H24L29 32Q15 24 15 11M15 53Q15 40 27 32L23 53Z'
    ) +
    path('M21 20H43L32 33ZM18 52 32 40 46 52Z', gold[3], gold[0]) +
    line('M12 10H52M12 54H52', gold[0], 11) +
    line('M12 9H52M12 53H52', gold[3], 6) +
    star(32, 33, 10),
  cauldron:
    mirror(
      line('M18 40Q0 31 7 26H16', gold[2], 5) +
        path('M16 47 11 59H23L26 50Z', gold[2], gold[0]) +
        path('M18 23C6 14 24 13 18 5 33 13 15 16 24 23Z', jade[3])
    ) +
    path('M32 25C15 13 38 12 33 2 48 11 28 14 39 24Z', white) +
    metal(
      iris,
      'M14 23H50C60 44 52 56 32 56S4 44 14 23Z',
      'M45 23H50C60 44 52 56 32 56Q16 56 12 45 46 57 45 23',
      'M14 25H25L15 44Q10 38 14 25',
      'M15 28H20L13 38Z'
    ) +
    line('M11 24H53', gold[0], 9) +
    line('M11 23H53', gold[2], 6) +
    path('M9 22Q14 14 23 18 30 12 37 18 50 15 55 22H44V30Q40 36 37 30V23H27Q22 33 19 22Z', white) +
    path('M18 47Q18 32 32 33L46 31Q46 52 18 47Z', lime[2], lime[0]) +
    path('M20 45Q22 34 33 35L44 33Q38 45 20 45Z', lime[0]) +
    dot(27, 41, 3, gold[3]) +
    dot(36, 38, 3, gold[4]),
  nectar:
    line('M8 56 39 25', iris[0], 11) +
    line('M8 56 39 25', gold[2], 7) +
    line('M7 54 38 23', gold[4], 2) +
    metal(
      gold,
      'M19 8Q28 33 57 26 52 41 28 38 16 30 19 8Z',
      'M19 8Q22 34 50 34 43 40 28 38 16 30 19 8',
      'M19 8Q28 33 57 26L46 32 29 28Z'
    ) +
    place(milkDrop, 40, 17, 0.51) +
    gem(rose, 9, 55, 5) +
    gem(rose, 18, 46, 7) +
    gem(rose, 30, 34, 10) +
    star(54, 12, 7, gold[3]),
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
  phoenix:
    metal(
      ruby,
      'M14 48Q2 29 28 12L25 23Q36 8 57 4L52 24 40 32 54 29Q47 43 31 44L40 48Q26 55 14 48',
      'M14 48 57 4 52 24 40 32 54 29Q47 43 31 44L40 48Q26 55 14 48',
      'M14 48Q2 29 28 12L19 32 37 21Z',
      'M29 21Q40 8 57 4L41 16Z'
    ) +
    path('M6 56 21 38 19 28 26 33 53 9 35 31 44 30 27 40 10 60Z', gold[3], gold[1]) +
    path('M43 58 30 46Q28 33 43 40 58 33 56 46Z', rose[2], ruby[0]) +
    star(43, 46, 8),
  longnight:
    mirror(
      metal(
        steel,
        'M3 26 9 10 22 5 32 17V59L14 50 16 32Z',
        'M3 26 22 15 32 21V59L14 50 16 32Z',
        'M3 26 9 10 22 5 15 17ZM14 50 32 53V59Z',
        'M6 19 9 10 22 5Z'
      )
    ) +
    path('M11 23 19 14 32 21 45 14 53 23 46 44 32 51 18 44Z', iris[0], lake[3]) +
    place(crescent(gold), 32, 33, 0.6) +
    star(39, 26, 8, lake[3]),
  frostgrip: place(
    place(iceShard, 16, 25, 0.75, -10) +
      place(iceShard, 29, 27, 0.94) +
      place(iceShard, 43, 24, 0.76, 9) +
      metal(
        lake,
        'M8 25 22 19 33 24 49 20V30Q61 19 58 35L44 49 17 50Z',
        'M8 25 27 34 49 20V30Q61 19 58 35L44 49 17 50Z',
        'M8 25 22 19 28 37 17 34Z',
        'M33 24 49 20 38 28Z'
      ) +
      path('M58 26 40 29 33 39 44 46Z', lake[3], lake[0]) +
      metal(steel, 'M12 42H49V57H12Z', 'M12 49H49V57H12Z', 'M12 42H49L23 48Z') +
      gem(lake, 30, 48, 11) +
      star(30, 47, 7),
    32,
    32,
    1,
    -12
  ),
  dawnlight:
    metal(
      gold,
      'M5 17 19 17 32 4 45 17H59L52 43 32 60 12 43Z',
      'M5 17 32 41 59 17 52 43 32 60 12 43Z',
      'M5 17 19 17 32 4 32 41Z',
      'M5 17 12 22 14 39Z'
    ) +
    path('M12 21 23 21 32 11 41 21H52L48 39 32 53 16 39Z', ruby[1]) +
    path('M32 14 36 28 47 22 43 34H21L17 22 28 28Z', gold[3]) +
    dot(32, 34, 11, gold[2]) +
    dot(32, 34, 7, white) +
    path('M14 34H50L47 40 32 53 17 40Z', lake[1]) +
    line('M13 34H51M25 42H39', lake[3], 4),
  leechplate:
    mirror(
      metal(
        steel,
        'M3 27 8 10 23 5 26 14 32 18V60L13 51 16 34Z',
        'M3 27 18 23 32 33V60L13 51 22 45 16 34Z',
        'M3 27 8 10 23 5 17 16Z M13 51 20 48 32 55V60Z',
        'M5 20 8 10 23 5 12 13Z'
      ) +
        path('M6 27 18 18 28 25 25 42 14 33Z', ink) +
        line('M10 25 18 25 25 34', ruby[2], 5) +
        line('M10 24H18L24 31', ruby[3], 2)
    ) +
    dot(32, 35, 16, steel[0]) +
    dot(32, 35, 13, steel[3]) +
    dot(32, 35, 10, ink) +
    place(droplet(ruby), 32, 34, 0.37),
  scoop: tilted(shaft + sphere(jade, 32, 22, 17) + dot(34, 20, 12, jade[0]) + star(26, 15, 7)),
  juicer:
    place(droplet(ruby), 22, 22, 0.7, -28) + place(droplet(lake), 43, 22, 0.7, 28) + place(pot(lime), 32, 44, 0.64),
  churn: cutter(lime) + place(leaf(jade), 34, 23, 0.5) + star(38, 24, 7),
  runeblade:
    line('M8 56 26 38', jade[0], 11) +
    line('M8 56 26 38', jade[2], 6) +
    metal(
      iris,
      'M13 35 33 10 59 5 54 31 29 51Z',
      'M22 43 59 5 54 31 29 51Z',
      'M13 35 33 10 59 5 34 17Z',
      'M33 10 59 5 38 12Z'
    ) +
    path('M21 38 36 17 53 11 47 28 26 43Z', iris[0]) +
    line('M26 38 36 28 34 22 47 17 42 30 36 28', jade[3], 4) +
    place(leaf(lime), 13, 34, 0.63, -74) +
    place(leaf(jade), 30, 51, 0.63, 31) +
    gem(gold, 21, 43, 8),
  blazing:
    mirror(
      path('M5 21Q23 23 32 46L23 54Q6 47 5 21', lime[2], lime[0]) +
        path('M6 23 29 51Q6 47 6 23', lime[1])
    ) +
    place(flame, 32, 28, 0.91) +
    path('M31 50Q18 43 27 31L30 37 36 22Q48 43 31 50', gold[3]) +
    star(32, 40, 8) +
    mirror(line('M14 56 47 47', gold[0], 10) + line('M14 55 47 46', gold[2], 5)),
  vampblade:
    line('M8 55 24 39', ink, 12) +
    line('M8 55 24 39', gold[1], 7) +
    path('M24 41 55 17 58 34 50 31 49 43 40 39 36 52Z', white, steel[0], 3) +
    metal(
      gold,
      'M15 35Q25 12 59 4L56 24Q44 39 25 45Z',
      'M15 35Q38 36 59 4L56 24Q44 39 25 45Z',
      'M15 35Q25 12 59 4L40 17 37 24 32 21Z',
      'M19 28Q35 9 59 4L36 15Z'
    ) +
    path('M31 35 51 17 47 26Z', ruby[1]) +
    place(leaf(lime), 14, 30, 0.59, -71) +
    place(droplet(ruby), 22, 43, 0.36, 41) +
    star(44, 14, 7),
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
  polar:
    place(ring(lake), 32, 31, 1.12, -19) +
    metal(
      gold,
      'M32 3 39 20 54 23 42 34 45 50 32 41 19 50 22 34 10 23 25 20Z',
      'M10 23 32 29 54 23 42 34 45 50 32 41 19 50 22 34Z',
      'M32 3V29L10 23 25 20ZM32 29 45 50 32 41Z',
      'M32 3 31 21 25 20Z'
    ) +
    star(32, 28, 12) +
    place(ring(lake), 32, 32, 1.07, 17) +
    mirror(star(10, 42, 10, lake[3]) + star(10, 42, 5)),
  banner:
    metal(
      lake,
      'M12 12C31 1 41 23 59 11L51 29 59 43C39 53 33 32 12 43Z',
      'M39 15Q49 19 59 11L51 29 59 43Q48 49 39 43Z',
      'M12 12Q23 5 39 15L36 21 12 18Z',
      'M15 11Q25 7 34 13Z'
    ) +
    line('M12 9V57', gold[0], 10) +
    line('M12 9V57', gold[3], 5) +
    gem(gold, 12, 10, 7) +
    path('M20 24Q30 17 43 24L41 34 31 40 21 33Z', lime[2], lime[0]) +
    place(frogEyes, 31, 31, 0.62) +
    line('M26 30Q31 34 36 30', ink, 3),
  spring:
    metal(
      jade,
      'M32 45 9 52C-8 28 65 23 59 47Q54 66 17 57Z',
      'M9 52 32 45 17 57Q54 66 59 47 40 57 32 45Z',
      'M5 44Q9 28 40 34Z'
    ) +
    mirror(
      path('M32 47Q21 32 6 32 17 19 32 36Z', lake[3], lake[0]) +
        path('M32 46Q19 35 10 32 26 30 32 46', white) +
        dot(12, 19, 4, lake[3])
    ) +
    place(droplet(lake), 32, 24, 0.74) +
    place(healingCross, 32, 26, 0.84) +
    line('M23 47Q33 51 44 46', white, 3),
  mirror_eye:
    line('M13 55 27 39', gold[0], 13) +
    line('M13 55 27 39', gold[2], 8) +
    gem(iris, 13, 55, 6) +
    sphere(gold, 36, 26, 22) +
    sphere(iris, 36, 26, 18) +
    path('M18 26Q36 4 54 26 36 48 18 26', white, iris[0]) +
    dot(36, 26, 10, jade[0]) +
    dot(36, 26, 8, jade[2]) +
    path('M36 17 40 26 36 35 32 26Z', ink) +
    star(32, 22, 5) +
    star(52, 11, 9),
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
