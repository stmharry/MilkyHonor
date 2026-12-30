import { Color } from 'three'
import { stature } from '../../sim/augments.ts'
import { shutdownBounty } from '../../sim/bounty.ts'
import { arenas, inBrush, inRiver } from '../../sim/maps.ts'
import type { Arena, Frame, Unit, Vec } from '../../sim/types.ts'
import { active } from './equipment.ts'
import { signaturePaint, type Paint } from './style.ts'
import { gold, ice, mint, TAU, white, type Ink } from './ink.ts'

const foam = new Color(0xb7fff2)
const leaf = new Color(0x9ddd42)
const sand = new Color(0xebbd80)
const bronze = new Color(0xb56919)

function bounty(g: Ink, u: Unit, now: number, bonus: number) {
  const tier = bonus / 40
  const angle = now * 1.95 + u.id * 2.4
  const r = 1.43 * stature(u)
  const o = g.at(u.x, u.z)
  // Leave the team and target rings intact inside the broken gold rim.
  for (let j = 0; j < 2; j++) {
    const a = angle + j * Math.PI
    const pulse = 0.5 + 0.5 * Math.sin(a * 3)
    g.arc(o, r + 0.025, 0.16, bronze, 0.83, 0.08, a, 2.34, 1, 0, true)
    g.arc(o, r, 0.093, gold, 1, 0.09, a, 2.34, 1, 0, true)
    if (!g.low) g.arc(o, r, 0.061, white, 0.93, 0.1, a + pulse, 1, 1, 0, true)
    const p = g.radial(o, a + 1.17, r - 0.04)
    const size = 0.105 + 0.023 * (tier - 3) + 0.046 * pulse
    g.gem(p, 0.18, size, 1.8 * size, gold, 1, a)
    if (g.low) continue
    for (let i = 0; i < tier - 2; i++) {
      const t = (now * 1.46 + 0.39 * i + 0.57 * j) % 1
      const q = g.radial(o, a + 1.17 - t * 0.82, r + 0.12 * t)
      g.gem(q, 0.2 + t * 0.81, 0.071, 0.14, gold, Math.sin(t * Math.PI), a)
    }
  }
}

type Kind = 'wake' | 'splash' | 'brush' | 'dust' | 'land'
const seconds: Record<Kind, number> = { wake: 0.46, splash: 0.46, brush: 0.61, dust: 0.31, land: 0.46 }
type Mark = Vec & { kind: Kind; at: number; angle: number }

function wake(g: Ink, m: Mark, t: number, low: boolean, s?: Paint) {
  const k = 1 - t
  const o = g.at(m.x, m.z)
  const splash = m.kind === 'splash'
  const r = (splash ? 1.88 : 1.36) * (1 - 0.6 * k * k)
  // Broken concentric crests open towards the runner. Only a landing
  // displaces water in every direction.
  const sweep = splash ? TAU : 4.12
  const a = m.angle + Math.PI - sweep / 2
  // Keep a bright lip above the wet paving and leave air between the crests.
  const gleam = 1 - t * t
  g.arc(o, r, 0.143, s?.accent ?? foam, 0.94 * gleam, 0.101, a, sweep, 0.38, 0, !splash)
  if (!low) g.arc(o, r * 0.67, 0.085, s?.base ?? ice, 0.7 * gleam, 0.094, a, sweep, 0.52, 0, !splash)
  const count = low ? 2 : splash ? 7 : 4
  for (let j = 0; j < count; j++) {
    const angle = splash ? a + (j * TAU) / count : m.angle + (j % 2 ? 1 : -1) * (1.56 + 0.29 * j)
    const q = g.radial(o, angle, r * (0.95 + 0.12 * (j % 3)))
    const h = 0.12 + (splash ? 3.2 : 1.7) * (1 + (j % 2) * 0.43) * t * k
    g.gem(q, h, 0.101 * gleam, 0.16 * gleam, j % 2 ? (s?.base ?? foam) : white, gleam, angle)
  }
}

function leaves(g: Ink, m: Mark, t: number, low: boolean, s?: Paint) {
  const wind = Math.sin(0.31 * m.x - 0.17 * m.z - 1.34 * m.at)
  const gust = Math.max(0, (wind - 0.18) / 0.82)
  const drift = t * (0.34 + gust * gust * (3 - 2 * gust))
  const center = g.at(m.x + drift, m.z - drift * 0.55)
  for (let j = 0; j < (low ? 3 : 6); j++) {
    const a = m.angle + j * 2.4
    const p = g.radial(center, a, 0.24 + t * (0.88 + (j % 3) * 0.34))
    const spin = a + t * (j % 2 ? 6 : -5)
    const h = 0.54 + (2.4 + (j % 3) * 1.2) * t * (1 - t)
    const w = 0.057 + 0.052 * Math.abs(Math.cos(spin))
    const fade = 1 - t * t
    g.ribbon(g.radial(p, spin, -0.17), p, h - 0.06, h, 0, w, s?.base ?? leaf, fade)
    g.ribbon(p, g.radial(p, spin, 0.21), h, h + 0.11, w, 0, s?.accent ?? (j % 3 ? mint : gold), fade)
  }
}

function dust(g: Ink, m: Mark, t: number, low: boolean, s?: Paint) {
  const k = 1 - t
  const o = g.at(m.x, m.z)
  const land = m.kind === 'land'
  const count = low ? 2 : land ? 6 : 3
  for (let j = 0; j < count; j++) {
    const a = m.angle + (land ? (j * TAU) / count : Math.PI + (j - 0.5 * (count - 1)) * 0.87)
    const r = (land ? 1.48 : 0.84) * (1 - 0.54 * k * k)
    const p = g.radial(o, a, r)
    const h = 0.11 + (1.1 + 0.68 * (j % 2)) * k * t
    const w = (land ? 0.23 : 0.15) * (0.6 + t)
    g.ribbon(g.radial(o, a, r - 0.31), p, 0.085, h, 0.033, w, s?.base ?? sand, 0.61 * k, 0)
    g.gem(p, h, 0.091 * k, 0.082 * k, j % 2 ? (s?.accent ?? sand) : white, 0.79 * k, a)
  }
}

function offGround(u: Unit, now: number) {
  return active(u, now, 'airborne') || (u.hero === 'frog' && u.lastSlot === 2 && now - u.lastCastAt < 0.55)
}

class Trail {
  seen = 0
  private x = 0
  private z = 0
  private angle = 0
  private moved = 0
  private brush = -1
  private airborne = false
  private dashUntil = 0
  private stepAt = 0
  private until = -Infinity
  private cursor = 0
  private readonly marks = Array.from({ length: 4 }, (): Mark => ({
    at: -Infinity,
    angle: 0,
    x: 0,
    z: 0,
    kind: 'dust',
  }))

  start(u: Unit, arena: Arena, now: number) {
    this.x = u.x
    this.z = u.z
    this.angle = Math.atan2(u.dir.z, u.dir.x)
    this.moved = this.stepAt = now
    this.brush = inBrush(arena, u)
    this.airborne = offGround(u, now)
    this.dashUntil = this.cursor = 0
    this.until = -Infinity
    for (const m of this.marks) m.at = -Infinity
  }

  private mark(u: Unit, now: number, kind: Kind) {
    const m = this.marks[this.cursor]
    this.cursor = (this.cursor + 1) % this.marks.length
    m.x = u.x
    m.z = u.z
    m.at = now
    m.angle = this.angle
    m.kind = kind
    // Safely past the longest mark in draw().
    this.until = now + 0.65
  }

  sample(u: Unit, arena: Arena, now: number, low: boolean) {
    const dx = u.x - this.x,
      dz = u.z - this.z
    const d2 = dx * dx + dz * dz
    // Never bridge a blink, return to base or large reconciliation.
    if (d2 >= 2.25 ** 2) return this.start(u, arena, now)
    const moving = d2 > 0.001
    const airborne = offGround(u, now)
    if (moving) {
      const brush = inBrush(arena, u)
      this.angle = Math.atan2(dz, dx)
      if (!airborne && brush >= 0 && brush !== this.brush) this.mark(u, now, 'brush')
      this.brush = brush
      // Dashes have no public flag. Require fast visible displacement
      // during a cast, then allow one short gap between position samples.
      const dt = Math.max(1 / 120, now - this.moved)
      if (now - u.lastCastAt < 0.75 && d2 > (dt * u.stats.speed * 1.43) ** 2) this.dashUntil = now + 0.115
      this.x = u.x
      this.z = u.z
      this.moved = now
    }
    const landing = !airborne && (this.airborne || (this.dashUntil > 0 && now >= this.dashUntil))
    this.airborne = airborne
    if (airborne || (!landing && (!moving || now < this.stepAt))) return
    // Both Classic boss pools lie on the river centerline.
    const wet = arena.mode === 'classic' && inRiver(arena, u)
    if (landing) {
      this.mark(u, now, wet ? 'splash' : 'land')
      this.dashUntil = 0
    } else if (wet) this.mark(u, now, 'wake')
    else if (this.dashUntil > now || active(u, now, 'haste') || active(u, now, 'sprint'))
      this.mark(u, now, 'dust')
    else return
    this.stepAt = now + (low ? 0.24 : this.dashUntil ? 0.095 : 0.17)
  }

  draw(g: Ink, now: number, low: boolean, s?: Paint) {
    if (now >= this.until) return
    for (let i = 0; i < this.marks.length; i++) {
      const m = this.marks[i]
      const t = (now - m.at) / seconds[m.kind]
      if (t < 0 || t >= 1) continue
      if (m.kind === 'brush') leaves(g, m, t, low, s)
      else if (m.kind === 'wake' || m.kind === 'splash') wake(g, m, t, low, s)
      else dust(g, m, t, low, s)
    }
  }
}

export class Flourishes {
  private readonly trails = new Map<number, Trail>()
  private readonly spare: Trail[] = []
  private mode?: Frame['mode']
  private team?: Unit['team']
  private tick = -1
  private time = 0
  private frame = 0

  draw(g: Ink, f: Frame, me: Unit, now: number, low: boolean): void {
    const reset =
      this.mode !== f.mode ||
      this.team !== me.team ||
      f.tick < this.tick ||
      now < this.time ||
      now - this.time > 0.25
    this.mode = f.mode
    this.team = me.team
    this.tick = f.tick
    this.time = now
    this.frame++
    let drawn = 0
    const arena = arenas[f.mode]
    if (f.winner === null) {
      for (let i = 0; i < f.units.length; i++) {
        const u = f.units[i]
        if (!u.hero || u.hp <= 0 || (u.x === -1 && u.z === -1)) continue
        if (low && u.kind === 'clone') continue
        // Rabbit is still visible during the untargetable hop. Veil
        // disappears during the execution and Fish dives under the floor.
        if (u.buffs.untargetable && (u.hero === 'veil' || u.hero === 'fish')) continue
        const bonus = shutdownBounty(u.state.streak)
        if (bonus && u.kind === 'hero') bounty(g, u, now, bonus)
        let trail = this.trails.get(u.id)
        if (!trail) {
          trail = this.spare.pop() ?? new Trail()
          this.trails.set(u.id, trail)
          trail.start(u, arena, now)
        } else if (reset) trail.start(u, arena, now)
        else trail.sample(u, arena, now, low)
        if (trail.seen !== this.frame) drawn++
        trail.seen = this.frame
        trail.draw(g, now, low, signaturePaint(u))
      }
    }
    // Even a single missing paint breaks continuity. Never draw from the
    // pool or retain a Unit reference across changes in team vision.
    if (this.trails.size === drawn) return
    for (const id of this.trails.keys()) {
      const trail = this.trails.get(id)!
      if (trail.seen === this.frame) continue
      this.trails.delete(id)
      this.spare.push(trail)
    }
  }
}
