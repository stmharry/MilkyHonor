// Bind space of companions/hound.ts. +Z is the smile, Y=0 the loaded soles.
// Keep broad pads under the smaller locks so the coat reads at a distance.
const { abs, exp, atan2, sin, cos } = Math

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function pad(u, v = 0) {
  return exp(-u * u - v * v)
}

// Across and along one swept tuft. The shallow valleys beside the roll
// disappear into the root as the tuft widens.
function lock(u, v) {
  const s = u * (1 + 0.31 * Math.tanh(v))
  return (1 - 0.88 * s * s) * pad(s, v)
}

function ear(x, y, z) {
  // The fold doubles back on itself. Move the two skins together at the
  // hem, then plump the outside and scoop the lining towards it.
  const side = Math.sign(x)
  const a = abs(x)
  const drop = (2.03 - y) / 0.35
  const w = z - 0.554 - 0.032 * drop
  const hem = pad((y - 1.82) / 0.135, (a - 0.476) / 0.12)
  const roll =
    0.014 * lock((w - 0.092 + 0.069 * drop) / 0.069, (y - 1.92) / 0.19) +
    0.011 * lock((w + 0.092 - 0.028 * drop) / 0.061, (y - 1.97) / 0.17)
  const dx = smooth(0.306, 0.452, a) * (0.014 * hem + roll)
  const dy = -0.016 * pad((a - 0.483) / 0.113, (y - 1.69) / 0.108)
  const free = smooth(2.063, 1.947, y)
  return [side * dx * free, dy * free, 0.12 * w * hem * free]
}

function tail(y, z) {
  // Unroll the wag and tip around the same elliptical spine. Angle of the
  // brush changes along the curl, sweeping its outer locks up to the point.
  const a = atan2((y - 1.362) / 0.416, -(z + 0.948) / 0.484)
  const radial = (y - 1.362 - 0.416 * sin(a)) * sin(a) - (z + 0.948 + 0.484 * cos(a)) * cos(a)
  const t = (a + 1.936) / 2.906
  const r = radial / (0.094 - 0.044 * t * t)
  const brush =
    0.008 +
    0.015 * pad((t - 0.764) / 0.165) +
    0.009 * r * pad((t - 0.614) / 0.11) +
    0.011 * lock((r + 0.13 - 2.3 * (t - 0.68)) / 0.55, (t - 0.68) / 0.19) +
    0.009 * lock((r - 0.51 - 3 * (t - 0.49)) / 0.41, (t - 0.49) / 0.126) +
    0.007 * lock((r + 0.57 - 2 * (t - 0.82)) / 0.38, (t - 0.82) / 0.11)
  return brush * smooth(0.11, 0.32, t) * smooth(0.971, 0.866, t)
}

function face(a, y, z) {
  // Stay outside the painted mouth, tongue socket and closed eyelids.
  const clear = smooth(0.245, 0.323, a) * smooth(0.209, 0.454, z)
  // Leave the front of each cheek flush for the bandage.
  const patch = smooth(0.787, 0.596, z + 0.03 * pad((y - 1.49) / 0.12))
  const smile = 1 - smooth(1.63, 1.722, y)
  const cheek =
    0.03 * pad((y - 1.505) / 0.139, (z - 0.626) / 0.23) + 0.008 * pad((y - 1.372) / 0.105, (z - 0.594) / 0.201)
  const sweep = y - 1.44 - 0.42 * (z - 0.56)
  const jowl =
    0.011 * lock((sweep - 0.045) / 0.077, (0.499 - z) / 0.183) +
    0.007 * lock((sweep + 0.069) / 0.077, (0.485 - z) / 0.128)
  const brow = 0.009 * pad((a - 0.183) / 0.098, (y - 1.849) / 0.059)
  const part = 0.009 * lock((a - 0.063 - 0.32 * (y - 1.86)) / 0.061, (y - 1.901) / 0.103)
  return (
    clear * smile * patch * (cheek + jowl) +
    smooth(2.002, 1.945, y) * smooth(0.58, 0.771, z) * smooth(1.788, 1.838, y) * (brow + part)
  )
}

function bib(a, y, z) {
  // A heart-shaped apron. Stagger the ends of the two overlapping fans
  // above the cream patch, with the longest curl between the front legs.
  const h = y - 0.91 * a * a
  const chest = 0.016 * pad(a / 0.29, (y - 0.854) / 0.26)
  const keel = 0.018 * lock(a / 0.127, (0.791 - y) / 0.194)
  const inner = 0.018 * lock((h - 0.68 - 0.68 * a) / 0.113, (0.174 - a) / 0.132)
  const outer = 0.014 * lock((h - 0.54 - 0.475 * a) / 0.107, (0.265 - a) / 0.133)
  const fringe = 0.007 * lock((h - 0.832 - 0.11 * a) / 0.083, (0.091 - a) / 0.14)
  return (
    smooth(0.545, 0.825, z) * smooth(0.944, 0.77, y - 0.6 * a * a) * (chest + keel + inner + outer + fringe)
  )
}

function mantle(a, y, z) {
  // The nape flows down onto the back between the shoulder blades.
  const spine = 0.013 * pad(a / 0.26, (z + 0.198) / 0.601)
  const crest = 0.013 * lock(a / 0.105, (z + 0.146) / 0.441)
  const fork = 0.018 * lock((a - 0.2 - 0.31 * z) / 0.09, (-0.143 - z) / 0.324)
  const tips = 0.014 * lock((a - 0.315 - 0.309 * z) / 0.089, (-0.463 - z) / 0.267)
  const nape = 0.019 * lock((a - 0.143 - 0.73 * (y - 1.612)) / 0.095, (1.597 - y) / 0.173)
  return (
    smooth(0.882, 1.115, y) *
    smooth(2, 1.865, y) *
    smooth(0.472, 0.15, z) *
    (spine + crest + fork + tips + nape)
  )
}

function flank(a, y, z) {
  const outside = smooth(0.245, 0.415, a)
  const shoulder = 0.024 * pad((y - 0.715) / 0.31, (z - 0.506 + 0.22 * (y - 0.72)) / 0.249)
  const haunch = 0.03 * pad((y - 0.727) / 0.339, (z + 0.64 + 0.19 * (y - 0.7)) / 0.303)
  const tuck = -0.012 * pad((y - 0.604) / 0.185, (z + 0.215) / 0.213)
  const curl = z - 0.27 + 0.36 * (y - 0.89) - 0.96 * (y - 0.89) ** 2
  const elbow = 0.014 * lock(curl / 0.108, (0.84 - y) / 0.259)
  const h = y - 0.973 - 0.28 * z - 0.18 * z * z
  const mane =
    0.015 * lock((h - 0.183) / 0.104, (0.205 - z) / 0.24) +
    0.013 * lock((h + 0.007) / 0.098, (0.146 - z) / 0.32) +
    0.009 * lock((h + 0.153) / 0.102, (-0.094 - z) / 0.218)
  const breeches =
    0.013 * lock((z + 0.435 + 0.48 * (y - 0.7)) / 0.112, (0.731 - y) / 0.24) +
    0.01 * lock((z + 0.598 + 0.27 * (y - 0.72)) / 0.101, (0.62 - y) / 0.214)
  const fan =
    0.019 * lock((a - 0.221 + 0.25 * (y - 0.8)) / 0.125, (0.821 - y) / 0.222) +
    0.012 * lock((a - 0.12 + 0.313 * (y - 0.73)) / 0.091, (0.694 - y) / 0.154)
  const rump = (0.014 * pad((a - 0.197) / 0.225, (y - 0.769) / 0.29) + fan) * smooth(-0.635, -0.943, z)
  return outside * (shoulder + haunch + tuck + elbow + mane + breeches) + rump
}

function paw(a, y, z) {
  const front = z > 0
  const u = abs(a - (front ? 0.346 : 0.317))
  const v = z - (front ? 0.626 : -0.756)
  const toes = 0.014 * pad(u / 0.044) + 0.011 * pad((u - 0.099) / 0.036) - 0.005 * pad((u - 0.055) / 0.019)
  const padRoll = 0.009 * pad((y - 0.097) / 0.063, (v - 0.033) / 0.198)
  const ankle = -0.006 * pad((y - 0.205) / 0.041) + 0.012 * pad((y - 0.302 + 0.19 * v) / 0.089)
  return (
    smooth(0.008, 0.054, y) *
    smooth(0.445, 0.338, y) *
    smooth(0.389, 0.19, abs(v)) *
    (padRoll + ankle + toes * smooth(0.092, 0.199, v) * pad((y - 0.089) / 0.068))
  )
}

export function relief({ x, y, z, bone, r, soft }) {
  if (soft < 0.9) return 0
  if (bone === 'tip' || bone === 'wag') return tail(y, z)
  // The ear roots are weighted to the skull, the mouth lining is fur.
  if (y > 1.65 && r < 0.4) return ear(x, y, z)
  if (y > 1.22 && r < 0.7) return 0
  const a = abs(x)
  // Reserve the chain seat at the neck and the sticker above the bib.
  const collar = 1 - smooth(0.173, 0.038, abs(y - 1.231)) * smooth(0.076, 0.263, z)
  return (
    paw(a, y, z) +
    smooth(0.177, 0.333, y) *
      collar *
      (bib(a, y, z) + flank(a, y, z) * smooth(1.455, 1.215, y) + mantle(a, y, z) + face(a, y, z))
  )
}
