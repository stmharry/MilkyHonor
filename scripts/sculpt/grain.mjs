// Sculpt in a fixed 128-unit square, about a third of the standing height.
// A dab has compact support. Both its height and slope die away at the edge.
const { abs, cos, max, min, round, sin, sqrt } = Math
const tile = 128
const turn = (2 * Math.PI) / tile
const wrap = (x, n) => ((x % n) + n) % n
const dome = (x, y) => max(0, 1 - x * x - y * y) ** 2
const groove = (x, y) => -dome(x, y)

// A broad root rolls into a pointed end. On Dog two smaller locks peel
// away from the central curl, catching separate highlights on the tips.
function tuft(x, y) {
  const u = (x - 0.26 * y * y) / (1 - 0.46 * y)
  return dome(u, y) * (1 + 0.5 * y)
}
function plush(x, y) {
  return (
    tuft(x, y) +
    0.6 * tuft((x + 0.62 + 0.13 * y) * 1.85, (y - 0.06) * 1.14) +
    0.46 * tuft((x - 0.62 - 0.18 * y) * 2.15, (y + 0.04) * 1.29)
  )
}

function feather(x, y) {
  const u = x - 0.11 * y * y
  const vane = dome(u * 0.92, y)
  const barb = cos(19 * (y + 0.72 * sqrt(u * u + 0.012)))
  return vane * (0.84 + 0.11 * barb) + 0.38 * dome(5 * u, y)
}

function scale(x, y) {
  // A polished lip with a shadow just beneath, and fine radial fin rays.
  const edge = y + 0.77 * x * x - 0.21
  const fan = dome(x, y)
  return (
    fan * (0.45 + 0.072 * cos((17 * x) / (1.4 + 0.6 * y))) +
    0.74 * dome(x, 3.3 * edge) -
    0.34 * dome(x, 4 * (edge - 0.29))
  )
}

function pore(x, y) {
  return 0.3 * dome(x, y) - dome(1.76 * x, 1.76 * y)
}
function fold(x, y) {
  const arc = y - 0.44 * x * x
  return dome(x, arc + 0.25) - 0.58 * dome(x, 1.9 * (arc - 0.34))
}

function sculpt(id, size) {
  const heights = new Float64Array(size * size)
  const step = tile / size
  // Jitter the placement of whole strokes only. No per-texel noise.
  let seed = 1
  for (const c of id) seed = Math.imul(seed, 31) + c.charCodeAt(0)
  function jitter() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function scatter(cols, rows, drift, paint) {
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = (tile * (i + 0.5 * (j % 2) + drift * jitter())) / cols
        const y = (tile * (j + drift * jitter())) / rows
        paint(x, y, 1 + 0.19 * jitter())
      }
  }

  // Wrap the destination, never the brush coordinates. Leave space for
  // the curved tips outside the central ellipse and shear along the nap.
  function dab(cx, cy, rx, ry, lean, lift, brush, reach = 1.5) {
    for (let j = Math.floor((cy - reach * ry) / step); j < (cy + reach * ry) / step; j++) {
      const dy = (j + 0.5) * step - cy
      const mid = cx + lean * dy
      const row = wrap(j, size) * size
      for (let i = Math.floor((mid - 1.8 * rx) / step); i < (mid + 1.8 * rx) / step; i++) {
        heights[row + wrap(i, size)] += lift * brush(((i + 0.5) * step - mid) / rx, dy / ry)
      }
    }
  }

  // Nearby locks turn together over the coat. Width, length, curl
  // and spacing change with the fur, even at identical UV density.
  function coat(cols, rows, width, length, depth, sweep, brush = tuft) {
    scatter(cols, rows, 0.39, (x, y, s) => {
      const lean = sweep * (sin(turn * (x + y)) + 0.57 * cos(turn * (x - 2 * y))) + 0.13 * jitter()
      dab(x, y, width * s, length * (1 + 0.21 * jitter()), lean, depth * s, brush)
    })
  }
  function pits(count, radius, depth, brush = pore) {
    scatter(count, count, 0.53, (x, y, s) => {
      dab(x, y, radius * s, radius * s * (1 + 0.23 * jitter()), 0.16 * jitter(), depth * s, brush)
    })
  }
  function creases(cols, rows, width, depth, tilt = 0) {
    scatter(cols, rows, 0.47, (x, y, s) => {
      const slope = tilt + 0.32 * sin(turn * y)
      dab(x, y, width * s, 3.6 * s, 0, depth * s, (u, v) => fold(u, v - slope * u), 1.5 + abs(slope))
    })
  }

  switch (id) {
    case 'dog':
      coat(10, 8, 7.2, 11.4, 0.84, 0.23, plush)
      coat(13, 6, 2.7, 7, 0.23, 0.27)
      break
    case 'mai':
      coat(19, 13, 3.9, 7.4, 0.43, 0.22)
      coat(12, 11, 2.1, 5.6, 0.17, 0.21)
      break
    case 'cat':
      coat(14, 10, 5.1, 9.1, 0.53, 0.61)
      break
    case 'mouse':
      coat(21, 17, 3.8, 4.9, 0.32, 0.34)
      break
    case 'rabbit':
      coat(9, 9, 10, 10, 0.45, 0.19, dome)
      coat(17, 12, 4.6, 7.8, 0.38, 0.23)
      break
    case 'veil':
      coat(17, 6, 4.8, 15, 0.46, 0.45)
      break
    case 'rooster':
      scatter(8, 6, 0.19, (x, y, s) => dab(x, y, 10 * s, 16, 0.29 * sin(turn * x), 0.83 * s, feather))
      break
    case 'fish':
      scatter(9, 12, 0.06, (x, y, s) => dab(x, y, 8, 9.5, 0, 0.56 * s, scale))
      break
    case 'frog':
      creases(4, 5, 12, 0.22)
      pits(16, 3.6, 0.26)
      break
    case 'powder':
      creases(3, 4, 14, 0.15)
      pits(13, 4.4, 0.21)
      break
    case 'little':
      pits(14, 4, 0.19, dome)
      pits(10, 2.8, 0.15)
      break
    case 'sigma':
      creases(4, 8, 16, 0.32, 0.41)
      pits(18, 3.1, 0.21)
      break
    case 'soy':
      // Silky, lightly curved facets of the chestnut bob.
      coat(13, 4, 6.3, 22, 0.26, 0.09)
      break
    case 'egg':
      pits(23, 2.5, 0.17, groove)
      break
    case 'tea':
      // Short wheel marks in the glazed cup.
      creases(3, 7, 19, 0.12)
      pits(9, 2.6, 0.12, groove)
      break
    case 'trickster':
      creases(3, 6, 20, 0.23, -0.86)
      break
    case 'bottle':
      scatter(12, 5, 0.42, (x, y, s) => dab(x, y, 4 * s, 14, 0, 0.1 * s, dome))
      break
    case 'bean':
      pits(8, 9, 0.14, dome)
      break
    default:
      throw new RangeError(`Unknown hero: ${id}`)
  }
  return heights
}

// Average each footprint before differentiating, so the narrowest grooves
// soften as the bake gets smaller. Texels sample the centre of each cell.
function relief(id, size) {
  const samples = max(2, Math.ceil(tile / size))
  const n = samples * size
  const raw = sculpt(id, n)
  const height = new Float64Array(size * size)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      height[Math.floor(y / samples) * size + Math.floor(x / samples)] += raw[y * n + x] / (samples * samples)
    }
  return height
}

export function grain(id, size = 128) {
  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('Expected a positive integer texture size')
  const height = relief(id, size)
  const normal = new Uint8Array(size * size * 3)
  const response = new Uint8Array(normal.length)
  const density = size / tile
  const at = (x, y) => height[wrap(y, size) * size + wrap(x, size)]
  const near = max(1, round(2 * density)),
    far = max(near + 1, round(6 * density))

  // For each opposing pair of rays, add the highest slopes before
  // clamping. A tilted plane casts no shadow on itself.
  function horizon(x, y, h, u, v) {
    return max((at(x + near * u, y + near * v) - h) / near, (at(x + far * u, y + far * v) - h) / far)
  }
  function shelter(x, y, h, u, v) {
    return max(0, horizon(x, y, h, u, v) + horizon(x, y, h, -u, -v))
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = 3 * (y * size + x)
      const h = at(x, y)
      // glTF scanlines run down (+V), so both components use -dH.
      const u = 0.5 * density * (at(x - 1, y) - at(x + 1, y))
      const v = 0.5 * density * (at(x, y - 1) - at(x, y + 1))
      const z = 127.5 / sqrt(1 + u * u + v * v)
      normal[i] = round(127.5 + z * u)
      normal[i + 1] = round(127.5 + z * v)
      normal[i + 2] = round(127.5 + z)
      const shadow =
        (density / 8) *
        (shelter(x, y, h, 1, 0) +
          shelter(x, y, h, 0, 1) +
          Math.SQRT1_2 * (shelter(x, y, h, 1, 1) + shelter(x, y, h, 1, -1)))
      response[i] = round(255 * (1 - min(0.18, shadow)))
      // Smooth high points, roughen recesses. B stays zero (dielectric).
      response[i + 1] = round(255 * min(1, max(0.76, 0.9 + 0.5 * shadow - 0.061 * h)))
    }
  return { normal, response }
}
