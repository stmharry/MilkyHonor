import { Color } from 'three'
import { arenas } from '../../sim/maps.ts'
import {
  ARAM_FIRST_SHRINE,
  ARAM_SHRINE_COOLDOWN,
  FOUNTAIN_RADIUS,
  RECALL_SECONDS,
  openingGate,
} from '../../sim/rules.ts'
import type { Frame, Side, Shot, Unit, Vec, Wall, Zone } from '../../sim/types.ts'
import { TAU, crossAxes, gold, ice, ink, mint, red, white, type Ink } from './ink.ts'
import { crown, paints, style, type Paint } from './style.ts'
import { cauldron, herbalFog } from './soy.ts'
import { stink } from './mai.ts'
import { active, equipmentStatus } from './equipment.ts'

const teams = [0, 1] as const
const jade = new Color(0x00b38b)
const deepJade = new Color(0x053e42)
const opal = new Color(0xb9a0ff)

export function fountainGates(g: Ink, f: Frame, now: number) {
  const open = openingGate(f.mode)
  const release = 0.55
  // A predicted paint can lead the snapshot. Keep the wall at the playable
  // radius until the server releases it, then let the pulse animate smoothly.
  if (f.time >= open + release) return
  const t = f.time < open ? 0 : Math.max(0, now - open) / release
  if (t >= 1) return
  const fade = (1 - t) ** 2
  const r = FOUNTAIN_RADIUS + 2.4 * (1 - fade)
  const beat = Math.max(0, Math.cos(TAU * now)) ** 6
  const h = (1.45 + 0.17 * beat) * fade
  const count = g.low ? 4 : 8
  for (const team of teams) {
    const p = arenas[f.mode].bases[team]
    const { base, accent } = style(undefined, team)
    // A soft inward wash and bright foot keep the boundary visible from above.
    g.arc(p, r, 0.8 + t, base, 0.57 * fade, 0.15, 0, TAU, 0)
    g.arc(p, r, 0.14, accent, fade, 0.16)
    g.arc(p, r, 0.04, base, (0.57 + 0.17 * beat) * fade, 0.16, 0, TAU, 0.16, h)
    g.arc(p, r, 0.08, gold, fade, 0.16 + h)
    if (!g.low) {
      g.arc(p, r, 0.04, white, 0.86 * fade, 0.17)
      g.arc(p, r, 0.06, accent, 0.38 * fade, 0.16 + h, 0, TAU, 0, -0.4 * h)
    }
    for (let j = 0; j < count; j++) {
      const a = (TAU * j) / count
      const y = 0.16 + h + t * (2.2 + (j % 3))
      g.gem(g.radial(p, a, r), y, 0.13, 0.26 + 0.06 * beat, gold, fade, now * 2 + a)
      if (g.low) continue
      // Tapered glints sweep up between the gold points and scatter on release.
      const rise = (now * 0.85 + 0.38 * j) % 1
      const angle = a + 0.24 * rise
      const glow = Math.sin(Math.PI * rise) * fade
      g.arc(p, r, 0.08, accent, glow, 0.16 + h * rise, angle, 0.55, 1, 0.08, true)
      g.gem(g.radial(p, angle + 0.28, r), 0.22 + h * rise + 2 * t, 0.07, 0.14, white, glow)
    }
  }
}

// A curled blade with a pale lip. The bend stays visible from overhead.
export function petal(g: Ink, p: Vec, angle: number, y: number, size: number, alpha: number) {
  const fold = g.radial(p, angle + 0.17, size * 0.56)
  const tip = g.radial(p, angle, size)
  const h = y + size * 0.19
  g.ribbon(p, fold, y, h, 0, size * 0.29, jade, alpha)
  g.ribbon(fold, tip, h, y + size * 0.6, size * 0.29, 0, mint, alpha)
  if (!g.low) g.ribbon(p, tip, y, y + size * 0.6, size * 0.075, 0, white, 0.12 * alpha, alpha)
}

export function shrine(g: Ink, p: Vec, now: number, readyAt: number, time: number) {
  const charging = time < readyAt
  const beat = 0.5 + 0.5 * Math.sin(now * 3.5)
  const h = charging ? 0.18 : 0.84 + 0.14 * beat
  g.arc(p, 1.04, 1.04, deepJade, 0.95, 0.13, 0, TAU, 0.68)
  g.arc(p, 1.04, 0.065, gold, 0.94, 0.14)
  if (charging) {
    const interval = readyAt === ARAM_FIRST_SHRINE ? ARAM_FIRST_SHRINE : ARAM_SHRINE_COOLDOWN
    const progress = Math.max(0, Math.min(1, 1 - (readyAt - now) / interval))
    const start = -TAU / 4
    // Follow the twelve carved leaves on the bridge. Keep the cross dim
    // until the snapshot, even if the interpolated dial has filled.
    g.arc(p, 1.4, 0.32, deepJade, 0.88, 0.145)
    g.arc(p, 1.36, 0.23, mint, 0.97, 0.15, start, TAU * progress, 0.46)
    for (let j = 0; j < 12; j++) {
      const a = start + (j * TAU) / 12
      const major = j % 3 === 0
      g.ribbon(
        g.radial(p, a, 1.48),
        g.radial(p, a, major ? 1.18 : 1.32),
        0.16,
        0.16,
        major ? 0.08 : 0.045,
        0.02,
        major ? gold : white,
        major ? 1 : 0.73,
      )
    }
    g.gem(g.radial(p, start + progress * TAU, 1.25), 0.22, 0.16, 0.18, gold, 1, now * 2)
  } else {
    g.arc(p, 1.03, 0.06, mint, 0.54 + 0.14 * beat, 0.16, 0, TAU, 0, 1.13)
    const count = g.low ? 4 : 8
    for (let j = 0; j < count; j++) {
      const a = (j * TAU) / count + Math.PI / 4 + 0.1 * Math.sin(now * 1.6)
      petal(g, g.radial(p, a, 0.62), a, 0.17, 0.69 + beat * 0.13, 0.93)
      if (g.low || j % 2) continue
      const lift = (now * 0.72 + j * 0.37) % 1
      g.gem(
        g.radial(p, a + lift * 0.6, 1.12 - lift * 0.31),
        0.54 + lift,
        0.085,
        0.15,
        gold,
        Math.sin(lift * Math.PI),
        now,
      )
    }
  }
  // An inset plus sign stays readable at both camera angles and low resolution.
  for (const a of crossAxes) {
    const p1 = g.radial(p, a, 0.52)
    const p2 = g.radial(p, a, -0.52)
    g.ribbon(p1, p2, h, h, 0.21, 0.21, charging ? ink : jade, 0.97)
    g.ribbon(p1, p2, h + 0.015, h + 0.015, 0.13, 0.13, charging ? mint : white, charging ? 0.38 : 1)
  }
}

export function rune(g: Ink, p: Vec, now: number, rally = false) {
  const h = 0.82 + 0.16 * Math.sin(now * 3)
  g.arc(p, 0.85, 0.8, ink, 0.4, 0.055, 0, TAU, 0.2)
  g.arc(p, 0.85, 0.075, gold, 0.95)
  g.arc(p, 0.65, 0.09, white, 0.85, 0.08, now * 2, 4.6)
  if (rally) crown(g, p, h, 1.65, paints.mouse, 0.96, now * 1.5)
  g.gem(p, h, 0.45, 0.64, rally ? gold : mint, 1, now * 2)
  g.gem(p, h + 0.04, 0.21, 0.78, white, 0.8, -now * 2)
  for (let j = 0; j < 3; j++) g.gem(g.radial(p, now * 2 + (j * TAU) / 3, 0.55), h, 0.09, 0.13, gold, 0.95)
}

export function tell(g: Ink, p: Vec, r: number, s: Paint, hostile: boolean, progress: number) {
  const edge = hostile ? red : ice
  g.arc(p, r, r, edge, 0.24 + progress * 0.12, 0.057, 0, TAU, 0.35)
  g.arc(p, r + 0.04, 0.2, ink, 0.58)
  g.arc(p, r, 0.12, edge, 1, 0.07)
  g.arc(p, r, 0.065, white, 0.95, 0.075, -TAU / 4, TAU * progress)
  g.arc(p, r * progress, 0.28, s.accent, 0.82, 0.08, 0, TAU, 0, 0.42)
  for (let j = 0; j < 4; j++) {
    const a = (j * TAU) / 4
    g.ribbon(g.radial(p, a, r), g.radial(p, a, r - 0.48), 0.08, 0.08, 0.21, 0, edge, 1)
  }
}

const telegraphs = new Set([
  'frog-skyfall',
  'bean-dune',
  'powder-sunset',
  'fish-tide',
  'sigma-clock',
  'little-footprint',
])

export function zone(g: Ink, z: Zone, team: Side, now: number) {
  const { r, tag, until, start } = z
  if (until <= now || now < start) return
  const hostile = z.team !== team
  const age = now - start,
    t = age / (until - start)
  const fade = Math.min(1, (until - now) * 4)
  if (tag === 'soy-cauldron') return cauldron(g, z, age, t, fade, hostile)
  if (tag === 'soy-fog') return herbalFog(g, z, age, t, fade, hostile)
  if (tag === 'mai-stink') return stink(g, z, age, t, fade, hostile)
  const s = style(tag, z.team)
  const edge = hostile ? red : s.base
  if (tag === 'trickster-mine') {
    if (hostile) return
    g.arc(z, 1.15, 0.055, s.accent, 0.72, 0.08, now, TAU * Math.min(1, age / 0.6))
    g.gem(z, 0.25, 0.34, 0.32, age < 0.6 ? ink : s.base, 0.9, now)
    return
  }
  if (telegraphs.has(tag)) {
    tell(g, z, r, s, hostile, t)
    if (tag === 'little-footprint') {
      g.arc(z, r * 0.41, r, s.base, 0.5, 0.1)
      for (let j = -1; j <= 1; j++)
        g.arc(g.radial(z, -TAU / 4 + 0.64 * j, r * 0.61), r * 0.16, r, s.accent, 0.9, 0.1)
    } else if (tag === 'sigma-clock') {
      for (let j = 0; j < 12; j++) {
        const a = (TAU * j) / 12
        g.ribbon(
          g.radial(z, a, r - 0.2),
          g.radial(z, a, r - (j % 3 ? 0.49 : 0.85)),
          0.11,
          0.11,
          0.06,
          0.06,
          white,
          0.9,
        )
      }
      g.ribbon(z, g.radial(z, TAU * (t - 0.25), r * 0.8), 0.1, 0.1, 0.15, 0.04, s.accent, 1)
    } else if (tag === 'powder-sunset') {
      for (let j = 0; j < 5; j++)
        g.gem(g.radial(z, (j * TAU) / 5 + 6 * t, r * (1 - t)), 0.3 + 2 * t, 0.24, 0.37, gold, 0.94, 4 * t)
    }
    return
  }
  g.arc(z, r, r, s.base, 0.24 * fade, 0.055, 0, TAU, 0.52)
  g.arc(z, r, 0.11, edge, 0.95 * fade, 0.07)
  g.arc(z, r - 0.14, 0.06, s.accent, 0.9 * fade, 0.075, -TAU / 4, TAU * (1 - t))
  for (let j = 0; j < (g.low ? 4 : 8); j++) {
    const f = (age * 1.4 + j * 0.381) % 1,
      a = 2.4 * j + age * 0.4
    const p = g.radial(z, a, r * (0.32 + (0.52 * (j % 3)) / 2))
    const falling = tag === 'mouse-rain'
    g.gem(
      p,
      falling ? 3 * (1 - f) : 0.12 + f * 1.35,
      0.14,
      falling ? 0.11 : 0.23,
      j % 2 ? s.accent : s.base,
      Math.sin(f * Math.PI) * fade,
      now * 4,
    )
  }
}

export function wall(g: Ink, w: Wall, team: Side, now: number) {
  const a = Math.min(1, (w.until - now) * 5)
  if (a <= 0) return
  const color = w.side === team ? ice : red
  const h = (0.77 + 0.1 * Math.sin(now * 5 + w.id)) * a
  g.arc(w, w.r, w.r, color, 0.65)
  g.gem(w, h, w.r * 1.38, h, ice, 0.84, w.id)
  g.arc(w, w.r, 0.08, color, 0.84, 0.12, 0, TAU, 0.1, h * 2)
  g.gem(w, 2 * h, 0.17, 0.24, white, a, now)
}

export function projectileHead(
  shot: Shot,
  prior: Vec | undefined,
  offset: number,
  step: number,
  out: Vec = { x: 0, z: 0 },
) {
  // An early batch can put the snapshot ahead of presentation time. Interpolate
  // from the last rendered point, never behind a newly spawned shot.
  if (prior && offset < 0) {
    const t = step / (step - offset)
    out.x = prior.x + (shot.x - prior.x) * t
    out.z = prior.z + (shot.z - prior.z) * t
    return out
  }

  // A late sample may trail the last prediction. Keep forward progress
  // along the new aim line, still respecting the authoritative endpoint.
  const dx = shot.end.x - shot.x
  const dz = shot.end.z - shot.z
  const distance = Math.hypot(dx, dz)
  const progress = prior && distance ? ((prior.x - shot.x) * dx + (prior.z - shot.z) * dz) / distance : 0
  const travel = Math.max(0, progress, offset * shot.speed)
  const t = distance ? Math.min(1, travel / distance) : 0
  out.x = shot.x + dx * t
  out.z = shot.z + dz * t
  return out
}

export function projectile(g: Ink, shot: Shot, u: Unit | undefined, head: Vec, now: number) {
  const s = style(shot.tag, shot.team, u?.hero)
  const d = Math.hypot(shot.end.x - head.x, shot.end.z - head.z) || 0.01
  const tower = u?.kind === 'tower' || u?.kind === 'crystal'
  const size = tower ? 0.36 : u?.hero || shot.tag === 'rabbit-express' ? 0.23 : 0.15
  const h = tower ? 1 + Math.min(1.7, d * 0.22) : u?.hero ? 1.1 : 0.72
  const tail = g.lerp(head, shot.end, (-size * 6) / d)
  g.ribbon(tail, head, h, h, 0.02, size, s.base, 0, 0.95)
  g.ribbon(tail, head, h + 0.04, h + 0.04, 0.01, size * 0.5, white, 0, 1)
  g.gem(head, h, size * 1.34, size, s.base, 1, now * 9)
  g.gem(head, h + 0.05, size * 0.66, size, s.accent, 1)
  if (tower || shot.tag === 'rabbit-express') g.arc(head, size * 1.5, 0.08, s.accent, 1, h, now * 9, 5)
}

function recall(g: Ink, u: Unit, now: number) {
  const left = u.recallUntil - now
  const age = Math.max(0, RECALL_SECONDS - left)
  const seal = Math.min(1, age * 3.6) * Math.min(1, left * 4)
  const lift = Math.max(0, 1 - left / 0.56) ** 2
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
      g.ribbon(tip, inner, 0.13, height * (0.36 + 0.56 * pulse), 0.041, 0.016,
        j % 2 ? mint : gold, seal * (0.56 + 0.43 * lift), 0)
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

// Anchor the light to the carved pool, never to a boss pulled out of it.
function pit(g: Ink, u: Unit, now: number) {
  const sun = u.kind === 'tyrant'
  const hue = sun ? gold : opal
  for (const p of arenas.classic.camps) {
    if (p.kind !== u.kind) continue
    const pulse = 0.5 + 0.5 * Math.sin(now * 2.4)
    const spin = (sun ? 1 : -1) * now * 0.56
    g.arc(p, 2.78, 1.24, hue, 0.41 + 0.17 * pulse, 0.065, 0, TAU, 0)
    g.arc(p, 2.78, 0.062, hue, 0.89, 0.075)
    for (let j = 0; j < 4; j++) {
      const a = spin + (j * TAU) / 4
      g.arc(p, 2.58, 0.13, white, 0.84, 0.08, a, 1, 0.56, 0, true)
      if (g.low) continue
      g.arc(p, 2.7, 0.23, hue, 0.41, 0.08, a, 1, 0, 0.67 + pulse * 0.42, true)
      const lift = (0.67 * now + j * 0.38) % 1
      g.gem(g.radial(p, a + 0.5, 2.6), 0.17 + lift, 0.12, 0.23, hue, Math.sin(lift * Math.PI), a)
    }
    // Four pairs of mirrored strokes pick up the outer court's inlay.
    for (let j = 0; j < 4; j++) {
      const a = (j * TAU) / 4 + Math.PI / 4
      const tip = g.radial(p, a, sun ? 2.61 : 2.02)
      for (let sign = -1; sign <= 1; sign += 2)
        g.ribbon(
          g.radial(p, a + sign * 0.16, sun ? 2.02 : 2.61),
          tip,
          0.082,
          0.082,
          0.028,
          0.093,
          hue,
          0.51,
          1,
        )
    }
    return
  }
}

export function status(g: Ink, u: Unit, now: number) {
  if (u.hp <= 0 || (u.x === -1 && u.z === -1)) return
  if (u.kind === 'tyrant' || u.kind === 'overlord') pit(g, u, now)
  const r = u.r + 0.32,
    h = u.hero ? 2.32 : 1.6
  if (u.hero === 'veil' && (u.state.veilAmbush || u.state.veilReady > now)) {
    for (let k = 0; k < 2; k++)
      g.arc(u, r + 0.32, 0.085, ice, 0.88, 0.32, now * 5 + k * Math.PI, 1.7, 0.58, 0.24, true)
  }
  if (u.recallUntil > now) recall(g, u, now)
  const tint = equipmentStatus(g, u, now)
  const shield = u.shield > 0 && (u.shieldUntil > now || active(u, now, 'drinker'))
  if (
    shield ||
    active(u, now, 'immune') ||
    active(u, now, 'invulnerable') ||
    active(u, now, 'stasis') ||
    active(u, now, 'reduction')
  ) {
    const protectedUnit =
      active(u, now, 'stasis') || active(u, now, 'invulnerable') || active(u, now, 'immune')
    const color = protectedUnit ? gold : shield && tint ? tint : ice
    const opacity = shield || active(u, now, 'stasis') || active(u, now, 'invulnerable') ? 0.84 : 0.5
    g.arc(u, r + 0.08, 0.09, color, opacity, 0.18, 0, TAU, 0.05, 1.85)
    for (let j = 0; j < 3; j++) {
      const a = now * 2 + (j * TAU) / 3
      g.arc(u, r + 0.12, 0.12, color, opacity, 0.84, a, 1.7, 1, 0.25, true)
      g.gem(g.radial(u, a + 0.85, r + 0.1), 1, 0.12, 0.3, white, opacity)
    }
  }
  if (active(u, now, 'fear')) {
    // A broken dizzy halo trails the fleeing unit. Its heading is public,
    // even when the source of the fear is out of sight.
    const back = Math.atan2(u.dir.z, u.dir.x) + Math.PI
    const spin = now * 8
    g.arc(u, 0.74, 0.09, opal, 1, h, spin, 5.43)
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * TAU) / 3
      g.gem(g.radial(u, a, 0.68), h + 0.1 * Math.sin(a), 0.18, 0.24, opal, 1, a)
    }
    for (let side = -1; side <= 1; side += 2) {
      const p = g.radial(u, back + side * 0.55, 0.69)
      g.ribbon(p, g.radial(p, back, 0.68), h, h + 0.11, 0.1, 0, white, 1, 0)
    }
  } else if (active(u, now, 'stun') || active(u, now, 'taunt') || active(u, now, 'silence')) {
    const c = active(u, now, 'stun') ? gold : active(u, now, 'taunt') ? red : paints.cat.base
    g.arc(u, 0.7, 0.06, c, 0.95, h, now * 6, 5.4)
    for (let j = 0; j < 3; j++)
      g.gem(g.radial(u, now * 6 + (j * TAU) / 3, 0.65), h, 0.19, 0.22, c, 1, now * 6)
  } else if (active(u, now, 'revive') || (active(u, now, 'reveal') && u.buffs.reveal?.source !== u.id)) {
    g.arc(u, 0.5, 0.09, active(u, now, 'revive') ? gold : red, 1, h, now * 3, 5.3)
    g.gem(u, h, 0.18, 0.27, white, 0.98)
  }
  if (
    active(u, now, 'airborne') ||
    active(u, now, 'root') ||
    active(u, now, 'slow') ||
    active(u, now, 'untargetable')
  ) {
    const color = active(u, now, 'root') ? gold : active(u, now, 'untargetable') ? ice : paints.sigma.base
    g.arc(u, r, 0.11, color, 0.93, 0.11)
    if (active(u, now, 'root')) {
      for (let j = 0; j < 6; j++) g.gem(g.radial(u, (TAU * j) / 6, r), 0.33, 0.15, 0.45, gold, 0.94)
    } else if (active(u, now, 'airborne')) {
      const t = (now * 3) % 1
      g.arc(u, r * (1 - t * 0.35), 0.14, white, 1 - t, 0.1 + 1.5 * t)
    }
  }
  if (
    active(u, now, 'burn') ||
    active(u, now, 'poison') ||
    active(u, now, 'shred') ||
    active(u, now, 'armorShred') ||
    active(u, now, 'weaken')
  ) {
    const c = active(u, now, 'poison') ? paints.trickster.base : active(u, now, 'burn') ? red : ink
    for (let j = 0; j < 3; j++) {
      const t = (now * 1.8 + j / 3) % 1
      g.gem(g.radial(u, now + j * 2.4, r), 0.12 + t, 0.12, 0.26, c, 1 - t)
    }
  }
  const state = u.state
  if (
    u.hero &&
    (active(u, now, 'red') ||
      active(u, now, 'blue') ||
      active(u, now, 'tyrant') ||
      active(u, now, 'empower') ||
      active(u, now, 'frenzy') ||
      state.frogReady ||
      state.rabbitReady > now ||
      state.littleEcho > now)
  ) {
    const c = active(u, now, 'red')
      ? red
      : active(u, now, 'blue')
        ? ice
        : active(u, now, 'tyrant')
          ? paints.cat.base
          : gold
    g.arc(u, r + 0.16, 0.14, c, 0.95, 0.33, now * 4, 2.7, 1, 0.1, true)
    g.gem(g.radial(u, now * 4 + 2.7, r + 0.16), 0.34, 0.16, 0.18, c, 0.97)
  }
  if (u.hero) {
    // Small orbiting pips show attack cadence, keeping actor poses and
    // screen-space labels independent from the combo state.
    const charges =
      u.hero === 'rooster'
        ? state.roosterCount
        : u.hero === 'sigma' && state.sigmaAt + 1.6 > now
          ? state.sigmaBeats
          : u.hero === 'dog'
            ? state.dogBites
            : u.hero === 'rabbit' && state.recastUntil2 > now
              ? state.rabbitDashes
              : u.hero === 'bottle'
                ? state.bottleDrops
                : 0
    for (let j = 0; j < Math.min(3, charges); j++) {
      g.gem(g.radial(u, now * 2 + j * 0.62, r + 0.15), 0.69, 0.15, 0.21, paints[u.hero].accent, 0.95, now * 3)
    }
  }
  if (active(u, now, 'stealth')) {
    g.arc(u, r, 0.15, ink, 0.8, 0.16, -now * 3, 4.2, 0.08, 1.3, true)
  }
  if (u.moving && (active(u, now, 'haste') || active(u, now, 'sprint'))) {
    const c = active(u, now, 'sprint') ? ice : mint
    for (let sign = -1; sign <= 1; sign += 2) {
      const p = g.at(u.x + sign * 0.45 * u.dir.z, u.z - sign * 0.45 * u.dir.x)
      g.ribbon(p, g.at(p.x - 1.5 * u.dir.x, p.z - 1.5 * u.dir.z), 0.26, 0.15, 0.1, 0.01, c, 0.87, 0)
    }
  }
}
