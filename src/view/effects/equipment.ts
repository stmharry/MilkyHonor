import { Color } from 'three'
import type { GameEvent, Status, Unit, Vec } from '../../sim/types.ts'
import { crossAxes, gold, ice, ink, mint, red, TAU, white, type Ink } from './ink.ts'

const crimson = new Color(0xf51851)
const ember = new Color(0xff7929)
const violet = new Color(0xb27aff)
const lime = new Color(0xc6ff43)
const slashes = [-0.8, 0.8] as const
const eyelids = [-TAU / 4, TAU / 4] as const

function cross(g: Ink, p: Vec, y: number, size: number, opacity: number) {
  for (const a of crossAxes) {
    g.ribbon(g.radial(p, a, -size), g.radial(p, a, size), y, y, size * 0.32, size * 0.32, mint, opacity)
  }
}

function sunbow(g: Ink, p: Vec, t: number) {
  const k = 1 - t,
    a = -0.55,
    y = 2.1 + 0.55 * t
  const grip = g.radial(p, a, -0.8)
  const nock = g.radial(p, a, -1 + Math.min(1, t * 3) * 0.75)
  g.arc(grip, 1.5, 0.22, gold, k, y, a - 1.23, 2.46, 1, 0.08, true)
  for (let sign = -1; sign <= 1; sign += 2) {
    const tip = g.radial(grip, a + sign * 1.23, 1.5)
    g.ribbon(tip, nock, y, y, 0.04, 0.04, white, k)
    g.gem(tip, y, 0.11, 0.14, gold, k)
  }
  const flight = Math.max(0, t * 3 - 1)
  const head = g.radial(p, a, 1.1 + flight)
  g.ribbon(g.radial(nock, a, flight), head, y, y, 0.04, 0.08, white, k)
  g.ribbon(head, g.radial(head, a, 0.53), y, y, 0.27, 0, gold, k)
  g.gem(g.radial(grip, a, 1.44), y, 0.28, 0.3, gold, k, 3 * t)
}

function pulse(g: Ink, e: GameEvent, t: number, hostile: boolean) {
  const survey = e.tag === 'item-mirror_eye'
  const o = g.at(e.x, e.z)
  const r = e.radius ?? (survey ? 10 : 8)
  const k = 1 - t,
    c = survey ? ice : mint
  // Keep the actual boundary visible while the softer wave moves through it.
  g.arc(o, r, 0.095, survey && hostile ? red : c, 0.78 * k, 0.08)
  const wave = r * (1 - 0.86 * k * k)
  g.arc(o, wave, 1.12, c, 0.53 * k, 0.1, 0, TAU, 0, 0.28)
  if (!survey) {
    const n = g.low ? 3 : 6
    for (let j = 0; j < n; j++) {
      cross(g, g.radial(o, (j * TAU) / n + 0.4, wave - 0.6), 0.4 + 1.32 * t, 0.26, k)
    }
    return
  }
  // Two circular lids meet at the corners. The pupil looks across the
  // battlefield independently of any units revealed by the pulse.
  const y = 2.16 + t * 0.4
  const half = Math.acos(0.9 / 1.65)
  for (const a of eyelids) {
    g.arc(g.radial(o, a, -0.9), 1.65, 0.17, white, k, y, a - half, 2 * half, 1, 0, true)
  }
  const pupil = g.radial(o, 0, -0.55 * Math.cos(TAU * t))
  g.gem(pupil, y, 0.45, 0.08, ink, k, Math.PI / 4)
  g.arc(pupil, 0.46, 0.12, ice, k, y + 0.02)
  g.gem(pupil, y + 0.03, 0.15, 0.26, gold, k)
}

function guard(g: Ink, e: GameEvent, t: number) {
  const fiery = e.tag === 'item-fiery'
  const o = g.at(e.x, e.z)
  const c = fiery ? ember : crimson,
    k = 1 - t
  const r = (e.radius ?? 0.65) + 0.5 + 0.64 * (fiery ? t : k * k)
  g.arc(o, r, 0.18, c, k, 0.11, 0, TAU, 0, 2.2)
  const n = g.low ? 4 : 6
  for (let j = 0; j < n; j++) {
    const a = (j * TAU) / n + (fiery ? t : 0)
    const p = g.radial(o, a, r)
    const y = 0.4 + (fiery ? 1.8 * t : k)
    g.ribbon(p, g.radial(o, a, r + 0.28), y, y + 0.72, 0.28, 0, c, k)
    g.gem(p, y, 0.15, 0.33, fiery ? gold : crimson, k, a)
  }
}

function ring(g: Ink, e: GameEvent, t: number, hostile: boolean) {
  const frost = e.tag === 'item-frostgrip'
  const o = g.at(e.x, e.z)
  const r = e.radius ?? (frost ? 2.8 : 2.5)
  const k = 1 - t,
    c = frost ? ice : violet
  g.arc(o, r, 0.12, hostile ? red : c, k, 0.1)
  g.arc(o, r - 0.1, 0.65 * k, c, k, 0.12, 0, TAU, 0, 0.33)
  const n = g.low ? 4 : 6
  for (let j = 0; j < n; j++) {
    const a = (j * TAU) / n + (frost ? 0 : 1.6 * t)
    const p = g.radial(o, a, r - 0.29)
    if (frost) g.gem(p, 0.19, 0.21, 0.72 * k, ice, k, a)
    else {
      const tip = g.radial(o, a, r - 0.96)
      for (let side = -1; side <= 1; side += 2) {
        g.ribbon(g.radial(o, a + side * 0.15, r - 0.29), tip, 0.2, 0.2, 0.04, 0.1, violet, k)
      }
    }
  }
}

function link(g: Ink, e: GameEvent, t: number) {
  const k = 1 - t,
    ally = e.tag === 'item-dawnlight',
    lich = e.tag === 'item-lich'
  const o = g.at(e.x, e.z)
  // Dawnlight always shields the wearer. Other links need a visible endpoint.
  if (ally) g.arc(o, 1.1, 0.2, gold, k, 0.3 + t, -2.9, 2.66, 1, 0.32, true)
  if (!e.to) return
  const c = lich ? violet : gold
  const to = g.at(e.to.x, e.to.z)
  const head = g.lerp(o, to, 1 - k ** 4)
  g.ribbon(g.lerp(o, head, t), to, 0.98, 1.14, 0.015, ally ? 0.09 : 0.16, c, 0, k)
  g.gem(head, 1.14, 0.19, lich ? 0.43 : 0.16, c, k, 5 * t)
  if (lich) g.arc(to, 0.82 + t * 0.4, 0.17, violet, k, 1.12, t * 5, 4.7, 1, 0.24, true)
  if (ally) g.arc(to, 1.1, 0.2, gold, k, 0.3 + t, -2.9, 2.66, 1, 0.32, true)
}

function cut(g: Ink, e: GameEvent, t: number) {
  const venom = e.tag === 'item-venom',
    k = 1 - t
  const o = g.at(e.x, e.z)
  for (const a of slashes) {
    g.ribbon(g.radial(o, a, -1), g.radial(o, a, 1), 1.54, 0.42, 0.22 * k, 0.03, venom ? lime : crimson, k)
    if (venom) g.gem(g.radial(o, a, 0.84), 0.55 - t * 0.3, 0.14, 0.2, lime, k)
  }
}

function orbit(g: Ink, e: GameEvent, t: number) {
  const shadow = e.tag === 'item-shadow',
    k = 1 - t
  const o = g.at(e.x, e.z)
  for (let i = 0; i < 2; i++) {
    const a = 3 * t + Math.PI * i
    const r = 0.92 + k * 0.61
    g.arc(o, r, 0.35, shadow ? ink : violet, k, 0.5 + t, a, 2.6, 1, 0.27, true)
    g.gem(g.radial(o, a + 2.1, r), 0.64 + t, 0.17, 0.27, shadow ? crimson : white, k)
  }
}

function shards(g: Ink, e: GameEvent, t: number) {
  const burn = e.tag === 'item-blazing',
    k = 1 - t
  const o = g.at(e.x, e.z)
  for (let j = -1; j <= 1; j++) {
    const p = g.radial(o, 2.25 * j + e.id, (e.radius ?? 0.65) + t * 0.35)
    const y = burn ? 0.28 + 1.4 * t : 0.22 + k * k
    g.gem(p, y, 0.18 * k, burn ? 0.34 : 0.64, burn ? ember : ice, k, j + t)
    g.ribbon(p, g.radial(p, j, 0.25), y, y + 0.66, 0.16 * k, 0, burn ? gold : white, k)
  }
}

function moon(g: Ink, p: Vec, t: number) {
  const y = 1.94 + t,
    k = 1 - t
  g.arc(p, 0.84, 0.45, gold, k, y, 0.4, 4.3, 1, 0, true)
  g.gem(g.radial(p, -0.66, 0.52), y, 0.17, 0.26, ice, k, t * 4)
}

function chalice(g: Ink, p: Vec, t: number) {
  cross(g, g.radial(p, 0, 0.87), 0.6 + t, 0.22, 1 - t)
}

// Inward motion distinguishes a drain from an outgoing attack. The plate
// shows its exact radius without drawing lines to enemies in brush.
function drain(g: Ink, e: GameEvent, t: number, hostile: boolean) {
  const plate = e.tag === 'item-leechplate',
    k = 1 - t
  const o = g.at(e.x, e.z)
  const r = plate ? (e.radius ?? 3.2) : 1.8
  const n = plate ? 4 : 2
  if (plate) g.arc(o, r, 0.11, hostile ? red : mint, 0.78 * k, 0.09)
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n + 0.55 * t
    const p = g.radial(o, a, 0.4 + (r - 0.65) * k)
    g.ribbon(g.radial(o, a - 0.18, r - 0.1), p, 0.15, 0.3 + t, 0.02, 0.19, crimson, 0.15 * k, k)
    g.gem(p, 0.3 + t, 0.15, 0.28, plate ? mint : gold, k)
  }
}

function feast(g: Ink, e: GameEvent, t: number) {
  const claw = e.tag === 'item-fang',
    k = 1 - t
  const o = g.at(e.x, e.z)
  for (let i = -1; i <= 1; i++) {
    const a = claw ? -0.55 : (i * TAU) / 3 + t
    const p = claw ? g.radial(o, 1, 0.28 * i) : o
    g.arc(p, 0.97 + k * 0.4, 0.23, claw ? crimson : gold, k, 0.25 + t, a - 0.83, 1.66, 1, 0.43, true)
    if (!claw) cross(g, g.radial(o, a, 0.95), 0.8 + t, 0.18, k)
  }
}

function drops(g: Ink, e: GameEvent, t: number) {
  const cup = e.tag === 'item-cauldron',
    shield = e.tag === 'item-drinker',
    k = 1 - t
  const o = g.at(e.x, e.z)
  const tint = cup ? mint : shield ? crimson : violet
  const r = shield ? 1.1 : 0.8 + 0.25 * k
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3 + (cup ? 0.25 : 2) * t
    const y = 0.24 + (cup ? 1.35 : 0.75) * t
    g.arc(o, r, 0.18, tint, k, y, a - 0.8, 1.6, 0.3, shield ? 1 : 0.08, true)
    const p = g.radial(o, a, r - 0.1)
    if (cup) cross(g, p, y + 0.45, 0.18, k)
    else g.gem(p, y + 0.32, 0.14, 0.24, shield ? white : mint, k, a)
  }
}

type Burst = (g: Ink, e: GameEvent, t: number, hostile: boolean) => void
const bursts = {
  'item-drinker': [0.42, drops],
  'item-siphon': [0.34, drain],
  'item-fang': [0.28, feast],
  'item-cauldron': [0.48, drops],
  'item-nectar': [0.33, drops],
  'item-leechplate': [0.46, drain],
  'item-vampblade': [0.55, feast],
  'item-sunbow': [0.54, sunbow],
  'item-bloodrage': [0.48, guard],
  'item-spring': [0.68, pulse],
  'item-mirror_eye': [0.72, pulse],
  'item-frostgrip': [0.42, ring],
  'item-runeblade': [0.36, ring],
  'item-goldblade': [0.22, link],
  'item-lich': [0.31, link],
  'item-dawnlight': [0.42, link],
  'item-punish': [0.3, cut],
  'item-venom': [0.3, cut],
  'item-shadow': [0.32, orbit],
  'item-twilight': [0.38, orbit],
  'item-frostspear': [0.27, shards],
  'item-blazing': [0.36, shards],
  'item-fiery': [0.44, guard],
  'item-longnight': [0.57, moon],
  'item-chalice': [0.32, chalice],
} satisfies Record<string, [seconds: number, draw: Burst]>

export function hasEquipmentBurst(tag?: string): tag is keyof typeof bursts {
  return !!tag && Object.hasOwn(bursts, tag)
}

export function equipmentBurst(g: Ink, e: GameEvent, age: number, hostile: boolean) {
  if (!hasEquipmentBurst(e.tag)) return false
  const [duration, draw] = bursts[e.tag]
  if (age >= 0 && age < duration) draw(g, e, age / duration, hostile)
  return true
}

// Leave the center above a unit free for control and reveal markers. The
// returned tint reuses the existing shield geometry only while it has HP.
export function active(u: Unit, now: number, key: Status) {
  return (u.buffs[key]?.until ?? 0) > now
}
export function equipmentStatus(g: Ink, u: Unit, now: number) {
  const r = u.r + 0.32
  const o = g.at(u.x, u.z)
  if (active(u, now, 'grievous')) {
    const mark = g.radial(o, 0, r)
    const y = u.hero ? 1.65 : 1.1
    for (const a of slashes) {
      const from = g.radial(mark, a, -0.38),
        to = g.radial(mark, a, 0.38)
      g.ribbon(from, to, y, y, 0.13, 0.13, ink, 0.86)
      g.ribbon(from, to, y, y, 0.075, 0.075, crimson, 1)
    }
  }
  if (!u.hero) return
  if (active(u, now, 'nectar')) {
    for (let i = 0; i < u.buffs.nectar!.value; i++)
      g.gem(g.radial(o, -0.56 + 0.35 * i, r + 0.13), 0.36, 0.12, 0.21, violet, 0.9)
  }
  if (active(u, now, 'fang') && u.moving) {
    const back = Math.atan2(u.dir.z, u.dir.x) + Math.PI
    for (let sign = -1; sign <= 1; sign += 2) {
      const a = back + sign * 0.38
      g.ribbon(g.radial(o, a, r), g.radial(o, a, r + 0.85), 0.38, 0.13, 0.14, 0, crimson, 0.93, 0.1)
    }
  }
  if (active(u, now, 'sunbow')) {
    const a = Math.atan2(u.dir.z, u.dir.x)
    g.arc(o, r + 0.33, 0.17, gold, 0.92, 0.48, a - 1, 2, 1, 0, true)
    g.ribbon(g.radial(o, a, r + 0.23), g.radial(o, a, r + 0.72), 0.48, 0.48, 0.21, 0, gold, 0.98)
    // A short tick on the attack perimeter keeps the rest of the lane clear.
    g.arc(o, u.stats.range, 0.085, gold, 0.64, 0.09, a - 0.28, 0.56, 1, 0, true)
  }
  if (active(u, now, 'shadow')) {
    for (let i = 0; i < 2; i++) {
      const a = now * 7 + Math.PI * i
      g.arc(o, r + 0.15, 0.2, ink, 0.9, 0.51, a, 1.5, 1, 0.18, true)
      g.gem(g.radial(o, a + 1.15, r + 0.1), 0.6, 0.12, 0.17, crimson, 0.9)
    }
  }
  if (active(u, now, 'twilight')) {
    const fraction = (u.buffs.twilight?.value ?? 0) / 8
    g.arc(o, r + 0.22, 0.12, violet, 0.84, 0.14, Math.PI, 2.4 * fraction)
    g.gem(g.radial(o, Math.PI + 2.4 * fraction, r + 0.16), 0.22, 0.13, 0.2, violet, 0.92)
  }
  // One small foot mark per aura recipient. Never point at the aura source.
  if (active(u, now, 'polar'))
    g.gem(g.radial(o, 1.25, r), 0.19, 0.12, 0.18, ice, 0.57 + 0.18 * Math.sin(now * 5))
  if (active(u, now, 'banner')) g.gem(g.radial(o, 1.89, r), 0.19, 0.16, 0.12, gold, 0.71)
  const rage = active(u, now, 'bloodrage'),
    fiery = active(u, now, 'fiery')
  if (rage || fiery) {
    for (let sign = -1; sign <= 1; sign += 2) {
      const p = g.radial(o, 0, sign * r)
      if (rage) g.gem(p, 0.59, 0.2, 0.41, crimson, 0.91)
      if (fiery) {
        const f = (now * 2 + 0.25 + sign * 0.25) % 1
        g.gem(p, 0.26 + f, 0.15, 0.31, ember, 1 - f)
      }
    }
    return rage ? crimson : ember
  }
  if (active(u, now, 'drinker')) return crimson
}
