// Keep the coat close to the loaf. Longer strokes curl around the back,
// with shorter ones just under the cheeks and along the tail.
const { abs, exp, hypot, sign } = Math
const bell = (t) => exp(-t * t)
function fade(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function lock(t) {
  return bell(t) - 0.3 * bell((t + 1.26) / 0.65)
}

function point({ x, y, z, nx, ny, nz }) {
  // Invert the tapered ear so the rolled edge follows the honey cup.
  const up = (y - 1.568) / 0.214
  const side = (abs(x) - 0.344 - 0.061 * up) / (0.152 * (1 - 0.78 * up))
  const depth = z + 0.058 * up + 0.035 * side
  const radius = hypot(up, side)
  const roll = 0.007 * bell((radius - 0.81) / 0.17) - 0.009 * bell(radius / 0.47)
  const tuck = 0.006 * bell((side + 0.4 - 0.23 * up) / 0.25) * bell((up + 0.22) / 0.46)
  const d =
    fade(0.41, 0.5, depth) * (roll + tuck) + 0.008 * fade(0.4, 0.31, depth) * bell((side - 0.3 * up) / 0.43)
  const tip = fade(0.38, 1, up)
  return [nx * d + sign(x) * 0.003 * tip, ny * d + 0.006 * tip, nz * d - 0.006 * tip]
}

function brush({ x, y, z, nx, ny, nz }) {
  // The underside leads into a pair of parted locks on the rising hook.
  // Carry the very end as a single point, including its collapsed fan.
  const tip = fade(0.94, 1.116, y) * fade(-1.09, -0.889, x)
  const bend = bell((x + 1.1) / 0.32) * bell((y - 0.837) / 0.32)
  const ridge = z + 1.19 - 0.39 * (y - 0.86)
  const d =
    (1 - tip) *
    (0.011 * bell((x + 0.61) / 0.42) * bell((y - 0.34 - 0.08 * (x + 0.61)) / 0.146) +
      bend * (0.006 + 0.018 * lock((ridge - 0.044) / 0.079) + 0.01 * bell((ridge + 0.11) / 0.065)) +
      0.009 * bell((y - 1.106) / 0.13) * bell((x + 1.04) / 0.21))
  return [nx * d + 0.024 * tip, ny * d + 0.009 * tip, nz * d + 0.006 * tip]
}

function paw(x, y, z, front) {
  // The dips between the pads run back across the top of the foot,
  // disappearing before the rolled wrist. Leave the sole level.
  const u = x - (front ? 0.444 : 0.516)
  const toe =
    fade(0.01, 0.06, y) * fade(0.192, 0.139, y) * (front ? fade(0.85, 0.959, z) : fade(-0.48, -0.4, z))
  const pad =
    0.01 * bell(u / 0.053) + 0.009 * bell((abs(u) - 0.127) / 0.046) - 0.008 * bell((abs(u) - 0.067) / 0.027)
  const cushion = 0.006 * fade(0.01, 0.078, y) * bell((y - 0.115) / 0.087) * fade(0.045, 0.179, abs(u))
  return toe * pad + cushion
}

export function relief(p) {
  if (p.soft < 0.9) return 0
  const { bone, y, z } = p
  const x = abs(p.x)
  if (bone.startsWith('point.')) return point(p)
  if (bone === 'balance' || bone === 'plume') return brush(p)
  if (bone.startsWith('hand.') || bone.startsWith('boot.')) return paw(x, y, z, z > 0)

  // Sweep two soft ridges around the cheek. Stop before the bead and
  // keep the tiny mouth clear as the head rolls onto either shoulder.
  const sweep = y - 0.18 * z + 0.14 * z * z
  const cheek =
    fade(0.371, 0.508, x) *
    bell((z - 0.386) / 0.309) *
    (0.014 * lock((sweep - 1.231) / 0.086) + 0.012 * lock((sweep - 1.107) / 0.075))
  const bib =
    fade(0.683, 0.853, z) *
    fade(0.984, 0.863, y) *
    (0.011 * lock((y - 0.681 - 0.48 * x * x) / 0.133) + 0.008 * lock((y - 0.499 - 0.51 * x * x) / 0.118)) *
    bell(x / 0.504)
  const crown =
    fade(1.473, 1.614, y) *
    bell((z - 0.418) / 0.215) *
    (0.009 * lock((p.x + 0.072 - 0.38 * (z - 0.44)) / 0.105) +
      0.006 * bell((p.x - 0.121 - 0.31 * (z - 0.44)) / 0.087))

  const shoulder =
    fade(0.523, 0.776, x) *
    bell((y - 0.502) / 0.278) *
    (0.014 * lock((z - 0.334 + 0.36 * (y - 0.5)) / 0.211) + 0.012 * bell((z + 0.495) / 0.321))
  const mantle =
    fade(0.02, -0.58, z) *
    fade(0.26, 0.58, y) *
    (0.012 * lock((y - 0.829 - 0.43 * x * x) / 0.158) +
      0.009 * lock((y - 0.58 - 0.39 * x * x) / 0.149) +
      0.008 * bell((x - 0.19) / 0.161) * bell((y - 1.06) / 0.301))
  return cheek + bib + crown + shoulder + mantle
}
