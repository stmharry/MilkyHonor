import { CatmullRomCurve3, Vector3 } from 'three'

const { abs, atan2, cos, exp, PI, sin } = Math

function ease(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function roll(d, width) {
  return exp(-((d / width) ** 2))
}

// Transport a dorsal direction around the hook. Projecting world up anew
// at every ring would turn a lengthwise pleat inside out at the bend.
const spine = new CatmullRomCurve3(
  [
    [0, 0.532, -0.102],
    [0.021, 0.382, -0.373],
    [0.087, 0.316, -0.705],
    [0.183, 0.338, -1.073],
    [0.364, 0.438, -1.398],
    [0.603, 0.621, -1.591],
    [0.832, 0.823, -1.551],
    [0.917, 0.961, -1.314],
    [0.86, 1.023, -1.047],
    [0.689, 1.045, -0.849],
  ].map((p) => new Vector3(...p)),
)
const dorsal = new Vector3(0, 1, 0)
const sections = spine.getPoints(72).map((center, i) => {
  const tangent = spine.getTangent(i / 72)
  const up = dorsal.projectOnPlane(tangent).normalize().clone()
  return { center, tangent, up, side: new Vector3().crossVectors(tangent, up) }
})

function tail({ x, y, z, nx, ny, nz }) {
  const point = new Vector3(x, y, z)
  const offset = new Vector3()
  let near = 0
  for (let i = 1; i < sections.length; i++) {
    if (point.distanceToSquared(sections[i].center) < point.distanceToSquared(sections[near].center)) near = i
  }
  // Interpolate between section planes so the ridge runs continuously
  // through both the original rings and their subdivided edges.
  const plane = (s) => offset.subVectors(point, s.center).dot(s.tangent)
  const i = Math.min(71, Math.max(0, near - Number(plane(sections[near]) < 0)))
  const a = sections[i],
    b = sections[i + 1]
  const d = plane(a)
  const f = Math.max(0, Math.min(1, d / (d - plane(b))))
  const t = (i + f) / 72
  offset.subVectors(point, a.center.clone().lerp(b.center, f))
  const u = offset.dot(a.up.clone().lerp(b.up, f))
  const v = offset.dot(a.side.clone().lerp(b.side, f))
  const angle = atan2(v, u) - 1.6 * t + 0.42 * sin(7 * t)
  const sweep = 1 - cos(angle)
  const opening = 0.78 + 0.28 * sin(8 * t - 1)
  const keel = 0.035 * exp(-sweep * 8) - 0.009 * roll(sweep - 0.39, 0.19)
  const pleats = 0.018 * roll(sweep - opening, 0.33) - 0.005 * roll(sweep - 1.45, 0.29)
  const lift = ease(0.72, 0.99, t)
  const depth = ease(0.39, 0.63, -z) * ease(1, 0.8, t) * (keel + pleats + 0.005 * sin(2 * angle))
  // Give the entire tip the same flick, including the tiny end cap.
  return [nx * depth - 0.021 * lift, ny * depth + 0.037 * lift, nz * depth + 0.013 * lift]
}

export function relief(p) {
  const { x, y, z, bone } = p
  if (bone.startsWith('tail.')) return tail(p)
  if (bone.startsWith('arm.') || bone.startsWith('elbow.')) {
    const outer = ease(0.185, 0.261, abs(x))
    const fold = z - 0.025 - 0.79 * Math.max(0, 1.97 - y)
    return (
      outer *
      ease(1.76, 1.89, y) *
      ease(2.25, 2.1, y) *
      (0.012 * roll(fold, 0.054) - 0.004 * roll(fold - 0.052, 0.025))
    )
  }
  if (bone !== 'body' && bone !== 'head') return 0
  // The tops of the thighs also bind to the body inside the hips.
  const hips = ease(0.211, 0.266, Math.hypot(x, z)) + ease(0.93, 1.11, y)
  const mantle = ease(0.58, 0.98, y) * ease(2.865, 2.63, y) * Math.min(1, hips)
  if (!mantle) return 0

  const center = 0.009 + 0.028 * ease(0.83, 1.36, y) - 0.069 * ease(1.43, 2.49, y) + 0.064 * ease(2.57, 2.9, y)
  const a = atan2(abs(x), z - center)
  // Trace the painted bib. A raised piping turns under into a narrow
  // shadow and the cream panel falls in a shallow scoop under the chin.
  const hem = 2 * PI * (0.098 + 0.016 * sin(y * 2.61) - 0.012 * ease(1.837, 2.8, y))
  const edge = a - hem
  const piping = 0.021 * roll(edge + 0.015, 0.19) - 0.009 * roll(edge - 0.23, 0.14)
  const scoop = y - 0.32 * a * a
  const bib =
    ease(0.78, 0.25, a) *
    (0.012 +
      0.018 * roll(scoop - 2.46, 0.18) -
      0.01 * roll(scoop - 2.29, 0.105) +
      0.014 * roll(scoop - 1.15, 0.37))

  // Two long folds part around the shoulders and collect again at the
  // hips. Leave a valley between them at the elbow socket.
  const bend = 0.32 * sin(3.12 * y - 2.1)
  const front = a - 1.31 + bend
  const back = a - 2.2 - 0.7 * bend
  const flanks =
    (0.026 * roll(front, 0.29) - 0.008 * roll(front - 0.33, 0.22)) * ease(2.3, 1.88, y) +
    0.029 * roll(back, 0.35) -
    0.009 * roll(back + 0.37, 0.2)
  const nape =
    0.039 * roll(PI - a, 0.39) * (0.52 + 0.48 * roll(y - 2.38, 0.36)) - 0.007 * roll(PI - a - 0.49, 0.18)
  return mantle * (piping + bib + flanks + nape)
}
