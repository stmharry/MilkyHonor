const bell = (t) => Math.exp(-t * t)

function fade(lo, hi, value) {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

// Follow the centre of the swept tip in the original horizontal sections.
// A twist in the flutes continues the turn after the deep valley runs out.
function curl(x, y, z) {
  const bend = fade(1.38, 1.608, y)
  const hook = fade(1.61, 1.906, y)
  const a = Math.atan2(x + 0.026 + 0.12 * bend - 0.28 * hook, (z - 0.009 + 0.148 * hook) / 0.91)
  const phase = 3 * a - 10 * (y - 1.47)
  const flute = (0.008 * Math.cos(phase) - 0.002 * Math.cos(2 * phase)) * fade(1.84, 1.59, y)
  const pull = bell((y - 1.623) / 0.099)
  return [
    flute * Math.sin(a) - 0.016 * pull,
    0.008 * pull * Math.sin(a),
    0.91 * flute * Math.cos(a) + 0.006 * pull,
  ]
}

export function relief({ x, y, z, soft, r }) {
  if (soft < 0.7 || y <= 0.052 || y >= 1.836) return [0, 0, 0]
  const twist = fade(1.354, 1.534, y) * fade(1.836, 1.733, y)
  if (y >= 1.534) return curl(x, y, z).map((value) => value * twist)

  // The rig shades each valley by exactly 14% in linear red. Use that
  // depth directly to track the compressed cross sections through the seam.
  const valley = (1 - r) / 0.14
  const a = Math.atan2(x - 0.022 * Math.cos(4.45 * (y - 0.49)), (z - 0.02 * fade(0.9, 1.1, y)) / 0.91)
  const phase = (y - 0.34) * ((2 * Math.PI) / 0.316) - a + 0.28 * Math.sin(a)
  const turn = fade(0.147, 0.317, y) * fade(1.165, 0.99, y)
  const roll = turn - valley
  const weight = 0.84 + 0.16 * Math.sin(2 * a - 3.7 * y)

  // Let the lower lip overhang the previous coil and tuck the upper
  // shoulder back. Move radially so opposing normals stay apart in the fold.
  const base = 0.014 * bell((y - 0.164) / 0.088)
  const lip = 0.016 * roll - 0.009 * valley + 0.009 * turn * Math.sin(phase)
  const cheek = 0.013 * bell((y - 1.17 - 0.101 * Math.cos(a)) / 0.146)
  const radial = weight * (base + lip + cheek)
  const drop = -0.014 * roll * weight

  // Preserve the face and the sticker and bow tie on the front of the second turn.
  const front = fade(0.18, 0.47, z)
  const face = 1 - fade(0.556, 0.39, Math.abs(x + 0.02)) * fade(0.83, 1.067, y)
  const sticker = fade(0.3, 0.472, Math.hypot(x + 0.226, y - 0.527))
  const clear = 1 - front * (1 - face * sticker)
  const gain = clear * fade(0.052, 0.143, y) * (1 - twist)
  const coil = [gain * radial * Math.sin(a), gain * drop, gain * 0.91 * radial * Math.cos(a)]
  if (!twist) return coil
  return curl(x, y, z).map((value, i) => coil[i] + twist * value)
}
