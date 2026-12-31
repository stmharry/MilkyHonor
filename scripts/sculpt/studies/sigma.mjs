// Sigma's bind pose has straight arms with the hands already curled.
// The ribs, cheeks and three muscle heads follow the companion's lathe.
const { abs, exp, hypot, sign, sin, cos } = Math

function fade(a, b, v) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function oval(u, v) {
  return exp(-u * u - v * v)
}

function torso(x, y, z) {
  const a = abs(x)
  const front = fade(0.032, 0.259, z)
  const back = fade(-0.03, -0.247, z)
  const side = fade(0, 0.132, a)
  let width = 0,
    depth = 0

  // The lip and the moving iris need clearance under the brow ledge.
  const cheek = oval((a - 0.21) / 0.089, (y - 1.842 - 0.391 * a) / 0.047)
  const hollow = oval((a - 0.218) / 0.079, (y - 1.736 - 0.488 * a) / 0.052)
  const jaw = oval((a - 0.193) / 0.105, (y - 1.716 - 0.37 * a) / 0.047)
  const brow = y - 2.024 - 0.137 * a + 0.65 * (a - 0.15) ** 2
  const socket = fade(0.064, 0.098, hypot(a - 0.15, (y - 2.006) * 1.46))
  const lip = fade(0.98, 1.36, hypot(a / 0.147, (y - 1.825) / 0.048))
  depth +=
    front *
    socket *
    lip *
    (0.019 * cheek -
      0.009 * hollow +
      0.017 * jaw +
      0.014 * oval((a - 0.123) / 0.116, (brow - 0.017) / 0.038) +
      0.009 * oval(a / 0.116, (y - 1.744) / 0.039))
  width += fade(-0.029, 0.163, z) * (0.013 * cheek - 0.009 * hollow + 0.024 * jaw)
  width -= 0.008 * oval((y - 1.969) / 0.085, (z - 0.106) / 0.165)

  // The upper pec fans from the sternum toward the deltoid. Cut the
  // collar between the broad slope of the traps and the chest.
  const pec = y - 1.338 - 0.126 * a
  const collar = y - 1.512 - 0.18 * a
  const chest =
    0.032 * oval((a - 0.311) / 0.267, (pec + 0.046) / 0.135) +
    0.016 * oval((a - 0.32) / 0.241, (collar + 0.067) / 0.061) -
    0.011 * oval((a - 0.261) / 0.209, (pec + 0.202) / 0.047) -
    0.014 * oval(a / 0.048, (y - 1.329) / 0.183) -
    0.012 * oval((a - 0.554 - 0.39 * (y - 1.31)) / 0.062, (y - 1.341) / 0.174)
  const trap = a - 0.241 - 1.37 * (1.801 - y)
  const neck =
    0.024 * oval(trap / 0.124, (y - 1.652) / 0.162) -
    0.011 * oval((a - 0.295) / 0.209, collar / 0.036) +
    0.017 * oval((a - 0.076 - 0.831 * (y - 1.547)) / 0.068, (y - 1.632) / 0.115) -
    0.011 * oval(a / 0.158, (y - 1.668 - 0.295 * a) / 0.039)
  depth += front * (chest + neck)
  width += 0.023 * oval(trap / 0.134, (y - 1.679) / 0.141) * fade(0.03, 0.259, a)

  // A wider top row feeds into the serratus. Stagger the insertions on
  // either side of the linea alba to soften the symmetry of the six-pack.
  const row = y + 0.075 * a + 0.009 * Math.tanh(x / 0.09)
  const blocks =
    0.018 * oval((a - 0.153) / 0.129, (row - 1.067) / 0.075) +
    0.016 * oval((a - 0.143) / 0.116, (row - 0.887) / 0.074) +
    0.014 * oval((a - 0.124) / 0.107, (row - 0.703) / 0.086) -
    0.009 * oval(a / 0.037, (y - 0.91) / 0.248)
  const flank = a - 0.321 - 0.27 * (y - 0.847)
  const ribs =
    0.014 * oval((flank - 0.046) / 0.094, (y - 0.986 - 0.59 * flank) / 0.051) +
    0.015 * oval((flank - 0.082) / 0.11, (y - 1.082 - 0.54 * flank) / 0.054) -
    0.008 * oval(flank / 0.043, (y - 0.83) / 0.149)
  depth += front * (blocks + ribs + 0.012 * oval((a - 0.237) / 0.126, (y - 0.419 - 0.74 * a) / 0.071))
  width +=
    0.016 * oval((y - 1.132 - 0.43 * z) / 0.201, z / 0.246) - 0.011 * oval((y - 0.776) / 0.125, z / 0.234)

  // Paired erectors fan into the shoulder blades, framing a sunken spine.
  const blade = a - 0.313 - 0.51 * (y - 1.249)
  depth -=
    back *
    (0.024 * oval(blade / 0.184, (y - 1.289) / 0.233) -
      0.012 * oval((blade + 0.184) / 0.061, (y - 1.327) / 0.178) +
      0.015 * oval((a - 0.113 - 0.097 * (y - 0.885)) / 0.077, (y - 0.974) / 0.355) +
      0.014 * oval((a - 0.153 - 0.82 * (1.536 - y)) / 0.109, (y - 1.539) / 0.203) -
      0.009 * oval(a / 0.058, (y - 1.096) / 0.449) +
      0.018 * oval((a - 0.174) / 0.139, (y - 0.562) / 0.141))
  return [sign(x) * side * width, 0, depth]
}

function arm(x, y, z) {
  // Both elbows reach a different rest height. Trace the deltoid down
  // the outside of each arm and curl the forearm blade toward the thumb.
  const d = y - (x < 0 ? 0.7646 : 0.7436)
  const u = abs(x) - 0.71 - 0.05 * fade(-0.09, 0.26, d)
  const v = z - 0.128 + 0.043 * fade(0.39, 0.708, d)
  const radius = Math.max(0.105, hypot(u, v))
  const out = u / radius,
    forward = v / radius
  const cap = d - 0.476 + 0.126 * out - 0.085 * abs(forward)
  const lateral = fade(-0.18, 0.67, out)
  const shoulder =
    0.029 * oval((out - 0.72) / 0.44, (d - 0.694) / 0.193) +
    0.014 * oval((forward + 0.83) / 0.43, (d - 0.62) / 0.193) -
    0.011 * lateral * oval(cap / 0.069, 0)
  const flex =
    0.032 * oval((forward - 0.975) / 0.398, (d - 0.245) / 0.177) +
    0.019 * oval((forward + 0.867) / 0.39, (d - 0.324) / 0.237) -
    0.015 * lateral * oval((forward - 0.452 - 0.61 * (d - 0.3)) / 0.242, (d - 0.251) / 0.178)
  const elbow =
    0.015 * oval((forward + 1) / 0.589, d / 0.104) -
    0.012 * oval((forward - 1) / 0.492, (d + 0.021 + 0.042 * out) / 0.052)
  const twist = 0.24 + 2.04 * d
  const blade = out * cos(twist) + forward * sin(twist)
  const forearm =
    0.024 * oval((blade - 0.87) / 0.479, (d + 0.243) / 0.226) -
    0.016 * lateral * oval((forward + 0.295 + 0.99 * (d + 0.248)) / 0.23, (d + 0.249) / 0.184) -
    0.012 * lateral * oval((forward - 0.51 + 0.56 * (d + 0.27)) / 0.201, (d + 0.283) / 0.208) +
    0.012 * oval((blade + 0.622) / 0.319, (d + 0.327) / 0.205) -
    0.007 * oval((blade - 0.16) / 0.218, (d + 0.36) / 0.186) -
    0.007 * oval((d + 0.548 + 0.024 * out) / 0.032, 0)
  const relief = (shoulder + flex + elbow + forearm) * fade(1.704, 1.54, y) * fade(-0.631, -0.551, d)
  return [sign(x) * out * relief, 0, forward * relief]
}

function leg(x, y, z) {
  const u = abs(x) - 0.235
  const knee = u - 0.043
  const front = fade(0.008, 0.136, z)
  const rear = fade(0.012, -0.112, z)
  const quad = oval((knee - 0.057) / 0.11, (y - 0.507 + 0.32 * knee) / 0.116)
  const calf = oval((knee + 0.039) / 0.108, (y - 0.277) / 0.078)
  const cap = oval(knee / 0.093, (y - 0.388) / 0.082)
  let depth =
    front * (0.015 * quad + 0.018 * cap - 0.007 * oval(knee / 0.12, (y - 0.318 - 0.21 * knee) / 0.038)) -
    rear *
      (0.019 * calf -
        0.009 * oval(knee / 0.136, (y - 0.392) / 0.051) +
        0.011 * oval((u - 0.009) / 0.052, (y - 0.171) / 0.081))

  // Reinforce the three original lobes of the spread web. Carry each
  // notch back across the instep without moving the planted underside.
  const ball = fade(0.113, 0.289, z) * fade(0.185, 0.099, y)
  const notch = abs(u) - 0.081
  const toes =
    0.018 * oval(u / 0.064, 0) + 0.013 * oval((abs(u) - 0.15) / 0.052, 0) - 0.015 * oval(notch / 0.034, 0)
  depth += ball * toes
  const width = 0.012 * quad + 0.009 * calf + (0.011 * ball * u) / 0.164
  const lift =
    fade(0.043, 0.109, y) *
    fade(0.119, 0.236, z) *
    (0.51 * toes - 0.009 * oval((z - 0.199 + 0.68 * u * u) / 0.035, u / 0.133))
  const contact = fade(0.008, 0.047, y) * fade(0.681, 0.571, y)
  return [sign(x) * width * contact, lift * contact, depth * contact]
}

// The three pads now curl back from the same amber palm in bind space.
// Accentuate the knuckle row and the groove behind the thumb.
function hand(x, y, z) {
  const u = abs(x) - 0.71
  const v = (x < 0 ? 0.1206 : 0.0996) - y
  const d = z - 0.128
  const index = oval((u + 0.082) / 0.043, (v - 0.203) / 0.056)
  const middle = oval(u / 0.043, (v - 0.215) / 0.054)
  const outer = oval((u - 0.082) / 0.043, (v - 0.19) / 0.054)
  const thumb = oval((u + 0.117) / 0.044, (v - 0.124) / 0.061)
  const crease = oval((u + 0.084 + 0.32 * (v - 0.092)) / 0.019, (v - 0.091) / 0.062)
  const pad = 0.009 * (index + middle + outer) + 0.007 * thumb - 0.005 * crease
  return [sign(x) * (0.005 * (outer - index) - 0.006 * thumb), -0.39 * pad, pad * Math.tanh(d / 0.042)]
}

export function relief({ x, y, z, bone, soft }) {
  if (soft < 0.1) return [0, 0, 0]
  if (bone === 'body' || bone === 'head') return torso(x, y, z)
  if (bone.startsWith('leg.') || bone.startsWith('knee.') || bone.startsWith('boot.')) return leg(x, y, z)
  if (bone.startsWith('hand.') || bone === 'index' || bone === 'fingertip') return hand(x, y, z)
  return arm(x, y, z)
}
