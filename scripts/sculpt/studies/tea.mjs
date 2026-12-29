const { abs, atan2, cos, exp, hypot, max, min, sin } = Math

function fade(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const bell = (x, width) => exp(-((x / width) ** 2))

function cup(x, y, z, mark) {
  const r = hypot(x, z)
  const a = atan2(x, z)
  // Overlapping petals rise from the rounded seat. Shorten them beneath
  // the smile and ease the edges into the cream panel.
  const petal = 0.5 + 0.5 * cos(10 * a + 0.72 * sin(2 * a))
  const rise = fade(0.35, 0.59, y) * fade(0.91 + 0.26 * petal, 0.58, y)
  const sides = fade(0.68, 1.18, abs(a))
  const foot = rise * sides * (0.029 * petal ** 1.5 - 0.008)
  const panel =
    fade(0.07, 0.35, z) *
    fade(0.916, 0.79, y) *
    (0.012 * fade(0.12, -0.21, mark) - 0.005 * bell(mark - 0.09, 0.13))

  // A single broad tea leaf pressed into the back of the pot. The vein
  // curves up from the flutes and the two planes peel away from it.
  const t = fade(0.77, 1.48, y)
  const blade = sin(Math.PI * t)
  const across = x - 0.14 * sin(3.9 * t - 1.16)
  const width = 0.04 + 0.208 * blade
  const leaf =
    fade(-0.44, -0.59, z) *
    blade *
    (0.018 * bell(across, width) + 0.009 * bell(across, 0.05) - 0.009 * bell(abs(across) - width, 0.054))

  // Raise the outside of the rolled lip, with a shallow thumb line
  // underneath. Leave the bore circular where it meets the spinning tea.
  const rim = fade(1.522, 1.68, y) * fade(0.578, 0.689, r)
  const curl = 0.014 + 0.006 * cos(5 * a + 0.5)
  const line = 0.008 * bell(y - 1.576, 0.032) * fade(1.532, 1.56, y) * fade(0.59, 0.65, r)
  const scale = (foot + panel + leaf + rim * curl - line) / max(0.1, r)
  return [x * scale, rim * (0.008 + 0.005 * cos(5 * a + 0.5)), z * scale]
}

function leaves(x, z) {
  // Measure along the two actual blades from the shared stem. Lift their
  // tips and curl the outer margins up around the bright central vein.
  const angle = x > 0 ? 2.29 : -2.05
  const u = (x * sin(angle) + (z - 0.148) * cos(angle)) / (x > 0 ? 0.481 : 0.411)
  const v = (z - 0.148) * sin(angle) - x * cos(angle)
  const curl = 0.015 * (v / 0.133) ** 2 + 0.01 * bell(v, 0.028) - 0.006
  return [0, fade(0.105, 0.37, u) * (curl + 0.023 * fade(0.58, 1, u)), 0]
}

export function relief({ x, y, z, bone, mark, polish, nx, ny, nz }) {
  if (bone === 'body') {
    // Only the pulled loop has no panel distance. Keep both roots buried.
    if (mark === 1) {
      const arch = bell(x - 0.98, 0.16) * fade(1.48, 1.62, y)
      const ridge = bell(z + 0.163 + 0.4 * (x - 0.53), 0.055)
      return fade(0.68, 0.85, x) * (0.02 * arch + 0.009 * ridge + 0.006 * nx)
    }
    return cup(x, y, z, mark)
  }
  if (bone === 'brew') {
    if (polish > 0.5) return 0
    return leaves(x, z)
  }
  if (bone === 'steam') {
    const t = (y - 1.654) / 0.503
    const bend = fade(0, 0.34, t)
    return [bend * 0.021 * sin(10 * t + 0.38), 0.014 * bend * t, bend * 0.016 * cos(7 * t)]
  }
  if (bone.startsWith('arm.') || bone.startsWith('hand.')) {
    // Turn the yellow sleeve over the olive palm.
    const seam = y - 0.708 + 0.21 * (abs(x) - 0.79) - 0.08 * (z - 0.42)
    return (
      fade(0.651, 0.683, y) *
      fade(0.9, 0.83, y) *
      (0.014 * bell(seam - 0.036, 0.053) - 0.005 * bell(seam + 0.024, 0.024))
    )
  }
  if (bone.startsWith('boot.') || bone.startsWith('leg.')) {
    const toe = 0.009 * fade(0.17, 0.34, z) * fade(0.051, 0.12, y) * fade(0.17, 0.12, y)
    const ankle = 0.011 * bell(y - 0.193, 0.038) * fade(0.14, 0.17, y) * fade(0.3, 0.25, y)
    return [ankle * nx, toe + ankle * ny, ankle * nz]
  }
  return 0
}
