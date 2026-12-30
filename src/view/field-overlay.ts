import type { Aim } from '../bridge.ts'
import { tr, tx } from '../i18n.ts'
import { stature } from '../sim/augments.ts'
import { shutdownBounty } from '../sim/bounty.ts'
import { visible } from '../sim/maps.ts'
import { clamp } from '../sim/math.ts'
import { boss, building, champion, enemy, nameOf } from '../sim/units.ts'
import type { Arena, Frame, Lang, Team, Unit, Vec } from '../sim/types.ts'
import type { Battle } from './battle.ts'
import { activeSignals, drawBeacons, drawRipples, type FieldBox } from './beacons.ts'
import { FogGrid } from './fog-grid.ts'
import { StickerBubbles } from './stickers.ts'
import { CombatLabels } from './combat-labels.ts'
import { bountyWidth, canShowEmote, placeChampion, type Plate } from './nameplates.ts'
import { overlayRatio } from './quality.ts'
import { inCover } from './sunlight.ts'
export { combatText } from './combat-labels.ts'

const tau = 2 * Math.PI
// The bar starts 24 units above the head. Always reserve the tallest name
// and bounty line, even when the bounty appears or disappears mid-emote.
const heroBarRise = 24
const heroNameRise = 21
const heroPlateRise = heroBarRise + heroNameRise
const targetTie = Infinity
const reticleGap = Math.PI / 9,
  arcX = Math.cos(reticleGap),
  arcY = Math.sin(reticleGap)
const dashed = [6, 5],
  solid: number[] = []
export interface Label extends Vec {
  u: Unit
  height: number
}
type Projection = { index: number; layer: number; tie: number; x: number; y: number }
export const pitch = (50 * Math.PI) / 180
const sin = Math.sin(pitch)
const offscreen = () => document.createElement('canvas').getContext('2d')!

function hidden(arena: Arena, f: Frame, u: Unit, side: Team) {
  if ((u.buffs.stealth?.until ?? 0) <= f.time) return inCover(arena, f, u, side)
  return (
    f.time - u.lastAttackAt >= 1 &&
    (u.buffs.reveal?.until ?? 0) <= f.time &&
    !visible(arena, f, enemy(side), u)
  )
}

function drawBounty(c: CanvasRenderingContext2D, x: number, y: number, size: number, gold: number) {
  c.beginPath()
  c.roundRect(x, y - size, bountyWidth * size, 14 * size, 7 * size)
  c.fillStyle = '#382019'
  c.fill()
  c.strokeStyle = '#211622'
  c.lineWidth = 2.6 * size
  c.stroke()
  c.strokeStyle = '#f5b84e'
  c.lineWidth = size
  c.stroke()
  // A square aperture and a bright upper lip distinguish the coin from the level.
  const cx = x + 8 * size,
    cy = y + 6 * size
  c.beginPath()
  c.arc(cx, cy, 5 * size, 0, tau)
  c.fillStyle = '#ffb82c'
  c.fill()
  c.beginPath()
  c.arc(cx, cy, 4.3 * size, Math.PI, 1.86 * Math.PI)
  c.strokeStyle = '#fff8bd'
  c.lineWidth = 1.5 * size
  c.stroke()
  c.fillStyle = '#85400d'
  c.fillRect(cx - 1.6 * size, cy - 1.6 * size, 3.2 * size, 3.2 * size)
  c.fillStyle = '#ffeaa1'
  c.textBaseline = 'middle'
  c.fillText('+' + gold, x + 29.5 * size, cy, 30 * size)
  c.textBaseline = 'bottom'
}

class Mist {
  private buffer = offscreen()
  private next = 0
  private team?: Team
  private x = -100
  private z = -100
  private origin = { x: 0, z: 0 }
  private point = { x: 0, y: 0 }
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
    // Two cells of feather, a half-cell for filtering and 1.7 for panning.
    const w = Math.ceil(width / px) + 9,
      h = Math.ceil(height / (sin * px)) + 9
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
      this.grid.paintMist(f, team, this.x, this.z, w, h, this.pixels)
      ctx.putImageData(this.image, 0, 0)
      this.next = f.time + (b.surface.low ? 0.25 : 0.15)
    }
    c.save()
    this.origin.x = this.x
    this.origin.z = this.z
    const start = b.screen(this.origin, 0, this.point)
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
  private combat = new CombatLabels()
  private stickers = new StickerBubbles()
  private point = { x: 0, y: 0 }
  private other = { x: 0, y: 0 }
  private projected: Projection[] = []
  private signals: ReturnType<typeof activeSignals> = []
  private pins: (FieldBox & { below: boolean })[] = []
  private barPool: (FieldBox & { owner: NonNullable<FieldBox['hero']> })[] = []
  private bars: FieldBox[] = []
  private levels: { x: number; y: number; level: number }[] = []
  private levelCount = 0
  private size = 0
  private nameFont = ''
  private levelFont = ''
  private tint?: CanvasGradient
  private shade?: CanvasGradient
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
  private reticle(at: Label) {
    const { b, c, size } = this
    const feet = b.screen(at, 0, this.other)
    const locked = at.u.id === b.lockedId
    // Clear the ground ring and keep the gaps legible even on a tiny ARAM hero.
    const r = Math.max(26 * size, 1.52 * b.ppm * stature(at.u))
    const weight = (locked ? 3.8 : 2.8) * size
    c.save()
    c.translate(feet.x, feet.y)
    c.scale(1, sin)
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.beginPath()
    for (let i = 0; i < 4; i++) {
      c.moveTo(r * arcX, r * arcY)
      c.arc(0, 0, r, reticleGap, tau / 4 - reticleGap)
      c.rotate(tau / 4)
    }
    c.strokeStyle = '#081626'
    c.lineWidth = weight + 3.4 * size
    c.stroke()
    c.strokeStyle = locked ? '#fff2b1' : '#ffcf61'
    c.lineWidth = weight
    c.stroke()

    // A portrait lock extends the four arrowheads into gold diamonds.
    const wing = (locked ? 5.5 : 4.5) * size
    c.beginPath()
    for (let i = 0; i < 4; i++) {
      c.moveTo(r - wing, 0)
      c.lineTo(r + 2 * size, -wing)
      if (locked) c.lineTo(r + 7 * size, 0)
      c.lineTo(r + 2 * size, wing)
      c.closePath()
      c.rotate(tau / 4)
    }
    c.strokeStyle = '#081626'
    c.lineWidth = 3.4 * size
    c.stroke()
    c.fillStyle = locked ? '#ffbf3e' : '#fff2b1'
    c.fill()
    c.restore()
  }
  private target(a: Aim, u: Unit) {
    const b = this.b,
      c = this.c,
      o = b.screen(u, 0, this.point),
      t = b.screen(a.center, 0, this.other),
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
        c.setLineDash(dashed)
        c.stroke()
        c.setLineDash(solid)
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
  private occupied = 0
  private reserved: Plate[] = []
  // New damage numbers can choose another path. The sticker never moves
  // to accommodate them, including during a burst of simultaneous hits.
  private reserveSticker = (x: number, y: number, d: number) => {
    const area = (this.reserved[this.occupied++] ??= { x: 0, y: 0, w: 0, h: 0 })
    area.x = x
    area.y = y + d / 2
    area.w = area.h = d
  }
  // Keep font changes batched, but finish any badge a nearer plate can
  // cover before painting that plate. Otherwise rear digits float on top.
  private paintLevels() {
    const c = this.c
    c.font = this.levelFont
    c.fillStyle = '#fff5d2'
    c.textBaseline = 'middle'
    for (let i = 0; i < this.levelCount; i++) {
      const badge = this.levels[i]
      c.fillText(String(badge.level), badge.x, badge.y)
    }
    this.levelCount = 0
  }

  private project(labels: Label[], me?: Unit) {
    const b = this.b
    const { width: w, height: h } = b.surface
    // Only the current Battle labels are eligible. Sort the projected heads
    // once, including animated heights and camera flip. Reuse scratch slots
    // and retain indices only, so a vanished unit cannot linger in the pool.
    const order = this.projected
    const targetId = me && me.hp > 0 ? b.targetId : 0
    let count = 0
    for (let index = 0; index < labels.length; index++) {
      const at = labels[index],
        u = at.u
      if (u.hp <= 0 || (u.x === -1 && u.z === -1)) continue
      const t = b.screen(at, at.height, this.point)
      // A tall hat can clear the top edge while the champion's feet are
      // still in view. Cull only once the whole vertical span has left.
      if (champion(u) && (t.x < 0 || t.x > w || t.y > h || (t.y < 0 && b.screen(at, 0, this.other).y < 0)))
        continue
      const layer = u.id === me?.id ? 3 : champion(u) ? 2 : building(u) || boss(u) ? 1 : 0
      // Use the same visible, interpolated label for the feet, bar and depth tie.
      const targeted =
        u.id === targetId &&
        targetId > 0 &&
        u.kind === 'hero' &&
        u.team === enemy(b.team) &&
        !u.buffs.untargetable
      if (targeted) this.reticle(at)
      const tie = targeted ? targetTie : u.id
      let j = count++
      const entry = (order[j] ??= { index: 0, layer: 0, tie: 0, x: 0, y: 0 })
      entry.index = index
      entry.layer = layer
      entry.tie = tie
      entry.x = t.x
      entry.y = t.y
      while (j > 0) {
        const prev = order[j - 1]
        if (prev.layer < layer) break
        if (prev.layer === layer && (prev.y < t.y || (prev.y === t.y && prev.tie <= tie))) break
        order[j--] = prev
      }
      order[j] = entry
    }
    return count
  }

  private label(t: Projection, u: Unit, me: Unit | undefined, f: Frame, bars?: FieldBox[]) {
    const hero = champion(u),
      own = me?.id === u.id,
      large = building(u) || boss(u)
    const c = this.c,
      b = this.b
    const size = this.size
    const w = (hero || large ? (own ? 88 : 76) : u.team === 2 ? 46 : 30) * size
    const h = (hero || large ? 6 : 3.4) * size
    // Melee training keeps both heads almost level. Anchor the target's
    // health below the reticle so the player's name and bars stay readable.
    const base = u.dummy
      ? Math.round(b.screen(u, 0, this.other).y + Math.max(26 * size, 1.52 * b.ppm * stature(u)) * sin + 22 * size)
      : Math.round(t.y - (hero ? heroBarRise : 14) * size)
    const named = hero || boss(u)
    const half = named ? 62 * size : w / 2 + 3
    // Clones can copy a hero's counters but carry no shutdown reward.
    const gold = u.kind === 'hero' ? shutdownBounty(u.state.streak) : 0
    const plate = (this.reserved[this.occupied] ??= { x: 0, y: 0, w: 0, h: 0 })
    if (hero) {
      placeChampion(plate, t.x, base, w, size, gold, b.surface)
      for (let i = 0; i < this.levelCount; i++) {
        const badge = this.levels[i]
        if (
          badge.x + 10 * size < plate.x ||
          badge.x - 10 * size > plate.x + plate.w ||
          badge.y + 10 * size < plate.y - heroNameRise * size ||
          badge.y - 10 * size > plate.y + 15 * size
        )
          continue
        this.paintLevels()
        c.font = this.nameFont
        c.textBaseline = 'bottom'
        break
      }
    } else {
      plate.x = t.x - half
      plate.y = base
      plate.w = half * 2
      plate.h = (named ? 32 : 17) * size
    }
    const x = Math.round(plate.x + half - w / 2)
    const y = plate.y
    if (x < -w || x > b.surface.width || y < 0 || y > b.surface.height + 10) return
    if (hero || large) this.occupied++
    if (bars) {
      // Capture the full plate including the name and level badge.
      const top = y - (gold ? heroNameRise * size : named ? 19 * size : 2)
      const box = (this.barPool[bars.length] ??= {
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        owner: { id: 0, team: 0, x: 0, y: 0 },
      })
      box.x = plate.x
      box.y = top
      box.w = plate.w
      box.h = gold ? plate.h : y + h + (hero ? 9 : 3) - top
      if (u.team !== 2 && canShowEmote(u)) {
        box.owner.id = u.id
        box.owner.team = u.team
        box.owner.x = t.x
        box.owner.y = Math.max(0, t.y - heroPlateRise * size)
        box.hero = box.owner
      } else box.hero = undefined
      bars.push(box)
    }
    const outline = '#0b1928'
    const color = own
      ? '#73ff9a'
      : u.team === 2
        ? '#ffa950'
        : u.team === (me?.team ?? 0)
          ? '#61ccff'
          : '#ff5e58'
    if (t.tie === targetTie) {
      c.fillStyle = '#ffde92'
      c.fillRect(x - 2.5, y - 2.5, w + 5, h + (hero ? 8 : 5))
    }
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
    if (hero && !u.dummy) {
      c.fillStyle = '#47b4ff'
      c.fillRect(x, y + h + 1, w * clamp(u.mp / u.stats.mp, 0, 1), 2.3 * size)
      c.beginPath()
      c.arc(x - 7 * size, y + h / 2 + 1, 9 * size, 0, tau)
      c.fillStyle = outline
      c.fill()
      c.strokeStyle = own ? '#ffde92' : color
      c.lineWidth = 1.5 * size
      c.stroke()
      const badge = (this.levels[this.levelCount++] ??= { x: 0, y: 0, level: 0 })
      badge.x = x - 7 * size
      badge.y = y + h / 2 + 1
      badge.level = u.level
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
              : ready.fear && ready.fear.until > f.time
                ? tx(this.lang, '恐懼', 'FEARED', '恐惧')
                : u.recallUntil > f.time
                  ? tx(this.lang, '回城', 'Recall') + ' ' + (u.recallUntil - f.time).toFixed(1)
                  : own && hidden(b.arena, f, u, b.team)
                    ? tx(this.lang, '隱蔽', 'Hidden', '隐蔽')
                    : ''
    if (hero || boss(u)) {
      const value = title || (u.dummy
        ? Math.ceil(u.hp) + ' HP'
        : hero && !u.bot && u.name !== nameOf(u)[0] ? u.name : tr(this.lang, nameOf(u)))
      c.lineJoin = 'round'
      c.lineWidth = (u.hats ? 4 : 3) * size
      c.strokeStyle = u.hats ? '#051221' : '#081426d9'
      if (u.hats) {
        // Keep white names legible as bright brims sway through the bar.
        c.fillStyle = '#051221cc'
        c.fillRect(x + w / 2 - 56 * size, y - 18 * size, gold ? w / 2 + 56 * size : 80 * size, 17 * size)
      }
      c.fillStyle = title ? '#fff0a2' : 'white'
      const center = x + w / 2 - (gold ? 9 : u.hats ? 16 : 0) * size
      const limit = (gold ? 88 : u.hats ? 74 : 115) * size
      c.strokeText(value, center, y - 3 * size, limit)
      c.fillText(value, center, y - 3 * size, limit)
      const coinX = plate.x + plate.w - (bountyWidth + 2) * size
      if (gold) drawBounty(c, coinX, y, size, gold)
      if (u.hats) {
        // A drawn brim keeps the counter recognizable without emoji fonts.
        const hx = gold ? coinX + 13 * size : x + w / 2 + 31 * size,
          hy = y - (gold ? 11 : 9) * size
        c.fillStyle = '#271732'
        c.fillRect(hx - 8 * size, hy - 8 * size, 37 * size, 15 * size)
        c.fillStyle = '#ffe593'
        c.fillRect(hx - 4 * size, hy - 4.5 * size, 8 * size, 7 * size)
        c.fillRect(hx - 6 * size, hy + 2 * size, 12 * size, 2 * size)
        c.fillStyle = '#f17657'
        c.fillRect(hx - 4 * size, hy, 8 * size, 2 * size)
        c.fillStyle = '#fff1b9'
        c.fillText('×' + u.hats, hx + 17 * size, hy + 5 * size, 21 * size)
      }
    }
  }
  finale(f: Frame, labels: Label[], remaining: number) {
    this.resize()
    const { c, canvas } = this
    const w = canvas.width,
      h = canvas.height
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, w, h)
    if (!w || !h) return
    if (!this.shade) {
      this.shade = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2)
      this.shade.addColorStop(0.25, 'rgba(4, 18, 37, 0)')
      this.shade.addColorStop(1, 'rgba(4, 18, 37, 0.57)')
    }
    c.fillStyle = this.shade
    c.fillRect(0, 0, w, h)
    if (remaining > 0) {
      this.resize()
      this.stickers.draw(c, this.b, f, labels, f.time, heroPlateRise * this.size, remaining)
    }
  }

  private resize() {
    const { b, c, canvas } = this
    const { width: w, height: h } = b.surface
    const d = overlayRatio(w, h, devicePixelRatio, b.surface.low, b.surface.detail)
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d)
      canvas.height = Math.round(h * d)
      this.shade = this.tint = undefined
    }
    c.setTransform(d, 0, 0, d, 0, 0)
    const size = clamp(Math.min(w / 970, h / 630), 0.81, 1.26)
    if (size !== this.size) {
      this.size = size
      this.nameFont = 'bold ' + Math.round(12 * size) + 'px system-ui, Cloudrise, sans-serif'
      this.levelFont = 'bold ' + Math.round(11 * size) + 'px system-ui'
    }
  }

  private lowHealth(w: number, h: number) {
    if (!this.tint) {
      this.tint = this.c.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, Math.max(w, h) * 0.59)
      this.tint.addColorStop(0, '#ce102000')
      this.tint.addColorStop(1, '#ff150c75')
    }
    return this.tint
  }

  /** Prime the first hit, critical and low-health warning during loading. */
  warm(): void {
    const { width, height } = this.b.surface
    if (!width || !height) return
    this.resize()
    this.lowHealth(width, height)
    for (let i = 0; i < 64; i++) {
      this.projected[i] ??= { index: 0, layer: 0, tie: 0, x: 0, y: 0 }
      this.barPool[i] ??= { x: 0, y: 0, w: 0, h: 0, owner: { id: 0, team: 0, x: 0, y: 0 } }
      this.reserved[i] ??= { x: 0, y: 0, w: 0, h: 0 }
      this.levels[i] ??= { x: 0, y: 0, level: 0 }
    }
    this.combat.warm()
    const c = this.c
    c.save()
    for (const font of [
      this.nameFont,
      this.levelFont,
      'italic 900 17px system-ui',
      'italic 900 28px system-ui',
    ]) {
      c.font = font
      c.strokeText('+0123456789', 0, 32)
      c.fillText('+0123456789', 0, 32)
    }
    c.restore()
    c.clearRect(0, 0, width, height)
  }

  draw(
    f: Frame,
    me: Unit | undefined,
    labels: Label[],
    aim: Aim | null,
    vision: Team | 'full' = this.b.team,
    now = f.time,
  ) {
    const { b, c } = this
    const { width: w, height: h } = b.surface
    this.resize()
    c.clearRect(0, 0, w, h)
    this.mist.draw(c, b, f, vision)
    if (me && me.hp > 0 && me.hp < me.stats.hp * 0.26) {
      c.fillStyle = this.lowHealth(w, h)
      c.fillRect(0, 0, w, h)
    }
    if (this.marker) {
      const t = f.time - this.marker.start
      if (t > 0.66) this.marker = undefined
      else {
        const target = b.screen(this.marker, 0, this.point)
        c.beginPath()
        c.ellipse(target.x, target.y, 4 + 26 * t, 3 + 20 * t, 0, 0, tau)
        c.strokeStyle = 'rgba(162,255,243,' + (1 - t * 1.5) + ')'
        c.lineWidth = 3
        c.stroke()
      }
    }
    if (aim && me) this.target(aim, me)
    const audience = me ? b.team : vision
    const signals = activeSignals(f.events, f.time, audience, this.signals)
    const bars = signals.length ? this.bars : undefined
    if (bars) {
      bars.length = 0
      drawRipples(c, b, signals, f.time, audience === 'full', sin, this.point)
    }
    this.occupied = 0
    c.textAlign = 'center'
    c.textBaseline = 'bottom'
    c.font = this.nameFont
    const count = this.project(labels, me)
    for (let i = 0; i < count; i++) {
      const t = this.projected[i]
      this.label(t, labels[t.index].u, me, f, bars)
    }
    if (this.levelCount) this.paintLevels()
    if (bars) drawBeacons(c, b, signals, f.time, audience === 'full', this.lang, bars, this.point, this.pins)
    if (f.events.some(e => e.type === 'sticker'))
      this.stickers.draw(c, b, f, labels, now, heroPlateRise * this.size, Infinity, this.reserveSticker)
    this.combat.draw(c, b, f.events, f.time, me?.id, this.reserved, this.occupied)
  }
  dispose() {
    this.canvas.remove()
  }
}
