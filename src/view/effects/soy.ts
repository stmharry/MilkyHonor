import { Color } from 'three'
import type { Vec, Zone } from '../../sim/types.ts'
import { gold, ink, mint, red, TAU, white, type Ink } from './ink.ts'

const broth = new Color(0x02bd80)
const jade = new Color(0x026353)
const cream = new Color(0xfff1bd)
const bronze = new Color(0xb56226)
const glass = new Color(0xbaffed)

// A translucent belly and a curved catchlight read as a bubble even when
// there are only a few pixels between the two sides of the highlight.
function bubble(g: Ink, p: Vec, y: number, r: number, a: number) {
  g.gem(p, y, r, r, mint, a * 0.56, 0.68)
  g.arc(p, r, r * 0.37, white, a, y, 3.05, 2.2, 1, r * 0.6)
}

function steam(g: Ink, p: Vec, phase: number, y: number, height: number, a: number) {
  const n = g.low ? 3 : 6
  let prev = p
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      u = (i - 1) / n
    const next = g.at(p.x + 0.26 * t * Math.sin(phase - TAU * t), p.z + 0.24 * t * Math.cos(phase - TAU * t))
    g.ribbon(
      prev,
      next,
      y + u * height,
      y + t * height,
      0.05 + 0.17 * u,
      0.05 + 0.17 * t,
      cream,
      a * (1 - u),
      a * (1 - t),
    )
    prev = next
  }
}

// Pull streaks of milk into the center, with a thick leading curl.
function swirl(g: Ink, p: Vec, r: number, spin: number, a: number) {
  const n = g.low ? 7 : 12
  for (let arm = 0; arm < 2; arm++) {
    const angle = spin + arm * Math.PI
    let prev = g.radial(p, angle, r * 0.92)
    let w = 0
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const next = g.radial(p, angle + 4.6 * t, r * (0.92 - 0.82 * t))
      const width = r * 0.067 * Math.sin(t * Math.PI) * (0.6 + t)
      g.ribbon(prev, next, 0.13, 0.13, w, width, arm ? mint : cream, a)
      prev = next
      w = width
    }
  }
}

export function cauldron(g: Ink, z: Zone, age: number, t: number, fade: number, hostile: boolean) {
  const { r } = z
  const o = g.at(z.x, z.z)
  const pulse = (1 + Math.cos(age * TAU * 2)) / 2 // heal and poison on each half second
  const spin = age * 1.7
  g.arc(o, r, r, broth, (0.61 + 0.12 * pulse) * fade, 0.08, 0, TAU, 0.4)
  swirl(g, o, r - 0.45, spin, fade * (0.57 + 0.18 * pulse))

  // The outside of the rolled lip stays at the simulation radius. Two bail
  // handles, rivets and travelling glints pick out the bevel from above.
  g.arc(o, r, 0.49, ink, 0.95 * fade, 0.06, 0, TAU, 1, 0.1)
  g.arc(o, r, 0.15, hostile ? red : bronze, fade, 0.1, 0, TAU, 1, 0.21)
  g.arc(o, r - 0.15, 0.25, bronze, fade, 0.31, 0, TAU, 1, -0.15)
  g.arc(o, r - 0.15, 0.1, gold, fade, 0.32, -TAU / 4, TAU * (1 - t))
  for (let j = 0; j < 2; j++) {
    const a = j * Math.PI
    const hub = g.radial(o, a, r - 0.36)
    g.arc(hub, 0.71, 0.24, ink, fade, 0.25, a + TAU / 4, Math.PI, 1, 0.17)
    g.arc(hub, 0.65, 0.12, gold, fade, 0.41, a + TAU / 4, Math.PI)
    for (let side = -1; side <= 1; side += 2)
      g.gem(g.radial(o, a + side * 0.13, r - 0.28), 0.36, 0.2, 0.15, gold, fade)
    g.arc(o, r - 0.16, 0.2, white, fade, 0.33, a + spin, 1.24, 1, -0.08, true)
  }

  const n = g.low ? 5 : 8
  for (let j = 0; j < n; j++) {
    const f = (age * 0.93 + j * 0.382) % 1
    const a = j * 2.4 + age * 0.44
    const p = g.radial(o, a, r * (0.25 + 0.17 * (j % 4)))
    const opacity = fade * Math.sin(f * Math.PI)
    if (j % 3 === 0) steam(g, p, a + age * 4, 0.18, 2 + Math.sin(TAU * f) * 0.3, fade * 0.63)
    bubble(g, p, 0.22 + 1.56 * f * f, 0.13 + 0.16 * f, opacity)
    // Rising, four-point glints among the bubbles.
    const q = g.radial(o, a + 0.56, r * (0.79 - 0.12 * (j % 4)))
    const y = 0.36 + 1.9 * f
    const size = (0.22 + pulse * 0.14) * opacity
    g.gem(q, y, size * 0.37, size * 1.35, j % 2 ? gold : mint, opacity, a)
    g.ribbon(g.radial(q, a, -size), g.radial(q, a, size), y, y, 0.052, 0.052, j % 2 ? cream : mint, opacity)
  }
}

export function herbalFog(g: Ink, z: Zone, age: number, t: number, fade: number, hostile: boolean) {
  const { r } = z
  const o = g.at(z.x, z.z)
  g.arc(o, r, r, jade, 0.35 * fade, 0.065, 0, TAU, 0.45)
  g.arc(o, r, 0.11, hostile ? red : mint, fade, 0.08)
  g.arc(o, r - 0.13, 0.06, cream, fade, 0.09, -TAU / 4, TAU * (1 - t))
  // Soft, rising domes dissipate at different heights. Stagger the clouds
  // by zone ID so overlapping doses don't all boil in lockstep.
  const n = g.low ? 3 : 5
  for (let i = 0; i < n; i++) {
    const f = (age * 0.85 + i / n + z.id * 0.17) % 1
    const a = i * 2.4 + z.id + age * 0.78
    const p = g.radial(o, a, r * (0.23 + 0.27 * f))
    const alpha = fade * Math.sin(f * Math.PI)
    const size = r * (0.32 + 0.17 * f)
    g.arc(p, size, size, i % 2 ? cream : mint, 0.045 * alpha, 0.12 + f, 0, TAU, 12, 0.54)
    bubble(g, g.radial(p, a, 0.41), 0.25 + 1.5 * f, 0.16 + f * 0.1, alpha)
    // A folded herb leaf caught in the updraft.
    const angle = a + 3 * f
    const tip = g.radial(p, angle, 0.63)
    const fold = g.radial(p, angle, 0.28)
    const y = 0.38 + 1.23 * f
    g.ribbon(p, fold, y, y + 0.16, 0, 0.15, jade, alpha)
    g.ribbon(fold, tip, y + 0.16, y + 0.21, 0.15, 0, broth, alpha)
    g.ribbon(p, tip, y, y + 0.21, 0.034, 0, cream, alpha)
  }
}

function lob(t: number) {
  return 0.45 + (1 - t) * (0.8 + 9 * t)
}

export function vial(g: Ink, from: Vec, to: Vec, r: number, t: number) {
  for (let j = 1; j <= (g.low ? 3 : 6); j++) {
    const u = t - j * 0.052
    if (u < 0) break
    const p = g.radial(g.lerp(from, to, u), j * 2.4, 0.16)
    bubble(g, p, lob(u) + j * 0.045, r * (0.42 - j * 0.04), 1 - j * 0.13)
  }
  const p = g.lerp(from, to, t),
    y = lob(t)
  const a = Math.atan2(to.z - from.z, to.x - from.x) + TAU * (t - 0.25)
  // Build the glass silhouette, liquid, flared lip and stopper in a rotating
  // local frame. Tilt the neck out of the plane as the bottle flips.
  const tilt = 0.48 * Math.cos(TAU * t)
  function band(u: number, v: number, w: number, endW: number, color: Color, alpha = 1) {
    g.ribbon(
      g.radial(p, a, u * r),
      g.radial(p, a, v * r),
      y + u * r * tilt,
      y + v * r * tilt,
      r * w,
      r * endW,
      color,
      alpha,
    )
  }
  band(-1, -0.53, 0.48, 1, glass)
  band(-0.53, 0.38, 1, 0.94, glass, 0.9)
  band(0.38, 0.94, 0.94, 0.33, glass)
  band(-0.87, -0.44, 0.4, 0.83, jade)
  band(-0.44, 0.35, 0.83, 0.79, broth)
  band(0.35, 0.54, 0.79, 0.53, cream)
  band(0.91, 1.4, 0.33, 0.34, glass)
  band(1.4, 1.82, 0.34, 0.41, bronze)
  band(1.2, 1.48, 0.53, 0.53, gold)
  g.gem(p, y, r * 0.7, r * 0.85, mint, 0.6, a)
  g.gem(g.radial(p, a + TAU / 4, r * 0.55), y + r * 0.36, r * 0.19, r * 0.31, white, 1, a)
}

export function splash(g: Ink, p: Vec, r: number, age: number) {
  // The slow belongs to the victim. Leave a fading stain without a danger
  // outline, fully dissolved by the live renderer's 1.2s event cutoff.
  if (age >= 1.2) return
  const fade = 1 - age / 1.2
  const t = Math.min(1, age / 0.43)
  const reach = r * (1 - 0.8 * (1 - t) ** 4)
  g.arc(p, reach, reach, broth, fade * 0.46, 0.08, 0, TAU, 1.45)
  swirl(g, p, reach, t * 2 + age, fade * 0.81)
  if (t >= 1) return
  const k = 1 - t
  for (let j = 0; j < (g.low ? 6 : 10); j++) {
    const a = j * 2.4
    const h = 4 * t * k * (0.8 + 0.42 * (j % 3))
    const q = g.radial(p, a, reach * (0.63 + 0.12 * (j % 3)))
    g.ribbon(g.radial(p, a, reach * 0.5), q, 0.1, h + 0.12, 0.31 * k, 0.08, j % 2 ? mint : cream, k)
    bubble(g, q, h + 0.16, 0.23 * k, k)
    const shard = g.radial(p, a + 0.33, r * t * 0.86)
    g.ribbon(shard, g.radial(shard, a + t * 9, 0.3 * k), h, h + k * 0.49, 0.14 * k, 0, glass, k)
  }
}

export function slide(g: Ink, from: Vec, to: Vec, r: number, age: number, hostile: boolean) {
  const dash = 0.25
  if (age >= dash + 0.42) return
  const t = Math.min(1, age / dash)
  const fade = 1 - Math.max(0, age - dash) / 0.42
  const head = g.lerp(from, to, t)
  const a = Math.atan2(to.z - from.z, to.x - from.x)
  const across = a + TAU / 4
  g.ribbon(from, head, 0.08, 0.08, r, r, broth, 0.35 * fade, 0.78 * fade)
  g.arc(from, r, r, broth, 0.35 * fade, 0.08, across, Math.PI)
  g.arc(head, r, r, broth, 0.78 * fade, 0.08, a - TAU / 4, Math.PI)
  g.arc(head, r, 0.36, cream, fade, 0.11, a - TAU / 4, Math.PI, 0.3, 0.48, true)
  if (hostile && age < dash) {
    g.arc(from, r, 0.1, red, 1, 0.1, across, Math.PI)
    g.arc(to, r, 0.1, red, 1, 0.1, a - TAU / 4, Math.PI)
    for (let side = -1; side <= 1; side += 2) {
      const d = (r - 0.05) * side
      g.ribbon(g.radial(from, across, d), g.radial(to, across, d), 0.1, 0.1, 0.05, 0.05, red, 1)
    }
  }
  // Anchor each splash to when the skater reached that point on the path.
  const n = g.low ? 5 : 9
  for (let j = 0; j < n; j++) {
    const u = j / (n - 1)
    const f = (age - dash * u) / 0.42
    if (f < 0 || f >= 1) continue
    const p = g.lerp(from, to, u)
    const side = j % 2 ? 1 : -1
    const q = g.radial(p, across, side * r * (0.42 + 0.42 * f))
    const k = 1 - f
    const y = 0.18 + 4 * f * k * (0.58 + 0.27 * (j % 3))
    g.arc(p, r * 0.9, 0.32, cream, k, 0.14, a + side * 1.2 - 1, 2, 0.4, 0.17, true)
    g.gem(q, y, 0.22 * k, 0.33 * k, j % 3 ? cream : mint, k, j + age * 6)
    if (j % 2 === 0) steam(g, p, j + age * 8, 0.15, 0.65 + 1.34 * f, k * 0.78)
    bubble(g, g.radial(p, across, -side * 0.52), 0.2 + 0.43 * f, 0.21 * k, k)
  }
}
