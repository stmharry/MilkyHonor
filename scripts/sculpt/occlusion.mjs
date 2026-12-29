// Each orthographic projection serves two opposite sky directions. Bin the
// receivers instead of rasterizing a dense depth map: this lets us sample
// exactly at each vertex and measure the gap to the first surface it sees.
const projections = 32
// Distances are fractions of the longest bounding-box side.
const bias = 0.0003
const halfOcclusion = 0.18
const goldenAngle = Math.PI * (3 - Math.sqrt(5))

/** Cosine-weighted sky visibility on an indexed rest mesh, before grading. */
export function visibility(position, normal, index) {
  const count = position.length / 3
  const result = new Float32Array(count).fill(1)
  if (!index.length) return result

  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < position.length; i++) {
    const axis = i % 3
    lo[axis] = Math.min(lo[axis], position[i])
    hi[axis] = Math.max(hi[axis], position[i])
  }
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
  if (!span) return result
  const center = lo.map((v, axis) => (v + hi[axis]) / 2)

  // A cube of side one projects inside a square of side sqrt(3).
  const scale = Math.ceil(1.6 * Math.sqrt(count))
  const width = scale * 2
  const head = new Int32Array(width * width)
  const next = new Int32Array(count)
  const x = new Float64Array(count),
    y = new Float64Array(count),
    z = new Float64Array(count)
  const weight = new Float32Array(count),
    gap = new Float32Array(count)
  const sky = new Float32Array(count),
    blocked = new Float32Array(count)
  for (let k = 0; k < projections; k++) {
    const h = (k + 0.5) / projections,
      r = Math.sqrt(1 - h * h)
    const c = Math.cos(k * goldenAngle),
      s = Math.sin(k * goldenAngle)
    const dx = r * c,
      dy = h,
      dz = r * s
    head.fill(-1)
    gap.fill(Infinity)
    for (let i = 0, p = 0; i < count; i++, p += 3) {
      const a = (position[p] - center[0]) / span
      const b = (position[p + 1] - center[1]) / span
      const d = (position[p + 2] - center[2]) / span
      x[i] = scale * (1 + d * c - a * s)
      y[i] = scale * (1 + b * r - h * (a * c + d * s))
      z[i] = a * dx + b * dy + d * dz
      weight[i] = normal[p] * dx + normal[p + 1] * dy + normal[p + 2] * dz
      const bin = Math.floor(y[i]) * width + Math.floor(x[i])
      next[i] = head[bin]
      head[bin] = i
    }
    trace(index, normal, width, head, next, x, y, z, weight, gap)
    for (let i = 0; i < count; i++) {
      const cosine = Math.abs(weight[i])
      const distance = gap[i] / halfOcclusion
      sky[i] += cosine
      blocked[i] += cosine / (1 + distance * distance)
    }
  }
  for (let i = 0; i < count; i++) {
    if (sky[i]) result[i] = 1 - blocked[i] / sky[i]
  }
  smooth(result, position, normal, index, span, center)
  return result
}

function trace(index, normal, width, head, next, x, y, z, weight, gap) {
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t],
      b = index[t + 1],
      c = index[t + 2]
    const ax = x[a],
      ay = y[a]
    const bx = x[b] - ax,
      by = y[b] - ay,
      cx = x[c] - ax,
      cy = y[c] - ay
    const det = bx * cy - by * cx
    if (Math.abs(det) < 1e-12) continue
    const inv = 1 / det
    const left = Math.floor(Math.min(ax, x[b], x[c])),
      right = Math.floor(Math.max(ax, x[b], x[c]))
    const top = Math.floor(Math.min(ay, y[b], y[c])),
      bottom = Math.floor(Math.max(ay, y[b], y[c]))
    for (let row = top * width; row <= bottom * width; row += width) {
      for (let bin = row + left; bin <= row + right; bin++) {
        for (let i = head[bin]; i >= 0; i = next[i]) {
          if (i === a || i === b || i === c) continue
          const u = x[i] - ax,
            v = y[i] - ay
          const s = (u * cy - v * cx) * inv
          if (s < 0 || s > 1) continue
          const q = (v * bx - u * by) * inv
          if (q < 0 || s + q > 1) continue
          const depth = z[a] + (z[b] - z[a]) * s + (z[c] - z[a]) * q - z[i]
          // The signed cosine selects the outward ray. Reject a thin layer
          // along the normal so grazing hits cannot shade a coplanar seam.
          const distance = Math.abs(depth)
          if (distance >= gap[i]) continue
          if (depth * weight[i] > bias) gap[i] = distance
          else if (distance <= bias) {
            // Preserve a true contact inside the bias when the two surfaces
            // face each other. Otherwise a tangent paw gets a bright pinhole.
            const facing =
              (1 - s - q) * alignment(normal, i, a) + s * alignment(normal, i, b) + q * alignment(normal, i, c)
            if (facing < -0.7) gap[i] = distance
          }
        }
      }
    }
  }
}

function alignment(normal, a, b) {
  a *= 3
  b *= 3
  return normal[a] * normal[b] + normal[a + 1] * normal[b + 1] + normal[a + 2] * normal[b + 2]
}

// Average one ring over short, gently curving edges. Pool split columns and
// poles with compatible normals, without joining a flat cap to its wall.
function smooth(values, position, normal, index, span, center) {
  const count = values.length
  const groups = new Map()
  const root = new Int32Array(count)
  const sum = new Float32Array(count),
    weights = new Float32Array(count)
  // Pack three 17-bit coordinates into an exact integer. At a hard edge
  // the same position can have multiple independent smoothing groups.
  const stride = 2 ** 17
  const keyScale = (stride - 2) / span
  const previous = new Int32Array(count)
  for (let i = 0, p = 0; i < count; i++, p += 3) {
    const x = Math.round((position[p] - center[0]) * keyScale)
    const y = Math.round((position[p + 1] - center[1]) * keyScale)
    const z = Math.round((position[p + 2] - center[2]) * keyScale)
    const key = (x * stride + y) * stride + z
    let other = groups.get(key) ?? -1
    previous[i] = other
    while (other >= 0 && alignment(normal, i, other) < 0.9) other = previous[other]
    if (other < 0) groups.set(key, i)
    const j = other < 0 ? i : other
    root[i] = j
    sum[j] += 4 * values[i]
    weights[j] += 4
  }
  const limit = (span * 0.025) ** 2
  function edge(a, b) {
    const i = root[a],
      j = root[b]
    if (i === j) return
    const dot = alignment(normal, a, b)
    if (dot <= 0.7) return
    const x = position[3 * a] - position[3 * b]
    const y = position[3 * a + 1] - position[3 * b + 1]
    const z = position[3 * a + 2] - position[3 * b + 2]
    const w = (dot - 0.7) / (1 + (x * x + y * y + z * z) / limit)
    sum[i] += w * values[b]
    sum[j] += w * values[a]
    weights[i] += w
    weights[j] += w
  }
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t],
      b = index[t + 1],
      c = index[t + 2]
    edge(a, b)
    edge(b, c)
    edge(c, a)
  }
  for (let i = 0; i < count; i++) {
    const j = root[i]
    values[i] = sum[j] / weights[j]
  }
}
