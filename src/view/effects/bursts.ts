import type { Color } from 'three'
import { ARAM_SHRINE_RADIUS } from '../../sim/rules.ts'
import { heroes } from '../../sim/heroes.ts'
import type { GameEvent, Side, Unit, Vec } from '../../sim/types.ts'
import { gold, ice, ink, mint, red, TAU, white, type Ink } from './ink.ts'
import { recallBurst } from './recalls.ts'
import { crown, paints, signaturePaint, signaturePulse, style, type Paint } from './style.ts'
import { petal, tell } from './live.ts'
import { slide, splash, vial } from './soy.ts'
import { maiEffect } from './mai.ts'
import { equipmentBurst, hasEquipmentBurst } from './equipment.ts'

function sparks(g: Ink, p: Vec, y: number, r: number, c: Color, t: number, seed: number, count: number) {
  if (t >= 1) return
  const n = g.low ? Math.ceil(count * 0.6) : count
  for (let j = 0; j < n; j++) {
    const a = seed * 1.7 + j * 2.4
    const f = Math.min(1, t * (1 + (j % 4) * 0.12)),
      k = 1 - f
    const d = (1 - k * k) * r * (0.56 + 0.2 * (j % 3))
    const q = g.radial(p, a, d)
    const h = y + (1.3 + (j % 3) * 0.55) * f * k * Math.min(r, 2)
    const size = (0.06 + Math.min(r, 3) * 0.036) * k
    const col = j % 3 ? c : white
    g.ribbon(g.radial(p, a, d * 0.65), q, h - 0.1, h, 0.01, size, col, 0, k)
    g.gem(q, h, size, size * 1.6, col, k, a + f * 5)
  }
}

function blast(g: Ink, p: Vec, r: number, s: Paint, t: number, seed: number) {
  if (t >= 1) return
  const k = 1 - t,
    reach = r * (1 - 0.83 * k * k * k)
  g.arc(p, reach, Math.min(reach, 1.4), s.base, k * 0.65, 0.09, 0, TAU, 0)
  g.arc(p, reach, 0.18 * k + 0.04, s.accent, k, 0.1, 0, TAU, 0.2, 0.12 + r * 0.14 * k)
  if (!g.low) g.arc(p, reach * 0.79, 0.08, white, 0.85 * k, 0.11)
  sparks(g, p, 0.42, Math.min(r * 1.2, 4), s.accent, t, seed, s.rays + 3)
}

function renew(g: Ink, p: Vec, t: number, shield: boolean, signature?: Paint) {
  const c = shield ? ice : mint,
    k = 1 - t
  g.arc(p, 1.18 - 0.34 * t, 0.15, c, k, 0.07, 0, TAU, 0.05, 1.1 + t)
  const spin = 2 * t,
    h = 0.46 + t * 1.65,
    fade = Math.sqrt(k)
  for (let j = 0; j < 3; j++) {
    const a = (j * TAU) / 3 + spin
    const q = g.radial(p, a, 0.83)
    if (shield) g.gem(q, h, 0.18, 0.44, signature?.accent ?? c, k)
    else petal(g, q, a + 0.65 + t, h, 0.53, fade, signature)
  }
}

function hit(g: Ink, e: GameEvent, source: Unit | undefined, h: number, r: number, s: Paint, t: number) {
  const k = 1 - t
  const o = g.at(e.x, e.z)
  const crit = e.crit
  const classicCrit = crit && s !== signaturePaint(source)
  const hue = classicCrit ? gold : s.accent
  // Only a visible attacker supplies a direction. A hidden source and
  // point-blank damage both get the same radial spray.
  const dx = source ? e.x - source.x : 0
  const dz = source ? e.z - source.z : 0
  const directed = source && !(source.x === -1 && source.z === -1) && dx * dx + dz * dz > 0.09
  const angle = directed ? Math.atan2(dz, dx) : e.id * 2.4
  spray(g, o, e.id, !!crit, h, r, hue, t, angle, directed ? 2.1 : TAU)
  if (crit) {
    // A bright edge inside the amber cut stays readable against the river.
    const end = g.radial(o, angle, r * (1 + 0.42 * t))
    const start = g.radial(o, angle, -r * k)
    g.ribbon(start, end, h - 0.49, h + 0.49, 0.29 * k, 0, gold, k)
    g.ribbon(start, end, h - 0.48, h + 0.5, 0.11 * k, 0, white, k)
  }
  if (t < 0.62) crown(g, o, h, r * k, classicCrit ? paints.mouse : s, k, angle + 0.38)
}

// Keep the inner loop independent of optional event fields. Critical hits
// and plain hits can share one numerical path from staging through combat.
function spray(
  g: Ink,
  o: Vec,
  id: number,
  crit: boolean,
  h: number,
  r: number,
  hue: Color,
  t: number,
  angle: number,
  spread: number,
) {
  const count = (crit ? 8 : 4) - (g.low ? 2 : 0)
  const k = 1 - t
  const thrust = 1.48 - k ** 3,
    trail = 0.18 + 0.68 * t,
    size = (crit ? 0.13 : 0.085) * k,
    length = size * 1.48,
    faint = 0.06 * k,
    spin = t * 5
  for (let j = 0; j < count; j++) {
    const a = angle + spread * ((j + 0.5) / count - 0.5)
    const reach = r * (0.9 + 0.22 * ((j + id) % 3)) * thrust
    const tail = g.radial(o, a, reach * trail)
    const head = g.radial(o, a, reach)
    const y = h + (j % 2 ? 1.6 : -1.1) * t * k
    g.ribbon(tail, head, h, y, 0, size, j % 2 ? hue : white, faint, k)
    if (!g.low || crit) g.gem(head, y, size, length, hue, k, a + spin)
  }
}

function coins(g: Ink, e: GameEvent, bonus: number, t: number) {
  // One pair per 40 bonus gold. The rim turns edge-on during flight.
  const count = Math.min(5, Math.round(bonus / 40)) * (g.low ? 1 : 2)
  const o = g.at(e.x, e.z)
  for (let j = 0; j < count; j++) {
    const a = e.id + j * 2.4
    const f = Math.min(1, t * (1 + (j % 4) * 0.074))
    if (f >= 1) continue
    const fade = Math.min(1, (1 - f) * 4)
    const d = 0.36 + (2 * f - f * f) * (1.43 + 0.37 * (j % 3))
    const p = g.radial(o, a, d)
    const h = 0.2 + 0.78 * (1 - f) + f * (1 - f) * (6 + 1.6 * (j % 3))
    const width = 0.21 * (0.25 + 0.75 * Math.abs(Math.cos(a + 9 * f)))
    const axis = a + f * 2
    const top = g.radial(p, axis, 0.21)
    const bottom = g.radial(p, axis, -0.21)
    g.ribbon(bottom, p, h, h, width * 0.47, width, gold, fade)
    g.ribbon(p, top, h, h, width, width * 0.47, gold, fade)
    g.ribbon(p, top, h, h, width * 0.86, width * 0.42, white, 0, fade)
    if (g.low) continue
    g.ribbon(
      g.radial(p, axis, -0.062),
      g.radial(p, axis, 0.062),
      h,
      h,
      width * 0.31,
      width * 0.31,
      ink,
      0.74 * fade,
    )
    g.gem(top, h, 0.08, 0.13, white, fade * width * 4, axis)
  }
}

function lightning(g: Ink, p: Vec, t: number, c: Color, seed: number) {
  let prev = p
  for (let j = 1; j <= 6; j++) {
    const q = g.radial(p, seed + j * 2.3, 0.22 + j * 0.042)
    g.ribbon(prev, q, (j - 1) * 0.91, j * 0.91, 0.22, 0.11, c, 1 - t)
    g.ribbon(prev, q, (j - 1) * 0.91 + 0.06, j * 0.91 + 0.06, 0.096, 0.048, white, 1 - t)
    prev = q
  }
}

// Warn with the full width on frame one. The bright interior fills as the
// deadline approaches. Use the same snapshots as the simulation's line test.
function warning(g: Ink, p: Vec, q: Vec, r: number, t: number, hostile: boolean, s?: Paint) {
  const c = hostile ? red : ice
  const a = Math.atan2(q.z - p.z, q.x - p.x)
  g.ribbon(p, q, 0.07, 0.07, r, r, c, 0.27)
  g.ribbon(p, q, 0.08, 0.08, r * t, r * t, c, 0.42)
  for (let sign = -1; sign <= 1; sign += 2) {
    const angle = a + (sign * TAU) / 4
    g.ribbon(g.radial(p, angle, r), g.radial(q, angle, r), 0.09, 0.09, 0.062, 0.062, c, 0.98)
  }
  g.arc(p, r, 0.1, c, 1, 0.09, a + TAU / 4, TAU / 2)
  g.arc(q, r, 0.1, c, 1, 0.09, a - TAU / 4, TAU / 2)
  const tip = g.lerp(p, q, t)
  if (s) {
    g.ribbon(p, tip, 0.098, 0.098, 0.1, 0.23, ink, 0, 0.8)
    g.ribbon(p, tip, 0.1, 0.1, 0.08, 0.19, s.base, 0, 1)
    g.gem(tip, 0.19, 0.18, 0.19, s.accent, 1, t * TAU)
  }
  g.ribbon(p, tip, 0.105, 0.105, 0.04, 0.1, white, 0.95)
}

function trail(g: Ink, e: GameEvent, q: Vec, s: Paint, age: number, hostile: boolean) {
  const tag = e.tag || '',
    r = e.radius || 0.7
  const veilLight = s === paints.veil ? ice : s.accent
  const delay = tag === 'rooster-warning' ? 0.75 : tag === 'veil-warning' ? 0.25 : 0
  if (delay) {
    const signature = tag === 'veil-warning' && s !== paints.veil ? s : undefined
    if (age < delay) warning(g, g.at(e.x, e.z), q, r, age / delay, hostile, signature)
    return
  }
  const duration =
    tag === 'bean-roll'
      ? 0.65
      : tag === 'dog-gust'
        ? 0.17
        : tag === 'frog-jab' || tag === 'cat-snow'
          ? 0.21
          : tag === 'rooster-gust'
            ? 0.52
            : 0.36
  const t = age / duration,
    k = 1 - t
  if (t >= 1) return
  const o = g.at(e.x, e.z)
  const a = Math.atan2(q.z - e.z, q.x - e.x)
  const heavy = tag === 'cat-finish' || tag === 'frog-cross' || tag === 'rooster-gust'
  const head = g.lerp(o, q, Math.min(1, 3 * t + 0.22))
  if (tag === 'item-volt' || tag === 'augment-chain') {
    let prev: Vec = o
    for (let j = 1; j <= 7; j++) {
      const p = g.radial(g.lerp(o, q, j / 7), a + TAU / 4, j === 7 ? 0 : j % 2 ? -0.24 : 0.24)
      g.ribbon(prev, p, 1, 1, 0.14, 0.14, ice, k)
      g.ribbon(prev, p, 1.01, 1.01, 0.05, 0.05, white, k)
      prev = p
    }
  } else if (tag === 'veil-whip') {
    // A travelling pulse bends the tail into an arc, then snaps it straight.
    let prev: Vec = o,
      py = 1
    const n = g.low ? 7 : 14
    for (let j = 1; j <= n; j++) {
      const progress = j / n
      const bend = Math.sin(progress * Math.PI) * Math.sin(5 * progress - 9 * t) * 1.18 * k
      const end = g.radial(g.lerp(o, q, progress), a + TAU / 4, bend)
      const y = 0.88 + 0.46 * Math.sin(progress * TAU + 5 * t)
      g.ribbon(prev, end, py, y, 0.18 * k, 0.18 * k, s.base, k)
      g.ribbon(prev, end, py + 0.04, y + 0.04, 0.061, 0.061, white, k)
      prev = end
      py = y
    }
    sparks(g, q, 1, 1.45, veilLight, t, e.id, 9)
  } else if (tag.startsWith('veil-')) {
    const cross = tag === 'veil-cross' || tag === 'veil-execute'
    const point =
      tag === 'veil-cross'
        ? g.lerp(o, q, Math.max(0, 1 - 1.55 / Math.max(0.01, Math.hypot(e.x - q.x, e.z - q.z))))
        : g.lerp(o, q, 0.5)
    const y = tag === 'veil-execute' ? 1.75 : 0.3
    const end = tag === 'veil-execute' ? 0.22 : 1.8
    g.ribbon(o, q, y, end, 0.045, (cross ? 0.42 : 0.29) * k, s.base, 0.25 * k, k)
    g.ribbon(o, q, y + 0.04, end + 0.04, 0.035, 0.083, white, k, 0.98 * k)
    for (let side = -1; side <= 1; side += 2) {
      const from = g.radial(o, a + TAU / 4, side * (cross ? 0.42 : 0.25))
      g.ribbon(from, q, y + 0.14 * side, end, 0.019, 0.035, veilLight, k, 0.26 * k)
    }
    if (cross) {
      g.arc(point, 1.5 + 0.74 * t, 0.085, veilLight, k, 0.18 + t, 3 * t, 5.4, 1, 0.32, true)
      sparks(g, point, 1, 2.6, white, t, e.id, 13)
    }
  } else if (tag === 'powder-lasso' || tag === 'powder-grip') {
    g.ribbon(o, head, 1, 0.81, 0.105, 0.105, gold, k)
    g.arc(head, 0.75, 0.14, white, k, 0.88, t * 8, 5.6, 1, 0.14)
    for (let j = 1; j < 6; j++) g.gem(g.lerp(o, head, j / 6), 0.98, 0.14, 0.21, s.base, k)
  } else if (tag === 'bottle-drip' || tag === 'bottle-pulse' || tag === 'egg-dawn') {
    const friend = tag === 'bottle-drip' ? q : o
    const source = friend === q ? o : q
    g.ribbon(source, friend, 0.94, 1.2, 0.08, 0.23, s.accent, 0.1 * k, 0.87 * k)
    g.gem(g.lerp(source, friend, 1 - k * k), 1.23, 0.3, 0.48, mint, k)
    renew(g, friend, t, tag === 'egg-dawn')
  } else if (tag.startsWith('cat-') || tag === 'sigma-step') {
    for (let j = -1; j <= 1; j++) {
      const start = g.radial(o, a + TAU / 4, j * 0.25),
        end = g.radial(q, a + TAU / 4, j * 0.48)
      g.ribbon(
        start,
        end,
        0.5 + j * 0.14,
        1.45 + j * 0.15,
        0.015,
        (heavy ? 0.25 : 0.14) * k,
        s.base,
        0.15 * k,
        k,
      )
      g.ribbon(start, end, 0.58 + j * 0.14, 1.5 + j * 0.15, 0.012, 0.048, s.accent, k, 0.85 * k)
    }
    if (heavy) {
      g.ribbon(g.radial(q, a - 1, 1.55), g.radial(q, a + 2, 1.65), 0.18, 2.3, 0.18, 0.04, white, k)
      sparks(g, q, 1, 2.5, s === paints.cat ? gold : s.accent, t, e.id, 10)
    }
  } else if (tag === 'mouse-coin' || tag === 'rooster-feather') {
    const p = g.lerp(o, q, 1 - k * k * k)
    g.ribbon(g.lerp(o, p, 0.5), p, 0.81, 1, 0.015, 0.17, s.base, 0, k)
    if (tag === 'mouse-coin') {
      g.gem(p, 1, 0.28, 0.13, gold, k, 10 * t)
      g.arc(p, 0.22, 0.07, white, k, 1.07)
    } else {
      g.ribbon(p, g.radial(p, a, 0.76), 1, 1.12, 0.21, 0, gold, k)
    }
  } else {
    const dash =
      /-(roll|hop|relay|vault|glide|wave|pounce|slide|gust|swap)$/.test(tag) &&
      tag !== 'tea-wave' &&
      tag !== 'rooster-gust'
    const y = dash ? 0.21 : 0.91
    const w = r * (heavy ? 1 : 0.7)
    const end = dash ? g.lerp(o, q, Math.min(1, t * 1.5 + 0.16)) : head
    g.ribbon(o, end, y, y, w * 0.27, w, s.base, 0.12 * k, 0.82 * k)
    g.ribbon(o, end, y + 0.05, y + 0.05, w * 0.06, w * 0.26, s.accent, 0.42 * k, k)
    g.arc(end, w, 0.22, s.accent, k, y, a - 1.4, 2.8, 1, 0.5, true)
    if (tag.startsWith('frog-') && !dash) {
      g.gem(end, y, w, w * 1.1, s.base, k, t * 5)
      g.arc(end, w + 0.12, 0.14, white, k, y + 0.22, a - 1.65, 3.3)
    } else if (tag.startsWith('rabbit-') || tag === 'tea-swap') {
      for (let j = 0; j < 3; j++)
        g.arc(g.lerp(o, q, j / 3), 0.7, 0.14, s.accent, k, 0.2, a, 4.8, 1, 0.24, true)
    } else if (tag === 'tea-wave' || tag === 'fish-arrow' || heavy) {
      for (let j = 1; j <= 6; j++) {
        const p = g.radial(g.lerp(o, end, j / 6), a + TAU / 4, (j % 2 ? 1 : -1) * w * 0.67)
        g.gem(p, y + 0.27 * Math.sin(j + t * 8), 0.17, 0.25, white, k)
      }
    }
  }
}

function spell(g: Ink, e: GameEvent, age: number, units: Map<number, Unit>) {
  const t = age / 0.49,
    k = 1 - t
  if (t >= 1) return
  const r = e.radius || 3
  const o = g.at(e.x, e.z)
  switch (e.tag) {
    case 'flash': {
      const to = e.to ?? units.get(e.source) ?? e
      const end = g.at(to.x, to.z)
      g.ribbon(o, end, 0.75, 0.75, 0.31 * k, 0.15 * k, gold, 0.56 * k, k)
      for (let i = 0; i < 2; i++) {
        const p = i === 0 ? o : end
        g.arc(p, 1 + 0.5 * t, 0.25, gold, k, 0.09, 0, TAU, 0.04, 2.75 * k)
        crown(g, p, 1, 1.8 * k, paints.mouse, k, 0)
        sparks(g, p, 0.81, 1.6, gold, t, e.id, 9)
      }
      break
    }
    case 'smite': {
      const at = units.get(e.target) ?? e.to ?? e
      const p = g.at(at.x, at.z)
      lightning(g, p, t, gold, e.id)
      blast(g, p, 1.7, paints.egg, t, e.id)
      break
    }
    case 'execute':
      for (let sign = -1; sign <= 1; sign += 2) {
        const a = sign * 0.7
        g.ribbon(g.radial(o, a, -r), g.radial(o, a, r), 1.6, 0.1, 0.34 * k, 0.06, red, k)
      }
      blast(g, o, r, paints.rooster, t, e.id)
      break
    case 'weaken':
      g.arc(o, r, 0.28, ink, k, 0.1, 0, TAU, 0.12, 1)
      g.arc(o, r * k, 0.24, paints.cat.base, k)
      break
    default:
      renew(g, o, t, e.tag === 'cleanse')
      blast(g, o, r, paints.little, t, e.id)
  }
}

function spellwake(g: Ink, e: GameEvent, r: number, age: number, hostile: boolean) {
  const charging = e.tag === 'augment-wake'
  const t = age / (charging ? 0.6 : 0.36)
  if (t >= 1) return
  const k = 1 - t
  const o = g.at(e.x, e.z)
  const edge = hostile ? red : ice
  const { base, accent } = paints.cat
  // The rim stays on the hit boundary while three wisps spiral in, then spring out.
  const alpha = charging ? 1 : k
  const wave = r * (0.16 + 0.72 * (charging ? k : 1 - k ** 3))
  const y = charging ? 0.1 : 0.1 + 2.4 * t * k
  g.arc(o, r, r, charging ? edge : base, charging ? 0.28 : 0.72 * k, 0.06, 0, TAU, 0.28)
  g.arc(o, r, 0.12, edge, alpha, 0.08)
  if (!charging) g.arc(o, wave, 0.54, accent, k, 0.1, 0, TAU, 0, 0.72 * k)
  for (let j = 0; j < 3; j++) {
    const a = (j * TAU) / 3 + (charging ? -2.4 * k : 3 * t)
    g.arc(o, wave, 0.26, charging ? base : white, alpha, y, a - 1.55, 1.55, 0.2, 0, true)
    g.gem(g.radial(o, a - 0.26, wave), y + 0.08, 0.13, charging ? 0.08 : 0.38 * k, accent, alpha, a)
  }
}

function impact(g: Ink, e: GameEvent, age: number, s: Paint, units: Map<number, Unit>, hostile: boolean) {
  if (equipmentBurst(g, e, age, hostile)) return
  const o = g.at(e.x, e.z)
  const r = e.radius || 1,
    tag = e.tag
  // Fog may strip the destination. Never turn a redacted throw or skid
  // into a point impact at the caster's feet.
  if (tag === 'soy-vial') {
    if (!e.to || age >= 0.35) return
    const t = age / 0.35
    const to = g.at(e.to.x, e.to.z)
    tell(g, to, heroes.soy.skills[0].radius, s, hostile, t)
    return vial(g, o, to, r, t)
  }
  if (tag === 'soy-slide') {
    if (e.to) slide(g, o, g.at(e.to.x, e.to.z), r, age, hostile)
    return
  }
  if (tag === 'soy-splash') return splash(g, o, r, age)
  // Draft picks reuse the card tags with radius 2. Keep their gold flourish below.
  if (tag === 'augment-wake' || (tag === 'augment-spellwake' && r !== 2))
    return spellwake(g, e, r, age, hostile)
  if (tag === 'augment-conduit' && r !== 2) {
    const t = age / 0.26
    if (t >= 1) return
    const a = e.id * 2.4 + 2 * t
    const y = 0.35 + 0.75 * t
    g.arc(o, r, 0.16, paints.rooster.base, 1 - t, y, a - 1.9, 1.9, 0.4, 0.17, true)
    g.gem(g.radial(o, a - 0.36, r), y + 0.1, 0.09, 0.18, gold, 1 - t, a)
    return
  }
  if (tag === 'trickster-bloom-tell') {
    if (age < 0.5) tell(g, o, r, s, hostile, age / 0.5)
    return
  }
  if (tag === 'tea-mirage') {
    for (const u of units.values()) {
      if (
        u.kind === 'clone' &&
        u.owner === e.source &&
        u.hp > 0 &&
        Math.abs(u.expires - e.time - 1.3) < 0.06
      ) {
        tell(g, g.at(u.x, u.z), r, s, hostile, age / 1.2)
      }
    }
    return
  }
  if (e.to) {
    if (e.to.x === -1 && e.to.z === -1) return
    trail(g, e, g.at(e.to.x, e.to.z), s, age, hostile)
    return
  }
  if (tag === 'veil-warning') return
  const t = age / (r > 3 ? 0.64 : 0.44),
    k = 1 - t
  if (t >= 1) return
  if (tag?.startsWith('augment-') || tag === 'cappa') {
    const area = tag === 'augment-frost' || tag === 'augment-burst'
    const hue =
      tag === 'augment-frost' ? ice : tag === 'augment-burst' ? red : tag === 'augment-reload' ? mint : gold
    const span = area ? r * (1 - k * k) : r * (0.38 + 0.45 * t)
    g.arc(o, span, 0.13 * k + 0.04, hue, k, 0.11 + (area ? 0 : t * 1.6), 0, TAU, 0, 0, true)
    sparks(g, o, area ? 0.28 : 1.35, span, hue, t, e.id, g.low ? 5 : 10)
    return
  }
  if (tag === 'veil-fade' || tag === 'veil-return') {
    const f = tag === 'veil-fade' ? t : k
    for (let j = 0; j < 5; j++) {
      const h = j * 0.51 + f * 0.4
      g.arc(o, 0.18 + (1 - f) * 1.06, 0.135, s.accent, k, h, -4 * f + j * 0.9, 3.9, 1, 0.19, true)
      g.gem(g.radial(o, j * 2.4 + 3 * t, 0.57 + k * 0.7), h, 0.128, 0.52, s.base, k, j - 5 * t)
    }
    return
  }
  if (tag === 'mouse-coins' || tag === 'bottle-lanterns') {
    const fall = tag === 'mouse-coins'
    for (let j = 0; j < (g.low ? 6 : 11); j++) {
      const p = g.radial(o, j * 2.4 + e.id, r * (0.28 + 0.22 * (j % 4)))
      const h = fall ? 0.21 + 3 * k * k : 0.2 + 2.6 * t
      g.gem(p, h, 0.24, fall ? 0.11 : 0.34, gold, Math.sin(t * Math.PI), t * 9)
      if (fall) g.arc(p, 0.28, 0.095, gold, k, h)
    }
  }
  if (tag === 'rooster-cyclone' || tag === 'sigma-rewind') {
    const spin = t * (tag === 'sigma-rewind' ? -8 : 8)
    for (let j = 0; j < 3; j++) {
      g.arc(o, r * (1 - 0.16 * j), 0.44, s.base, k, 0.29 + j * 0.4, spin + j * 2, 4.2, 0.18, 0.46, true)
      g.arc(o, r * (1 - 0.16 * j), 0.13, white, k, 0.35 + j * 0.4, spin + j * 2, 4.1, 1, 0, true)
    }
  }
  if (tag === 'fish-freeze' || tag === 'bean-wave' || tag === 'frog-impact' || tag === 'little-stomp') {
    const height = Math.sin(Math.PI * Math.sqrt(t))
    for (let j = 0; j < 8; j++) {
      const p = g.radial(o, (j * TAU) / 8, r * (0.62 + 0.19 * (j % 2)))
      const h = height * (tag === 'fish-freeze' ? 1.32 : 0.86)
      g.gem(p, h, 0.48 * height, h + 0.02, s.base, Math.sqrt(k), j)
    }
  }
  if (tag === 'dog-address' || tag === 'dog-bite' || tag === 'dog-tear' || tag === 'dog-deliver') {
    for (let j = 0; j < 2; j++) {
      g.arc(o, r * (0.56 + 0.42 * k), 0.31, s.base, k, 0.79, (TAU * j) / 2 + 0.51, 2.1, 1, 0.26, true)
      for (let i = 0; i < 3; i++)
        g.gem(g.radial(o, (TAU * j) / 2 + 0.96 + i * 0.58, r * 0.61 * k), 0.89, 0.17, 0.42, white, k)
    }
  }
  if (tag === 'powder-slam' || tag === 'egg-sunrise' || tag === 'sigma-beat') {
    crown(g, o, 0.28, r * (1 - k * k), s, k, t)
  }
  blast(g, o, r, s, t, e.id)
}

export function drawEvent(
  g: Ink,
  e: GameEvent,
  age: number,
  units: Map<number, Unit>,
  team: Side,
  ranged?: boolean,
) {
  // Public announcements outside vision have no world-space origin.
  if (e.x === -1 && e.z === -1) return
  const source = units.get(e.source),
    hostile = e.team !== team
  const mai = e.tag?.startsWith('mai-')
  const s = style(e.tag, e.team, source?.hero, source?.signature)
  if (mai && e.type === 'effect') return maiEffect(g, e, age, hostile, s)
  const o = g.at(e.x, e.z)
  switch (e.type) {
    case 'buy': {
      const t = age / 0.36
      if (t >= 1) break
      const y = 1.7 + (e.amount === -1 ? 1 - t : t)
      g.arc(o, 0.96 + t * 0.4, 0.11, gold, 1 - t, y)
      crown(g, o, y, 1.36, paints.mouse, 1 - t, t)
      break
    }
    case 'recall': {
      // The press needs immediate feedback even at zero channel opacity.
      // Only status() paints the countdown, so cancelling cuts it off at once.
      const t = age / 0.24
      if (t < 1) g.arc(o, 1.1 + t * 0.22, 0.11, white, 1 - t, 0.12 + t, 5 * t, 4.8, 1, 0.24, true)
      break
    }
    case 'spell':
      spell(g, e, age, units)
      break
    case 'effect':
      impact(g, e, age, s, units, hostile)
      break
    case 'heal':
    case 'shield':
      if (e.tag === 'item-chalice' && equipmentBurst(g, e, age, hostile)) break
      if (age < 0.42 && (e.amount ?? 100) > 5)
        renew(g, o, age / 0.42, e.type === 'shield', signaturePaint(source))
      break
    case 'cast': {
      const ult = e.slot === 2,
        t = age / (ult ? 0.42 : 0.21)
      if (t >= 1) break
      const r = (ult ? 1.7 : 1.16) * (0.6 + t * 0.4)
      g.arc(o, r, 0.19, s.base, 1 - t, 0.15, t * 6, 4.9, 1, 0.26, true)
      if (!ult && s === signaturePaint(source)) {
        const tip = g.radial(o, t * 6 + 4.45, r)
        g.gem(tip, 0.34, 0.14, 0.26, s.accent, 1 - t, 5 * t)
      }
      if (ult) {
        const k = 1 - t
        g.arc(o, r + 0.24, r, s.accent, 0.68 * k, 0.1, 0, TAU, 0.04)
        g.arc(o, r, 0.26, s.accent, 0.57 * k, 0.12, 0, TAU, 0, 1.9 + t)
        crown(g, o, 0.19, r + 0.33, s, k, t)
        if (source?.signature && s === signaturePaint(source)) signaturePulse(g, o, source.signature, t)
        else if (!g.low)
          for (let j = 0; j < 5; j++) {
            const a = (j * TAU) / 5 + t
            const foot = g.radial(o, a, r)
            g.ribbon(foot, g.radial(o, a, r + 0.14), 0.16, 1.8 + t + (j % 2), 0.14 * k, 0, white, 0.86 * k, 0)
          }
      }
      break
    }
    case 'attack': {
      const t = age / 0.22
      if (t >= 1) break
      const q = e.to ?? units.get(e.target)
      if (!q) break
      const a = Math.atan2(q.z - e.z, q.x - e.x)
      if (ranged ?? (source?.stats.range ?? 0) > 3) {
        const muzzle = g.radial(o, a, 0.85)
        g.ribbon(muzzle, g.radial(o, a, 1.52), 1, 1.08, 0.18, 0, s.accent, 1 - t)
        sparks(g, muzzle, 1, 0.62, s.accent, t, e.id, 4)
      } else {
        const r = Math.min(2.8, Math.hypot(e.x - q.x, e.z - q.z) + 0.25)
        const start = a - 1.6 + t * 1.5
        g.arc(o, r, 0.38, s.base, 1 - t, 0.52, start, 1.77, 0.2, 0.45, true)
        g.arc(o, r, 0.12, white, 1 - t, 0.6, start, 1.77, 1, 0.26, true)
      }
      break
    }
    case 'hit': {
      const t = age / (e.crit ? 0.34 : 0.24)
      if (t >= 1) break
      const r = e.crit ? 1.65 : (e.amount ?? 0) > 150 ? 1.2 : 0.8
      const h = units.get(e.target)?.hero ? 1.28 : 0.77
      // Stacked burn ticks already emit their own ember at the victim.
      if (e.tag === 'augment-conduit') break
      // Area procs can add a secondary hit to every victim in one tick.
      if (!e.crit && (e.tag === 'augment-spellwake' || hasEquipmentBurst(e.tag))) {
        sparks(g, o, h, 0.7, white, t, e.id, 2)
        break
      }
      // Multiple simultaneous doses already share one splash or zone.
      if (!e.crit && (mai || e.tag?.startsWith('soy-'))) {
        sparks(g, o, h, 0.74, mai ? s.accent : mint, t, e.id, 2)
        break
      }
      hit(g, e, source, h, r, s, t)
      break
    }
    case 'tower':
    case 'objective':
    case 'kill':
    case 'end': {
      const t = age / 0.82,
        k = 1 - t
      if (t >= 1) break
      const r = e.type === 'kill' ? 2.4 : 4.2
      const color = hostile ? red : gold
      g.arc(o, 0.68 * k, 0.49, color, 0.9 * k, 0.12, 0, TAU, 0, 6)
      g.gem(o, 1 + t * 4, 0.54 * k, 1.25 * k, color, k, 8 * t)
      blast(g, o, r, s, t, e.id)
      if (e.first || e.ace || e.streak === 7 || (e.multi ?? 0) > 1)
        crown(g, o, 0.38, r, paints.mouse, k, t * 2)
      if (e.type === 'kill' && e.shutdown && e.bounty && Number.isInteger(e.bounty)) coins(g, e, e.bounty, t)
      break
    }
    case 'respawn':
    case 'rune':
      if (e.tag === 'return') {
        // Only a completed recall produces the matching arrival seal.
        if (age < 0.68) recallBurst(g, o, source?.recall ?? 'classic', age / 0.68)
      } else if (e.tag === 'shrine') {
        const t = age / 0.83
        if (t >= 1) break
        const k = 1 - t
        const r = ARAM_SHRINE_RADIUS * (1 - k ** 3)
        g.arc(o, r, r * 0.76, mint, k * 0.54, 0.17, 0, TAU, 0.16, k * 0.7)
        g.arc(o, r, 0.12, white, k, 0.2)
        const count = g.low ? 6 : 12
        for (let j = 0; j < count; j++) {
          const a = (j * TAU) / count + t * 0.75
          const p = g.radial(o, a, r * (j % 2 ? 0.84 : 0.63))
          const h = 0.22 + (j % 2 ? 3 : 5) * k * t
          petal(g, p, a + 0.76, h, 0.76, Math.sqrt(k))
          if (!g.low) g.gem(p, h, 0.084, 0.18, gold, k, a)
        }
      } else if (age < 0.65) blast(g, o, 1.9, paints.little, age / 0.65, e.id)
      break
  }
}
