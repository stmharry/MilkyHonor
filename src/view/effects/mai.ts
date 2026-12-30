import { Color } from 'three'
import type { GameEvent, Vec, Zone } from '../../sim/types.ts'
import { ice, ink, red, TAU, white, type Ink } from './ink.ts'
import { paints, signaturePaints, type Paint } from './style.ts'

const fleece = new Color(0xffffff)
const shade = new Color(0xa4d2f6)
const olive = new Color(0x72852a)
const pickle = new Color(0xc5db52)
const lemon = new Color(0xf3ff98)
const plush = {
  blue: paints.mai.base,
  shade,
  fleece,
  ice,
  olive,
  pickle,
  lemon,
  film: [ice, new Color(0xb898ff), new Color(0xff9fdb), lemon],
}
const { base, accent } = signaturePaints.frostByte
const frost = {
  blue: base,
  shade: base,
  fleece: accent,
  ice: accent,
  olive: base,
  pickle: accent,
  lemon: white,
  film: [accent, base, white, accent],
}
type Swatches = typeof plush

// Air resistance pulls the tufts up short. Let them roll and rock on the
// way down, with occasional threads trailing from the torn seam.
function cotton(g: Ink, e: GameEvent, age: number, rip: boolean, hostile: boolean, colors: Swatches) {
  const { shade, fleece } = colors
  const t = age / (rip ? 1.12 : 0.64)
  if (t >= 1) return
  const o = g.at(e.x, e.z)
  const r = e.radius ?? (rip ? 2.3 : 1.3)
  if (rip && age < 0.32) g.arc(o, r, 0.23, hostile ? red : paints.mai.base, 1 - age / 0.32, 0.1, 0, TAU, 0)
  const n = rip ? (g.low ? 7 : 12) : g.low ? 3 : 5
  for (let i = 0; i < n; i++) {
    const f = t * (1 + 0.08 * (i % 4))
    if (f >= 1) continue
    const k = 1 - f
    const spin = e.id + 2.4 * i + (i % 2 ? -7 : 8) * f
    const a = e.id + 2.4 * i + 0.17 * Math.sin(spin) * f
    const p = g.radial(o, a, r * (0.65 + (i % 3) * 0.15) * (1 - 0.76 * k ** 4))
    const y = 0.12 + k * (0.78 + f * ((rip ? 5.4 : 2.6) + (i % 3) * 0.8))
    const size = (rip ? 0.29 : 0.21) * (0.8 + Math.sin(spin) * 0.2)
    const alpha = Math.min(1, k * 3)
    g.puff(p, y, size, spin, shade, fleece, alpha, 0.94)
    if (i % 2 === 0) {
      const q = g.radial(p, spin, size * 0.9)
      g.puff(q, y + 0.04, size * 0.68, spin + 0.45, fleece, fleece, alpha, 0.75)
    } else if (!g.low) {
      const q = g.radial(p, spin, size * 1.36)
      g.ribbon(p, q, y, y + 0.13, 0.06, 0.04, white, alpha)
      g.ribbon(q, g.radial(q, spin + 0.85, size), y + 0.13, y, 0.04, 0, white, alpha)
    }
  }
}

// Each contact closes two toothed crescents. Phase by match time so three
// 150 ms contacts get different cuts even with unrelated events in between.
function bite(g: Ink, e: GameEvent, age: number, hostile: boolean, colors: Swatches) {
  const { blue, fleece, ice } = colors
  const t = age / 0.18
  const to = e.to
  if (t >= 1 || !to || (to.x === -1 && to.z === -1)) return
  const p = g.at(to.x, to.z)
  const cut = Math.floor((e.time + 0.001) / 0.15) % 3
  const heading = Math.atan2(p.z - e.z, p.x - e.x)
  const axis = heading + (cut === 0 ? -0.72 : cut === 1 ? 0.72 : Math.PI / 2)
  const k = 1 - t
  const o = g.at(e.x, e.z)
  const width = e.radius ?? 1.45
  const r = width * (0.62 + 0.38 * k ** 3)
  const alpha = Math.min(1, k * 2)
  // The teeth snap shut at the tip, but each bite hits the entire capsule.
  const edge = hostile ? red : paints.mai.base
  g.arc(o, width, 0.1, edge, k, 0.1, heading + TAU / 4, Math.PI)
  g.arc(p, width, 0.1, edge, k, 0.1, heading - TAU / 4, Math.PI)
  for (let side = 0; side < 2; side++) {
    const across = heading + ((side ? -1 : 1) * TAU) / 4
    const start = g.radial(o, across, width - 0.05)
    const end = g.radial(p, across, width - 0.05)
    g.ribbon(start, end, 0.1, 0.1, 0.05, 0.05, edge, k)
    g.ribbon(g.radial(o, across, 0.42), g.radial(p, across, r * 0.8), 0.42, 1, 0, 0.18, ice, 0, alpha)
    const a = axis + side * Math.PI + (cut === 1 ? -1 : 1) * 0.34 * t
    const y = 1.03 + (side ? -0.34 : 0.34) * k
    g.arc(p, r, 0.36, ink, alpha, y, a - 1.24, 2.48, 1, 0.12, true)
    g.arc(p, r - 0.04, 0.25, blue, alpha, y + 0.03, a - 1.18, 2.36, 1, 0.1, true)
    g.arc(p, r - 0.06, 0.11, fleece, alpha, y + 0.05, a - 1, 2, 1, 0.1, true)
    for (let i = -1; i <= 1; i++) {
      const fang = a + i * 0.52
      const base = g.radial(p, fang, r * 0.88)
      const tip = g.radial(p, fang + 0.1, r * (i ? 0.4 : 0.59))
      g.ribbon(base, tip, y + 0.12, 1, 0.16 * r, 0, fleece, alpha)
    }
  }
}

function odor(g: Ink, p: Vec, phase: number, alpha: number, lemon: Color) {
  const n = g.low ? 6 : 10
  let prev = p
  for (let i = 1; i <= n; i++) {
    const f = i / n
    const q = g.at(p.x + 0.19 * Math.sin(phase - 8 * f), p.z - 0.69 * f)
    const y = 0.29 + 1.52 * f
    g.ribbon(prev, q, y - 1.52 / n, y, 0.11 * (1 - f + 1 / n), 0.11 * (1 - f), lemon, alpha)
    prev = q
  }
}

function landing(g: Ink, e: GameEvent, age: number, { olive, pickle }: Swatches) {
  const t = age / 0.39
  if (t >= 1) return
  const o = g.at(e.x, e.z)
  const k = 1 - t
  const reach = (e.radius ?? 3.1) * (1 - 0.8 * k ** 3)
  g.arc(o, reach, 0.38, pickle, 0.84 * k, 0.1, 0, TAU, 0.2, k * 0.88)
  const n = g.low ? 4 : 7
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n + e.id
    const q = g.radial(o, a, reach * 0.76)
    g.puff(q, 0.15 + 3 * k * t, 0.28 + t * 0.48, a + 2 * t, olive, pickle, k, 0.25)
  }
}

export function stink(g: Ink, z: Zone, age: number, t: number, fade: number, hostile: boolean, s: Paint) {
  const { olive, pickle, lemon } = s === paints.mai ? plush : frost
  const { r } = z
  const o = g.at(z.x, z.z)
  g.arc(o, r, r, olive, 0.38 * fade, 0.07, 0, TAU, 0.42)
  g.arc(o, r, 0.12, hostile ? red : s === paints.mai ? pickle : ice, fade, 0.08)
  g.arc(o, r - 0.14, 0.06, lemon, fade, 0.09, -TAU / 4, TAU * (1 - t))
  const n = g.low ? 4 : 6
  for (let i = 0; i < n; i++) {
    const f = (age * 0.93 + 0.38 * i + z.id * 0.17) % 1
    const a = z.id + (i * TAU) / n + age * 0.32
    const p = g.radial(o, a, r * (0.36 + f * 0.27))
    const alpha = fade * Math.sin(Math.PI * f)
    g.puff(p, 0.19 + f * 0.6, r * (0.2 + 0.12 * f), a + f, olive, pickle, 0.68 * alpha, 0.16)
    if (i % 2 === 0) odor(g, p, a + age * 5, fade * 0.91, lemon)
    const q = g.radial(p, a + 1.5, 0.52)
    const size = 0.12 + 0.14 * f
    const y = 0.22 + 1.68 * f * f
    g.arc(q, size, size, olive, alpha, y, 0, TAU, 0.2, size)
    g.arc(q, size, 0.07, lemon, alpha, y, a, 2.3, 1, size * 0.5)
  }
}

// Keep the center transparent. A moving band of iridescence and a stationary
// white glint distinguish soap bubbles from the solid airborne droplets.
function bubble(g: Ink, p: Vec, y: number, size: number, a: number, alpha: number, film: Color[]) {
  for (let i = 0; i < film.length; i++) {
    g.arc(p, size, size * 0.33, film[i], alpha, y, a + (i * TAU) / 4, TAU / 4, 0.5, size * 0.25)
  }
  g.arc(p, size * 0.86, size * 0.23, fleece, alpha, y + size * 0.25, 3.22, 1.32)
}

function spray(g: Ink, e: GameEvent, age: number, finale: boolean, hostile: boolean, colors: Swatches) {
  const { blue, ice, film } = colors
  const r = e.radius ?? 5.2
  const t = age / (finale ? 1 : 0.35)
  if (t >= 1) return
  const o = g.at(e.x, e.z)
  const k = 1 - t
  const spin = e.id * 2.4 + t * 2.6
  const reach = r * (1 - 0.78 * k ** 3)
  // Keep the hit radius fixed while the water races out to it.
  g.arc(o, r, 0.11, hostile ? red : paints.mai.base, Math.max(0, 1 - age * 3), 0.08)
  g.arc(o, reach, 0.56, blue, 0.52 * k, 0.1, 0, TAU, 0)
  if (finale) {
    g.arc(o, reach, 0.18, ice, k, 0.13, 0, TAU, 0.25, k * 0.62)
    g.arc(o, reach * 0.78, 0.12, fleece, k, 0.12)
    if (!g.low) g.arc(o, reach * 0.56, 0.14, ice, k, 0.11)
    const n = g.low ? 3 : 5
    for (let i = 0; i < n; i++) {
      const a = e.id + (i * TAU) / n + 0.43 * t
      const p = g.radial(o, a, reach * (0.46 + 0.2 * (i % 3)))
      bubble(g, p, 0.44 + t * (1.64 + 0.36 * (i % 3)), 0.29 + 0.21 * t, a + 3 * t, 1 - t * t, film)
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const a = spin + (TAU * i) / 3
      g.arc(o, reach, 0.45, ice, k, 0.26, a, 1.71, 0.16, k, true)
      g.arc(o, reach, 0.13, fleece, k, 0.27, a, 1.71, 1, 0.32 * k, true)
    }
  }
  const n = finale ? (g.low ? 12 : 21) : g.low ? 8 : 15
  for (let i = 0; i < n; i++) {
    const f = t * (1 + 0.13 * (i % 4))
    if (f >= 1) continue
    const a = e.id * 2.4 + (i * TAU) / n + f * (finale ? 0.34 : 1.1)
    const d = r * (0.7 + (i % 3) * 0.13) * (1 - 0.75 * (1 - f) ** 2)
    const p = g.radial(o, a, d)
    const y = 0.18 + (1 - f) * (0.68 + (finale ? 7 : 3.8) * f * (0.7 + 0.21 * (i % 3)))
    const alpha = 1 - f * f
    const size = (finale ? 0.16 : 0.12) * alpha
    const c = i % 2 ? ice : fleece
    g.ribbon(
      g.radial(o, a - 0.2 * alpha, d * (1 - 0.48 * alpha)),
      p,
      y - 0.24 * alpha,
      y,
      0,
      size,
      c,
      0,
      alpha,
    )
    g.gem(p, y, size, size * 1.63, c, alpha, a)
    if (i % 3 === 0) {
      // The glint crosses the streak, staying legible on a radial jet.
      const w = size * (2.4 + Math.sin(32 * age + i))
      const across = a + TAU / 4
      for (let sign = -1; sign <= 1; sign += 2) {
        g.ribbon(p, g.radial(p, across, sign * w), y, y, size * 0.8, 0, fleece, alpha)
      }
    }
  }
}

export function maiEffect(g: Ink, e: GameEvent, age: number, hostile: boolean, s: Paint) {
  const colors = s === paints.mai ? plush : frost
  switch (e.tag) {
    case 'mai-cotton':
    case 'mai-rip':
      return cotton(g, e, age, e.tag === 'mai-rip', hostile, colors)
    case 'mai-bite':
      return bite(g, e, age, hostile, colors)
    case 'mai-stink':
      return landing(g, e, age, colors)
    case 'mai-spray':
    case 'mai-splash':
      return spray(g, e, age, e.tag === 'mai-splash', hostile, colors)
  }
}
