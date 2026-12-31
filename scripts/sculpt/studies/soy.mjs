const { abs, atan2, cos, exp, hypot, max, min, sin } = Math

function fade(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const bell = (x, width) => exp(-((x / width) ** 2))

function bob(x, y, z) {
  // Trace the curve of the tucked ends in the same sections as the hair.
  // Ease the grooves out at the part, crown and inner return of the fringe.
  const tuck = fade(1.383, 1.077, y)
  const dx = x / (0.432 * (1 - 0.092 * tuck))
  const dz = (z + 0.024 - 0.023 * tuck) / 0.435
  const a = atan2(dx, dz)
  const hem = y - 1.077 - 0.012 * sin(a) + 0.014 * cos(a)
  const outer = fade(0.74, 0.97, hypot(dx, dz, max(0, y - 1.528) / 0.493))
  const part = fade(0.56, 0.13, abs(a - 0.246)) * fade(1.52, 1.75, y)
  const crown = fade(0.08, 0.57, hypot(dx, dz)) * (1 - 0.94 * part)
  const flow = 14 * a + 0.68 * sin(3 * a) + 2.2 * y + 0.32 * tuck
  const lock = 0.5 + 0.5 * cos(flow)
  const arc = 0.005 * bell(hem - 0.12, 0.1) - 0.009 * bell(hem, 0.043)
  const relief = 0.004 + 0.008 * lock - 0.009 * (1 - lock) ** 3 + arc
  const scale = (crown * outer * relief) / max(0.08, hypot(dx, dz))
  return [dx * scale, (0.002 - 0.007 * lock) * fade(0.15, 0.02, hem), dz * scale]
}

export function relief({ x, y, z, bone, soft }) {
  if (bone === 'bob') return bob(x, y, z)
  if (soft < 0.4) return 0
  const side = abs(x)
  if (bone === 'head') {
    // Round the cheek below each eye, stopping clear of the lip seam.
    const cheek = bell(side - 0.218, 0.097) * bell(y - 1.286, 0.062)
    return 0.009 * cheek * fade(0.16, 0.29, z) * fade(1.338, 1.298, y) * fade(0.08, 0.16, side)
  }
  if (bone.startsWith('leg.')) {
    const toe = bell(y - 0.078, 0.046) * fade(0.108, 0.245, z)
    return fade(0.021, 0.059, y) * (0.01 * toe + 0.004 * bell(y - 0.127, 0.069))
  }
  if (bone.startsWith('arm.') || bone.startsWith('hand.')) {
    const elbow = bell(y - 0.604, 0.101) * fade(0.325, 0.478, side)
    const palm = bell(y - 0.396, 0.073) * fade(0.138, 0.245, z)
    return 0.009 * elbow + 0.007 * palm - 0.003 * bell(y - 0.478, 0.033)
  }
  if (bone === 'body') {
    // Carry the weight low around the flanks. Keep the front clear for the
    // sticker and the shoulder line smooth under the moving arms.
    const flank = fade(0.11, -0.17, z) * fade(0.19, 0.38, y)
    const curve = y - 0.6 + 0.36 * x * x
    return flank * (0.015 * bell(curve + 0.138, 0.179) - 0.004 * bell(curve, 0.051))
  }
  return 0
}
