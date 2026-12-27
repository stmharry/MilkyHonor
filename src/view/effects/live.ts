import { arenas } from '../../sim/maps.ts'
import { ARAM_FIRST_SHRINE, ARAM_SHRINE_COOLDOWN, FOUNTAIN_RADIUS, openingGate } from '../../sim/rules.ts'
import type { Frame, Side, Shot, Unit, Vec, Wall, Zone } from '../../sim/types.ts'
import { TAU, crossAxes, gold, ice, ink, mint, red, white, type Ink } from './ink.ts'
import { crown, paints, style, type Paint } from './style.ts'
import { cauldron, herbalFog } from './soy.ts'
import { active, equipmentStatus } from './equipment.ts'

const teams = [0, 1] as const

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

export function shrine(g: Ink, p: Vec, now: number, readyAt: number, time: number) {
  const charging = time < readyAt
  const beat = 0.5 + 0.5 * Math.sin(now * 3.5)
  const h = charging ? 0.18 : 0.75 + 0.14 * beat
  g.arc(p, 1.02, 1.02, ink, 0.64, 0.13, 0, TAU, 0.23)
  g.arc(p, 0.95, 0.09, charging ? ink : gold, 0.98, 0.14)
  if (charging) {
    const interval = readyAt === ARAM_FIRST_SHRINE ? ARAM_FIRST_SHRINE : ARAM_SHRINE_COOLDOWN
    const progress = 1 - (readyAt - time) / interval
    if (progress > 0) g.arc(p, 0.94, 0.09, mint, 0.88, 0.15, -TAU / 4, TAU * progress)
  } else {
    g.arc(p, 0.91, 0.78, mint, 0.55 + 0.14 * beat, 0.16, 0, TAU, 0.16, 0.35)
    g.arc(p, 1 + 0.15 * beat, 0.08, mint, 0.54, 0.18)
    if (!g.low)
      for (let j = 0; j < 4; j++)
        g.gem(g.radial(p, now * 0.95 + (j * TAU) / 4, 0.83), h + 0.08, 0.086, 0.16, gold, 0.95, now)
  }
  // An inset plus sign stays readable at both camera angles and low resolution.
  for (const a of crossAxes) {
    const p1 = g.radial(p, a, 0.52)
    const p2 = g.radial(p, a, -0.52)
    g.ribbon(p1, p2, h, h, 0.21, 0.21, charging ? ink : mint, 0.97)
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

export function status(g: Ink, u: Unit, now: number) {
  if (u.hp <= 0) return
  const r = u.r + 0.32,
    h = u.hero ? 2.32 : 1.6
  if (u.hero === 'veil' && (u.state.veilAmbush || u.state.veilReady > now)) {
    for (let k = 0; k < 2; k++)
      g.arc(u, r + 0.32, 0.085, ice, 0.88, 0.32, now * 5 + k * Math.PI, 1.7, 0.58, 0.24, true)
  }
  if (u.recallUntil > now) {
    g.arc(u, 1.44, 0.17, ice, 0.97)
    g.arc(u, 1.4, 0.2, ice, 0.36, 0.08, 0, TAU, 0, 4)
    for (let j = 0; j < 3; j++) {
      const phase = (now + j / 3) % 1
      g.arc(
        u,
        1.32 - 0.36 * phase,
        0.1,
        white,
        1 - phase,
        0.09 + phase * 3.8,
        now * 3 + j,
        4.6,
        1,
        0.04,
        true,
      )
      g.gem(g.radial(u, now * 4 + (j * TAU) / 3, 1.18), 0.25 + phase * 3, 0.1, 0.31, ice, 1 - phase)
    }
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
    const color = protectedUnit ? gold : shield && tint ? tint : ice
    const opacity = shield || active(u, now, 'stasis') || active(u, now, 'invulnerable') ? 0.84 : 0.5
    g.arc(u, r + 0.08, 0.09, color, opacity, 0.18, 0, TAU, 0.05, 1.85)
    for (let j = 0; j < 3; j++) {
      const a = now * 2 + (j * TAU) / 3
      g.arc(u, r + 0.12, 0.12, color, opacity, 0.84, a, 1.7, 1, 0.25, true)
      g.gem(g.radial(u, a + 0.85, r + 0.1), 1, 0.12, 0.3, white, opacity)
    }
  }
  if (active(u, now, 'stun') || active(u, now, 'taunt') || active(u, now, 'silence')) {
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
