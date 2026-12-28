import { Color } from 'three'
import { RECALL_SECONDS } from '../../sim/rules.ts'
import type { Recall, Vec } from '../../sim/types.ts'
import { TAU, gold, ice, ink, mint, white, type Ink } from './ink.ts'

const jade = new Color(0x00b38b)
const deepJade = new Color(0x053e42)
const iris = new Color(0x8864ff)
const amber = new Color(0xff8325)
const honey = new Color(0xffeb8a)
const neon = new Color(0xff36ca)
const plasma = new Color(0x23fff6)
const sapphire = new Color(0x385fff)
const seals = {
  starGate: { edge: iris, light: ice, wash: iris },
  goldenLotus: { edge: gold, light: honey, wash: amber },
  neonVortex: { edge: neon, light: plasma, wash: neon },
  seasonGlory: { edge: gold, light: honey, wash: sapphire },
}

// All four custom seals share one countdown. Motion follows the
// match clock, while the final contraction follows the actual time remaining.
export function recallChannel(g: Ink, p: Vec, id: Recall, progress: number, now: number) {
  if (progress <= 0 || progress >= 1) return
  const age = RECALL_SECONDS * progress
  const left = RECALL_SECONDS - age
  const seal = Math.min(1, age * 3.6) * Math.min(1, left * 4)
  const lift = Math.max(0, 1 - left / 0.56) ** 2
  if (id === 'classic') return classic(g, p, age, left, seal, lift)

  const r = 1.14 - 0.36 * lift
  const { edge, light } = seals[id]
  g.arc(p, r, 0.48, ink, 0.94 * seal, 0.075, 0, TAU, 0.12)
  g.arc(p, r, 0.055, edge, seal, 0.085)
  g.arc(p, r - 0.09, 0.106, light, seal, 0.095, -TAU / 4, TAU * (1 - progress))
  const rise = Math.min(1, age * 1.8)
  switch (id) {
    case 'starGate':
      gate(g, p, r, rise, now, seal)
      break
    case 'goldenLotus':
      lotus(g, p, r, rise, now, seal)
      break
    case 'neonVortex':
      vortex(g, p, r, rise, now * 4.7 + lift * 2, seal)
      break
    case 'seasonGlory':
      glory(g, p, r, rise, now, seal)
      break
  }
}

// A four-point star has a long upright crystal and a flat, flared crossbar.
function star(g: Ink, p: Vec, y: number, size: number, a: number) {
  g.gem(p, y, size * 0.43, size, ice, a)
  for (let side = -1; side <= 1; side += 2)
    g.ribbon(p, g.at(p.x + side * size, p.z), y, y, size * 0.48, 0, white, a)
}

// A pointed vault, with a constellation climbing each jamb to the keystone.
// Curve in depth as well as height so the arch reads from the battle camera.
function gate(g: Ink, p: Vec, r: number, rise: number, now: number, a: number) {
  const top = 0.35 + 1.77 * rise + 0.055 * Math.sin(now * 3)
  const steps = g.low ? 5 : 9
  for (let side = -1; side <= 1; side += 2) {
    const foot = g.at(p.x + side * r * 0.94, p.z)
    let prev = foot
    let y = 0.13
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const q = g.at(p.x + side * r * 0.94 * (1 - t ** 3), p.z - r * 0.66 * t)
      const h = 0.13 + (top - 0.13) * t
      g.ribbon(prev, q, y, h, 0.12, 0.12, iris, a * 0.63)
      g.ribbon(prev, q, y, h, 0.035, 0.035, ice, a)
      prev = q
      y = h
    }
    g.gem(foot, 0.26, 0.15, 0.24, iris, a, now)
    const count = g.low ? 2 : 4
    for (let i = 0; i < count; i++) {
      const t = (now * 0.42 + i / count) % 1
      const q = g.at(p.x + side * r * 0.94 * (1 - t ** 3), p.z - r * 0.66 * t)
      star(g, q, 0.13 + (top - 0.13) * t, 0.13, a * Math.sin(t * Math.PI))
    }
  }
  star(g, g.at(p.x, p.z - r * 0.66), top, 0.26, a)
}

// Keep the widths perpendicular to the same radius through the fold so
// the shoulders stay joined as the blossom opens.
function petal(
  g: Ink,
  p: Vec,
  angle: number,
  y: number,
  size: number,
  h: number,
  a: number,
  base: Color,
  lip: Color,
) {
  const fold = g.radial(p, angle, size * 0.45)
  const shoulder = g.radial(p, angle, size * 0.75)
  const tip = g.radial(p, angle, size)
  const mid = y + h * 0.21
  const rim = y + h * 0.52
  g.ribbon(p, fold, y, mid, size * 0.07, size * 0.36, base, a * 0.46, a)
  g.ribbon(fold, shoulder, mid, rim, size * 0.36, size * 0.27, lip, a)
  g.ribbon(shoulder, tip, rim, y + h, size * 0.27, 0, honey, a)
  if (!g.low) g.ribbon(p, tip, y, y + h, size * 0.075, 0, white, 0.12 * a, a)
}

function lotus(g: Ink, p: Vec, r: number, rise: number, now: number, a: number) {
  const count = g.low ? 6 : 8
  for (let j = 0; j < count; j++) {
    const angle = (j * TAU) / count + now * 0.36
    const bloom = rise * (0.85 + 0.15 * Math.sin(now * 3 + j * Math.PI))
    const root = g.radial(p, angle, 0.31 * r)
    petal(g, root, angle, 0.13, r * (0.38 + 0.44 * bloom), 0.97 - 0.55 * bloom, a, amber, gold)
    if (!g.low) {
      const inner = angle + Math.PI / count
      petal(g, g.radial(p, inner, 0.33 * r), inner, 0.17, 0.54 * r, 1.17 - 0.38 * bloom, a * 0.86, gold, honey)
    }
    const t = (now * 0.53 + j * 0.39) % 1
    const drop = g.radial(p, angle - 0.56 * t, r * (1.04 - 0.27 * t))
    g.gem(drop, 0.62 + t * 1.57, 0.072, 0.14, honey, a * Math.sin(t * Math.PI), angle)
  }
}

// Three neon comets spiral out of a narrow waist. Break the trails into
// accelerating dashes, leaving windows onto the hero even on low quality.
function vortex(g: Ink, p: Vec, r: number, rise: number, spin: number, a: number) {
  const steps = g.low ? 10 : 16
  for (let j = 0; j < 3; j++) {
    const angle = spin + (j * TAU) / 3
    const hue = j === 1 ? neon : plasma
    let prev = g.radial(p, angle - 4.6, r * 0.7)
    let y = 0.13
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const q = g.radial(p, angle - 4.6 * (1 - t), r * (0.7 + 0.34 * t * t))
      const h = 0.2 + (1.48 + j * 0.26) * rise * t
      if (i !== 2 && i !== 5) {
        g.ribbon(prev, q, y, h, 0.12 * (t - 1 / steps), 0.12 * t, hue, a * t)
        if (!g.low) g.ribbon(prev, q, y, h, 0.034 * (t - 1 / steps), 0.034 * t, white, a * t)
      }
      y = h
      prev = q
    }
    g.gem(prev, y, 0.135, 0.18, hue, a, angle)
  }
}

// A floating coronet with alternating high and low points and sapphire
// settings. Paired fans of gold feathers open from the sides of the seal.
function glory(g: Ink, p: Vec, r: number, rise: number, now: number, a: number) {
  const y = 0.26 + 1.5 * rise + 0.055 * Math.sin(now * 3.8)
  const band = 0.72 * r
  g.arc(p, band, 0.08, sapphire, a, y - 0.11, 0, TAU, 0.85, 0.14)
  g.arc(p, band, 0.075, gold, a, y)
  for (let j = 0; j < 8; j++) {
    const angle = now * 0.68 + (j * TAU) / 8
    const tip = g.radial(p, angle, band * 1.21)
    const h = y + (j % 2 ? 0.21 : 0.39) * rise
    g.ribbon(g.radial(p, angle, band - 0.035), tip, y, h, band * 0.36, 0, gold, a)
    if (j % 2 === 0) g.gem(tip, h, 0.073, 0.104, honey, a, angle)
  }
  for (let side = -1; side <= 1; side += 2) {
    const root = g.at(p.x + side * 0.49 * r, p.z)
    const n = g.low ? 3 : 5
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1)
      const tip = g.at(p.x + side * r * (1.19 - t * 0.22), p.z + r * (t - 0.5) * 0.87)
      const h = 0.21 + rise * (1.2 - t * 0.95)
      const joint = g.lerp(root, tip, 0.56)
      g.ribbon(root, joint, 0.19, 0.16 + h * 0.43, 0.04, 0.13, gold, a * 0.56, a)
      g.ribbon(joint, tip, 0.16 + h * 0.43, h, 0.13, 0, honey, a)
    }
  }
}

// The simulation emits this seal only on arrival, never on cancel.
export function recallBurst(g: Ink, p: Vec, id: Recall, t: number) {
  if (t < 0 || t >= 1) return
  const k = 1 - t
  const count = g.low ? 4 : 8
  if (id === 'classic') {
    const r = 1.52 - 0.87 * k ** 3
    g.arc(p, r, 0.17, mint, k, 0.1, 0, TAU, 0, 3.8 * k * k)
    g.arc(p, r, 0.09, gold, k, 0.11)
    for (let j = 0; j < count; j++) {
      const a = (j * TAU) / count + t
      // Keep the shrine's jade blade local to avoid loading the live battle
      // renderer (and its maps) in the wardrobe preview.
      const root = g.radial(p, a, r * 0.73)
      const fold = g.radial(root, a + 0.17, 0.68 * 0.56)
      const tip = g.radial(root, a, 0.68)
      const y = 0.14 + t * 0.34
      const mid = y + 0.68 * 0.19
      g.ribbon(root, fold, y, mid, 0, 0.68 * 0.29, jade, k)
      g.ribbon(fold, tip, mid, y + 0.68 * 0.6, 0.68 * 0.29, 0, mint, k)
      if (!g.low) g.ribbon(root, tip, y, y + 0.68 * 0.6, 0.68 * 0.075, 0, white, 0.12 * k, k)
    }
    return
  }

  const spread = 1 - k ** 3
  const r = 0.55 + 0.72 * spread
  const { wash, light } = seals[id]
  g.arc(p, r, 0.25, wash, k, 0.1, 0, TAU, 0, 2.28 * k * k)
  g.arc(p, r, 0.085, light, k, 0.11)
  switch (id) {
    case 'starGate':
      for (let j = 0; j < count; j++) {
        const angle = (j * TAU) / count + 0.48 * t
        const q = g.radial(p, angle, r)
        const y = 0.41 + (j % 2 ? 1.62 : 0.77) * spread
        g.ribbon(p, q, 0.21, y, 0, 0.084, iris, 0, k)
        star(g, q, y, 0.22 * k, k)
      }
      break
    case 'goldenLotus':
      for (let j = 0; j < count; j++) {
        const angle = (j * TAU) / count + t
        const q = g.radial(p, angle, r * 0.4)
        petal(g, q, angle, 0.13, r * 0.68, 1.16 * k, k, amber, honey)
        g.gem(g.radial(p, angle, r), 0.55 + 1.68 * Math.sin(t * Math.PI), 0.094, 0.16, gold, k, angle)
      }
      break
    case 'neonVortex':
      vortex(g, p, r, k, -6 * spread, k)
      break
    case 'seasonGlory':
      glory(g, p, r, spread, 2 * t, k)
      break
  }
}

function classic(g: Ink, u: Vec, age: number, left: number, seal: number, lift: number) {
  const spin = age * 2.5 + 2.2 * lift
  const radius = 1.51 - lift * 0.74
  const height = 1.1 + Math.min(1, age * 1.5) * 2.48 + lift * 1.34
  // The floor seal counts down inside a stationary gold rim. The two
  // illuminated strokes pull inward and lift away as the channel completes.
  g.arc(u, radius, 0.71, deepJade, 0.89 * seal, 0.075, 0, TAU, 0.12)
  g.arc(u, radius, 0.06, gold, seal, 0.085)
  g.arc(u, radius - 0.11, 0.13, mint, seal, 0.09, -TAU / 4, (TAU * left) / RECALL_SECONDS)
  g.arc(u, radius - 0.14, 0.31, jade, 0.34 * seal, 0.1, 0, TAU, 0, height)
  const runes = g.low ? 4 : 8
  for (let j = 0; j < runes; j++) {
    const a = (j * TAU) / runes - spin * 0.29
    const tip = g.radial(u, a, radius + 0.21)
    for (let sign = -1; sign <= 1; sign += 2)
      g.ribbon(g.radial(u, a + sign * 0.14, radius - 0.09), tip, 0.12, 0.14, 0.015, 0.063, gold, seal)
    if (!g.low) {
      // Short, staggered shafts grow from the points on the seal.
      const pulse = (age * 0.73 + j * 0.38) % 1
      const inner = g.radial(u, a, radius - 0.05)
      g.ribbon(
        tip,
        inner,
        0.13,
        height * (0.36 + 0.56 * pulse),
        0.041,
        0.016,
        j % 2 ? mint : gold,
        seal * (0.56 + 0.43 * lift),
        0,
      )
      g.gem(inner, 0.19 + height * pulse, 0.047, 0.118, j % 2 ? gold : mint, seal * Math.sin(pulse * Math.PI), a)
    }
  }
  const steps = g.low ? 9 : 17
  for (let j = 0; j < 2; j++) {
    let prev = g.radial(u, spin + j * Math.PI, radius)
    let y = 0.12,
      width = 0
    const hue = j ? gold : mint
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const a = spin + j * Math.PI - t * 5.4
      const q = g.radial(u, a, radius * (1 - 0.29 * t))
      const h = 0.12 + height * t
      const w = (j ? 0.066 : 0.117) * Math.sin(t * Math.PI)
      g.ribbon(prev, q, y, h, width, w, hue, 0.78 * seal)
      prev = q
      y = h
      width = w
    }
    const phase = (age * 0.86 + j * 0.5) % 1
    const angle = spin + j * Math.PI - phase * 5.4
    g.gem(
      g.radial(u, angle, radius * (1 - 0.29 * phase)),
      0.12 + phase * height,
      0.14,
      0.28,
      hue,
      seal * Math.sin(phase * Math.PI),
      spin,
    )
  }
}
