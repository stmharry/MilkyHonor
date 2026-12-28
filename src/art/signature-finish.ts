import { Color } from 'three'
import type { Signature } from '../sim/types.ts'
import { smooth } from './math.ts'

const { abs, atan2, cos, hypot, max, min, sin } = Math
const line = (distance: number, width: number) => smooth(width, width * 0.32, abs(distance))
const diamond = (x: number, y: number) => smooth(1, 0.54, abs(x) + abs(y))

// Coordinates are in standing bind heights. Paint the broad fields first.
// Return the coverage of the polished inlay, which stays over a custom dye.
function finish(
  [shadow, light, accent, inlay]: [number, number, number, number],
  [roughness, scatter, polish]: [number, number, number],
  pattern: (c: Color, x: number, y: number, z: number, low: Color, high: Color, detail: Color) => number,
) {
  const low = new Color(shadow),
    high = new Color(light),
    detail = new Color(accent)
  return {
    roughness,
    scatter,
    polish,
    inlay: new Color(inlay),
    sample(c: Color, x: number, y: number, z: number) {
      return pattern(c, x, y, z, low, high, detail)
    },
  }
}

export const signatureFinishes = {
  pondSovereign: finish(
    [0x064b5b, 0x45e6ad, 0xff789c, 0xffdf75],
    [0.29, 0.49, 0.58],
    (c, x, y, z, deep, jade, lotus) => {
      // Two rows of offset lotus petals around the belly. Echo the gold
      // edge at the wrists, clear of the face and the fragment-painted bib.
      const angle = atan2(x, z - 0.014)
      const crown = 0.55 + 0.135 * (1 - abs(sin(4 * angle)))
      const hem = 0.38 + 0.108 * (1 - abs(cos(4 * angle)))
      const wrist = abs(x) - 0.422 + 0.24 * z
      c.copy(deep).lerp(jade, smooth(-0.05, 0.21, y - crown))
      c.lerp(lotus, smooth(0.08, 0, y - hem) * smooth(0.22, 0.36, y))
      const edge = max(line(y - crown, 0.026), line(y - hem, 0.021))
      return max(edge * smooth(0.32, 0.22, abs(x)), line(abs(wrist) - 0.023, 0.012))
    },
  ),
  starCourier: finish(
    [0x202461, 0x448fff, 0x70ecff, 0xffce51],
    [0.43, 0.64, 0.34],
    (c, x, y, z, night, blue, comet) => {
      // Paired contrails sweep up the flanks toward the tail. A small
      // four-point star sits above the eyes and another spans the saddle.
      const trail = y - 0.387 + 0.25 * z + 0.06 * cos(8 * z)
      const flank = smooth(0.29, 0.11, z)
      c.copy(night).lerp(blue, smooth(0.25, 0.9, y))
      c.lerp(comet, flank * line(trail + 0.07, 0.045))
      const star = max(
        diamond(x / 0.076, (y - 0.896) / 0.105) * smooth(0.25, 0.33, z),
        diamond(x / 0.148, (z + 0.14) / 0.21) * smooth(0.44, 0.54, y),
      )
      const cuff = line(abs(x) - 0.205 + 0.22 * (z - 0.24), 0.024) * smooth(0.76, 0.83, y)
      return max(star, cuff, flank * line(trail, 0.041))
    },
  ),
  gildedTitan: finish(
    [0x8d3810, 0xffc241, 0x802035, 0xffef9f],
    [0.25, 0.16, 0.92],
    (c, x, y, z, bronze, gold, garnet) => {
      // Stacked chevrons span the deltoids and meet over the spine.
      // The lower pair continues down the raised forearms as bracers.
      const plate = y - 0.52 - 0.39 * abs(x) + 0.12 * z
      const bracer = y - 0.25 + 0.28 * abs(x)
      c.copy(bronze).lerp(gold, 0.28 + 0.72 * smooth(-0.9, 0.8, cos(19 * plate)))
      c.lerp(garnet, max(line(plate, 0.065), line(bracer, 0.061)))
      return max(line(abs(plate) - 0.054, 0.021), line(abs(bracer) - 0.054, 0.018))
    },
  ),
  frostByte: finish(
    [0x12285c, 0x387ec7, 0x896bff, 0x7fffff],
    [0.23, 0.41, 0.73],
    (c, x, y, z, navy, frost, violet) => {
      // Bent circuit traces along the guard hairs, ending in square pads.
      // Leave the eyebrow and the split white blaze framed in darker blue.
      const u = abs(x)
      const trace = y - 0.415 - min(0.113, max(0, z + 0.18)) + 0.28 * u
      const pad = max(abs(z + 0.214), abs(trace))
      const ear = y - 0.887 - 0.48 * (u - 0.145)
      c.copy(navy).lerp(frost, smooth(0.13, 0.65, y) * smooth(0.83, 0.62, y))
      c.lerp(violet, line(trace - 0.093, 0.043))
      return max(line(trace, 0.024), line(pad, 0.055), line(ear, 0.019))
    },
  ),
  moonPhantom: finish(
    [0x231944, 0x985dd6, 0x533c99, 0xc4eeff],
    [0.52, 0.66, 0.24],
    (c, x, y, z, dusk, violet, shadow) => {
      // Cut a waxing crescent into each broad cheek below the eyes.
      // Dark stripes curl over the rump and ring the sweeping tail.
      const u = abs(x) - 0.293,
        v = y - 0.425
      const disc = smooth(0.163, 0.105, hypot(u, v))
      const cut = smooth(0.087, 0.145, hypot(u - 0.063, v + 0.046))
      const stripe = cos(26 * (z - 0.25 * abs(x)) + 3 * y)
      c.copy(dusk).lerp(violet, smooth(0.1, 0.86, y))
      c.lerp(shadow, smooth(0, 0.86, stripe) * smooth(0.23, -0.12, z))
      return max(disc * cut * smooth(0.11, 0.3, z), diamond(x / 0.092, (y - 0.86) / 0.079))
    },
  ),
  celestialOracle: finish(
    [0x39216f, 0xf181ac, 0x6665df, 0xffdd87],
    [0.33, 0.42, 0.53],
    (c, x, y, z, plum, rose, iris) => {
      // Tilted orbits cross the long neck. Repeat their golden nodes as
      // a constellation along the raised tail, below the cream throat.
      const angle = atan2(x, z)
      const orbit = y - 0.65
      const tilt = 0.118 * sin(angle + 0.42)
      c.copy(plum).lerp(rose, smooth(0.23, 0.94, y))
      c.lerp(iris, smooth(-0.1, 0.15, z - 0.35 * y + 0.16))
      const nodes = line(sin(23 * (x - z)), 0.59) * smooth(-0.11, -0.24, z)
      return max(line(abs(orbit) - abs(tilt), 0.033), nodes)
    },
  ),
} satisfies Record<Signature, ReturnType<typeof finish>>
