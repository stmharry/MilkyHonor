import { bell, fade, sculpt } from './frog.mjs'

function face(x, y, z) {
  // A soft upper lid that lengthens toward the temple, leaving the inner
  // corner and the pupil clear. The cheek takes over below the eye.
  const eye = 0.82 * (x - 0.117) - 0.572 * (z - 0.394)
  const dy = y - 2.111
  const brow =
    0.012 *
    bell(Math.hypot(eye * 0.89, dy) - 0.083, 0.043) *
    fade(-0.022, 0.061, dy + 0.22 * eye) *
    fade(0.215, 0.348, z) *
    fade(0.012, 0.082, x) *
    fade(2.255, 2.202, y)
  const cheek =
    0.022 * bell(y - 1.987 - 0.23 * (x - 0.164), 0.083) * bell(x - 0.17, 0.092) * fade(0.117, 0.328, z)
  const dimple = -0.008 * bell(x - 0.098 - 0.38 * (y - 1.991), 0.031) * bell(y - 1.989, 0.033)
  const lip = y - 2.009 + 0.0028 * (x / 0.067) ** 2
  const pout =
    0.006 * bell(lip - 0.028, 0.026) * bell(x, 0.082) +
    0.013 * bell(lip + 0.032, 0.029) * bell(x, 0.072) -
    0.004 * bell(lip, 0.021) * bell(x, 0.071)
  const chin =
    0.01 * bell(y - 1.937, 0.046) * bell(x, 0.131) -
    0.005 * bell(y - 1.88 - 1.34 * x * x, 0.032) * bell(x, 0.184)
  const jaw =
    0.009 * bell(y - 1.977 + 0.58 * (z - 0.177), 0.068) * bell(z - 0.162, 0.128) * fade(0.128, 0.211, x)
  return brow + cheek + jaw + (dimple + pout + chin) * fade(0.21, 0.351, z)
}

function torso(x, y, z) {
  let d = 0
  if (y > 1.65) d += face(x, y, z) * fade(1.65, 1.8, y)

  // Powder carries the volume higher. Cup the top of the bib under the
  // narrow throat and let the cushion turn out over the waist.
  const collar = y - 1.652 - 0.97 * x * x
  const bib = (y - 1.338) / 0.347
  const rim = Math.hypot((x * (1 + 0.215 * bib)) / 0.517, bib)
  const front =
    (0.013 * bell(collar - 0.052, 0.084) - 0.006 * bell(collar, 0.032)) * bell(x, 0.249) +
    0.021 * bell(y - 1.394, 0.221) * bell(x, 0.354) +
    0.009 * bell(rim - 0.837, 0.233) -
    0.005 * bell(rim - 1.09, 0.16) +
    0.01 * bell(y - 1.084, 0.166) * bell(x, 0.353)
  d += front * fade(0.136, 0.358, z)

  // Round shoulder blades open out like two petals from the nape.
  // The narrow inside edges soften toward the small of the back.
  const blade = x - 0.216 - 0.42 * (y - 1.399)
  const wings =
    (0.021 * bell(blade, 0.143) - 0.007 * bell(blade + 0.15, 0.063)) *
    bell(y - 1.416, 0.224) *
    fade(0, 0.099, x)
  const nape =
    0.01 * bell(x, 0.127) * bell(y - 1.787, 0.215) -
    0.005 * bell(y - 1.714 + 0.96 * x * x, 0.04) * bell(x, 0.21)
  const waist = y - 1.171 + 0.72 * x * x
  const lower =
    (0.012 * bell(waist + 0.123, 0.175) - 0.006 * bell(waist, 0.064)) * bell(x, 0.405) +
    0.012 * bell(x - 0.237, 0.155) * bell(y - 0.884, 0.171) -
    0.006 * bell(x - 0.161, 0.052) * bell(y - 1.048, 0.055)
  d += (wings + nape + lower) * fade(0.097, -0.152, z) * fade(0.626, 0.821, y) * fade(2.15, 2.034, y)
  const side = y - 1.166 - 0.41 * z
  d +=
    (0.012 * bell(side, 0.165) - 0.005 * bell(side - 0.174, 0.064)) *
    bell(z, 0.242) *
    fade(0.301, 0.45, x) *
    fade(0.592, 0.507, x)
  return d
}

export function relief(p) {
  return sculpt(p, true, torso)
}
