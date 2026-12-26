import type { Arena } from '../../sim/types.ts'
import { FOUNTAIN_RADIUS } from '../../sim/rules.ts'
import { sampler, tau } from './garden.ts'

const { cos, sin, PI } = Math
const ink = '#496c69', jade = '#4ca69c', brass = '#bf8c49', gold = '#f4ce7f', cream = '#ffebbb'
const team = ['#479cc4', '#d86e54']

// Paint directly in arena coordinates. Keep the entire walkable surface at
// y=0, including the metalwork and the recessed sockets under the pickups.
export function inlay(arena: Arena, density: number) {
  const { width: w, height: h } = arena
  const canvas = document.createElement('canvas')
  canvas.width = w * density
  canvas.height = h * density
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.scale(density, density)
  c.lineCap = c.lineJoin = 'round'
  const random = sampler(812)
  const mid = h / 2

  function fill(color: string | CanvasGradient) {
    c.fillStyle = color
    c.fill()
  }
  function line(color: string, thickness: number) {
    c.strokeStyle = color
    c.lineWidth = thickness
    c.stroke()
  }
  function circle(x: number, z: number, r: number, color: string | CanvasGradient) {
    c.beginPath()
    c.arc(x, z, r, 0, tau)
    fill(color)
  }
  const washes = new Map<string, CanvasGradient>()
  function wash(x: number, z: number, r: number, tint: string, aspect = 1) {
    let g = washes.get(tint)
    if (!g) {
      g = c.createRadialGradient(0, 0, 0.43, 0, 0, 1)
      g.addColorStop(0, tint)
      g.addColorStop(1, tint.slice(0, 7) + '00')
      washes.set(tint, g)
    }
    c.save()
    c.translate(x, z)
    c.scale(r, r * aspect)
    circle(0, 0, 1, g)
    c.restore()
  }
  function ring(r: number, color: string, size: number, a = 0, b = tau) {
    c.beginPath()
    c.arc(0, 0, r, a, b)
    line(color, size)
  }
  function lozenge(x: number, z: number, a: number, b: number, color: string) {
    c.beginPath()
    c.moveTo(x - a, z)
    c.lineTo(x, z - b)
    c.lineTo(x + a, z)
    c.lineTo(x, z + b)
    c.closePath()
    fill(color)
  }

  // The joint along each shoulder bows out to form the shrine alcoves.
  // Use the same path to clip two different courses of masonry.
  function shoulder(side: number) {
    const edge = mid + 4.05 * side
    c.beginPath()
    c.moveTo(0, edge)
    for (const { x, z } of arena.runes) {
      if (side * (z - mid) < 0) continue
      c.lineTo(x - 4.7, edge)
      c.bezierCurveTo(x - 2.65, edge, x - 2.88, z + side * 2.83, x, z + side * 2.83)
      c.bezierCurveTo(x + 2.88, z + side * 2.83, x + 2.65, edge, x + 4.7, edge)
    }
    c.lineTo(w, edge)
  }

  function stonework(lane: boolean) {
    const tile = lane ? 2.5 : 1.86
    const row = lane ? 1.65 : 1.27
    const palette = lane
      ? ['#ded2b8', '#d9ceb6', '#e2d7bf', '#dbd3bd', '#d8cdb3']
      : ['#a7bda8', '#aebfaa', '#afc2b2', '#a2b7a9', '#b7c6b3']
    c.fillStyle = lane ? '#aa9c81' : '#768f87'
    c.fillRect(0, 0, w, h)
    for (let j = -Math.ceil(mid / row); j <= Math.ceil(mid / row); j++) {
      const z = mid + (j - 0.5) * row
      for (let x = -tile + (j % 2) * tile * 0.5; x < w;) {
        const dx = tile * (0.78 + random() * 0.44)
        const r = 0.05 + random() * 0.12
        c.beginPath()
        c.moveTo(x, z + r)
        c.lineTo(x + r, z)
        c.lineTo(x + dx - r, z)
        c.lineTo(x + dx, z + r)
        c.lineTo(x + dx, z + row - r)
        c.lineTo(x + dx - r, z + row)
        c.lineTo(x + r, z + row)
        c.lineTo(x, z + row - r)
        c.closePath()
        fill(palette[Math.floor(random() * palette.length)])
        line('#5d716744', 0.048)
        c.beginPath()
        c.moveTo(x + 0.035, z + r)
        c.lineTo(x + 0.035, z + row - r)
        c.lineTo(x + r, z + row - 0.035)
        c.lineTo(x + dx - r, z + row - 0.035)
        line('#fff9de87', 0.043)
        if (random() < 0.27) {
          c.beginPath()
          c.moveTo(x + r, z)
          c.lineTo(x + r + 0.23, z + 0.21)
          c.lineTo(x + r + 0.43, z + 0.18)
          line('#68705a43', 0.038)
        }
        x += dx
      }
    }
  }
  stonework(false)
  for (const side of [-1, 1]) {
    shoulder(side)
    line('#41665e39', 1.55)
    line('#618a79', 0.91)
    line(cream, 0.73)
    line(ink, 0.56)
    line(jade, 0.41)
    line('#a8e6c1', 0.085)
  }
  c.save()
  for (const side of [-1, 1]) {
    shoulder(side)
    c.lineTo(w, mid - side * h)
    c.lineTo(0, mid - side * h)
    c.clip()
  }
  stonework(true)
  c.restore()
  for (const side of [-1, 1]) {
    shoulder(side)
    line('#977345', 0.17)
    line(gold, 0.095)
    // At the outer rail, a continuous strip of slate and gilt brackets.
    const z = mid + side * (mid - 0.52)
    c.fillStyle = ink
    c.fillRect(0, z - 0.41, w, 0.82)
    for (let i = 0; i < w; i += 2) {
      c.fillStyle = '#709989'
      c.fillRect(i + 0.04, z - 0.35, 1.92, 0.7)
      lozenge(i + 1, z, 0.55, 0.23, gold)
      lozenge(i + 1, z, 0.38, 0.13, ink)
    }
  }
  for (const side of [-1, 1]) {
    c.beginPath()
    c.moveTo(0, mid + side * 0.66)
    c.lineTo(w, mid + side * 0.66)
    line('#aa966caa', 0.112)
    line(cream, 0.048)
    for (let i = 0; i < w; i += 4) {
      lozenge(i + 1, mid + side * 0.66, 0.57, 0.19, brass)
      lozenge(i + 1, mid + side * 0.66, 0.43, 0.12, gold)
    }
  }

  // A split ginkgo leaf with a brass midrib, repeated at several scales.
  function fan(color: string, edge: string) {
    c.beginPath()
    c.moveTo(0, 0)
    c.quadraticCurveTo(-0.17, -0.45, -0.51, -0.8)
    c.quadraticCurveTo(-0.26, -1.07, -0.06, -0.99)
    c.lineTo(0, -0.81)
    c.lineTo(0.06, -0.99)
    c.quadraticCurveTo(0.26, -1.07, 0.51, -0.8)
    c.quadraticCurveTo(0.17, -0.45, 0, 0)
    fill(color)
    line(edge, 0.035)
    c.beginPath()
    for (const side of [-1, 1]) {
      c.moveTo(0, 0.14)
      c.quadraticCurveTo(0, -0.47, side * 0.25, -0.84)
    }
    line(edge, 0.026)
  }

  function setting(x: number, z: number, r: number, color: string, count: number) {
    wash(x, z, r * 1.16, '#5d604782')
    c.save()
    c.translate(x, z)
    c.scale(r, r)
    circle(0, 0, 1, ink)
    ring(0.963, gold, 0.032)
    ring(0.873, color, 0.13)
    for (let i = 0; i < count; i++) {
      c.rotate(tau / count)
      ring(0.874, cream, 0.021, 0.067, tau / count - 0.067)
      lozenge(0.875, 0, 0.09, 0.065, brass)
      lozenge(0.875, 0, 0.066, 0.044, cream)
    }
    circle(0, 0, 0.79, '#e0d8b9')
    ring(0.77, brass, 0.034)
    ring(0.739, cream, 0.024)
    c.restore()
  }

  for (const p of arena.structures) {
    const r = p.kind === 'tower' ? 2.08 : 2.87
    setting(p.x, p.z, r, team[p.team], 8)
    circle(p.x, p.z, r * 0.62, '#96866c')
  }
  arena.bases.forEach(({ x, z }, i) => {
    c.save()
    c.translate(x, z)
    ring(FOUNTAIN_RADIUS, ink, 0.45)
    ring(FOUNTAIN_RADIUS, gold, 0.36)
    ring(FOUNTAIN_RADIUS, team[i], 0.23)
    for (let j = 0; j < 12; j++) {
      c.rotate(tau / 12)
      lozenge(FOUNTAIN_RADIUS, 0, 0.3, 0.22, cream)
      lozenge(FOUNTAIN_RADIUS, 0, 0.2, 0.12, brass)
      c.save()
      c.translate(0, -2.4)
      c.scale(1.4, 1.34)
      fan('#bbaa8144', '#a08b6059')
      c.restore()
    }
    c.restore()
  })
  for (const { x, z } of arena.runes) {
    setting(x, z, 2.02, jade, 8)
    c.save()
    c.translate(x, z)
    for (let j = 0; j < 8; j++) {
      c.rotate(PI / 4)
      lozenge(1.07, 0, 0.38, 0.24, '#618e7a')
      lozenge(1.07, 0, 0.27, 0.15, '#9cdcc0')
    }
    circle(0, 0, 0.86, ink)
    ring(0.8, gold, 0.076)
    circle(0, 0, 0.67, '#6eaa93')
    c.restore()
  }

  const radius = 5.28
  setting(w / 2, mid, radius, jade, 24)
  c.save()
  c.translate(w / 2, mid)
  circle(0, 0, 3.78, '#74b6a4')
  for (let j = 0; j < 12; j++) {
    c.rotate(tau / 12)
    c.save()
    c.rotate(PI / 12)
    lozenge(2.54, 0, 1.18, 0.44, '#467e78')
    lozenge(2.85, 0, 0.68, 0.21, '#98d6b3')
    c.restore()
    c.save()
    c.translate(0, -1.09)
    c.scale(1.62, 2.54)
    fan(j % 2 ? '#f2d690' : '#eabe6b', '#fff0be')
    c.restore()
  }
  circle(0, 0, 1.53, ink)
  ring(1.43, gold, 0.1)
  circle(0, 0, 1.24, jade)
  for (let j = 0; j < 8; j++) {
    c.rotate(PI / 4)
    lozenge(0.65, 0, 0.54, 0.22, cream)
  }
  circle(0, 0, 0.37, brass)
  circle(0, 0, 0.28, gold)
  c.restore()

  // Baked contact shade and leaf litter survive battery mode.
  for (let i = 0; i < 130; i++) {
    wash(random() * w, random() * h, 1.4 + 4 * random(), i % 2 ? '#fff3ae25' : '#316c8021', 0.76)
  }
  for (const { x, z, r } of arena.rocks) {
    wash(x + 0.72, z - 0.6, r * 1.48, '#284354ad')
    wash(x, z, r * 1.36, '#254947dc')
    for (let i = 0; i < 28; i++) {
      const a = random() * tau, d = r + random() ** 2 * 2.87
      const size = 0.09 + random() * 0.18
      c.save()
      c.translate(x + cos(a) * d, z + sin(a) * d)
      c.rotate(a)
      c.scale(size, size)
      fan(i % 3 ? '#e19c47' : '#dc7050', '#ffcd6a')
      c.restore()
    }
  }
  for (const { x, z, r } of arena.brush) {
    wash(x, z, r * 1.18, '#185439d1')
    circle(x, z, r, '#396e42b8')
  }
  return canvas
}
