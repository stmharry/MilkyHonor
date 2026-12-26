import type { Aim } from '../bridge.ts'
import { tr, tx } from '../i18n.ts'
import { inBrush } from '../sim/maps.ts'
import { clamp, dist } from '../sim/math.ts'
import { boss, building, champion, nameOf } from '../sim/units.ts'
import type { Arena, Frame, Lang, Team, Unit, Vec } from '../sim/types.ts'
import type { Battle } from './battle.ts'
import { activeSignals, drawBeacons, drawRipples, type FieldBox } from './beacons.ts'
import { FogGrid } from './fog-grid.ts'

// Older servers can send fractional amounts even to an updated client.
export function combatText(amount: number, healing: boolean) {
  const shown = Math.round(amount)
  if (!Number.isFinite(shown) || shown < 1) return ''
  return (healing ? '+' : '') + shown
}

const tau = 2 * Math.PI
export interface Label extends Vec {
  u: Unit
  height: number
}
export const pitch = (50 * Math.PI) / 180
const sin = Math.sin(pitch)
const offscreen = () => document.createElement('canvas').getContext('2d')!

class Mist {
  private buffer = offscreen()
  private next = 0
  private team?: Team
  private x = -100
  private z = -100
  private grid: FogGrid
  private image?: ImageData
  private pixels!: Uint32Array

  constructor(arena: Arena) {
    this.grid = new FogGrid(arena)
  }

  draw(c: CanvasRenderingContext2D, b: Battle, f: Frame, team: Team | 'full') {
    if (team === 'full') {
      this.team = undefined
      return
    }
    const { width, height } = b.surface
    const center = b.focus
    const px = b.ppm
    const w = Math.ceil(width / px) + 6,
      h = Math.ceil(height / (sin * px)) + 6
    if (
      this.team !== team ||
      this.next <= f.time ||
      this.image?.width !== w ||
      this.image.height !== h ||
      Math.abs(center.x - this.x - w / 2) > 1.7 ||
      Math.abs(center.z - this.z - h / 2) > 1.7
    ) {
      this.team = team
      this.x = Math.floor(center.x - w / 2)
      this.z = Math.floor(center.z - h / 2)
      const ctx = this.buffer
      if (this.image?.width !== w || this.image.height !== h) {
        ctx.canvas.width = w
        ctx.canvas.height = h
        this.image = ctx.createImageData(w, h)
        this.pixels = new Uint32Array(this.image.data.buffer)
      }
      this.grid.paint(f, team, this.x, this.z, w, h, this.pixels)
      ctx.putImageData(this.image, 0, 0)
      this.next = f.time + (b.surface.low ? 0.25 : 0.15)
    }
    c.save()
    const start = b.screen({ x: this.x, z: this.z })
    c.translate(start.x, start.y)
    c.scale(b.flip, b.flip)
    c.drawImage(this.buffer.canvas, 0, 0, w * px, h * px * sin)
    c.restore()
  }
}
export class Overlay {
  private canvas = document.createElement('canvas')
  private c = this.canvas.getContext('2d')!
  private mist: Mist
  private marker?: Vec & { start: number }
  constructor(
    private b: Battle,
    private lang: Lang,
  ) {
    this.mist = new Mist(b.arena)
    this.canvas.id = 'field-ink'
    this.canvas.ariaHidden = 'true'
    b.surface.gl.domElement.after(this.canvas)
  }
  mark(p: Vec, time: number) {
    this.marker = { ...p, start: time }
  }
  private target(a: Aim, u: Unit) {
    const b = this.b,
      c = this.c,
      o = b.screen(u),
      t = b.screen(a.center),
      r = b.ppm * a.range
    const dx = t.x - o.x,
      dy = (t.y - o.y) / sin,
      angle = Math.atan2(dy, dx)
    c.save()
    c.translate(o.x, o.y)
    c.scale(1, sin)
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.fillStyle = a.cancel ? '#ec565c23' : '#48d8ff20'
    c.fill()
    c.strokeStyle = a.cancel ? '#ff8595' : '#d7ffff'
    c.lineWidth = 1.4
    c.stroke()
    c.beginPath()
    const radius = b.ppm * a.radius
    if (a.kind === 'cone') {
      c.moveTo(0, 0)
      c.arc(0, 0, r, angle - a.radius, angle + a.radius)
      c.closePath()
    } else if (a.kind === 'line') {
      c.rotate(angle)
      c.moveTo(0, -radius)
      c.lineTo(r - radius, -radius)
      c.lineTo(r, 0)
      c.lineTo(r - radius, radius)
      c.lineTo(0, radius)
      c.closePath()
    } else {
      if (a.kind !== 'self') {
        c.moveTo(0, 0)
        c.lineTo(dx, dy)
        c.strokeStyle = '#fffdc5'
        c.lineWidth = 2
        c.setLineDash([6, 5])
        c.stroke()
        c.setLineDash([])
        c.beginPath()
      }
      c.arc(dx, dy, Math.max(13, radius), 0, tau)
    }
    c.fillStyle = a.cancel ? '#fb515d75' : '#38d2ff80'
    c.fill()
    c.lineWidth = 2.8
    c.strokeStyle = a.cancel ? '#ff8691' : '#eaffff'
    c.stroke()
    c.restore()
  }
  private reserved: { x: number; y: number; w: number; h: number }[] = []
  private label(at: Label, me: Unit | undefined, f: Frame, bars?: FieldBox[]) {
    const { u } = at,
      hero = champion(u),
      own = me?.id === u.id,
      tower = building(u),
      large = tower || boss(u)
    const c = this.c,
      b = this.b
    const t = b.screen(at, at.height)
    const size = clamp(Math.min(b.surface.width / 970, b.surface.height / 630), 0.81, 1.26)
    const w = (hero || large ? (own ? 88 : 76) : u.team === 2 ? 46 : 30) * size
    const h = (hero ? 6 : large ? 6 : 3.4) * size
    const x = Math.round(t.x - w / 2)
    let y = Math.round(t.y - (hero ? 24 : 14) * size)
    const pad = (hero ? 21 : 4) * size
    const height = (hero ? 33 : 13) * size
    const base = y
    // Reserve the local player's bar first. Stagger nearby heroes, and
    // avoid putting a minion's bar across a player name in a crowded fight.
    for (let tries = 0; tries < 5; tries++) {
      const other = this.reserved.find(
        (r) => x - pad < r.x + r.w && x + w > r.x && y < r.y + height && y > r.y - r.h,
      )
      if (!other) break
      if (!hero && !large) return
      y = Math.round(other.y - other.h - 1)
    }
    if (!own && (base - y > height * 3 || y < 8)) return
    if ((hero || large) && y > 0) this.reserved.push({ x: x - pad, y, w: w + pad + 4, h: height })
    if (hero && base !== y) {
      c.strokeStyle = '#fff6d47a'
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(t.x, y + 11)
      c.lineTo(t.x, base + 10)
      c.stroke()
    }
    if (x < -w || x > b.surface.width || y < 0 || y > b.surface.height + 10) return
    if (bars) {
      // Capture the final, staggered position including the name and level badge.
      const half = hero || boss(u) ? 62 * size : w / 2 + 2
      const top = y - (hero || boss(u) ? 19 * size : 2)
      bars.push({
        x: x + w / 2 - half,
        y: top,
        w: half * 2,
        h: y + h + (hero ? 9 : 3) - top,
        hero: u.kind === 'hero' && u.team !== 2 ? { id: u.id, team: u.team } : undefined,
      })
    }
    const outline = '#0b1928'
    const color = own
      ? '#73ff9a'
      : u.team === 2
        ? '#ffa950'
        : u.team === (me?.team ?? 0)
          ? '#61ccff'
          : '#ff5e58'
    c.fillStyle = outline
    c.fillRect(x - 1.5, y - 1.5, w + 3, h + (hero ? 6 : 3))
    const hp = clamp(u.hp / u.stats.hp, 0, 1)
    c.fillStyle = '#582e32'
    c.fillRect(x, y, w, h)
    c.fillStyle = color
    c.fillRect(x, y, w * hp, h)
    if (u.shield > 0) {
      c.fillStyle = '#fff8d3'
      const len = Math.min(1, u.shield / u.stats.hp) * w
      c.fillRect(x + Math.min(w - len, w * hp), y, len, h)
    }
    if (!hero && !large) return
    c.fillStyle = '#081c254a'
    for (let i = 1; i < 5; i++) c.fillRect(Math.round(x + (i * w) / 5), y, 1, h)
    c.textAlign = 'center'
    c.textBaseline = 'bottom'
    if (hero) {
      c.fillStyle = '#47b4ff'
      c.fillRect(x, y + h + 1, w * clamp(u.mp / u.stats.mp, 0, 1), 2.3 * size)
      c.beginPath()
      c.arc(x - 7 * size, y + h / 2 + 1, 9 * size, 0, tau)
      c.fillStyle = outline
      c.fill()
      c.strokeStyle = own ? '#ffde92' : color
      c.lineWidth = 1.5 * size
      c.stroke()
      c.font = 'bold ' + Math.round(11 * size) + 'px system-ui'
      c.fillStyle = '#fff5d2'
      c.textBaseline = 'middle'
      c.fillText(String(u.level), x - 7 * size, y + h / 2 + 1)
      c.textBaseline = 'bottom'
    }
    const ready = u.buffs
    const title =
      ready.stun || ready.airborne
        ? tx(this.lang, '暈眩', 'Stunned', '晕眩')
        : ready.stasis
          ? tx(this.lang, '凝固', 'Stasis')
          : ready.root
            ? tx(this.lang, '定身', 'Rooted')
            : ready.taunt
              ? tx(this.lang, '嘲諷', 'Taunted', '嘲讽')
              : u.recallUntil > f.time
                ? tx(this.lang, '回城', 'Recall') + ' ' + (u.recallUntil - f.time).toFixed(1)
                : own &&
                    (ready.stealth || inBrush(b.arena, u) !== -1) &&
                    !ready.reveal &&
                    f.time - u.lastAttackAt >= 1
                  ? tx(this.lang, '隱蔽', 'Hidden', '隐蔽')
                  : ''
    if (hero || boss(u)) {
      const value = title || (hero && !u.bot && u.name !== nameOf(u)[0] ? u.name : tr(this.lang, nameOf(u)))
      c.font = 'bold ' + Math.round(12 * size) + 'px system-ui, Cloudrise, sans-serif'
      c.lineJoin = 'round'
      c.lineWidth = 3 * size
      c.strokeStyle = '#081426d9'
      c.fillStyle = title ? '#fff0a2' : 'white'
      c.strokeText(value, x + w / 2, y - 3 * size, 115 * size)
      c.fillText(value, x + w / 2, y - 3 * size, 115 * size)
    }
  }
  finale(age: number) {
    const { c, canvas } = this
    const w = canvas.width,
      h = canvas.height
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, w, h)
    if (!w || !h) return
    const shade = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2)
    shade.addColorStop(0.25, 'rgba(4, 18, 37, 0)')
    shade.addColorStop(1, 'rgba(4, 18, 37, 0.57)')
    c.fillStyle = shade
    c.fillRect(0, 0, w, h)
    if (age > 2) {
      c.fillStyle = 'rgba(3, 15, 36, ' + Math.min(0.58, (age - 2) * 1.45) + ')'
      c.fillRect(0, 0, w, h)
    }
  }

  draw(
    f: Frame,
    me: Unit | undefined,
    labels: Label[],
    aim: Aim | null,
    vision: Team | 'full' = this.b.team,
  ) {
    const { b, c, canvas } = this
    const { width: w, height: h } = b.surface
    const d = Math.min(devicePixelRatio || 1, b.surface.low ? 1.25 : 2)
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d)
      canvas.height = Math.round(h * d)
    }
    c.setTransform(d, 0, 0, d, 0, 0)
    c.clearRect(0, 0, w, h)
    this.mist.draw(c, b, f, vision)
    if (me && me.hp > 0 && me.hp < me.stats.hp * 0.26) {
      const tint = c.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, Math.max(w, h) * 0.59)
      tint.addColorStop(0, '#ce102000')
      tint.addColorStop(1, '#ff150c75')
      c.fillStyle = tint
      c.fillRect(0, 0, w, h)
    }
    if (me)
      for (const { u } of labels) {
        if (!building(u) || u.team === me.team || dist(u, me) > u.stats.range + 5) continue
        const t = b.screen(u),
          r = b.ppm * (u.stats.range + me.r)
        c.beginPath()
        c.ellipse(t.x, t.y, r, r * sin, 0, 0, tau)
        c.strokeStyle = u.target === me.id ? '#ff504c' : '#ff9a6eac'
        c.lineWidth = 2
        c.stroke()
        if (u.target === me.id) {
          c.fillStyle = '#ff331b16'
          c.fill()
          const m = b.screen(me, 0.8)
          c.beginPath()
          c.moveTo(t.x, t.y)
          c.lineTo(m.x, m.y)
          c.stroke()
        }
      }
    if (this.marker) {
      const t = f.time - this.marker.start
      if (t > 0.66) this.marker = undefined
      else {
        const target = b.screen(this.marker)
        c.beginPath()
        c.ellipse(target.x, target.y, 4 + 26 * t, 3 + 20 * t, 0, 0, tau)
        c.strokeStyle = 'rgba(162,255,243,' + (1 - t * 1.5) + ')'
        c.lineWidth = 3
        c.stroke()
      }
    }
    if (aim && me) this.target(aim, me)
    const audience = me ? b.team : vision
    const signals = activeSignals(f.events, f.time, audience)
    const bars: FieldBox[] | undefined = signals.length ? [] : undefined
    if (bars) drawRipples(c, b, signals, f.time, audience === 'full', sin)
    this.reserved.length = 0
    const self = labels.find((at) => at.u.id === me?.id)
    if (self) this.label(self, me, f, bars)
    const others = labels.filter((at) => at.u.id !== me?.id && champion(at.u))
    others.sort((a, z) => b.flip * (z.z - a.z))
    for (const at of others) this.label(at, me, f, bars)
    for (const at of labels) if (!champion(at.u)) this.label(at, me, f, bars)
    if (bars) drawBeacons(c, b, signals, f.time, audience === 'full', this.lang, bars)
    if (!me) return
    for (const e of f.events) {
      const age = f.time - e.time
      if (
        age > 0.78 ||
        e.x < 0 ||
        !e.amount ||
        (e.type !== 'hit' && e.type !== 'heal') ||
        (e.source !== me.id && e.target !== me.id)
      )
        continue
      const high = e.type === 'heal',
        p = b.screen(e, 1.5)
      const x = p.x + Math.sin(e.id * 9) * 21,
        y = p.y - 38 * age - 9
      const text = combatText(e.amount, high)
      if (!text) continue
      c.globalAlpha = clamp((0.78 - age) * 4, 0, 1)
      c.lineWidth = 3.3
      c.lineJoin = 'round'
      c.font = 'italic 900 ' + (e.crit ? 24 : 17) + 'px system-ui'
      c.textAlign = 'center'
      c.strokeStyle = '#281524dc'
      c.fillStyle = high ? '#81ffa8' : e.target === me.id ? '#ff987f' : e.crit ? '#ffd169' : '#fff4c7'
      c.strokeText(text, x, y)
      c.fillText(text, x, y)
      c.globalAlpha = 1
    }
  }
  dispose() {
    this.canvas.remove()
  }
}
