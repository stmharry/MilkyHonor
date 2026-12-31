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

  // Roll from the temple over a high cheekbone into the squared jaw.
  // Leave room for the eye globes, the tiny frown and the thinking hand.
  const cheek = oval((a - 0.22) / 0.084, (y - 1.778 - 0.418 * a) / 0.05)
  const hollow = oval((a - 0.21) / 0.079, (y - 1.707 - 0.49 * a) / 0.048)
  const jaw = oval((a - 0.206) / 0.112, (y - 1.663 - 0.389 * a) / 0.057)
  const rim = hypot(a - 0.154, y - 1.962)
  const socket = fade(0.094, 0.141, rim)
  const lip = fade(0.98, 1.36, hypot(a / 0.143, (y - 1.793) / 0.044))
  depth +=
    front *
    socket *
    lip *
    (0.019 * cheek -
      0.006 * hollow +
      0.013 * jaw +
      0.009 * oval((rim - 0.143) / 0.053, (y - 2.075) / 0.072) +
      0.008 * oval(a / 0.108, (y - 1.719) / 0.049))
  width += fade(-0.029, 0.163, z) * (0.015 * cheek - 0.007 * hollow + 0.019 * jaw)
  width -= 0.008 * oval((y - 1.969) / 0.085, (z - 0.106) / 0.165)

  // Follow the sloping clavicles out from the notch. A broad upper plane
  // breaks over the lower pec shelf and tapers into the armpit.
  const pec = y - 1.351 - 0.117 * a
  const collar = y - 1.488 - 0.171 * a
  const chest =
    0.026 * oval((a - 0.307) / 0.262, (pec + 0.046) / 0.135) +
    0.013 * oval((a - 0.32) / 0.236, (collar + 0.07) / 0.061) -
    0.011 * oval((a - 0.261) / 0.209, (pec + 0.202) / 0.047) -
    0.012 * oval(a / 0.056, (y - 1.329) / 0.183) -
    0.012 * oval((a - 0.554 - 0.39 * (y - 1.31)) / 0.062, (y - 1.341) / 0.174)
  const neck =
    0.014 * oval((a - 0.264) / 0.211, (collar - 0.053) / 0.042) -
    0.012 * oval(a / 0.078, (y - 1.519) / 0.051) +
    0.015 * oval((a - 0.258 + 1.23 * (y - 1.656)) / 0.091, (y - 1.647) / 0.103) -
    0.013 * oval(a / 0.179, (y - 1.636 - 0.306 * a) / 0.041)
  depth += front * (chest + neck)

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
  const cap = d - 0.439 + 0.134 * out - 0.081 * abs(forward)
  const lateral = fade(-0.18, 0.67, out)
  const shoulder =
    0.023 * oval((out - 0.72) / 0.44, (d - 0.71) / 0.213) +
    0.014 * oval((forward + 0.83) / 0.43, (d - 0.62) / 0.193) -
    0.011 * lateral * oval(cap / 0.069, 0)
  const flex =
    0.026 * oval((forward - 0.975) / 0.398, (d - 0.272) / 0.197) +
    0.019 * oval((forward + 0.867) / 0.39, (d - 0.324) / 0.237) -
    0.011 * lateral * oval((forward - 0.263 - 0.47 * (d - 0.301)) / 0.232, (d - 0.31) / 0.202)
  const elbow =
    0.015 * oval((forward + 1) / 0.589, d / 0.104) -
    0.012 * oval((forward - 1) / 0.492, (d + 0.021 + 0.042 * out) / 0.052)
  const twist = 0.24 + 2.04 * d
  const blade = out * cos(twist) + forward * sin(twist)
  const forearm =
    0.018 * oval((blade - 0.79) / 0.482, (d + 0.243) / 0.195) +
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

// Recover the two local grip frames from the inverse wrist turns in fist().
// The chin hand stacks fingers across the jaw. The other cups the elbow.
function hand({ x, y, z, bone }) {
  const chin = x < 0
  const angle = chin ? Math.PI - 0.3 : -1.43
  const c = cos(angle),
    s = sin(angle)
  const dx = x - sign(x) * 0.71,
    dy = y - (chin ? 0.1206 : 0.0996),
    dz = z - 0.128
  const u = c * dx - s * dy,
    v = s * dx + c * dy
  const a = chin ? u : cos(0.08) * u + sin(0.08) * dz
  const h = chin ? cos(0.33) * v + sin(0.33) * dz : v
  const d = chin ? cos(0.33) * dz - sin(0.33) * v : cos(0.08) * dz - sin(0.08) * u
  let across, up, out
  if (chin) {
    const curl = h - 0.08 * (a - 0.077)
    const pad =
      0.007 * oval((a - 0.121) / 0.061, (curl - 0.156) / 0.043) +
      0.005 * oval((a - 0.115) / 0.053, (curl - 0.082) / 0.033) -
      0.004 * oval((a - 0.113) / 0.06, (curl - 0.115) / 0.016) +
      0.006 * oval((a + 0.12) / 0.046, (h - 0.169) / 0.047) -
      0.004 * oval((a + 0.105) / 0.056, (h - 0.116 - 0.42 * (a + 0.103)) / 0.019)
    across = pad * Math.tanh(a / 0.084)
    up = pad * 0.47
    out = pad * Math.tanh((d + 0.069) / 0.052)
  } else if (bone === 'index' || bone === 'fingertip') {
    // Follow the two phalanges through the bent index, from the projecting
    // knuckle through the inside fold to the rounded contact pad.
    const bend = hypot(a + 0.213, h - 0.091, d - 0.073)
    const tip = hypot(a + 0.263, h - 0.027, d - 0.003)
    const cushion = 0.008 * oval(tip / 0.072, 0)
    const hinge =
      0.008 * oval(bend / 0.073, (h - 0.126) / 0.042) -
      0.004 * oval((bend - 0.056) / 0.029, (h - 0.052) / 0.027)
    across = cushion * ((a + 0.263) / 0.051 - 0.39) - 0.43 * hinge
    up = cushion * ((h - 0.027) / 0.051 - 0.28) + hinge
    out = cushion * ((d - 0.003) / 0.051 - 0.34) + 0.42 * hinge
  } else {
    const pad =
      0.006 * oval((a + 0.233) / 0.047, (h - 0.077) / 0.053) -
      0.004 * oval((a + 0.194) / 0.061, (d + 0.032) / 0.019) +
      0.007 * oval((a + 0.117) / 0.052, (h - 0.13) / 0.053) -
      0.004 * oval((a + 0.091) / 0.057, (h - 0.076 - 0.34 * (a + 0.082)) / 0.022) * fade(0.041, 0.117, d)
    across = -0.83 * pad
    up = 0.61 * pad
    out = pad * Math.tanh((d + 0.032) / 0.044)
  }

  // Map the pad offsets back as vectors. Duplicate oval poles can have
  // different normals but must follow exactly the same skin displacement.
  const du = chin ? across : cos(0.08) * across - sin(0.08) * out
  const dv = chin ? cos(0.33) * up - sin(0.33) * out : up
  const dw = chin ? cos(0.33) * out + sin(0.33) * up : sin(0.08) * across + cos(0.08) * out
  return [c * du + s * dv, c * dv - s * du, dw]
}

export function relief(p) {
  const { x, y, z, bone, soft } = p
  // Some lip vertices share the head bone, and the wrist shares the hand.
  // The ink and leather finishes disambiguate these overlapping surfaces.
  if (soft < 0.1) return [0, 0, 0]
  if (soft < 0.4) return hand(p)
  if (bone === 'body' || bone === 'head') return torso(x, y, z)
  if (bone.startsWith('leg.') || bone.startsWith('knee.') || bone.startsWith('boot.')) return leg(x, y, z)
  return arm(x, y, z)
}
