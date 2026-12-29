// Mai faces +Z. Work in the companion's bind space so a marking carried on a
// separate shell can follow exactly the same warp as the coat beneath it.
const { abs, atan2, cos, exp, hypot, sign, sin, sqrt } = Math

function fade(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function swell(u, v = 0) {
  return exp(-u * u - v * v)
}

// A lock of guard hairs, fuller at the root and combed to one side at
// the end. The shallow part alongside it catches light on a dark coat.
function lock(along, across, width) {
  const t = fade(-1, 1, along)
  const w = across / width / (1.18 - 0.58 * t) + 0.65 * t * t
  return fade(1, 0.16, abs(along)) * (swell(w) - 0.48 * swell((w + 1.28) / 0.73))
}

function muzzle(x, y, z) {
  // Leave the bridge under the nose, the philtrum and the lip line fixed.
  const u = abs(x)
  const nose = hypot(u / 0.141, (z - 1.49 + 0.39 * (y - 1.616)) / 0.084, (y - 1.616) / 0.104)
  const free =
    fade(1.486, 1.543, y) *
    fade(1.675, 1.602, y) *
    fade(1.064, 1.235, z) *
    fade(0.041, 0.152, u) *
    fade(1.13, 1.51, nose)
  const pad = free * swell((z - 1.376) / 0.16, (y - 1.54) / 0.107)
  const crease = free * swell((z - 1.226 + 0.52 * (y - 1.54)) / 0.04)
  return [sign(x) * (0.023 * pad - 0.005 * crease), -0.006 * pad, 0.01 * pad]
}

function face(x, y, z) {
  const u = abs(x)
  const side = fade(0.176, 0.429, u)
  const eye = hypot((u - 0.22) / 0.162, (y - 1.802 - 0.17 * (u - 0.22)) / 0.116)
  const clear = 1 - fade(0.897, 0.992, z) * fade(1.5, 1.07, eye)
  // A round zygomatic arch breaks into two little swept-back points. Warp
  // the existing cheek cones as well as the skull, including their tips.
  const cheek = swell((y - 1.664) / 0.127, (z - 0.856) / 0.26)
  const rake = y - 0.34 * (z - 0.77) + 0.19 * (u - 0.46)
  const ruff =
    0.021 * lock((z - 0.81) / 0.239, rake - 1.59, 0.05) +
    0.016 * lock((z - 0.798) / 0.18, rake - 1.503, 0.038) +
    0.007 * lock((z - 0.728) / 0.263, rake - 1.7, 0.038)
  const temple =
    0.01 * swell((z - 0.63) / 0.21, (y - 1.874) / 0.143) -
    0.006 * swell((z - 0.703) / 0.207, (y - 1.762) / 0.044)
  // The shallow brow follows the lid, lifting the outer end only a little.
  // Fade before the blaze and before the crown socket.
  const brow = y - 1.971 + 1.45 * (u - 0.229) ** 2
  const arch =
    fade(0.953, 1.075, z) *
    fade(0.053, 0.114, u) *
    (0.014 * swell(brow / 0.055, (u - 0.22) / 0.146) + 0.004 * lock((u - 0.202) / 0.15, brow - 0.062, 0.025))
  const nape = fade(0.673, 0.406, z) * fade(2.069, 1.939, y)
  const sweep = y + 0.72 * u * u
  const mane =
    nape *
    (0.015 * swell((sweep - 1.832) / 0.19) +
      0.009 * lock((sweep - 1.786) / 0.221, u - 0.128 + 0.27 * (y - 1.773), 0.057) +
      0.006 * lock((sweep - 1.814) / 0.195, u - 0.254 + 0.36 * (y - 1.751), 0.041))
  const volume = side * (0.017 * cheek + ruff + temple)
  return [
    sign(x) * clear * (volume + side * 0.65 * mane + 0.42 * arch),
    clear * (0.24 * arch - side * (0.39 * ruff + 0.005 * cheek) - 0.35 * mane),
    clear * (arch - 0.4 * side * ruff - mane + 0.009 * side * cheek),
  ]
}

function ear(x, y, z) {
  // Undo the quadratic height and shear of the pinna. h and w are the
  // original shell coordinates, mirrored so positive w is the outer rim.
  const h = (2 * (y - 2.218)) / (0.348 + sqrt(0.348 ** 2 + 0.184 * (y - 2.218)))
  const w = (abs(x) - 0.342 - 0.062 * h) / (0.181 * (1 - 0.72 * h))
  const depth = z + 0.102 * h + 0.058 * w
  const radius = hypot(w, h)
  const root = fade(1.977, 2.159, y)
  const bowl = fade(0.706, 0.751, depth) * fade(0.824, 0.54, radius)
  const fold = w + 0.21 - 0.43 * h + 0.45 * h * h
  const cup =
    bowl *
    (0.019 * swell(fold / 0.194, (h + 0.123) / 0.456) +
      0.012 * swell((w + 0.187 + 0.63 * h) / 0.2, (h - 0.17) / 0.262) -
      0.013 * swell((w - 0.199) / 0.357, (h + 0.023) / 0.49))
  const roll = 0.014 * swell((radius - 0.834) / 0.119, (depth - 0.862) / 0.063)
  const back =
    fade(0.739, 0.63, depth) *
    (0.015 * swell((w - 0.13 * h) / 0.411, (h - 0.27) / 0.72) +
      0.006 * lock((h - 0.06) / 0.72, w + 0.46 - 0.12 * h, 0.162))
  const flick = fade(0.51, 1, h)
  const edge =
    fade(0.57, 0.953, radius) *
    (0.009 * w +
      0.012 * swell((h + 0.04) / 0.225, (w - 0.921) / 0.317) -
      0.008 * swell((h - 0.32) / 0.173, (w - 0.889) / 0.299))
  return [
    sign(x) * root * (edge + 0.017 * flick),
    root * (0.014 * flick + 0.005 * h),
    root * (cup + roll - back - 0.021 * flick),
  ]
}

function trunk(x, y, z) {
  // Scapula runs up and back. A shorter counter-curve at the haunch
  // leaves a tucked waist between the ribs and the powerful rear leg.
  const u = abs(x)
  const side = fade(0.127, 0.396, u)
  const shoulder = z - 0.442 + 0.509 * (y - 1)
  const flank = z + 0.656 + 0.35 * (y - 0.928)
  const mass =
    0.031 * swell(shoulder / 0.213, (y - 1.027) / 0.39) -
    0.01 * swell((shoulder + 0.256) / 0.064, (y - 1.041) / 0.256) +
    0.019 * swell((z - 0.018) / 0.268, (y - 0.971) / 0.255) -
    0.013 * swell((z + 0.346) / 0.162, (y - 0.921) / 0.237) +
    0.03 * swell(flank / 0.212, (y - 0.914) / 0.325) +
    0.011 * swell((flank + 0.247) / 0.119, (y - 0.951) / 0.224)
  const lay = y - 0.27 * z - 0.26 * z * z
  const coat =
    0.009 * lock((0.39 - z) / 0.36, lay - 1.03, 0.066) +
    0.006 * lock((0.253 - z) / 0.29, lay - 0.922, 0.044) +
    0.007 * lock((0.03 - z) / 0.357, lay - 1.202, 0.059) +
    0.008 * lock((-z - 0.629) / 0.284, y - 1.097 - 0.64 * (z + 0.647), 0.063)
  const bib = fade(0.681, 0.926, z) * fade(1.425, 1.218, y)
  const line = y - 0.93 * u
  const chest =
    bib *
    (0.024 * swell((y - 0.979) / 0.307, u / 0.325) +
      0.012 * lock((0.179 - u) / 0.24, line - 0.839, 0.074) +
      0.008 * lock((0.135 - u) / 0.217, line - 1.021, 0.055))
  const spine = fade(1.159, 1.395, y) * fade(0.506, 0.134, z)
  const back =
    spine *
    (0.016 * swell(u / 0.169, (z + 0.25) / 0.546) +
      0.007 * lock((-0.183 - z) / 0.427, u - 0.116 - 0.17 * z, 0.056))
  return [
    sign(x) * side * (mass + coat + 0.46 * chest),
    back - 0.33 * chest - 0.21 * side * coat,
    chest - 0.012 * fade(-0.795, -1.046, z) * swell((y - 0.959) / 0.26),
  ]
}

function paw(x, y, z) {
  // The hand and boot share the same three toes. Fan each digit out from
  // the wrist, carrying its nail and pad, with zero lift at ground level.
  const front = z > 0
  const u = abs(x) - (front ? 0.289 : 0.268)
  const v = z - (front ? 0.592 : -0.751)
  const spread = fade(0.054, 0.254, v)
  const free = fade(0.021, 0.087, y)
  const toe = swell(u / 0.047) + 0.78 * swell((abs(u) - 0.092) / 0.038)
  const knuckle = (0.016 * toe - 0.006) * swell((v - 0.155) / 0.08)
  const wrist = 0.012 * swell((v - 0.039) / 0.101, (y - 0.159) / 0.085)
  return [
    sign(x) * u * (0.145 * spread + 0.056 * free),
    free * (knuckle + wrist),
    0.014 * spread * swell(u / 0.071) + wrist,
  ]
}

function brush({ y, z, nx, ny, nz }) {
  // The tail follows almost a quarter circle after the straight
  // root. Use its polar angle for a single comb direction through all joints.
  const angle = atan2(y - 1.73, -z - 1.1)
  const t = (angle + 1.934) / 2.096
  const radial = ny * sin(angle) - nz * cos(angle)
  const around = atan2(nx, radial) + 0.94 * t
  const fan = fade(0.047, 0.316, t) * fade(0.97, 0.749, t)
  const plume =
    fan *
    (0.021 +
      0.01 * radial +
      0.007 * cos(5 * around + 0.41 * sin(3 * around)) +
      0.004 * cos(8 * around - 1.1) * swell((t - 0.59) / 0.294))
  const tip = fade(0.76, 1, t)
  return [nx * plume + 0.012 * tip, ny * plume + 0.035 * tip, nz * plume + 0.021 * tip]
}

export function relief(p) {
  const { x, y, z, bone, soft, polish } = p
  if (bone === 'wag' || bone === 'tail' || bone === 'tip') return brush(p)
  if (bone.startsWith('ear.')) return ear(x, y, z)
  // The freckle ovals use the default finish, the white muzzle uses fur.
  if (bone === 'head' && (soft > 0.9 || (soft > 0.48 && polish < 0.06))) return muzzle(x, y, z)
  if (bone.startsWith('hand.') || bone.startsWith('boot.')) {
    if (soft < 0.3) return paw(x, y, z)
  }
  // Exclude glass, ink, glints, jaw and teeth. The primary influence can
  // change halfway along any limb or the throat, even on a single ring.
  if (soft < 0.51 || soft > 0.54) return 0
  if (y >= 1.487) return face(x, y, z)
  const body = trunk(x, y, z)
  if (y > 1.29) {
    const head = face(x, y, z)
    const t = fade(1.29, 1.487, y)
    return body.map((d, i) => d + t * (head[i] - d))
  }
  if (bone === 'body' || y >= 0.764) return body
  const fore = z > 0
  const u = abs(x) - (fore ? 0.289 : 0.268)
  const v = z - (fore ? 0.55 : -0.824)
  const tendon = 0.086 * swell((v + 0.039) / 0.082, (y - 0.419) / 0.246)
  const hock = 0.014 * swell((y - 0.337) / 0.139, (v + 0.091) / 0.162)
  const t = fade(0.438, 0.764, y)
  const leg = [sign(x) * u * tendon, 0.35 * hock, -hock + 0.074 * v * swell((y - 0.546) / 0.157)]
  return leg.map((d, i) => d + t * (body[i] - d))
}
