const bell = (t) => Math.exp(-t * t)

function fade(lo, hi, value) {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

// The lenses are bound to the same bone as the yolk. Only the shell
// carries the soft finish. Keep the entire rocking edge and hat seat.
export function relief({ x, y, z, soft }) {
  if (soft < 0.7 || y <= 0.16 || y >= 1.51) return 0
  const a = Math.atan2(x, z)
  const front = Math.cos(a)
  const side = Math.abs(x)

  // Move the widest latitude down a touch. Ease the shoulder back into
  // the crown and let a broad, slightly twisted oval travel up the shell.
  const oval = Math.cos(2 * a + 0.84 * (y - 0.64))
  const body =
    (0.013 - 0.003 * oval) * bell((y - 0.528) / 0.298) - (0.007 + 0.002 * oval) * bell((y - 1.104) / 0.239)
  const shoulder = 0.007 * bell((y - 1.327 + 0.06 * front) / 0.157)

  // Shallow growth line at the heel. A rolled edge thickens towards
  // the back, dips on one side, then runs out under the belly.
  const heel = y - 0.355 + 0.095 * front - 0.032 * Math.sin(2 * a + 0.45)
  const rim = (0.77 - 0.23 * front) * (0.0075 * bell((heel + 0.064) / 0.081) - 0.005 * bell(heel / 0.053))

  // Sparse pin dimples at the turn of the shell, graded in size.
  const u = Math.abs(a) - 1.16
  const pores =
    -0.0032 * bell(u / 0.076) * bell((y - 1.076) / 0.042) -
    0.0024 * bell((u - 0.146) / 0.063) * bell((y - 1.142) / 0.036) -
    0.0018 * bell((u - 0.2) / 0.052) * bell((y - 1.04) / 0.035)

  const face = 1 - fade(0.505, 0.34, side) * fade(0.87, 1.065, y)
  const sticker = fade(0.24, 0.43, Math.hypot(side - 0.204, y - 0.695))
  const clear = 1 - fade(0.21, 0.68, front) * (1 - face * sticker)
  return (body + shoulder + rim + pores) * clear * fade(0.16, 0.37, y) * fade(1.51, 1.37, y)
}
