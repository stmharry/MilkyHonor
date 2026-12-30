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
import { recallChannel } from './recalls.ts'
import { crown, paints, signaturePaint, style, type Paint } from './style.ts'
import { cauldron, herbalFog } from './soy.ts'
import { stink } from './mai.ts'
import { active, equipmentStatus } from './equipment.ts'

const teams = [0, 1] as const
const jade = new Color(0x00b38b)
const deepJade = new Color(0x053e42)
const opal = new Color(0xb9a0ff)
const leaf = { base: jade, accent: mint }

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
    const home = arenas[f.mode].bases[team]
    const p = g.at(home.x, home.z)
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

export function petal(g: Ink, p: Vec, angle: number, y: number, size: number, alpha: number, s?: Paint) {
  g.blade(p, angle, y, size, alpha, s ?? leaf)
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
    const sway = 0.1 * Math.sin(now * 1.6),
      size = 0.69 + beat * 0.13,
      drift = now * 0.72
    for (let j = 0; j < count; j++) {
      const a = (j * TAU) / count + Math.PI / 4 + sway
      petal(g, g.radial(p, a, 0.62), a, 0.17, size, 0.93)
      if (g.low || j % 2) continue
      const lift = (drift + j * 0.37) % 1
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
  for (let j = 0; j < crossAxes.length; j++) {
    const a = crossAxes[j]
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

export function zone(g: Ink, z: Zone, team: Side, now: number, source?: Unit) {
  const { r, tag, until, start } = z
  if (until <= now || now < start) return
  const hostile = z.team !== team
  const age = now - start,
    t = age / (until - start)
  const fade = Math.min(1, (until - now) * 4)
  if (tag === 'soy-cauldron') return cauldron(g, z, age, t, fade, hostile)
  if (tag === 'soy-fog') return herbalFog(g, z, age, t, fade, hostile)
  const s = style(tag, z.team, source?.hero, source?.signature)
  if (tag === 'mai-stink') return stink(g, z, age, t, fade, hostile, s)
  const o = g.at(z.x, z.z)
  const edge = hostile ? red : s.base
  if (tag === 'trickster-mine') {
    if (hostile) return
    g.arc(o, 1.15, 0.055, s.accent, 0.72, 0.08, now, TAU * Math.min(1, age / 0.6))
    g.gem(o, 0.25, 0.34, 0.32, age < 0.6 ? ink : s.base, 0.9, now)
    return
  }
  if (telegraphs.has(tag)) {
    if (tag === 'frog-skyfall' && s !== paints.frog) {
      for (let i = 0; i < s.rays; i++) {
        const a = (i * TAU) / s.rays + t
        g.ribbon(g.radial(o, a, r * 0.28), g.radial(o, a, r * 0.76), 0.08, 0.19, 0.27, 0, s.base, 0.86)
      }
    }
    tell(g, o, r, s, hostile, t)
    if (tag === 'little-footprint') {
      g.arc(o, r * 0.41, r, s.base, 0.5, 0.1)
      for (let j = -1; j <= 1; j++)
        g.arc(g.radial(o, -TAU / 4 + 0.64 * j, r * 0.61), r * 0.16, r, s.accent, 0.9, 0.1)
    } else if (tag === 'sigma-clock') {
      for (let j = 0; j < 12; j++) {
        const a = (TAU * j) / 12
        g.ribbon(
          g.radial(o, a, r - 0.2),
          g.radial(o, a, r - (j % 3 ? 0.49 : 0.85)),
          0.11,
          0.11,
          0.06,
          0.06,
          s === paints.sigma ? white : s.base,
          0.9,
        )
      }
      g.ribbon(o, g.radial(o, TAU * (t - 0.25), r * 0.8), 0.1, 0.1, 0.15, 0.04, s.accent, 1)
    } else if (tag === 'powder-sunset') {
      for (let j = 0; j < 5; j++)
        g.gem(g.radial(o, (j * TAU) / 5 + 6 * t, r * (1 - t)), 0.3 + 2 * t, 0.24, 0.37, gold, 0.94, 4 * t)
    }
    return
  }
  g.arc(o, r, r, s.base, 0.24 * fade, 0.055, 0, TAU, 0.52)
  g.arc(o, r, 0.11, edge, 0.95 * fade, 0.07)
  g.arc(o, r - 0.14, 0.06, s.accent, 0.9 * fade, 0.075, -TAU / 4, TAU * (1 - t))
  for (let j = 0; j < (g.low ? 4 : 8); j++) {
    const f = (age * 1.4 + j * 0.381) % 1,
      a = 2.4 * j + age * 0.4
    const p = g.radial(o, a, r * (0.32 + (0.52 * (j % 3)) / 2))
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
  const o = g.at(w.x, w.z)
  const color = w.side === team ? ice : red
  const h = (0.77 + 0.1 * Math.sin(now * 5 + w.id)) * a
  g.arc(o, w.r, w.r, color, 0.65)
  g.gem(o, h, w.r * 1.38, h, ice, 0.84, w.id)
  g.arc(o, w.r, 0.08, color, 0.84, 0.12, 0, TAU, 0.1, h * 2)
  g.gem(o, 2 * h, 0.17, 0.24, white, a, now)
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
  const s = style(shot.tag, shot.team, u?.hero, u?.signature)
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

// Anchor the light to the carved pool, never to a boss pulled out of it.
function pit(g: Ink, u: Unit, now: number) {
  const sun = u.kind === 'tyrant'
  const hue = sun ? gold : opal
  for (const camp of arenas.classic.camps) {
    if (camp.kind !== u.kind) continue
    const p = g.at(camp.x, camp.z)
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

// Most of a wave carries no buff, shield or recall, so it has nothing to draw.
function marked(u: Unit) {
  for (const _ in u.buffs) return true
  return false
}

export function status(g: Ink, u: Unit, now: number, visible?: ReadonlyMap<number, Unit>) {
  if (u.hp <= 0 || (u.x === -1 && u.z === -1)) return
  if (u.kind === 'tyrant' || u.kind === 'overlord') pit(g, u, now)
  // Skip the buff and equipment painters on bare actors. These kit cues,
  // shields and recall channels can be visible even with an empty buff map.
  const state = u.state
  const ambush = u.hero === 'veil' && (state.veilAmbush || state.veilReady > now)
  const ready = u.hero && (state.frogReady || state.rabbitReady > now || state.littleEcho > now)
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
  if (!ambush && !ready && !charges && !(u.shield > 0) && !(u.recallUntil > now) && !marked(u)) return
  const o = g.at(u.x, u.z)
  const signature = signaturePaint(u)
  const r = u.r + 0.32,
    h = u.hero ? 2.32 : 1.6
  if (ambush) {
    for (let k = 0; k < 2; k++) {
      const c = signature ? (k ? signature.base : signature.accent) : ice
      g.arc(o, r + 0.32, 0.085, c, 0.88, 0.32, now * 5 + k * Math.PI, 1.7, 0.58, 0.24, true)
    }
  }
  if (u.recallUntil > now) {
    const progress = Math.max(0, 1 - (u.recallUntil - now) / RECALL_SECONDS)
    recallChannel(g, o, u.recall ?? 'classic', progress, now)
  }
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
    const guard = u.buffs.reduction?.source === u.id && active(u, now, 'reduction') ? signature : undefined
    const color = protectedUnit ? gold : shield && tint ? tint : (guard?.base ?? ice)
    const opacity = shield || active(u, now, 'stasis') || active(u, now, 'invulnerable') ? 0.84 : 0.5
    g.arc(o, r + 0.08, 0.09, color, opacity, 0.18, 0, TAU, 0.05, 1.85)
    for (let j = 0; j < 3; j++) {
      const a = now * 2 + (j * TAU) / 3
      g.arc(o, r + 0.12, 0.12, color, opacity, 0.84, a, 1.7, 1, 0.25, true)
      g.gem(g.radial(o, a + 0.85, r + 0.1), 1, 0.12, 0.3, guard?.accent ?? white, opacity)
    }
  }
  if (active(u, now, 'fear')) {
    // A broken dizzy halo trails the fleeing unit. Its heading is public,
    // even when the source of the fear is out of sight.
    const fear = signaturePaint(visible?.get(u.buffs.fear!.source))
    const back = Math.atan2(u.dir.z, u.dir.x) + Math.PI
    const spin = now * 8
    g.arc(o, 0.74, 0.09, opal, 1, h, spin, 5.43)
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * TAU) / 3
      g.gem(g.radial(o, a, 0.68), h + 0.1 * Math.sin(a), 0.18, 0.24, fear?.base ?? opal, 1, a)
    }
    for (let side = -1; side <= 1; side += 2) {
      const p = g.radial(o, back + side * 0.55, 0.69)
      g.ribbon(p, g.radial(p, back, 0.68), h, h + 0.11, 0.1, 0, fear?.accent ?? white, 1, 0)
    }
  } else if (active(u, now, 'stun') || active(u, now, 'taunt') || active(u, now, 'silence')) {
    const c = active(u, now, 'stun') ? gold : active(u, now, 'taunt') ? red : paints.cat.base
    const stun = active(u, now, 'stun') ? signaturePaint(visible?.get(u.buffs.stun!.source)) : undefined
    g.arc(o, 0.7, 0.06, c, 0.95, h, now * 6, 5.4)
    for (let j = 0; j < 3; j++)
      g.gem(g.radial(o, now * 6 + (j * TAU) / 3, 0.65), h, 0.19, 0.22, stun?.accent ?? c, 1, now * 6)
  } else if (active(u, now, 'revive') || (active(u, now, 'reveal') && u.buffs.reveal?.source !== u.id)) {
    g.arc(o, 0.5, 0.09, active(u, now, 'revive') ? gold : red, 1, h, now * 3, 5.3)
    const reveal = !active(u, now, 'revive')
      ? signaturePaint(visible?.get(u.buffs.reveal!.source))
      : undefined
    g.gem(o, h, 0.18, 0.27, reveal?.accent ?? white, 0.98)
  }
  if (
    active(u, now, 'airborne') ||
    active(u, now, 'root') ||
    active(u, now, 'slow') ||
    active(u, now, 'untargetable')
  ) {
    const slow = active(u, now, 'slow') ? signaturePaint(visible?.get(u.buffs.slow!.source)) : undefined
    const color = active(u, now, 'root')
      ? gold
      : active(u, now, 'untargetable')
        ? ice
        : (slow?.base ?? paints.sigma.base)
    g.arc(o, r, 0.11, color, 0.93, 0.11)
    if (active(u, now, 'root')) {
      for (let j = 0; j < 6; j++) g.gem(g.radial(o, (TAU * j) / 6, r), 0.33, 0.15, 0.45, gold, 0.94)
    } else if (active(u, now, 'airborne')) {
      const t = (now * 3) % 1
      const lift = signaturePaint(visible?.get(u.buffs.airborne!.source))
      g.arc(o, r * (1 - t * 0.35), 0.14, lift?.accent ?? white, 1 - t, 0.1 + 1.5 * t)
    }
  }
  if (
    active(u, now, 'burn') ||
    active(u, now, 'poison') ||
    active(u, now, 'shred') ||
    active(u, now, 'armorShred') ||
    active(u, now, 'weaken')
  ) {
    const shred = active(u, now, 'shred') ? u.buffs.shred : u.buffs.armorShred
    const mark = shred && shred.until > now ? signaturePaint(visible?.get(shred.source)) : undefined
    const c = active(u, now, 'poison')
      ? paints.trickster.base
      : active(u, now, 'burn')
        ? red
        : (mark?.base ?? ink)
    for (let j = 0; j < 3; j++) {
      const t = (now * 1.8 + j / 3) % 1
      g.gem(g.radial(o, now + j * 2.4, r), 0.12 + t, 0.12, 0.26, c, 1 - t)
    }
  }
  if (
    u.hero &&
    (active(u, now, 'red') ||
      active(u, now, 'blue') ||
      active(u, now, 'tyrant') ||
      active(u, now, 'empower') ||
      active(u, now, 'frenzy') ||
      ready)
  ) {
    const c = active(u, now, 'red')
      ? red
      : active(u, now, 'blue')
        ? ice
        : active(u, now, 'tyrant')
          ? paints.cat.base
          : (signature?.base ?? gold)
    g.arc(o, r + 0.16, 0.14, c, 0.95, 0.33, now * 4, 2.7, 1, 0.1, true)
    const glint = c === signature?.base ? signature.accent : c
    g.gem(g.radial(o, now * 4 + 2.7, r + 0.16), 0.34, 0.16, 0.18, glint, 0.97)
  }
  if (u.hero && charges > 0) {
    // Small orbiting pips show attack cadence, keeping actor poses and
    // screen-space labels independent from the combo state.
    const hue = (signature ?? paints[u.hero]).accent
    for (let j = 0; j < Math.min(3, charges); j++) {
      g.gem(g.radial(o, now * 2 + j * 0.62, r + 0.15), 0.69, 0.15, 0.21, hue, 0.95, now * 3)
    }
  }
  if (active(u, now, 'stealth')) {
    g.arc(o, r, 0.15, ink, 0.8, 0.16, -now * 3, 4.2, 0.08, 1.3, true)
  }
  if (u.moving && (active(u, now, 'haste') || active(u, now, 'sprint'))) {
    const haste = u.buffs.haste?.source
    const owner =
      haste === u.id ? signature : haste && visible ? signaturePaint(visible.get(haste)) : undefined
    const c = active(u, now, 'sprint') ? ice : (owner?.base ?? mint)
    for (let sign = -1; sign <= 1; sign += 2) {
      const p = g.at(u.x + sign * 0.45 * u.dir.z, u.z - sign * 0.45 * u.dir.x)
      g.ribbon(p, g.at(p.x - 1.5 * u.dir.x, p.z - 1.5 * u.dir.z), 0.26, 0.15, 0.1, 0.01, c, 0.87, 0)
    }
  }
}
