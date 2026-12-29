const { abs, exp, hypot, sign } = Math
const bell = (t) => exp(-t * t)
function fade(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function sail({ x, y, z }) {
  // Work in the curved section of each ear. Keep the two paint boundaries
  // on the same rolled lip as the tip folds towards the back.
  const s = sign(x)
  const v = y - 2.347
  const side = abs(x) - 0.274 - 0.111 * v
  const u = side / (1 + 0.38 * v)
  const depth = z - 0.048 * s - 0.14 * v * v + 0.11 * side
  const r = hypot(u / 0.147, v / 0.458)
  const free = fade(1.992, 2.188, y)
  const front = fade(-0.115, -0.04, depth)
  const lip = 0.013 * bell((r - 1) / 0.169) * fade(0.015, 0.094, depth)
  const hollow = 0.014 * bell(r / 0.618)
  const rib = 0.018 * bell((u + 0.048 - 0.17 * v) / 0.035) * bell((v + 0.119) / 0.21)
  const spine = 0.016 * bell((u - 0.032 + 0.19 * v) / 0.068) * bell(v / 0.41)
  const roll = front * (lip + rib - hollow) - (1 - front) * spine
  // One tall alert ear and one with a lazier, turned-over end.
  const bend = fade(0.18, 0.552, v)
  const lean = s > 0 ? 0.023 : -0.012
  const flare = 0.087 * bell((v - 0.187) / 0.192) - 0.055 * bell((v + 0.163) / 0.13)
  return [
    s * (side * flare + lean * bend) * free,
    0.012 * s * bend,
    roll * free - bend * ((s > 0 ? 0.021 : 0.045) + 0.096 * u),
  ]
}

function puff({ x, y, z }) {
  // A central cushion with overlapping wisps swept up and out, all pulled
  // from the same ball. Radial vectors keep the oval's poles together.
  const u = x / 0.194
  const v = (y - 0.531) / 0.19
  const w = (z + 0.584) / 0.179
  const lobe = (a, b, c) => bell((u - a) / 0.53) * bell((v - b) / 0.51) * bell((w - c) / 0.65)
  const lift =
    0.037 * lobe(0.14, 0.94, -0.32) +
    0.023 * lobe(-0.69, 0.63, -0.37) +
    0.028 * lobe(-0.91, -0.27, -0.34) +
    0.029 * lobe(0.86, 0.29, -0.44) +
    0.026 * lobe(0.5, -0.69, -0.53) +
    0.021 * lobe(-0.21, -0.36, -0.91)
  const d = lift + 0.006 * fade(0.45, -0.67, w)
  return [u * d, v * d + 0.012 * fade(0, 1, v), w * d]
}

function heel(x, y, z) {
  const toe = x - 0.326
  const pads =
    0.016 * bell(toe / 0.096) +
    0.01 * bell((abs(toe) - 0.146) / 0.058) -
    0.011 * bell((abs(toe) - 0.082) / 0.032)
  const instep = 0.015 * bell((z - 0.226) / 0.123) * bell((y - 0.157) / 0.055)
  const ankle = 0.012 * bell((y - 0.218 + 0.13 * z) / 0.043)
  const hock = 0.015 * bell((y - 0.304 + 0.16 * z) / 0.087)
  return (
    fade(0.018, 0.081, y) *
    (pads * fade(0.232, 0.354, z) * fade(0.212, 0.135, y) + instep + (hock - ankle) * fade(0.36, 0.57, x))
  )
}

function mitten(x, y, z) {
  const u = x - 0.61 + 0.123 * (y - 0.71)
  const fingers =
    fade(0.33, 0.459, z) *
    bell((y - 0.674) / 0.079) *
    (0.012 * bell(u / 0.107) - 0.01 * bell((abs(u) - 0.05) / 0.021))
  const cuff = 0.014 * bell((y - 0.768 + 0.31 * u) / 0.061) - 0.007 * bell((y - 0.84 + 0.36 * u) / 0.043)
  const shoulder =
    0.023 * bell((y - 1.014 - 0.55 * (z - 0.232)) / 0.149) +
    0.012 * bell((y - 1.134 - 0.49 * (z - 0.172)) / 0.066)
  return fingers + (cuff + shoulder) * fade(0.475, 0.681, x)
}

export function relief(p) {
  if (p.soft < 0.9) return 0
  const { bone, y, z } = p
  const x = abs(p.x)
  if (bone === 'puff') return puff(p)
  if (bone.startsWith('sail.') || bone.startsWith('fold.')) return sail(p)
  // The heel blends into the trunk halfway up the hock. Carry the same
  // arc onto both sides of that blend, including the body's outer flank.
  const hock = heel(x, y, z) * fade(0.451, 0.314, y)
  if (bone.startsWith('boot.')) return hock
  if (bone.startsWith('arm.') || bone.startsWith('hand.')) return mitten(x, y, z)

  // A soft double bib and a small side ruff frame the straight face.
  // Fade out under the ear hinges, which also take the head joint.
  const part = p.x + 0.34 * (z - 0.125)
  const crest =
    fade(1.754, 1.906, y) *
    fade(0.042, 0.145, z) *
    fade(0.187, 0.104, x) *
    (0.019 * bell((part + 0.047) / 0.071) + 0.012 * bell((part - 0.089) / 0.058))
  const bib =
    fade(0.244, 0.491, z) *
    bell(x / 0.375) *
    fade(1.394, 1.253, y) *
    (0.024 * bell((y - 1.03 - 1.1 * x * x) / 0.142) +
      0.016 * bell((y - 0.804 - 0.91 * x * x) / 0.135) -
      0.009 * bell((y - 0.914 - 1.04 * x * x) / 0.061))
  const cheek =
    fade(0.381, 0.545, x) *
    bell((z - 0.132) / 0.228) *
    (0.028 * bell((y - 1.314 - 0.41 * z) / 0.112) +
      0.019 * bell((y - 1.098 - 0.49 * z) / 0.114) -
      0.009 * bell((y - 1.211 - 0.43 * z) / 0.067))
  const mantle =
    fade(0.081, -0.322, z) *
    fade(1.716, 1.569, y) *
    (0.022 * bell((y - 1.16 - 0.97 * x * x) / 0.164) +
      0.018 * bell((y - 0.876 - 0.82 * x * x) / 0.172) -
      0.009 * bell((y - 1.001 - 0.94 * x * x) / 0.081))
  const haunch =
    fade(0.367, 0.626, x) *
    bell((z + 0.152) / 0.329) *
    (0.026 * bell((y - 0.539 + 0.28 * z) / 0.198) - 0.008 * bell((y - 0.809 + 0.39 * z) / 0.105))
  return crest + hock + bib + cheek + mantle + haunch * fade(0.343, 0.468, y)
}
