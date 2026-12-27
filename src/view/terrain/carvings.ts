import { lift, offset, tau, type Batch, type Point } from './garden.ts'

const { sin, cos, PI } = Math
export const marble = 0xead9b9,
  celadon = 0x93b7a0,
  jade = 0x226859,
  ink = 0x143d42,
  bronze = 0x945229,
  gilt = 0xe6a539,
  light = 0xffdc83

// The tint belongs to the face leading into each point on the profile.
// Open sectors also have a cut face at either end of the stone.
type Profile = [radius: number, height: number, tint: number][]
export function carve(b: Batch, p: Point, steps: number, profile: Profile, start = 0, end = tau) {
  for (let i = 0; i < steps; i++) {
    const a = start + ((end - start) * i) / steps,
      d = start + ((end - start) * (i + 1)) / steps
    let [r, h] = profile[0]
    for (let j = 1; j < profile.length; j++) {
      const [s, y, tint] = profile[j]
      if (s === 0) b.tri(lift(p, y), offset(p, a, r, h), offset(p, d, r, h), tint, 1.09, 0.9)
      else
        b.quad(
          offset(p, a, r, h),
          offset(p, d, r, h),
          offset(p, d, s, y),
          offset(p, a, s, y),
          tint,
          y > h ? 0.56 : 1,
          y < h ? 0.5 : 1.04,
        )
      r = s
      h = y
    }
  }
  if (end - start < tau - 1e-6) {
    const [r, h] = profile[0],
      [s] = profile[profile.length - 1]
    for (const a of [start, end]) {
      const foot = offset(p, a, (r + s) / 2, h)
      for (let i = 1; i < profile.length; i++) {
        const [u, v] = profile[i - 1],
          [w, y] = profile[i]
        b.tri(foot, offset(p, a, u, v), offset(p, a, w, y), jade, 0.32, 0.84)
      }
    }
  }
}

// Each petal cups the centre before rolling back. The gold rim has a
// return underneath so that the silhouette reads from the lower bank.
export function lotus(
  b: Batch,
  p: Point,
  count: number,
  radius: number,
  height: number,
  tint: number,
  phase = 0,
) {
  for (let i = 0; i < count; i++) {
    const a = phase + (i * tau) / count
    const point = (r: number, w: number, h: number) =>
      offset(offset(p, a, r * radius, h * height), a + PI / 2, w * radius)
    const root = point(0.13, 0, 0),
      tip = point(1, 0, 0.96)
    for (const side of [-1, 1]) {
      const w = (side * 2.1) / count
      const shoulder = point(0.47, w, 0.29),
        lip = point(0.78, w * 0.84, 0.86)
      const middle = point(0.49, 0, 0.17),
        vein = point(0.74, 0, 0.59)
      const edge = point(0.49, w * 1.16, 0.28),
        rim = point(0.8, w, 0.88)
      b.tri(root, middle, shoulder, tint, 0.37, 0.8)
      b.quad(middle, shoulder, lip, vein, tint, 0.77, 1.09)
      b.tri(tip, lip, vein, tint, 1.52, 1.07)
      b.tri(root, shoulder, edge, bronze, 0.42, 1.22)
      b.quad(shoulder, edge, rim, lip, gilt, 0.84, 1.4)
      b.tri(tip, rim, lip, light, 1.5, 1.04)
      const keel = point(0.57, 0, -0.02)
      b.tri(root, keel, edge, jade, 0.38, 0.84)
      b.quad(keel, edge, rim, tip, bronze, 0.62, 1.33)
    }
  }
}

// A domed glass wick sits in the flower. Only its flame follows the wind.
export function brazier(b: Batch, p: Point, blue: boolean) {
  carve(b, p, 8, [
    [0.65, -0.08, ink],
    [0.59, 0.14, jade],
    [0.52, 0.23, marble],
    [0.4, 0.26, gilt],
    [0.32, 0.31, ink],
    [0.25, 0.51, jade],
    [0.41, 0.63, bronze],
    [0.43, 0.7, gilt],
    [0, 0.7, ink],
  ])
  lotus(b, lift(p, 0.57), 8, 0.66, 0.44, marble, PI / 8)
  lotus(b.extra(), lift(p, 0.64), 8, 0.48, 0.55, gilt)
  const color = blue ? 0x37cdff : 0xff8a16,
    core = blue ? 0xaaffff : 0xffdc69
  for (let i = 0; i < 10; i++) {
    const a = (i * tau) / 10,
      d = ((i + 1) * tau) / 10
    const glass = (t: number) => offset(p, t, 0.295, 1.04)
    const crown = (t: number) => offset(p, t + 0.21, 0.19, 1.28)
    b.quad(offset(p, a, 0.18, 0.69), offset(p, d, 0.18, 0.69), glass(d), glass(a), color, 1.2, 2.4)
    b.quad(glass(a), glass(d), crown(d), crown(a), core, 2, 2.9)
    b.tri(offset(p, 0, 0.07, 1.52), crown(a), crown(d), core, 2, 2.9, 0.48, 0)
  }
}

// A reclining arch cut into the face of a blocking limestone outcrop.
// Follow its round footprint so the jambs stay inside the same rock.
// The closed niches are votive tablets, the open ones feed the boss pools.
export function niche(b: Batch, p: Point, angle: number, rockRadius: number, accent: number, spring: boolean) {
  const scale = spring ? 1 : 0.84
  const point = (u: number, y: number, v: number) =>
    offset(p, angle + (u * scale) / rockRadius, rockRadius - (v + y * 0.28) * scale, y * scale)
  // A broken shoulder interrupts the outer courses. Carry the cut
  // through the cap and backing, leaving the inner gold arch intact.
  const chip = cos(angle) > 0 ? 3 : 7
  const ring = (i: number, r: number, v: number) => {
    const a = (Math.max(0, Math.min(10, i)) * PI) / 10
    const loss = i === chip && r > 1 ? 0.18 : 0
    return point(cos(a) * (r - loss), i < 0 || i > 10 ? 0 : 0.66 + sin(a) * (r - loss), v + loss * 0.6)
  }
  const center = point(0, 0.66, 0.19)
  for (let i = -1; i <= 10; i++) {
    const key = i === 4 || i === 5
    const strip = (r: number, v: number, s: number, w: number, tint: number) =>
      b.quad(ring(i, r, v), ring(i + 1, r, v), ring(i + 1, s, w), ring(i, s, w), tint, 0.68, 1.08)
    b.tri(center, ring(i, 0.57, 0.19), ring(i + 1, 0.57, 0.19), spring ? ink : accent, 0.36, 0.72)
    strip(0.57, 0.19, 0.62, -0.06, ink)
    strip(0.62, -0.06, 0.71, -0.1, gilt)
    strip(0.71, -0.1, 0.86, -0.08, key ? light : jade)
    strip(0.86, -0.08, 1.13, -0.05, key ? accent : i % 2 ? marble : celadon)
    strip(1.13, -0.05, 1.21, 0.11, marble)
    strip(1.21, 0.11, 1.21, 0.52, jade)
    strip(1.21, 0.52, 1.13, 0.6, gilt)
    strip(1.13, 0.6, 1.07, 1.01, ink)
    b.tri(point(0, 0.66, 1.01), ring(i, 1.07, 1.01), ring(i + 1, 1.07, 1.01), ink)
  }
  b.tri(center, ring(-1, 0.57, 0.19), ring(11, 0.57, 0.19), ink)
  b.tri(point(0, 0.66, 1.01), ring(-1, 1.07, 1.01), ring(11, 1.07, 1.01), ink)
  if (spring) {
    // The water fans out onto the low apron. Negative motion is the
    // garden shader's distance down the fall, in metres from the mouth.
    for (let j = -2; j < 2; j++) {
      const lip = (i: number) => point(i * 0.145, 0.8, 0.12)
      const turn = (i: number) => point(i * 0.18, 0.72, -0.31)
      const pool = (i: number) => point(i * 0.24, 0.012, -0.79)
      const color = j % 2 ? 0x35adb1 : 0x79dcd1
      b.quad(lip(j), lip(j + 1), turn(j + 1), turn(j), color, 0.6, 1, -1, -1.4)
      b.quad(turn(j), turn(j + 1), pool(j + 1), pool(j), color, 1, 1.24, -1.4, -2.1)
    }
  } else {
    for (const s of [-1, 1]) {
      b.tri(point(0, 1.15, 0.14), point(s * 0.33, 0.66, 0.14), point(0, 0.66, -0.04), gilt, 1.4, 0.98)
      b.tri(point(0, 0.2, 0.14), point(s * 0.33, 0.66, 0.14), point(0, 0.66, -0.04), light, 0.57, 1.12)
    }
  }
}
