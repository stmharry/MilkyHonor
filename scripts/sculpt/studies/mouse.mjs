// A wide saucer with a rolled outside edge. The fold starts above the
// hinge, curls into the peach and dies out before the centre of the ear.
const { abs, exp, hypot, sign } = Math
const bell = (t) => exp(-t * t)
function fade(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function fan({ x, y, z }) {
  const u = abs(x) - 0.599
  const v = y - 1.729
  const r = hypot(u, v)
  const hinge = 0.805 * u + 0.593 * v
  const free = fade(-0.356, -0.108, hinge)
  const rim = bell((r - 0.32) / 0.042)
  const bowl = bell(r / 0.17)
  const curl =
    bell((hypot(u + 0.035, v - 0.018) - 0.188 + 0.32 * u) / 0.048) * fade(0.095, -0.096, v - 0.58 * u)
  const front = fade(-0.108, -0.03, z)
  const lift =
    front * (0.012 * rim - 0.011 * bowl + 0.021 * curl) -
    (1 - front) * (0.012 * bell((v - 0.58 * u) / 0.093) + 0.006 * bowl)
  // A broad high lobe and a pinch where it rolls under at the temple.
  const edge = free * (0.034 * rim + 0.049 * fade(0.04, 0.32, v)) - 0.032 * bell((hinge + 0.243) / 0.056)
  return [sign(x) * u * edge, v * edge, lift * free + 0.009 * edge]
}

function curl({ x, y, z, nx, ny, nz }) {
  const hook = fade(-0.67, -1, x) * fade(0.28, 0.71, y)
  const tip = fade(0.61, 0.7, y) * fade(-0.95, -0.84, x)
  const d =
    (1 - tip) *
    (0.008 * bell((x + 0.47) / 0.32) * bell((z + 0.876) / 0.102) +
      0.004 * hook * (0.6 - nz) -
      0.003 * bell((y - 0.46) / 0.092) * fade(-0.72, -0.99, x))
  return [nx * d - 0.012 * hook, ny * d + 0.009 * hook - 0.016 * tip, nz * d + 0.011 * tip]
}

function arm({ x, y, z }) {
  // Raised fist on the left, the other turned sideways on the hip.
  const wave = x < 0
  const across = wave ? x + 0.733 - 0.19 * (y - 1.22) : y - 0.633
  const end = wave ? y - 1.24 : 0.445 - x
  const knuckles =
    bell(end / 0.082) *
    fade(0.328, 0.453, z) *
    (0.01 * bell(across / 0.102) - 0.009 * bell((abs(across) - 0.043) / 0.019))
  const wrist = bell((end + 0.156) / 0.049) * fade(0.148, 0.304, z)
  const forearm = wave
    ? bell((x + 0.857) / 0.076) * bell((y - 0.986) / 0.112)
    : bell((y - 0.555) / 0.079) * bell((x - 0.673) / 0.123)
  const cap = fade(0.469, 0.65, abs(x)) * bell((y - (wave ? 0.957 : 0.932)) / 0.126) * bell((z - 0.072) / 0.151)
  // Both thumbs use ovals with duplicated pole vertices. Move the whole
  // contact patch forward so the thumb and the fingers keep their grip.
  const swell = 0.012 * forearm + 0.014 * cap
  return [sign(x) * swell, 0.008 * cap - (wave ? 0 : 0.009 * forearm), knuckles - 0.005 * wrist]
}

export function relief(p) {
  if (p.soft < 0.9) return 0
  const { bone, y, z } = p
  const x = abs(p.x)
  if (bone.startsWith('fan.')) return fan(p)
  if (bone === 'curl' || bone === 'flick') return curl(p)
  // The shoulder roots share the trunk bone. Arms have a flat #ffda38
  // dye all the way to the root, unlike the vertical wash on the pear.
  if (abs(p.b - 0.039546236) < 1e-6 && abs(p.g - 0.7011019) < 1e-6) return arm(p)

  // The inner arches and belly are stitched from separate rings. Evaluate
  // both sides in the same space, fading the toe pads before that join.
  const u = x - 0.261
  const toes =
    fade(0.012, 0.074, y) *
    fade(0.274, 0.148, y) *
    fade(0.134, 0.28, z) *
    (0.015 * bell(u / 0.083) + 0.009 * bell((abs(u) - 0.136) / 0.066) - 0.008 * bell((abs(u) - 0.081) / 0.038))
  const heel =
    fade(0.016, 0.113, y) *
    bell((y - 0.162) / 0.103) *
    (0.009 * fade(-0.018, -0.179, z) + 0.01 * fade(0.373, 0.497, x))
  const belly =
    fade(0.253, 0.523, z) *
    bell(x / 0.396) *
    (0.017 * bell((y - 0.625 - 0.74 * x * x) / 0.198) - 0.007 * bell((y - 0.886 - 0.59 * x * x) / 0.078))
  const pouch =
    fade(0.164, 0.401, x) *
    bell((z - 0.213) / 0.213) *
    (0.026 * bell((y - 1.071 + 0.23 * z) / 0.106) +
      0.017 * bell((y - 1.229 + 0.24 * z) / 0.087) -
      0.006 * bell((y - 1.161 + 0.22 * z) / 0.047)) *
    fade(1.22, 1.094, y + 0.38 * (z - 0.25))
  const part = p.x - 0.42 * (z + 0.022)
  const tuft =
    fade(1.47, 1.632, y) *
    bell((z + 0.032) / 0.142) *
    (0.023 * bell((part + 0.069) / 0.094) + 0.012 * bell((part - 0.113) / 0.081))
  const back =
    fade(0.008, -0.293, z) *
    fade(0.313, 0.531, y) *
    (0.018 * bell((y - 0.851 - 0.68 * x * x) / 0.117) +
      0.014 * bell((y - 1.08 - 0.61 * x * x) / 0.137) -
      0.006 * bell((y - 0.962 - 0.66 * x * x) / 0.068) +
      0.011 * bell((x - 0.325) / 0.153) * bell((y - 0.607) / 0.227))
  return toes + heel + belly + pouch + tuft + back
}
