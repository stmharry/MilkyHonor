import type { HeroId } from '../../sim/types.ts'
import {
  type Enamel,
  bottle,
  coin,
  comet,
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
  shock,
  sphere,
  star,
  steel,
  timepiece,
  white,
  wing,
} from './enamel.ts'

const fist = (c: Enamel) =>
  metal(
    c,
    'M13 33V17L21 13 25 15 26 10 34 9 37 13 45 12 48 17 53 18 55 31 46 45 46 54 20 55 20 47 8 35 9 26 18 23 30 29 26 36Z',
    'M8 35 19 37 29 42 44 34 55 26 46 45 46 54 20 55 20 47Z M22 15 25 25 22 24ZM35 12 36 27 32 24ZM46 17 47 26 43 26Z',
    'M13 22V17L21 13 21 21Z M26 10 34 9 32 19 26 22ZM37 13 45 12 41 23 38 22Z M9 26 18 23 30 29 15 29 8 35Z',
    'M26 10 34 9 26 15ZM9 26 18 23 23 26Z',
  ) +
  line('M20 47 45 45', gold[3], 5) +
  gem(gold, 32, 46, 7)
const spin = (c: Enamel) =>
  metal(
    c,
    'M5 34C4 9 37 -6 52 19L57 13 58 36 35 29 45 25C41 10 13 13 5 34',
    'M5 34Q19 0 47 17L53 28 58 36 35 29 45 25C41 10 13 13 5 34',
    'M5 34Q10 5 39 10 16 12 5 34 M57 13 53 26 58 36Z',
  )
const claws = (c: Enamel) =>
  metal(
    c,
    'M5 43Q12 19 39 8L16 31ZM13 53Q18 27 55 9L30 34ZM26 57Q33 36 58 24Z',
    'M13 53 30 34 55 9 26 30ZM5 43 16 31 39 8 14 27ZM26 57 58 24 39 39Z',
    'M14 45 26 30 55 9 24 28ZM8 32 16 22 39 8Z',
  )
const sun = (c: Enamel) =>
  path(
    'M32 3 38 16 53 11 48 26 61 32 48 38 53 53 38 48 32 61 26 48 11 53 16 38 3 32 16 26 11 11 26 16Z',
    c[3],
    c[1],
  ) + sphere(c, 32, 32, 17)
const sand = metal(
  gold,
  'M5 31 16 14 38 8 55 21 58 36 44 52 21 55 8 46Z',
  'M8 46 28 41 39 28 55 21 58 36 44 52 21 55ZM5 31 16 14 20 29Z',
  'M16 14 38 8 55 21 39 28 20 29Z',
  'M16 14 38 8 24 19 20 29Z',
)
const parcel =
  metal(gold, 'M9 20 32 9 55 20V45L32 56 9 45Z', 'M32 31 55 20V45L32 56Z', 'M9 20 32 9 55 20 32 31Z') +
  path('M17 16 24 13 47 24V49L40 52V27ZM40 13 47 16 24 27V52L17 49V24Z', ruby[2]) +
  star(32, 19, 10)
const wave = (c: Enamel) =>
  metal(
    c,
    'M4 48C20 42 10 9 39 9Q57 8 57 29Q41 15 36 33Q32 47 58 42Q41 63 4 48Z',
    'M4 48Q21 46 29 30 25 55 58 42 43 63 4 48 M36 33Q43 11 57 29 42 19 36 33',
    'M4 48C20 42 10 9 39 9Q57 8 57 29L47 17 46 22 34 16 37 22 26 22Q19 44 4 48Z',
    'M18 29Q28 -3 53 16 37 10 18 29',
  ) +
  dot(11, 26, 3, c[3]) +
  star(41, 11, 7)
const wind = (c: Enamel) =>
  path(
    'M3 27Q32 25 39 15C43 1 21 8 31 16C9 5 53 -5 46 18Q43 31 3 27M6 37Q41 35 56 19Q57 41 6 37M8 43Q50 35 44 51C38 67 20 56 29 49C30 56 40 54 36 48Z',
    c[3],
    c[1],
  )
const spark = (c: Enamel) =>
  path('M32 4 39 23 59 32 39 40 32 60 24 40 5 32 24 23Z', c[2], c[0]) +
  path('M32 4 32 32 5 32 24 23ZM32 32 59 32 39 40 32 60Z', c[3]) +
  star(32, 32, 14)
const eyes = (c: Enamel) =>
  path('M4 32Q32 2 60 32Q32 62 4 32Z', c[3], c[0]) +
  dot(32, 32, 15, c[1]) +
  dot(32, 32, 10, ink) +
  star(30, 27, 7)
const echo = (c: Enamel) =>
  mirror(path('M15 10Q-7 32 15 54Q4 32 15 10 M22 16Q6 32 22 48Q15 32 22 16', c[3], c[1]))
const steam = (c: Enamel) =>
  path(
    'M20 29C-2 19 29 14 14 8C36 14 8 22 20 29M34 28C13 18 42 9 28 3C53 10 24 20 34 28M46 27C30 21 55 12 44 8C68 14 39 21 46 27',
    c[3],
  )
const heart = (c: Enamel) =>
  metal(
    c,
    'M32 55C-24 20 20 -5 32 19C44 -5 88 20 32 55',
    'M32 55Q56 42 56 25 41 43 19 46Z',
    'M9 31Q6 7 26 15L19 19Z M32 19Q41 7 51 15L40 17Z',
    'M11 25 14 16 22 15Z',
  )

const frost: Enamel = [ink, '#2267bc', '#6ec8ff', '#b5faff', '#ffffff']
const stuffing =
  path(
    'M14 46C-4 43 2 17 18 21C16 1 46 2 46 20C65 15 67 45 51 44Q46 62 31 51Q13 59 14 46Z',
    frost[4],
    frost[1],
    4,
  ) +
  path('M6 31Q11 44 22 37Q26 49 38 40Q50 46 59 32Q58 42 49 42Q45 58 31 48Q15 57 16 44Q7 42 6 31', frost[2])
const jaw =
  metal(
    frost,
    'M6 32Q13 5 34 7Q54 7 58 32L48 22Q30 14 16 23Z',
    'M6 32Q26 0 58 32L48 22Q30 14 16 23Z',
    'M8 27Q19 2 43 10Q23 9 8 27',
  ) +
  mirror(
    path('M13 21 24 17 20 35Q14 30 13 21ZM24 17 32 16 28 24Z', frost[4], ink, 1.6) +
      path('M13 21 18 20 20 35Q14 29 13 21', frost[2]),
  )

// Passive followed by the three cast slots in simulation order.
const art: Record<HeroId, [string, string, string, string]> = {
  frog: [
    mirror(dot(18, 19, 10, jade[2]) + dot(18, 17, 6, white) + dot(19, 17, 3, ink)) +
      metal(
        jade,
        'M8 27Q32 15 56 27Q56 53 32 54Q8 53 8 27',
        'M8 31Q32 52 56 31Q52 54 32 54Q12 54 8 31',
        'M11 27 31 21 23 27Z',
      ) +
      star(32, 47, 12, gold[3]),
    comet(lime) + place(fist(jade), 37, 27, 1, 38) + star(44, 9, 8),
    spin(jade) + place(spin(lime), 32, 32, 1, 180) + gem(gold, 32, 32, 10),
    shock(gold) + path('M16 14 31 36 46 7 41 38 23 40Z', lime[3]) + place(fist(jade), 32, 24, 0.79, 180),
  ],
  cat: [
    path('M8 12 25 22H39L56 12 52 43 32 56 12 43Z', iris[1], iris[0]) +
      mirror(path('M12 19 21 25 14 29ZM14 33 29 37Q22 46 14 33', rose[3])) +
      star(32, 26, 7),
    comet(iris) + place(paw(rose), 37, 26, 0.85, 32),
    path('M6 39 16 39 16 31H27V23H36V53H6Z', iris[1]) + place(claws(iris), 36, 28, 0.94) + star(45, 15, 10),
    crescent(lake) + place(claws(rose), 32, 31, 1, -82) + star(50, 43, 10),
  ],
  powder: [
    mirror(
      metal(ruby, 'M27 12 7 26 19 52 26 47 18 30 28 25Z', 'M7 26 18 30 26 47 19 52Z', 'M7 26 27 12 18 26Z'),
    ) + place(spark(gold), 32, 31, 0.62),
    line('M8 53Q46 50 32 31C8 8 54 -1 55 22S15 49 24 27', ruby[1], 8) +
      line('M8 52Q46 49 32 30C8 7 54 -2 55 21S15 48 24 26', gold[3], 4) +
      place(spark(ruby), 39, 23, 0.53),
    sphere(gold, 32, 23, 16) +
      mirror(
        metal(
          ruby,
          'M8 13Q4 52 39 40L31 56Q-1 52 8 13',
          'M8 13Q9 48 32 46L31 56Q-1 52 8 13',
          'M10 31 19 41 33 42 23 46Z',
        ),
      ) +
      star(32, 44, 9),
    place(sun(ruby), 32, 32, 0.89) + place(ring(gold), 29, 24, 1.1, -35) + star(12, 42, 8),
  ],
  bean: [
    place(paw(gold), 20, 39, 0.61, -20) + place(paw(lime), 43, 23, 0.61, 25),
    comet(gold) + place(sand, 37, 27, 0.84, 25) + star(30, 14, 7),
    sphere(lake) + place(sand, 32, 32, 0.62) + star(18, 16, 11),
    shock(ruby) +
      path('M7 41Q15 4 30 32Q47 -9 56 37Q42 14 31 49Q15 23 7 41', gold[3]) +
      place(sand, 41, 18, 0.48),
  ],
  sigma: [
    timepiece + mirror(gem(iris, 12, 41, 6)) + gem(iris, 32, 54, 6),
    place(spin(iris), 32, 32, 1, 65) + place(fist(lake), 26, 31, 0.85, -43) + star(12, 24, 8),
    place(timepiece, 32, 32, 0.78) +
      place(spin(lake), 33, 31, 0.94, 212) +
      path('M8 15 30 9 19 29Z', lake[3]) +
      star(37, 19, 8),
    echo(lake) +
      metal(
        iris,
        'M15 8H49Q48 22 36 32Q48 42 49 56H15Q16 42 28 32Q16 22 15 8',
        'M32 32 47 15 36 32 49 56H32Z',
        'M19 17H43L32 30ZM19 52 32 38 45 52Z',
      ) +
      line('M14 8H50M14 56H50', gold[3]) +
      star(32, 32, 9),
  ],
  dog: [
    place(
      path(
        'M24 24C2 24 11 5 21 10C27 -1 43 9 34 20L44 36C58 30 64 48 51 48C50 61 30 61 34 43Z',
        gold[3],
        gold[1],
      ),
      32,
      32,
      1,
      -80,
    ) + star(14, 16, 7),
    wind(gold) + place(eyes(jade), 33, 33, 0.83, -10),
    place(shield(steel), 32, 32, 0.89) + claws(gold) + star(45, 18, 9),
    comet(ruby) + place(parcel, 36, 29, 0.9, 25) + place(wing(gold), 18, 26, 0.58, -91),
  ],
  mai: [
    // A torn teddy with a stitched eye and a loose wad of stuffing.
    dot(16, 19, 12, ink) +
      dot(16, 19, 10, gold[2]) +
      dot(16, 19, 6, rose[2]) +
      metal(
        gold,
        'M10 38Q7 12 35 13L32 21 43 18 39 28 52 27 47 38 55 42Q52 56 32 56Q11 56 10 38Z',
        'M10 38Q20 57 44 44L47 38 55 42Q52 56 32 56Q11 56 10 38',
        'M11 33Q14 14 35 13L32 18Q18 18 11 33',
      ) +
      line('M17 27 25 35M25 27 17 35', ink, 3.5) +
      dot(32, 43, 10, gold[4]) +
      path('M26 39Q32 36 38 39Q32 50 26 39', ink) +
      place(stuffing, 45, 26, 0.46, -16) +
      place(stuffing, 51, 10, 0.19),
    place(jaw + place(jaw, 32, 32, 0.96, 180) + star(32, 32, 12, ruby[2]) + star(32, 32, 6), 32, 32, 1, -22),
    steam(lime) +
      path('M5 23 17 30Q32 23 47 30L59 23 54 45 32 56 10 45Z', ink, lime[1]) +
      mirror(path('M13 31 30 35Q19 48 13 31', frost[3])) +
      mirror(place(leaf(lime), 18, 48, 0.5, -108)) +
      place(leaf(jade), 33, 51, 0.35, -38) +
      dot(53, 15, 3, lime[3]),
    metal(
      frost,
      'M19 16C77 -5 71 40 10 35Q28 33 44 23C18 32 -1 24 19 16M8 32Q19 44 55 31Q54 48 18 46ZM20 46Q37 53 47 43L26 59Z',
      'M10 35Q50 31 56 17Q63 36 10 35M18 46Q38 44 55 31Q54 48 18 46M26 59 28 54 47 43Z',
      'M11 22Q17 9 51 13Q22 14 11 22M8 32Q19 44 55 31Q41 42 15 41Z',
      'M10 35Q32 32 49 20Q43 30 10 35',
    ) +
      path('M22 23Q25 17 45 18Q39 23 22 23', lake[1]) +
      place(droplet(lake), 14, 15, 0.38, -36) +
      dot(50, 45, 7, rose[3]) +
      dot(49, 44, 6, frost[2]) +
      star(47, 42, 5) +
      star(48, 15, 9) +
      dot(9, 27, 3, frost[3]),
  ],
  mouse: [
    metal(
      ruby,
      'M18 7 32 11 46 7 39 21Q72 57 32 57Q-8 57 25 21Z',
      'M39 21Q42 51 14 53Q72 65 39 21',
      'M18 7 32 11 25 21ZM24 25Q10 34 14 45Z',
    ) +
      line('M21 20H43', gold[3]) +
      place(coin, 32, 38, 0.54),
    path('M31 56 7 21 28 37 34 12 38 38 57 21Z', gold[2]) +
      mirror(place(coin, 14, 26, 0.4)) +
      place(coin, 32, 18, 0.55),
    comet(gold) + place(paw(gold), 38, 26, 0.85, 29) + place(coin, 39, 31, 0.31),
    shock(ruby) +
      path('M11 17 19 36 21 8ZM32 39 42 8 29 10ZM45 32 56 14 48 12Z', gold[3]) +
      place(coin, 17, 28, 0.37) +
      place(coin, 47, 23, 0.39) +
      place(coin, 32, 41, 0.5),
  ],
  fish: [
    ring(lake) +
      metal(
        jade,
        'M31 43Q27 33 13 32L5 12 28 21 32 30Q33 9 55 7Q55 27 42 30L36 43Z',
        'M5 12 26 28 31 43 27 33 13 32Z M55 7 42 30 36 43 36 27Z',
        'M5 12 28 21 32 30ZM55 7Q36 11 32 30Z',
      ) +
      star(34, 38, 7),
    comet(lake) +
      metal(
        lake,
        'M8 55 34 22 17 25 56 7 42 46 41 30Z',
        'M8 55 56 7 42 46 41 30Z',
        'M8 55 34 22 17 25 56 7Z',
        'M8 55 56 7 38 20Z',
      ) +
      star(49, 13, 7),
    ring(jade) + place(droplet(lake), 32, 26, 0.77, 180) + dot(14, 22, 4, lake[3]) + dot(20, 12, 3, white),
    wave(lake) + place(crescent(steel), 42, 32, 0.55, 5) + star(46, 30, 11),
  ],
  rabbit: [
    place(crescent(rose), 31, 31, 1.05) + place(parcel, 36, 27, 0.69, 16),
    ring(rose) +
      mirror(
        metal(rose, 'M29 44Q2 16 16 7Q31 7 29 44', 'M29 44 17 17 20 31Z', 'M16 7Q11 18 19 30Q2 12 16 7'),
      ) +
      star(32, 39, 9),
    comet(rose) +
      place(parcel, 18, 44, 0.39, -14) +
      place(parcel, 29, 33, 0.51) +
      place(parcel, 42, 20, 0.67, 21),
    place(crescent(rose), 18, 29, 0.53, -30) +
      place(crescent(rose), 43, 41, 0.64, 200) +
      place(crescent(gold), 37, 20, 0.67, 99) +
      star(30, 32, 12),
  ],
  rooster: [
    place(sun(ruby), 31, 28, 0.86) + place(wing(gold), 35, 34, 0.91) + star(44, 24, 8),
    mirror(place(leaf(ruby), 16, 30, 0.54, -63)) +
      place(leaf(gold), 32, 29, 0.75, -45) +
      path('M13 25 32 57 50 25 32 44Z', gold[3]),
    wind(lake) + place(wing(gold), 31, 26, 0.84),
    echo(gold) +
      metal(
        ruby,
        'M17 49Q17 35 26 25L20 16 30 19 38 6 41 19 52 17 43 28 54 34 42 37 39 53Z',
        'M17 49 35 38 42 37 39 53Z',
        'M17 49 26 25 43 28 32 28Z M43 28 54 34 42 37Z',
      ) +
      dot(36, 31, 3, ink) +
      star(44, 18, 7),
  ],
  soy: [
    steam(lime) + sphere(iris, 18, 38, 11) + sphere(jade, 46, 38, 11) + sphere(lime, 32, 43, 15),
    comet(lime) +
      place(
        metal(
          lime,
          'M23 6H41V21L55 43Q61 56 45 56H19Q3 56 9 43L23 21Z',
          'M41 21 55 43Q61 56 45 56H19L44 45Z',
          'M23 8 18 32H47L39 21 41 8Z',
          'M24 30 29 28 19 45 15 43Z',
        ) +
          line('M21 7H43', gold[3]) +
          dot(36, 42, 5, iris[1]),
        37,
        27,
        0.82,
        31,
      ),
    comet(lime) +
      place(pot(jade), 35, 35, 0.86, 17) +
      path('M16 13Q27 4 39 19L55 22 50 28Z', lime[3]) +
      dot(38, 10, 4, lime[2]),
    steam(lime) +
      place(pot(iris), 32, 38, 0.9) +
      path('M26 31H38V37H44V47H38V53H26V47H20V37H26Z', lime[3], lime[0]),
  ],
  tea: [
    cup(iris) + place(spin(gold), 32, 32, 1.05, 165),
    place(cup(iris), 21, 27, 0.72, -14) + place(cup(rose), 42, 36, 0.76, 12) + star(35, 24, 9),
    wave(iris) + dot(26, 43, 5, gold[3]) + dot(39, 48, 4, rose[3]) + dot(15, 40, 3, white),
    mirror(place(cup(iris), 16, 37, 0.57, -22)) + place(cup(rose), 32, 23, 0.7) + star(32, 47, 13, gold[3]),
  ],
  little: [
    place(leaf(jade), 35, 29, 0.97) + place(leaf(lime), 17, 30, 0.51, -78) + gem(gold, 28, 49, 8),
    shock(lime) + place(paw(jade), 32, 23, 0.8, -12),
    place(spark(lime), 22, 36, 0.74) + place(spark(jade), 41, 25, 0.76) + star(18, 12, 6),
    echo(jade) + place(paw(lime), 32, 32, 0.57) + star(32, 50, 10),
  ],
  egg: [
    egg + path('M12 37 23 33 32 42 41 34 52 37 40 40 32 50 23 39Z', gold[0]) + star(24, 19, 9),
    shield(gold) + sphere(gold, 32, 30, 15) + star(26, 23, 8),
    ring(gold) +
      place(egg, 32, 26, 0.83) +
      mirror(path('M8 23 24 37 30 36 27 52 11 44Z', steel[3], steel[0])) +
      gem(ruby, 32, 45, 8),
    place(sun(gold), 32, 29, 0.86) + mirror(place(wing(steel), 19, 41, 0.58, -95)) + star(32, 31, 14),
  ],
  veil: [
    place(leaf(lake), 32, 32, 0.89, 19) +
      path('M46 6 26 29 35 32 15 57 45 29 36 26Z', white) +
      star(42, 17, 8),
    wind(lake) +
      path('M5 54 26 24 29 32 57 7 36 40 34 34Z', lake[3], ink) +
      path('M7 53 33 32 55 9 34 39Z', white),
    line('M10 45Q37 62 43 38C52 14 16 10 20 30Q25 41 39 24L54 10', ink, 10) +
      line('M10 45Q37 62 43 38C52 14 16 10 20 30Q25 41 39 24L54 10', lake[2], 6) +
      line('M10 45Q37 60 42 38C51 16 17 11 21 30Q25 41 39 24L54 10', white, 2) +
      star(51, 14, 11),
    ring(iris) +
      mirror(path('M6 56 22 26 25 33 56 6 31 42 30 36Z', lake[2], ink)) +
      path('M7 8 32 29 56 6 36 32 56 56 32 36 9 56 28 32Z', white) +
      star(32, 32, 12, rose[2]),
  ],
  bottle: [
    place(droplet(rose), 32, 31, 0.93) + place(heart(ruby), 32, 37, 0.5),
    heart(ruby) +
      line('M6 32H21L27 22 34 43 41 31H58', ink, 7) +
      line('M6 32H21L27 22 34 43 41 31H58', jade[3], 4),
    ring(rose) + place(bottle(gold), 37, 25, 0.77, 126) + path('M26 28 13 39Q35 50 47 39Q33 44 26 28', white),
    mirror(place(wing(gold), 19, 33, 0.58, -95)) +
      place(heart(rose), 32, 30, 0.65) +
      star(32, 28, 10) +
      ring(gold),
  ],
  trickster: [
    steam(lime) + place(eyes(iris), 32, 37, 1) + star(44, 40, 8, lime[3]),
    ring(lime) + place(sun(iris), 32, 30, 0.83) + gem(lime, 32, 30, 12) + star(25, 19, 7),
    comet(lime) + place(eyes(lime), 34, 26, 0.86, -19) + path('M9 51 56 12 49 25Z', iris[3]),
    shock(iris) +
      mirror(place(leaf(lime), 16, 32, 0.59, -77)) +
      place(leaf(iris), 32, 25, 0.65, -45) +
      star(32, 38, 15),
  ],
}
export const abilities = Object.fromEntries(
  Object.entries(art).flatMap(([hero, slots]) =>
    slots.map((svg, i) => [hero + '-' + (i ? i - 1 : 'p'), svg]),
  ),
)
