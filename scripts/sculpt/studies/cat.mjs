// Cat has one continuous skin from the chin to the hindquarters. Lay each
// lock along a curved section of that skin, with a small tuck below its lip.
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
  // Undo the ear's lean and taper so the roll follows the peach inlay.
  const up = (y - 1.605) / (0.212 + 0.066 * (y - 1.605))
  const side = (abs(x) - 0.538 - 0.091 * up) / (0.221 * (1 - 0.61 * up))
  const depth = z + 0.052 * up + 0.046 * side
  const radius = hypot(up, side)
  const roll = 0.009 * bell((radius - 0.83) / 0.19) - 0.012 * bell(radius / 0.55)
  const tuck = 0.009 * bell((side + 0.4 - 0.24 * up) / 0.29) * bell((up + 0.28) / 0.51)
  const d =
    fade(0.33, 0.45, depth) * (roll + tuck) + 0.011 * fade(0.35, 0.21, depth) * bell((side - 0.33 * up) / 0.41)
  const tip = fade(0.28, 1, up)
  return [nx * d + sign(x) * 0.012 * tip, ny * d + 0.022 * tip, nz * d - 0.017 * tip]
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
  // Reinforce the two original scallops. Stop before the body takes the
  // weight of the shoulder so the same field crosses the joint transition.
  const u = x - (front ? 0.488 : 0.539)
  const toe =
    fade(0.012, 0.087, y) * fade(0.32, 0.18, y) * (front ? fade(0.99, 1.11, z) : fade(-0.46, -0.355, z))
  const pad =
    0.011 * bell(u / 0.063) + 0.008 * bell((abs(u) - 0.148) / 0.058) - 0.006 * bell((abs(u) - 0.078) / 0.031)
  const wrist = 0.012 * lock((y - 0.333 + 0.14 * u) / 0.089) * fade(-0.07, 0.17, u)
  const cushion = 0.007 * fade(0.012, 0.108, y) * bell((y - 0.157) / 0.117) * fade(0.044, 0.212, abs(u))
  return toe * pad + cushion + wrist * fade(0.51, 0.405, y)
}

export function relief(p) {
  if (p.soft < 0.9) return 0
  const { bone, y, z } = p
  const x = abs(p.x)
  if (bone.startsWith('point.')) return point(p)
  if (bone === 'balance' || bone === 'plume') return brush(p)
  if (bone.startsWith('hand.') || bone.startsWith('boot.')) return paw(x, y, z, z > 0)

  // Three swept cheek tufts, longest at eye level. Leave a broad clear
  // island around the gaze and the straight mouth, even at full blink.
  const sweep = y - 0.19 * z + 0.14 * z * z
  const cheek =
    fade(0.53, 0.79, x) *
    bell((z - 0.235) / 0.448) *
    (0.022 * lock((sweep - 1.216) / 0.092) +
      0.031 * lock((sweep - 1.021) / 0.105) +
      0.02 * lock((sweep - 0.817) / 0.101))
  const bib =
    fade(0.714, 0.925, z) *
    fade(1.106, 0.984, y) *
    (0.019 * lock((y - 0.77 - 0.56 * x * x) / 0.112) + 0.013 * lock((y - 0.565 - 0.73 * x * x) / 0.105)) *
    bell(x / 0.52)
  const crown =
    fade(1.495, 1.68, y) *
    bell((z - 0.272) / 0.233) *
    (0.017 * lock((p.x + 0.085 - 0.38 * (z - 0.3)) / 0.125) +
      0.011 * bell((p.x - 0.157 - 0.31 * (z - 0.3)) / 0.103))

  // A high scapula behind each front paw, then the lower round haunch.
  const shoulder =
    fade(0.67, 0.871, x) *
    bell((y - 0.637) / 0.317) *
    (0.023 * lock((z - 0.429 + 0.45 * (y - 0.6)) / 0.205) + 0.018 * bell((z + 0.562) / 0.327))
  const mantle =
    fade(0.02, -0.62, z) *
    fade(0.32, 0.69, y) *
    (0.018 * lock((y - 0.906 - 0.47 * x * x) / 0.144) +
      0.014 * lock((y - 0.674 - 0.41 * x * x) / 0.128) +
      0.011 * bell((x - 0.21) / 0.167) * bell((y - 1.15) / 0.356))
  return cheek + bib + crown + shoulder + mantle
}
