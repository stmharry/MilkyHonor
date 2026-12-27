import { tau, type Batch, type Point } from './garden.ts'

const { cos, sin } = Math
const ivory = 0xf1dfbd,
  gold = 0xe9ad51,
  stone = 0xb8b094
const lacquer = 0x992f21,
  oxblood = 0x5e211d,
  jade = 0x197067,
  ink = 0x123e44

export function pavilions(
  at: (x: number, z: number) => Batch,
  lantern: (x: number, y: number, z: number, height: number) => void,
) {
  // Turn a profile in the same garden cell as the stonework that supports it.
  // Four-sided pieces take half-widths so adjoining beams share an edge.
  function courses(
    x: number,
    y: number,
    z: number,
    n: number,
    radius: number,
    profile: [height: number, radius: number, tint: number][],
    cap: number,
    depth = 1,
  ) {
    const b = at(x, z)
    const point = (i: number, level: number, r: number): Point => {
      const a = ((i + 0.5) * tau) / n
      const d = n === 4 ? r * Math.SQRT2 : r
      return [x + d * cos(a), level, z + depth * d * sin(a)]
    }
    for (const [level, r, color] of profile) {
      for (let i = 0; i < n; i++) {
        const left = point(i, y, radius),
          right = point(i + 1, y, radius)
        const a = point(i, level, r),
          d = point(i + 1, level, r)
        if (y < -10) {
          // Let the foot of the pier dissolve into the cloud colour.
          b.vertex(left, 0xb9e6ea, 1, 0)
          b.vertex(a, color, 1, 0)
          b.vertex(d, color, 1, 0)
          b.vertex(d, color, 1, 0)
          b.vertex(right, 0xb9e6ea, 1, 0)
          b.vertex(left, 0xb9e6ea, 1, 0)
        } else b.quad(left, right, d, a, color, 0.67, 1.02)
      }
      y = level
      radius = r
    }
    for (let i = 0; i < n; i++) b.tri([x, y, z], point(i, y, radius), point(i + 1, y, radius), cap)
  }

  function beam(x: number, y: number, z: number, dx: number, dy: number, dz: number, color: number) {
    courses(x, y, z, 4, dx / 2, [[y + dy, dx / 2, color]], color, dz / dx)
  }

  // Sweep four slopes from a common ridge. The short ends collapse to
  // triangles at the spine. Their corners share the long slopes' hip curve.
  function roof(x: number, y: number, z: number, s: number, upper: boolean) {
    const b = at(x, z),
      detail = b.extra()
    const small = s < 1
    const pitch = upper ? 0.57 : 0.45
    const ridge = upper ? 0.32 : 0.41
    const steps = small ? 3 : 5
    for (const side of [-1, 1])
      for (const end of [false, true]) {
        const tiles = small ? 6 : end ? 10 : 16
        const p = (u: number, t: number, dy = 0): Point => {
          const width = ridge + (1.08 - ridge) * t
          const depth = (small ? 0.61 : 0.86) * t
          const curl = u ** 4 * (end ? 0.245 * t ** 2 : 0.045 * (1 - t) + 0.245 * t ** 2)
          return [
            x + s * width * (end ? side : u),
            y + s * (pitch * (1 - t) ** 2 + (end ? 0.045 * (1 - t) : 0) + curl + dy),
            z + s * depth * (end ? u : side),
          ]
        }
        for (let i = 0; i < tiles; i++) {
          const u = (2 * i) / tiles - 1,
            v = (2 * (i + 1)) / tiles - 1
          const glaze = [0x12645f, 0x146d68, 0x126662, 0x176b68][i % 4]
          for (let j = 0; j < steps; j++) {
            const a = j / steps,
              d = (j + 1) / steps
            const lo = 0.55 + a * 0.48,
              hi = 0.55 + d * 0.48
            if (end && !j) b.tri(p(u, a), p(u, d), p(v, d), glaze, lo, hi)
            else b.quad(p(u, a), p(v, a), p(v, d), p(u, d), glaze, lo, hi)
            // Rounded tile runs stand proud of the green pans. Keep the
            // continuous tile bed, hip and eave even on battery.
            if (i && (!end || j)) {
              const r = small ? 0.04 : 0.022
              for (const dir of [-1, 1]) {
                detail.quad(
                  p(u + dir * r, a),
                  p(u + dir * r, d),
                  p(u, d, r),
                  p(u, a, r),
                  dir < 0 ? 0x1c7972 : 0x25867c,
                  0.63,
                  1.17,
                )
              }
            }
            if (!end && !i)
              for (const dir of [-1, 1]) {
                const peak = (t: number) => p(dir, t, 0.056 + 0.066 * t ** 5)
                b.quad(p(dir * 0.93, a), p(dir * 0.93, d), peak(d), peak(a), gold, 0.52, 1.18)
                b.quad(p(dir, a), p(dir, d), peak(d), peak(a), gold, 0.66, 1.06)
                if (j === steps - 1) b.tri(p(dir, 1), p(dir * 0.93, 1), peak(1), gold)
              }
          }
          b.quad(p(u, 1), p(v, 1), p(v, 1, -0.035), p(u, 1, -0.035), gold, 1.16, 0.79)
          b.quad(p(u, 1, -0.035), p(v, 1, -0.035), p(v, 1, -0.106), p(u, 1, -0.106), oxblood)
          b.tri([x, y + s * 0.09, z], p(u, 1, -0.106), p(v, 1, -0.106), lacquer, 0.45, 0.8)
          if (!small) {
            const cap = (f: number, rise: number) => p(u + (v - u) * f, 1.008, rise)
            detail.tri(cap(0.5, -0.08), cap(0.18, 0.006), cap(0.82, 0.006), gold, 0.58, 1.2)
          }
        }
      }

    // The lower ridge is concealed by the clerestory.
    if (!upper) return

    // A hollow curl at either end of the ridge, like the folded tip
    // of a leaf. Its section tapers to a gold lip on the return stroke.
    for (const dir of [-1, 1]) {
      const path = [
        [0, 0.035, 0.062],
        [ridge * 0.76, 0.053, 0.067],
        [ridge, 0.1, 0.086],
        [ridge + 0.11, 0.18, 0.063],
        [ridge + 0.14, 0.275, 0.048],
        [ridge + 0.095, 0.329, 0.035],
        [ridge + 0.012, 0.305, 0.012],
      ]
      const curl = (i: number, a: number): Point => {
        const [u, v, r] = path[i]
        const prev = path[Math.max(i - 1, 0)],
          next = path[Math.min(i + 1, path.length - 1)]
        const tilt = i === 0 ? 0 : Math.atan2(next[1] - prev[1], next[0] - prev[0])
        return [
          x + dir * s * (u - r * sin(tilt) * cos(a)),
          y + s * (pitch + v + r * cos(tilt) * cos(a)),
          z + s * r * sin(a),
        ]
      }
      for (let i = 1; i < path.length; i++)
        for (let j = 0; j < 6; j++) {
          const a = (tau * j) / 6,
            d = (tau * (j + 1)) / 6
          b.quad(
            curl(i - 1, a),
            curl(i - 1, d),
            curl(i, d),
            curl(i, a),
            i > 2 || j === 0 || j === 5 ? gold : ink,
          )
        }
    }
    const peak = y + s * pitch
    courses(
      x,
      peak,
      z,
      8,
      s * 0.13,
      [
        [peak + 0.09 * s, s * 0.14, ink],
        [peak + 0.14 * s, s * 0.074, gold],
        [peak + 0.22 * s, s * 0.108, gold],
        [peak + 0.33 * s, s * 0.016, gold],
      ],
      gold,
    )
  }

  function shrine(x: number, y: number, z: number) {
    for (const side of [-1, 1]) {
      courses(
        x + side * 0.63,
        y - 0.1,
        z,
        6,
        0.14,
        [
          [y + 0.16, 0.125, ivory],
          [y + 0.22, 0.087, gold],
          [y + 1.18, 0.08, lacquer],
        ],
        lacquer,
      )
    }
    beam(x, y + 1.08, z, 1.56, 0.16, 0.28, oxblood)
    lantern(x, y + 0.17, z, 0.97)
    roof(x, y + 1.24, z, 0.92, true)
  }

  function pavilion(x: number, y: number, z: number, s: number) {
    const b = at(x, z)
    for (const dx of [-1, 1])
      for (const dz of [-1, 1]) {
        const a = x + dx * s * 0.66,
          t = z + dz * s * 0.53
        courses(
          a,
          y,
          t,
          4,
          s * 0.216,
          [
            [y + 0.08 * s, 0.206 * s, stone],
            [y + 0.12 * s, 0.168 * s, ivory],
            [y + 0.19 * s, 0.158 * s, ivory],
          ],
          ivory,
        )
        courses(
          a,
          y + 0.18 * s,
          t,
          10,
          s * 0.159,
          [
            [y + 0.24 * s, 0.142 * s, jade],
            [y + 0.29 * s, 0.11 * s, gold],
            [y + 1.07 * s, 0.094 * s, lacquer],
            [y + 1.11 * s, 0.116 * s, gold],
            [y + 1.27 * s, 0.163 * s, oxblood],
          ],
          lacquer,
        )
        for (const cross of [true, false]) {
          const p = (u: number, v: number): Point => [
            a + dx * s * (cross ? u : 0.085),
            y + s * v,
            t + dz * s * (cross ? 0.085 : u),
          ]
          b.quad(p(-0.38, 1.22), p(-0.19, 1.11), p(0, 0.88), p(0, 1.22), lacquer, 0.76, 1)
          b.quad(p(-0.38, 1.22), p(-0.19, 1.11), p(-0.24, 1.11), p(-0.41, 1.22), gold)
        }
        const lx = x + dx * s * 0.91,
          lz = z + dz * s * 0.77
        beam(lx, y + 1.05 * s, lz, 0.026 * s, 0.44 * s, 0.026 * s, oxblood)
        lantern(lx, y + 0.56 * s, lz, s * 0.53)
      }
    for (const side of [-1, 1]) {
      const front = z + side * s * 0.634
      beam(x, y + 1.1 * s, front, 1.76 * s, 0.2 * s, 0.18 * s, lacquer)
      beam(x, y + 1.1 * s, front, 1.8 * s, 0.033 * s, 0.202 * s, gold)
      beam(x, y + 1.02 * s, front + side * 0.1 * s, 0.53 * s, 0.27 * s, 0.12 * s, gold)
      beam(x, y + 1.05 * s, front + side * 0.124 * s, 0.475 * s, 0.21 * s, 0.128 * s, ink)
      const mark = (u: number, v: number): Point => [x + u * s, y + v * s, front + side * 0.194 * s]
      for (const dir of [-1, 1]) {
        b.tri(mark(0, 1.078), mark(dir * 0.16, 1.17), mark(dir * 0.054, 1.225), gold, 0.84, 1.28)
        for (const u of [0.34, 0.47, 0.6, 0.73])
          beam(x + dir * u * s, y + 1.13 * s, front + side * 0.092 * s, 0.06 * s, 0.14 * s, 0.06 * s, oxblood)
      }
      beam(x, y + 1.27 * s, z + side * 0.53 * s, 1.87 * s, 0.17 * s, 0.24 * s, oxblood)
      beam(x + side * 0.66 * s, y + 1.2 * s, z, 0.22 * s, 0.19 * s, 1.46 * s, lacquer)
    }
    roof(x, y + 1.36 * s, z, s, false)
    // A recessed clerestory joins the tiers and catches the shadow cast by
    // the second set of eaves.
    beam(x, y + 1.48 * s, z, 1.17 * s, 0.38 * s, 0.82 * s, oxblood)
    beam(x, y + 1.72 * s, z, 1.22 * s, 0.044 * s, 0.88 * s, gold)
    roof(x, y + 1.84 * s, z, 0.74 * s, true)
  }
  return { beam, courses, pavilion, shrine }
}
