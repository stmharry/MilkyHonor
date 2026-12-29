// Both swimmers use the continuous skin and separate grip rings in form.ts.
// Work in bind units throughout. In particular, never split that skin on a
// dominant bone change at the hip, shoulder or elbow.
export const bell = (t, width) => Math.exp(-((t / width) ** 2))
export function fade(lo, hi, x) {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

const sin = Math.sin(1.202),
  cos = Math.cos(1.202)
const goldTips = [0.947, 0.971, 0.983, 0.997, 0.881]
const roseTips = [0.952, 0.979, 0.991, 0.99, 0.913]
const spread = [-0.071, -0.03, 0.013, 0.055, 0.119]

// A cushion just behind each tip, pinched at the last joint. Displace in
// the palm frame so the duplicated end fans move together even when their
// normals disagree. Keep the web and the root of the closing morph still.
function grip(u, v, w, side, pink) {
  const ends = pink ? roseTips : goldTips
  let across = 0,
    depth = 0,
    along = 0
  for (let i = 0; i < 5; i++) {
    const thumb = i === 4
    const root = thumb ? 0.824 : 0.851
    const t = Math.min(1, Math.max(0, (u - root) / (ends[i] - root)))
    const base = thumb ? 0.039 : (i - 1.7) * 0.027
    const end = thumb && pink ? 0.116 : spread[i]
    const z = w - (base + (end - base) * t * (2 - t))
    const x =
      v - (thumb ? 0.012 + (pink ? 0.013 : 0.024) * t : 0.012 - (pink ? 0.052 : 0.03 - 0.004 * i) * t * t)
    const pad = bell(z, thumb ? 0.039 : 0.029) * bell(x, thumb ? 0.057 : 0.046)
    const joint = bell(t - 0.83, 0.19) - 0.44 * bell(t - 0.58, 0.1)
    const weight = pad * joint * (pink ? 0.17 : 0.22)
    across += weight * (x - (thumb ? 0 : 0.009))
    depth += weight * z
    along += pad * bell(t - 1, 0.14) * (pink ? 0.0014 : 0.0021)
  }
  // The little finger folds around the tightest pivot. Keep its inner
  // crease still through the pinch, then round the last segment.
  const pinch = fade(-0.031, -0.06, w) * fade(0.005, -0.021, v)
  const k = fade(0.855, 0.899, u) * (1 - pinch * fade(0.932, 0.902, u))
  return [side * (sin * along + cos * across) * k, (sin * across - cos * along) * k, depth * k]
}

// u follows the outstretched arm, v runs from the inner elbow over the
// extensor surface. The same frame on both sides keeps the pads mirrored.
function arm(p, pink, body) {
  const x = Math.abs(p.x)
  const u = (x - 0.358) * sin + (1.508 - p.y) * cos
  const v = (x - 0.358) * cos - (1.508 - p.y) * sin
  const w = p.z + 0.006
  if (u > 0.855) return grip(u, v, w, Math.sign(p.x), pink)

  const outer = fade(-0.04, 0.08, v)
  const inner = fade(0.012, -0.085, v)
  const elbow = u - 0.409 - 0.18 * w
  const wrist = u - (pink ? 0.757 : 0.727) + 0.26 * v + 0.96 * w * w
  // Broader, twisting paddle on Frog. Powder has a longer inside sweep
  // with a little depression where the thumb tendons enter the wrist.
  const pad = pink
    ? 0.012 * bell(u - 0.56, 0.132) * bell(w + 0.29 * (u - 0.55), 0.073) * outer +
      0.007 * bell(u - 0.61, 0.123) * bell(v + 0.031, 0.056) -
      0.004 * bell(u - 0.69, 0.04) * bell(v - 0.028, 0.033) * fade(0, 0.05, w)
    : 0.019 * bell(u - 0.526, 0.129) * bell(w - 0.46 * (u - 0.51), 0.116) * outer +
      0.012 * bell(u - 0.55, 0.118) * bell(v + 0.043, 0.082) -
      0.005 * bell(u - 0.602, 0.107) * bell(v - 0.045, 0.034) * fade(0, 0.068, w)
  const cap = (pink ? 0.012 : 0.018) * bell(u - 0.154, 0.129) * (0.36 + 0.64 * outer)
  const hinge =
    (0.008 * outer - 0.007 * inner) * bell(elbow, 0.051) - 0.004 * bell(elbow + 0.084, 0.037) * (1 - inner)
  const cuff = 0.005 * bell(wrist + 0.049, 0.033) - 0.0045 * bell(wrist, 0.022)
  const d =
    body + (cap + hinge + pad + cuff) * fade(0.4, 0.57, x) * fade(-0.216, -0.144, v) * fade(0.848, 0.798, u)

  // At the inner shoulder and elbow adjacent surface-net samples can
  // be much closer than the pad depth. Expand radially around the bone
  // there so the skinny triangles follow one continuous displacement.
  const k = fade(0.434, 0.544, x) * fade(-0.28, -0.19, v)
  const radial = (k * d) / Math.max(0.055, Math.hypot(v, w))
  const normal = (1 - k) * d
  return [
    normal * p.nx + Math.sign(p.x) * cos * v * radial,
    normal * p.ny + sin * v * radial,
    normal * p.nz + w * radial,
  ]
}

// The leg and web are homologous. Let the pad follow the splay of the
// three toe rays and fade it out before the flat support samples.
function leg(x, y, z, pink) {
  if (y >= 0.82 || y <= 0.019) return 0
  const u = x - 0.247
  const front = fade(-0.012, 0.103, z)
  const back = fade(0.01, -0.084, z)
  const calf =
    (pink ? 0.012 : 0.018) *
    bell(y - (pink ? 0.403 : 0.454), 0.139) *
    bell(u - 0.049 + 0.16 * (y - 0.42), 0.112) *
    back
  const knee =
    (pink ? 0.009 : 0.014) * bell(y - 0.455, 0.09) * bell(u, 0.098) * front -
    0.004 * bell(y - 0.352 - 1.5 * u * u, 0.037) * front
  const haunch = (pink ? 0.014 : 0.019) * bell(y - 0.601, 0.146) * bell(u - 0.141, 0.107) * bell(z, 0.172)
  const heel = 0.007 * bell(y - 0.087, 0.06) * back - 0.004 * bell(y - 0.17, 0.032) * bell(z + 0.041, 0.09)
  let web = 0
  for (let toe = -1; toe <= 1; toe++) {
    const ray = u - toe * (0.075 + 0.093 * (z - 0.121))
    const tip = z - (0.277 - 0.025 * Math.abs(toe))
    web +=
      bell(ray, 0.041) *
      ((pink ? 0.008 : 0.01) * bell(tip, 0.048) -
        0.003 * bell(tip + 0.057, 0.024) +
        0.005 * bell(tip + 0.114, 0.072))
  }
  const foot = (web * fade(0.074, 0.162, z) + heel) * fade(0.217, 0.125, y)
  return (calf + knee + haunch + foot) * fade(0.019, 0.061, y) * fade(0.82, 0.677, y) * fade(0.035, 0.155, x)
}

export function sculpt(p, pink, torso) {
  const x = Math.abs(p.x),
    { y, z } = p
  if (y <= 0.019) return 0
  const body = y > 0.55 && x < 0.735 ? torso(x, y, z) * fade(0.55, 0.78, y) * fade(0.735, 0.63, x) : 0
  if (x > 0.4 && y > 0.94) return arm(p, pink, body)
  const d = body + leg(x, y, z, pink)
  // Lift across the grooves as a single web. Moving along the opposing
  // surface normals would push the two sides of each groove together.
  if (y < 0.217 && z > 0.093) {
    const lift = fade(0.093, 0.198, z) * fade(0.217, 0.13, y)
    const normal = (1 - lift) * d
    return [normal * p.nx, normal * p.ny + lift * d, normal * p.nz]
  }
  if (y > 1.88 && z > 0.22) {
    // The cornea is a separate mesh. Feather the socket into its seat.
    // Push the short lip forward without bending its painted centreline.
    const eye = pink ? Math.hypot(x - 0.117, y - 2.111, z - 0.394) : Math.hypot(x - 0.155, y - 2.131, z - 0.409)
    const seat = d * fade(0.041, 0.091, eye)
    const lip = fade(0.22, 0.377, z) * fade(0.162, 0.089, x) * fade(0.115, 0.028, Math.abs(y - 2.01))
    const normal = (1 - lip) * seat
    return [normal * p.nx, normal * p.ny, normal * p.nz + lip * seat]
  }
  return d
}

function face(x, y, z) {
  // Roll the hood around the outside of the cornea. The low straight
  // section on the inside keeps the stare level from the battle camera.
  const eye = 0.882 * (x - 0.155) - 0.472 * (z - 0.409)
  const dy = y - 2.131
  const socket = Math.hypot(eye, dy)
  const hood =
    bell(socket - 0.092, 0.04) *
    (0.004 + 0.011 * fade(0.008, 0.08, dy + 0.28 * eye)) *
    fade(0.24, 0.365, z) *
    fade(0.016, 0.083, x) *
    fade(2.267, 2.218, y)
  const cheek =
    0.015 * bell(y - 1.999 + 0.24 * (x - 0.196), 0.071) * bell(x - 0.201, 0.087) * fade(0.134, 0.35, z)
  const lip = y - 2.01 + 0.0028 * (x / 0.089) ** 2
  const muzzle =
    (0.009 * bell(lip - 0.027, 0.026) + 0.012 * bell(lip + 0.03, 0.029) - 0.006 * bell(lip, 0.019)) *
      bell(x, 0.102) -
    0.008 * bell(x - 0.104, 0.03) * bell(lip, 0.028)
  // The tympanum sits behind the eye and turns into a low jaw fold.
  const drum = Math.hypot((z - 0.207) * 0.89, y - 2.059)
  const temple =
    (0.006 * bell(drum - 0.068, 0.032) -
      0.005 * bell(drum, 0.045) +
      0.009 * bell(y - 1.953 - 0.17 * (z - 0.19), 0.049) * bell(z - 0.164, 0.14)) *
    fade(0.137, 0.234, x)
  const throat =
    0.021 * bell(y - 1.829, 0.102) * bell(x, 0.196) -
    0.007 * bell(y - 1.719 - 0.92 * x * x, 0.037) * bell(x, 0.245)
  return hood + cheek + temple + muzzle * fade(0.326, 0.416, z) + throat * fade(0.175, 0.338, z)
}

function torso(x, y, z) {
  let d = 0
  if (y > 1.5) d += face(x, y, z) * fade(1.5, 1.65, y)
  // A low, heavy bib, with the lower edge rolling into the flank.
  const bib = (y - 1.266) / 0.339
  const rim = Math.hypot((x * (1 + 0.215 * bib)) / 0.472, bib)
  const chest =
    0.023 * bell(x, 0.338) * bell(y - 1.198, 0.273) +
    0.009 * bell(rim - 0.84, 0.21) -
    0.006 * bell(rim - 1.09, 0.136) +
    0.012 * bell(x - 0.231, 0.154) * bell(y - 1.52 + 0.52 * x * x, 0.112)
  d += chest * fade(0.172, 0.378, z)
  // Dorsolateral folds sweep from the nape, around the blades and back
  // in above the hips. A shallow channel separates each crest from the lat.
  const ridge = x - 0.159 - 0.157 * bell(y - 1.289, 0.431)
  const back =
    (0.016 * bell(ridge, 0.085) - 0.006 * bell(ridge + 0.096, 0.052)) * bell(y - 1.43, 0.528) +
    0.012 * bell(x - 0.24, 0.175) * bell(y - 1.459, 0.195) -
    0.007 * bell(x, 0.084) * bell(y - 1.26, 0.435) +
    0.017 * bell(x - 0.273, 0.17) * bell(y - 0.898, 0.169)
  d += back * fade(0.104, -0.175, z) * fade(0.608, 0.814, y) * fade(2.21, 2.048, y)
  const flank = y - 1.172 + 0.49 * z
  d +=
    (0.013 * bell(flank, 0.128) - 0.006 * bell(flank + 0.14, 0.057)) *
    bell(z, 0.264) *
    fade(0.329, 0.503, x) *
    fade(0.659, 0.538, x)
  return d
}

export function relief(p) {
  return sculpt(p, false, torso)
}
