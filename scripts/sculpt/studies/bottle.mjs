const { abs, atan2, cos, exp, hypot, max, min } = Math

function fade(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const bell = (x, width) => exp(-((x / width) ** 2))

function collar(x, y, z) {
  // Keep the original sixteen ribs in phase. Round each crest, then
  // cut a reveal above the lower bead before the reeding starts.
  const r = max(0.295, hypot(x, z))
  const flute = 0.5 + 0.5 * cos(16 * atan2(x, z))
  const grip = fade(1.309, 1.341, y) * fade(1.413, 1.386, y)
  const lower = 0.009 * bell(y - 1.273, 0.018) - 0.004 * bell(y - 1.303, 0.012)
  const roll = 0.007 * bell(y - 1.421, 0.015)
  const edge = fade(0.33, 0.402, r)
  const dr = edge * (lower + roll + grip * (0.014 * flute ** 2 - 0.004))
  return [(x * dr) / r, 0.004 * edge * fade(1.414, 1.44, y), (z * dr) / r]
}

function silicone(x, y, z) {
  // A soft shoulder bead and a hollow under the flexible bulb. The
  // collar seat and the small return at the opening stay untouched.
  const flange = 0.011 * bell(y - 1.483, 0.027) - 0.005 * bell(y - 1.516, 0.019)
  const neck = -0.009 * bell(y - 1.644, 0.045) + 0.008 * bell(y - 1.76, 0.051)
  const scale = (fade(1.443, 1.474, y) * fade(1.841, 1.794, y) * (flange + neck)) / max(0.06, hypot(x, z))
  return [x * scale, 0, z * scale]
}

function shell(x, y, z, mark) {
  // Two scoops for the fingers sweep up the back, narrowing the waist
  // above the round heel. Ease their rims out beneath the shoulder.
  if (y <= 0.176 || y >= 1.237) return 0
  const a = abs(atan2(x, z / 0.944))
  const axis = 2.07 + 0.25 * (y - 0.63)
  const u = (a - axis) / 0.405
  const v = (y - 0.675) / 0.334
  const scoop = hypot(u, v)
  const grip = 0.009 * bell(scoop - 1, 0.21) - 0.023 * bell(scoop, 0.72)
  const side = fade(0.98, 1.5, a)
  const shoulder = 0.01 * bell(y - 1.134, 0.054) - 0.005 * bell(y - 1.05, 0.044)
  const heel = 0.014 * bell(y - 0.287, 0.042) - 0.006 * bell(y - 0.345, 0.028)
  const wall = side * (grip + shoulder + heel) * fade(0.176, 0.247, y) * fade(1.237, 1.168, y)

  // Frame the milk panel but leave a flat bed for all seven graduations.
  const border = fade(0.15, 0.27, z) * fade(0.135, 0.21, abs(x)) * fade(0.79, 0.702, y)
  const rim = border * (0.008 * bell(mark + 0.068, 0.11) - 0.004 * bell(mark - 0.113, 0.096))
  const scale = (wall + rim) / max(0.25, hypot(x, z))
  return [x * scale, 0, z * scale]
}

export function relief({ x, y, z, soft, polish, mark }) {
  if (polish > 0.5) return silicone(x, y, z)
  if (polish > 0.25) return collar(x, y, z)
  if (soft < 0.7) return 0
  if (mark !== 1) return shell(x, y, z, mark)

  // The mittens share the shell finish but carry no panel. Set a curved
  // wrist crease behind the palm, with a little spring on the outer pad.
  const side = abs(x)
  const wrist = 0.72 * (z - 0.345) - 0.57 * (y - 0.62) - 0.39 * (side - 0.527)
  const crease = -0.008 * bell(wrist, 0.032) + 0.006 * bell(wrist + 0.055, 0.049)
  const pad = 0.012 * bell(wrist - 0.13, 0.098)
  return fade(0.19, 0.32, z) * fade(0.31, 0.421, side) * (crease + pad)
}
