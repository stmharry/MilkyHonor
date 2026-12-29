const bell = (t) => Math.exp(-t * t)

function fade(lo, hi, value) {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

// The pads and the orb are one skin. Pull in the root of each step and
// let the weight spill a little farther over the toes than the heels.
export function relief({ x, y, z, soft }) {
  if (soft < 0.7 || y <= 0.035 || y >= 1.37) return 0
  const side = Math.abs(x)
  const pad = Math.hypot(side - 0.28, z - 0.028)
  const step =
    bell((pad - 0.176) / 0.115) *
    ((0.009 + 0.007 * fade(-0.12, 0.2, z)) * bell((y - 0.103) / 0.07) -
      0.011 * bell((y - 0.206 - 0.16 * z) / 0.052))

  // A soft crescent beneath each cheek turns up and vanishes around the flank.
  const turn = y - 0.54 - 0.34 * (z - 0.36) ** 2
  const cheek =
    fade(0.29, 0.62, side) *
    fade(-0.46, 0.26, z) *
    (0.021 * bell((turn - 0.157) / 0.172) - 0.009 * bell(turn / 0.065))
  const haunch = 0.013 * bell((side - 0.405) / 0.285) * bell((y - 0.486) / 0.204) * fade(0.23, -0.29, z)

  // The small seed scar follows the round of the back. Roll its lower
  // edge out and ease the two ends into the broader hollow above.
  const arc = y - 1.02 + 0.73 * x * x + 0.31 * x
  const seed =
    fade(-0.25, -0.48, z) *
    bell(((x - 0.025) / 0.246) ** 2) *
    (0.009 * bell((arc + 0.076) / 0.064) -
      0.017 * bell(arc / 0.064) +
      0.01 * bell((x - 0.095) / 0.082) * bell(arc / 0.042) -
      0.006 * bell((arc - 0.06) / 0.19))
  const crown = 0.009 * bell((side - 0.394) / 0.227) * bell((y - 1.18) / 0.235)

  // Reserve the moving lenses, mouth, cheek plaster and belly sticker.
  const front = fade(0.13, 0.4, z)
  const face = 1 - fade(0.645, 0.498, side) * fade(0.58, 0.758, y)
  const badge = fade(0.165, 0.31, Math.hypot(side - 0.215, y - 0.467))
  const clear = 1 - front * (1 - face * badge)
  return (step + cheek + haunch + seed + crown) * clear * fade(0.035, 0.095, y) * fade(1.37, 1.23, y)
}
