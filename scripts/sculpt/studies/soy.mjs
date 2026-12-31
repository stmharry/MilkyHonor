const { abs, atan2, cos, exp, hypot, max, min, sin } = Math

function fade(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const bell = (x, width) => exp(-((x / width) ** 2))

function bob(x, y, z) {
  // The cut is tilted and the back swings out below the ears. Carry the
  // lining with the outer locks at the fold so the hem keeps its thickness.
  const back = z + 0.032 + 0.029 * fade(1.33, 1.008, y)
  const a = atan2(x / 0.622, back / 0.582)
  const hem = y - 1.008 - 0.018 * sin(a) + 0.011 * cos(a)
  const radius = hypot(x / 0.622, back / 0.582)
  const outer = fade(0.69, 0.97, hypot(radius, max(0, y - 1.413) / 0.608))
  const fringe = fade(0.22, 0.025, hem)
  // Follow the chestnut streaks into the part. Give the deep separations
  // less width than the convex locks and stagger their tips in small groups.
  const flow = 10 * a + 0.66 * sin(3 * a) + 2 * y + 0.46 * fringe
  const lock = 0.5 + 0.5 * cos(flow)
  const sweep = cos(3 * a - 1.8 * y + 0.45)
  // Feather the relief across the narrow folded faces of the part.
  const part = fade(0.53, 0.26, abs(a - 0.19)) * fade(1.53, 1.7, y)
  const crown = fade(0.05, 0.54, radius) * (1 - 0.94 * part)
  const tuck = 0.01 * bell(hem - 0.098, 0.094) - 0.011 * bell(hem, 0.039)
  const relief = 0.009 + 0.011 * lock - 0.018 * (1 - lock) ** 3 + 0.006 * sweep + tuck
  const scale = (crown * outer * relief) / max(0.08, hypot(x, back))
  const drop = fringe * (0.007 - 0.014 * lock - 0.008 * sweep)
  return [x * scale, drop + 0.01 * fade(1.79, 2.02, y), back * scale]
}

function basin(x, y, z) {
  const dz = z - 0.855
  const r = hypot(x, dz)
  // A dozen shallow chased lobes between the foot and the first lathe
  // line. Stop short of the handle welds and the inner return of the rim.
  const flute = 0.5 + 0.5 * cos(12 * atan2(x, dz))
  const apron = fade(0.425, 0.51, y) * fade(0.658, 0.55, y) * fade(0.27, 0.37, r)
  const chase = apron * (0.016 * flute ** 2 - 0.004)
  const bead =
    fade(0.587, 0.633, y) * fade(0.404, 0.425, r) * fade(0.666, 0.65, y) * 0.006 * bell(y - 0.65, 0.018)
  const lip = fade(0.43, 0.463, r) * fade(0.785, 0.817, y)
  const scale = (chase + bead + 0.009 * lip) / max(0.1, r)
  return [x * scale, 0.004 * lip, dz * scale]
}

export function relief({ x, y, z, bone, polish, soft }) {
  if (bone === 'bob') return bob(x, y, z)
  if (polish > 0.8) return basin(x, y, z)
  if (polish > 0.25 && polish < 0.32) {
    // Move each island of froth with the swell. Pin the meniscus.
    const r = hypot(x, z - 0.855)
    const wave = 0.007 * sin(15 * x + 9 * (z - 0.855)) + 0.004 * cos(24 * r - 0.9)
    return [0, wave * fade(0.395, 0.293, r), 0]
  }
  if (soft < 0.4) return 0
  const side = abs(x)
  if (bone === 'head') {
    // A recessed ear cup and a low cheek pad below the lenses.
    const ear = hypot((y - 1.35) / 0.067, (z - 0.11) / 0.057)
    const cup = 0.006 * bell(ear - 0.86, 0.26) - 0.014 * bell(ear, 0.58)
    const blush = bell(side - 0.34, 0.105) * bell(y - 1.25, 0.068)
    if (side > 0.593) return [Math.sign(x) * fade(0.593, 0.645, side) * cup, 0, 0]
    return 0.013 * blush * fade(0.26, 0.36, z) * fade(1.3, 1.26, y) * fade(0.15, 0.24, side)
  }
  if (bone.startsWith('leg.')) {
    const toe = bell(y - 0.103, 0.055) * fade(0.105, 0.24, z)
    return fade(0.026, 0.065, y) * fade(0.22, 0.17, y) * (0.011 * toe + 0.005 * bell(y - 0.11, 0.054))
  }
  if (bone === 'body' || bone === 'bowl') {
    // Round the load-bearing elbow, then let it pinch where the arm
    // straightens. Taper away well before the fingers and the steel.
    const elbow = fade(0.418, 0.54, side) * fade(0.62, 0.45, z) * fade(0.04, 0.21, z)
    const fold = z - 0.337 + 0.48 * (y - 0.65)
    const arm = elbow * (0.012 * bell(fold + 0.094, 0.13) - 0.006 * bell(fold, 0.04))
    const back = fade(0.015, -0.23, z) * fade(0.34, 0.48, y)
    const bend = y - 0.67 + 0.38 * x * x
    return arm + back * (0.014 * bell(bend + 0.14, 0.18) - 0.007 * bell(bend, 0.048))
  }
  return 0
}
