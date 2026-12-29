const { abs, atan2, cos, exp, hypot, PI, sin } = Math

function ease(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function lobe(d, width) {
  return exp(-((d / width) ** 2))
}

function crest({ x, y, z, nx, nz }) {
  // Undo the diagonal and the lean of the comb. Carry its three clefts
  // down the fleshy sides, tapering to a common root below the crown.
  const u = 0.72 * x + 0.694 * (z - 0.11) + 0.21 * (y - 2)
  const side = 0.694 * x - 0.72 * (z - 0.11)
  const clefts = lobe(u + 0.244, 0.043) + lobe(u - 0.032, 0.047) + lobe(u - 0.286, 0.039)
  const bulb = lobe(u + 0.337, 0.082) + lobe(u + 0.12, 0.104) + lobe(u - 0.143, 0.099) + lobe(u - 0.373, 0.064)
  const rise = ease(2, 2.21, y) * ease(0.453, 0.397, abs(u))
  const rim = lobe(abs(side) - 0.078, 0.04)
  const depth = rise * (0.015 * bulb + 0.006 * rim - 0.017 * clefts)
  const lift = rise * (0.022 * bulb - 0.029 * clefts - 0.008 * rim)
  return [nx * depth - 0.18 * lift, lift, nz * depth - 0.17 * lift]
}

function sickle({ x, y, z, nx, ny, nz, g }) {
  // The five quills share a joint at the rump. Estimate the fan angle
  // there, then follow each individual vane as it curls over the top.
  const root = ease(0.13, 1.28, atan2(x - 0.08, y - 0.69))
  let f = root,
    tip = 0
  for (let i = 0; i < 5; i++) {
    const index = i / 4
    const distance = hypot(x + 0.239 - 1.716 * index, y - 1.32 + 0.642 * index, z + 1.725 - 0.795 * index)
    const influence = ease(0.52, 0.21, distance)
    f += (index - f) * influence
    tip = Math.max(tip, ease(0.38, 0.15, distance))
  }
  // The quill sits in a shallow trough on each broad face. Roll the
  // margins under and carry the entire narrow tip past the last rib.
  const ax = 0.88 - 0.68 * f,
    az = 0.34 + 0.55 * f
  const across = abs(nx * ax + 0.04 * ny + nz * az) / hypot(ax, 0.04, az)
  const shaft = 0.025 * lobe(across, 0.215) - 0.008 * lobe(across - 0.32, 0.14)
  const vane = 0.014 * lobe(across - 0.63, 0.26) - 0.006 * ease(0.8, 1, across)
  // The inside radius almost closes underneath the turn of the fan.
  const depth = ease(0.493, 0.59, g) * ease(-0.57, 0.1, ny) * (1 - tip) * (shaft + vane)
  return [nx * depth - 0.023 * tip * (1 - f), ny * depth - 0.025 * tip, nz * depth + 0.014 * tip]
}

function wing({ x, y, z, nx, ny, nz }) {
  const t = ease(1.17, 0.36, y)
  const u = z - 0.11 + 0.39 * t * t
  const fan = u / (0.57 + 0.32 * sin(PI * t))
  const phase = 2 * PI * (4.3 * fan + 0.36 * t - 0.17)
  const rib = 0.016 * cos(phase) - 0.005 * cos(2 * phase)
  // The shorter coverts lap over the long flight feathers. Lift their
  // rounded ends, leaving a scalloped shadow just underneath.
  const seam = y - 0.808 - 0.29 * z + 0.047 * cos(phase + PI)
  const cover = 0.023 * lobe(seam - 0.057, 0.097) - 0.01 * lobe(seam + 0.045, 0.05)
  const outer = ease(0.47, 0.73, abs(x))
  const depth =
    outer *
    ease(1.21, 1.02, y) *
    ease(0.351, 0.47, y) *
    (0.011 + cover + rib * ease(0.12, -0.11, seam) + 0.009 * cos(phase + PI) * ease(0, 0.22, seam))
  const fringe = ease(0.67, 0.39, y) * (0.019 + 0.012 * cos(phase) * ease(0.375, 0.51, y))
  return [nx * depth, ny * depth - fringe, nz * depth - 0.54 * fringe]
}

export function relief(p) {
  const { x, y, z, bone } = p
  if (bone === 'comb') return crest(p)
  if (bone === 'train' || bone.startsWith('plume.')) return sickle(p)
  if (bone.startsWith('wing.') || bone.startsWith('primaries.')) return wing(p)
  if (bone !== 'body' && bone !== 'hackles' && bone !== 'head') return 0

  const a = atan2(abs(x), z + 0.025 - 0.17 * ease(0.44, 1.61, y))
  const cape = ease(0.34, 0.65, y) * ease(1.48 + 0.22 * ease(0.87, 2, a), 1.19, y)
  // Three overlapping tiers sweep upward from the breastbone to the
  // nape. Alternate the tips so each row falls into the gaps below.
  let breast = 0
  for (let i = 0; i < 3; i++) {
    const phase = (11 + i) * a + PI * i + 0.56 * sin(2 * a)
    const v = y - 0.526 - 0.273 * i - 0.13 * (1 - cos(a)) + 0.061 * cos(phase)
    const vane = 0.5 + 0.5 * cos(phase)
    breast += (0.015 + 0.015 * vane) * lobe(v - 0.096, 0.134) - 0.012 * lobe(v + 0.035, 0.061)
  }
  return cape * breast
}
