// One skin spans the star, including the valleys at the armpits and heels.
// Work in bind space across the changing head, hip and limb weights.
const { abs, exp, hypot, sign } = Math

function fade(a, b, v) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function oval(u, v) {
  return exp(-u * u - v * v)
}

export function relief({ x, y, z, soft }) {
  // The blink rims, pupils, highlights and separate moving lip stay rigid.
  if (soft < 0.6) return [0, 0, 0]

  const a = abs(x)
  const front = fade(0.08, 0.33, z)
  const back = fade(-0.04, -0.29, z)
  let width = 0,
    lift = 0,
    depth = 0

  // Round cheeks tuck under the eye rims and pinch at the smile corners.
  // Keep the D-shaped mouth seat flush, even as the jaw opens.
  const eye = hypot(a - 0.225, y - 1.217)
  const cheek = oval((a - 0.308) / 0.143, (y - 0.994 - 0.19 * (a - 0.31)) / 0.098)
  const corner = oval((a - 0.19) / 0.037, (y - 1.021 - 0.46 * (a - 0.19)) / 0.052)
  const brow = oval((eye - 0.177) / 0.057, (y - 1.349) / 0.147)
  const jaw = oval(a / 0.214, (y - 0.909 - 0.81 * a * a) / 0.051)
  const lipClearance = fade(0.94, 1.23, hypot(a / 0.175, (y - 1.001) / 0.101))
  depth += front * lipClearance * (0.024 * cheek - 0.008 * corner + 0.011 * brow + 0.009 * jaw)
  width += 0.012 * cheek * fade(0.02, 0.24, z) + 0.007 * brow * front
  width -= 0.008 * oval((y - 1.145) / 0.09, (z - 0.047) / 0.24)

  // Let the cream oval ride a low, full belly, with a shallow fold under
  // the chin. The outline is elliptical only on the forward-facing skin.
  const bib = hypot(a / 0.306, (y - 0.661) / 0.231)
  const fold = y - 0.877 - 0.54 * a * a
  depth +=
    front *
    (0.021 * oval(a / 0.284, (y - 0.619) / 0.207) +
      0.005 * fade(1.14, 0.82, bib) -
      0.006 * oval(fold / 0.039, a / 0.245))
  width +=
    0.011 * oval((y - 0.542) / 0.123, z / 0.27) -
    0.009 * oval((y - 0.636 - 0.22 * (a - 0.435)) / 0.053, z / 0.19)

  // The nape rolls down to two small shoulder blades. Dimples land just
  // above the heels when the leg swings up to show the sole.
  const blade = oval((a - 0.237 - 0.32 * (y - 0.82)) / 0.142, (y - 0.863) / 0.203)
  const rump = oval((a - 0.228) / 0.168, (y - 0.466) / 0.168)
  depth -=
    back *
    (0.012 * blade +
      0.017 * rump +
      0.008 * oval(a / 0.279, (y - 1.232) / 0.229) -
      0.009 * oval(a / 0.089, (y - 0.692) / 0.31) -
      0.007 * oval((a - 0.174) / 0.055, (y - 0.571) / 0.049))

  // Three joined pads in the waving silhouette. The upper pad is shorter
  // and rolls forward into a thumb. Cup the palm below its root.
  const h = y - 0.801
  const palm = z - 0.061
  const tip = fade(0.748, 0.865, a) * oval(palm / 0.114, 0)
  const clefts = oval((h - 0.05) / 0.024, 0) + oval((h + 0.048) / 0.024, 0)
  width += tip * (0.016 - 0.016 * clefts + 0.004 * oval(h / 0.058, 0))
  lift += tip * ((0.008 * h) / 0.089)
  const wrist = oval((a - 0.677 + 0.19 * h) / 0.043, h / 0.157)
  depth +=
    0.014 * oval((a - 0.789) / 0.077, (h - 0.068) / 0.058) -
    0.009 * oval((a - 0.764) / 0.062, (h + 0.018) / 0.05) +
    (palm / 0.139) *
      (0.009 * oval((a - 0.786) / 0.079, h / 0.132) - 0.009 * wrist - 0.006 * clefts * fade(0.716, 0.828, a))
  lift -= (0.009 * wrist * h) / 0.15

  // Each foot has a soft heel, a bent knee and a wide fan of toe pads.
  // Taper beneath the ball to leave the original floor contact intact.
  const foot = a - 0.272
  const toes = fade(0.132, 0.298, z) * oval((y - 0.135) / 0.112, foot / 0.191)
  const web = abs(foot + 0.008) - (0.034 + 0.093 * z)
  depth += toes * (0.018 + 0.009 * oval(foot / 0.067, 0) - 0.024 * oval(web / 0.034, 0))
  depth +=
    0.015 * oval((foot + 0.012) / 0.119, (y - 0.315) / 0.086) * front -
    0.013 * oval(foot / 0.138, (y - 0.162) / 0.104) * fade(-0.015, -0.144, z)
  width += (0.014 * toes * foot) / 0.127 + 0.013 * oval((y - 0.286) / 0.109, (z - 0.01) / 0.19)
  lift += 0.011 * oval((z - 0.022) / 0.085, (foot + 0.097) / 0.082) * fade(0.137, 0.031, y)
  const contact = fade(0.013, 0.091, y)
  return [sign(x) * fade(0, 0.11, a) * width * contact, lift * contact, depth * contact]
}
