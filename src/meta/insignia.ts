import type { Recall, Signature } from '../sim/types.ts'
import {
  crescent,
  dot,
  gem,
  gold,
  ink,
  iris,
  jade,
  lake,
  line,
  metal,
  mirror,
  path,
  place,
  ring,
  rose,
  star,
  white,
} from '../ui/icons/enamel.ts'

// Keep the silhouettes distinct at footer size. Each recall floats over a return ring.
const petal = metal(gold, 'M32 4Q12 24 32 42Q52 24 32 4Z', 'M32 4Q52 24 32 42Z', 'M32 4 26 24 32 34Z')
const circuit = line('M32 5V19M24 10 32 17 40 10', lake[3], 4) + dot(32, 5, 3, white)
const vortex =
  path('M6 29C4 2 44 -5 51 18Q26 1 6 29Z', rose[2]) + path('M6 29C6 17 20 7 32 9Q14 13 6 29Z', rose[4])

export const insignia: Record<Signature | Exclude<Recall, 'classic'>, string> = {
  pondSovereign:
    mirror(
      path('M31 48Q7 45 4 16L21 28 17 11Q31 17 31 48Z', jade[2], gold[3]) +
        path('M29 46 7 21 18 42Z', jade[1]) +
        dot(6, 15, 4, gold[3]),
    ) +
    metal(rose, 'M32 4Q11 26 32 45Q53 26 32 4Z', 'M32 4Q53 26 32 45Z', 'M32 5 25 25 32 35Z') +
    metal(gold, 'M11 41Q32 47 53 41L49 53H15Z', 'M15 49H49V53H15Z', 'M12 41Q32 46 52 41L50 45H14Z') +
    gem(jade, 32, 46, 13) +
    star(32, 43, 6),
  starCourier:
    mirror(
      path('M27 26 2 9Q4 22 12 25L5 24Q8 34 23 38Z', lake[3], lake[0]) + path('M4 12 23 27 9 21Z', white),
    ) +
    metal(lake, 'M12 25H52V53H12Z', 'M12 53 32 36 52 53Z', 'M12 25 32 42 52 25Z') +
    line('M12 25 32 42 52 25', gold[3], 3) +
    star(32, 32, 21, gold[2]) +
    star(32, 32, 13) +
    star(45, 10, 6),
  gildedTitan:
    mirror(
      metal(
        gold,
        'M31 17 4 5 9 36 16 43 20 54 32 60Z',
        'M6 10 23 33 20 54 12 29Z',
        'M4 5 11 28 12 16 29 22Z',
      ) +
        path('M12 26 31 32 29 48 18 40Z', ink) +
        path('M15 30 28 34 26 39 19 36Z', jade[3]),
    ) +
    metal(gold, 'M32 3 44 20 36 33 32 60 28 33 20 20Z', 'M32 4 44 20 36 33 32 60Z', 'M32 3 20 20 32 17Z') +
    gem(jade, 32, 20, 10) +
    star(12, 11, 7),
  frostByte:
    [0, 60, 120, 180, 240, 300].map((angle) => place(circuit, 32, 32, 1, angle)).join('') +
    path('M15 23H21V17H43V23H49V41H43V47H21V41H15Z', lake[1], white, 3) +
    path('M20 25H44V39H20Z', ink) +
    path('M24 28H29V36H24ZM35 28H40V36H35Z', lake[3]),
  moonPhantom:
    crescent(gold) +
    metal(
      iris,
      'M22 12 34 21H44L55 11 57 34 39 48 21 34Z',
      'M54 15 57 34 39 48 46 31Z',
      'M22 12 34 21 29 28Z',
    ) +
    path('M24 27 37 31 35 36Q27 36 24 27ZM54 27 41 31 43 36Q51 36 54 27Z', ink) +
    line('M29 31 33 33M49 31 45 33', jade[3], 3) +
    star(39, 16, 9),
  celestialOracle:
    dot(32, 32, 24, iris[1]) +
    mirror(line('M24 11Q7 20 12 41L19 50', gold[3], 3) + dot(11, 39, 4, gold[4])) +
    path('M3 32Q32 5 61 32Q32 59 3 32Z', iris[3], gold[3], 3) +
    dot(32, 32, 14, iris[0]) +
    star(32, 32, 13) +
    gem(gold, 32, 9, 8) +
    gem(gold, 32, 55, 8),
  starGate:
    place(ring(lake), 32, 40) +
    path('M13 46V25Q13 13 32 5Q51 13 51 25V46L43 42V25Q43 17 32 13Q21 17 21 25V42Z', iris[2], lake[3], 3) +
    star(32, 28, 16, gold[3]) +
    star(32, 28, 10) +
    star(51, 16, 7),
  goldenLotus:
    place(ring(jade), 32, 40) +
    mirror(place(petal, 20, 34, 0.95, -53)) +
    petal +
    mirror(path('M32 44Q13 48 4 32Q23 32 32 44Z', gold[2], gold[3])) +
    star(32, 29, 9),
  neonVortex:
    vortex +
    place(vortex, 32, 32, 1, 180) +
    place(ring(lake), 32, 31, 1.1, -28) +
    gem(iris, 32, 30, 13) +
    star(32, 28, 7),
  seasonGlory:
    place(ring(gold), 32, 40) +
    mirror(
      metal(
        gold,
        'M27 20 3 9 10 27 17 29 12 31 23 39Z',
        'M6 14 24 26 23 39 12 31 17 29Z',
        'M3 9 26 20 24 25Z',
      ),
    ) +
    path('M32 5 48 17 44 36 32 49 20 36 16 17Z', lake[1], gold[3], 4) +
    path('M32 8 44 18 22 33 19 18Z', lake[2]) +
    star(32, 25, 17, gold[2]) +
    star(32, 25, 10),
}
