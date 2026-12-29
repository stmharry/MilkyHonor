const { abs, atan2, cos, exp, PI, sin, sign } = Math

function ease(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function ridge(d, width) {
  return exp(-((d / width) ** 2))
}

// Both skins meet at a paper-thin fork. Corrugate the whole membrane
// along a common axis so the rays stay in register at the trailing edge.
function fan({ x, y, z }) {
  const dx = sin(0.366 * PI),
    dz = -cos(0.366 * PI)
  const along = dx * x + dz * z - 0.74
  const across = dx * z - dz * x
  const h = y - 0.224
  const reach = 0.8 * along + 0.6 * h
  const span = 0.38 * along - 0.51 * h + 0.77 * across - 0.12 * reach
  const opening = ease(0.015, 0.47, reach)
  const u = span / (0.17 + 0.26 * Math.max(0, reach))
  const ray = 2 * PI * (2.45 * u + 0.14 * sin(3 * u) - 0.15 * reach)
  const flute = opening * (0.016 * cos(ray) + 0.004 * cos(2 * ray) + 0.009 * sin(5 * u))
  // Sweep the longer upper tine back and cup the lower one forward.
  const curl = ease(0.44, 1.08, reach) * (0.023 * sin(3 * u) + 0.009 * cos(ray))
  const length = 0.46 * flute + curl
  const width = -0.63 * flute + 0.012 * opening * sin(2 * u)
  return [dx * length - dz * width, -0.61 * flute - 0.57 * curl, dz * length + dx * width]
}

function paddle({ x, y, z, nx, ny, nz }) {
  // Follow the swept leading edge around the curl of the blade.
  const t = 0.76 * (1.12 - y) + 0.65 * (abs(x) - 0.52)
  const u = (z - 0.068 + 0.2 * ease(0.38, 0.74, t)) / (0.14 + 0.08 * ease(0.04, 0.42, t))
  const ray = 2 * PI * (1.9 * u + 0.18 * t + 0.11 * u * u)
  const spread = ease(0.14, 0.43, t)
  const rib = spread * ease(0.71, 0.56, t) * (0.009 + 0.01 * cos(ray) + 0.003 * cos(2 * ray))
  const wave = spread * (0.009 * cos(ray) - 0.017 * ease(0.48, 0.69, t))
  return [nx * rib + sign(x) * wave, ny * rib + 0.66 * wave, nz * rib - 0.014 * spread * ease(0.48, 0.68, t)]
}

// Staggered rows of low domes with a turned-under lower lip. Only the
// lower edge of each scale cuts into the next row.
function scales(angle, y) {
  const column = (angle * 7) / PI
  const row = (y + 0.057 * cos(angle) + 0.043 * cos(2 * angle)) / 0.158
  let depth = 0
  for (let i = Math.floor(row) - 1; i <= Math.floor(row) + 1; i++) {
    const u = 2 * (column - i * 0.5 - Math.round(column - i * 0.5))
    const v = row - i - 0.35 * u * u
    depth += ease(1, 0.52, abs(u)) * (0.016 * ridge(v - 0.19, 0.37) - 0.008 * ridge(v + 0.12, 0.15))
  }
  return depth
}

export function relief(p) {
  const { x, y, z, bone, mark } = p
  if (bone === 'fork' || bone === 'fluke') return fan(p)
  // The proximal paddle rings bind to the torso but sit outside the
  // painted surface. The builder gives those rings the default mark.
  if (bone.startsWith('paddle.') || bone.startsWith('rays.') || (bone === 'body' && mark === 1))
    return paddle(p)
  if (bone !== 'body' && bone !== 'head') return 0

  const a = atan2(abs(x), z - 0.18 * (y - 0.73))
  const coat = ease(0.36, 0.65, y) * ease(1.62, 1.28, y)
  const flank = ease(0.67, 1.22, a) * ease(0.02, 0.31, mark)
  // Ease out underneath the flipper sockets and keep the face glassy.
  const socket = ease(0.66, 0.91, y) * ease(1.45, 1.19, y) * ridge(a - 1.56, 0.48)
  const bib = 0.012 * ridge(mark + 0.044, 0.095) - 0.006 * ridge(mark - 0.084, 0.072)
  const cheek = a - 1.14 + 1.75 * (y - 1.34) ** 2
  const gill =
    ease(1.02, 1.23, y) *
    ease(1.61, 1.41, y) *
    (0.019 * ridge(cheek, 0.128) - 0.009 * ridge(cheek - 0.148, 0.083))
  return coat * (bib * ease(1.33, 1.27, y) + flank * (1 - socket) * scales(a, y)) + gill
}
