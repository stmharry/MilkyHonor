import type { Aim } from '../bridge.ts'
import { tr, tx } from '../i18n.ts'
import { stature } from '../sim/augments.ts'
import { resizeColumn } from './label-storage.ts'
import { shutdownBounty } from '../sim/bounty.ts'
import { visible } from '../sim/maps.ts'
import { boss, building, champion, enemy, nameOf } from '../sim/units.ts'
import type { Arena, Frame, Lang, Team, Unit, Vec } from '../sim/types.ts'
import type { Battle } from './battle.ts'
import { activeSignals, drawBeacons, drawRipples, type FieldBox } from './beacons.ts'
import { FogGrid } from './fog-grid.ts'
import { StickerBubbles } from './stickers.ts'
import { CombatLabels } from './combat-labels.ts'
import { bountyWidth, canShowEmote, placeChampionRect } from './nameplates.ts'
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
export const pitch = (50 * Math.PI) / 180
const sin = Math.sin(pitch)
const offscreen = () => document.createElement('canvas').getContext('2d')!

const LEVEL_CACHE_SIZE = 32
const LEVEL_TEXT = Array.from({ length: LEVEL_CACHE_SIZE }, (_, i) => String(i))
const HAT_CACHE_SIZE = 256
const HAT_TEXT = new Array<string>(HAT_CACHE_SIZE).fill('')
const MAX_RECALL_TENTHS = 120
const INITIAL_POOL = 64
const MAX_RETAINED_POOL = 256

function levelText(level: number) {
  return (level | 0) === level && level >= 0 && level < LEVEL_CACHE_SIZE ? LEVEL_TEXT[level] : String(level)
}

function hatText(hats: number) {
  if ((hats | 0) === hats && hats >= 0 && hats < HAT_CACHE_SIZE) {
    return HAT_TEXT[hats] || (HAT_TEXT[hats] = '×' + hats)
  }
  return '×' + hats
}

function bountyText(gold: number) {
  if (gold === 120) return '+120'
  if (gold === 160) return '+160'
  if (gold === 200) return '+200'
  return '+' + gold
}

function hidden(arena: Arena, f: Frame, u: Unit, side: Team) {
  if ((u.buffs.stealth?.until ?? 0) <= f.time) return arena.brush.length > 0 && inCover(arena, f, u, side)
  return (
    f.time - u.lastAttackAt >= 1 &&
    (u.buffs.reveal?.until ?? 0) <= f.time &&
    !visible(arena, f, enemy(side), u)
  )
}

class Mist {
  private buffer = offscreen()
  private next = 0
  private painted = 0
  private misty = false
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

  /** Replace the last frame with mist in one pass. Returns false, leaving the
   * canvas untouched, when there is no mist and the caller only has to clear. */
  draw(c: CanvasRenderingContext2D, b: Battle, f: Frame, team: Team | 'full') {
    if (team === 'full') {
      this.team = undefined
      return false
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
      // A replay can seek back within the same battle.
      f.time < this.painted ||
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
      this.misty = this.grid.paintMist(f, team, this.x, this.z, w, h, this.pixels)
      if (this.misty) ctx.putImageData(this.image, 0, 0)
      this.painted = f.time
      this.next = f.time + (b.surface.low ? 0.25 : 0.15)
    }
    if (!this.misty) return false
    c.save()
    // The guard band keeps every image edge outside the canvas, so copying
    // also erases the old labels, including where the mist is transparent.
    c.globalCompositeOperation = 'copy'
    this.origin.x = this.x
    this.origin.z = this.z
    const start = b.screen(this.origin, 0, this.point)
    c.translate(start.x, start.y)
    c.scale(b.flip, b.flip)
    c.drawImage(this.buffer.canvas, 0, 0, w * px, h * px * sin)
    c.restore()
    return true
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
  private projCap = INITIAL_POOL
  private projIndex = new Int32Array(INITIAL_POOL)
  private projLayer = new Uint8Array(INITIAL_POOL)
  private projTie = new Float64Array(INITIAL_POOL)
  private projX = new Float64Array(INITIAL_POOL)
  private projY = new Float64Array(INITIAL_POOL)
  private signals: ReturnType<typeof activeSignals> = []
  private pins: (FieldBox & { below: boolean })[] = []
  private barPool: (FieldBox & { owner: NonNullable<FieldBox['hero']> })[] = []
  private bars: FieldBox[] = []
  private levelCap = INITIAL_POOL
  private levelX = new Float64Array(INITIAL_POOL)
  private levelY = new Float64Array(INITIAL_POOL)
  private levelNum = new Int32Array(INITIAL_POOL)
  private levelCount = 0
  private size = 0
  private nameFont = ''
  private levelFont = ''
  private tint?: CanvasGradient
  private shade?: CanvasGradient
  private marker = { x: 0, z: 0, start: 0 }
  private markerActive = false
  private stunText: string
  private stasisText: string
  private rootText: string
  private tauntText: string
  private fearText: string
  private recallPrefix: string
  private hiddenText: string
  private recallTenths?: string[]
  private dummyHp = NaN
  private dummyText = ''
  constructor(
    private b: Battle,
    private lang: Lang,
  ) {
    this.mist = new Mist(b.arena)
    this.stunText = tx(lang, '暈眩', 'Stunned', '晕眩')
    this.stasisText = tx(lang, '凝固', 'Stasis')
    this.rootText = tx(lang, '定身', 'Rooted')
    this.tauntText = tx(lang, '嘲諷', 'Taunted', '嘲讽')
    this.fearText = tx(lang, '恐懼', 'FEARED', '恐惧')
    this.recallPrefix = tx(lang, '回城', 'Recall') + ' '
    this.hiddenText = tx(lang, '隱蔽', 'Hidden', '隐蔽')
    this.canvas.id = 'field-ink'
    this.canvas.ariaHidden = 'true'
    b.surface.gl.domElement.after(this.canvas)
  }
  mark(p: Vec, time: number) {
    this.marker.x = p.x
    this.marker.z = p.z
    this.marker.start = time
    this.markerActive = true
  }
  private recallText(rem: number) {
    const scaled = rem * 10
    const rounded = Math.round(scaled)
    // At an exact half tenth, JS toFixed rounds the binary input, which
    // can differ from Math.round(rem * 10). Keep those cases out of the table.
    if (rounded < 0 || rounded > MAX_RECALL_TENTHS || Math.abs(scaled - rounded) >= 0.499999)
      return this.recallPrefix + rem.toFixed(1)
    const table = (this.recallTenths ??= [])
    return (table[rounded] ??= this.recallPrefix + rem.toFixed(1))
  }
  private dummyLabel(hp: number) {
    const shown = Math.ceil(hp)
    if (shown !== this.dummyHp) {
      this.dummyHp = shown
      this.dummyText = shown + ' HP'
    }
    return this.dummyText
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
  private reservedCap = INITIAL_POOL
  private reservedRects = new Float64Array(INITIAL_POOL * 4)
  private trimPools(projectedCount: number) {
    if (this.projCap > MAX_RETAINED_POOL && projectedCount <= INITIAL_POOL) this.resizeProjected(INITIAL_POOL)
    if (this.levelCap > MAX_RETAINED_POOL && projectedCount <= INITIAL_POOL) this.resizeLevels(INITIAL_POOL)
    if (this.reservedCap > MAX_RETAINED_POOL && this.occupied <= INITIAL_POOL) this.resizeReserved(INITIAL_POOL)
    if (this.barPool.length > MAX_RETAINED_POOL && this.bars.length <= INITIAL_POOL)
      this.barPool.length = INITIAL_POOL
  }
  private resizeProjected(cap: number) {
    this.projCap = cap
    this.projIndex = resizeColumn(this.projIndex, cap)
    this.projLayer = resizeColumn(this.projLayer, cap)
    this.projTie = resizeColumn(this.projTie, cap)
    this.projX = resizeColumn(this.projX, cap)
    this.projY = resizeColumn(this.projY, cap)
  }
  private resizeLevels(cap: number) {
    this.levelCap = cap
    this.levelX = resizeColumn(this.levelX, cap)
    this.levelY = resizeColumn(this.levelY, cap)
    this.levelNum = resizeColumn(this.levelNum, cap)
  }
  private resizeReserved(cap: number) {
    this.reservedCap = cap
    this.reservedRects = resizeColumn(this.reservedRects, cap * 4)
  }
  private reserveSticker = (x: number, y: number, d: number) => {
    const idx = this.occupied++
    if (idx >= this.reservedCap) this.resizeReserved(this.reservedCap * 2)
    const o = idx * 4
    const rects = this.reservedRects
    rects[o] = x
    rects[o + 1] = y + d / 2
    rects[o + 2] = d
    rects[o + 3] = d
  }
  // Keep font changes batched, but finish any badge a nearer plate can
  // cover before painting that plate. Otherwise rear digits float on top.
  private paintLevels() {
    const c = this.c
    c.font = this.levelFont
    c.fillStyle = '#fff5d2'
    c.textBaseline = 'middle'
    const lx = this.levelX
    const ly = this.levelY
    const ln = this.levelNum
    for (let i = 0; i < this.levelCount; i++) {
      c.fillText(levelText(ln[i]), lx[i], ly[i])
    }
    this.levelCount = 0
  }

  private project(labels: Label[], me?: Unit) {
    const b = this.b
    const { width: w, height: h } = b.surface
    // Only the current Battle labels are eligible. Sort the projected heads
    // once, including animated heights and camera flip. Reuse scratch slots
    // and retain indices only, so a vanished unit cannot linger in the pool.
    const targetId = me && me.hp > 0 ? b.targetId : 0
    const foe = enemy(b.team)
    let count = 0
    for (let index = 0; index < labels.length; index++) {
      const at = labels[index],
        u = at.u
      if (u.hp <= 0 || (u.x === -1 && u.z === -1)) continue
      const t = b.screen(at, at.height, this.point)
      const isHero = champion(u)
      // A tall hat can clear the top edge while the champion's feet are
      // still in view. Cull only once the whole vertical span has left.
      if (isHero && (t.x < 0 || t.x > w || t.y > h || (t.y < 0 && b.screen(at, 0, this.other).y < 0)))
        continue
      const layer = me && u.id === me.id ? 3 : isHero ? 2 : building(u) || boss(u) ? 1 : 0
      // Use the same visible, interpolated label for the feet, bar and depth tie.
      const targeted =
        u.id === targetId &&
        targetId > 0 &&
        u.kind === 'hero' &&
        u.team === foe &&
        !u.buffs.untargetable
      if (targeted) this.reticle(at)
      const tie = targeted ? targetTie : u.id
      if (count >= this.projCap) this.resizeProjected(this.projCap * 2)
      const projIndex = this.projIndex
      const projLayer = this.projLayer
      const projTie = this.projTie
      const projX = this.projX
      const projY = this.projY
      const tx = t.x
      const ty = t.y
      let j = count++
      while (j > 0) {
        const prev = j - 1
        const pl = projLayer[prev]
        if (pl < layer) break
        if (pl === layer) {
          const py = projY[prev]
          if (py < ty || (py === ty && projTie[prev] <= tie)) break
        }
        projIndex[j] = projIndex[prev]
        projLayer[j] = pl
        projTie[j] = projTie[prev]
        projX[j] = projX[prev]
        projY[j] = projY[prev]
        j = prev
      }
      projIndex[j] = index
      projLayer[j] = layer
      projTie[j] = tie
      projX[j] = tx
      projY[j] = ty
    }
    return count
  }

  private health(
    u: Unit, me: Unit | undefined, own: boolean, hero: boolean, large: boolean, targeted: boolean,
    x: number, y: number, w: number, h: number,
  ) {
    const c = this.c
    const size = this.size
    const outline = '#0b1928'
    const color = own
      ? '#73ff9a'
      : u.team === 2
        ? '#ffa950'
        : u.team === (me?.team ?? 0)
          ? '#61ccff'
          : '#ff5e58'
    if (targeted) {
      c.fillStyle = '#ffde92'
      c.fillRect(x - 2.5, y - 2.5, w + 5, h + (hero ? 8 : 5))
    }
    c.fillStyle = outline
    c.fillRect(x - 1.5, y - 1.5, w + 3, h + (hero ? 6 : 3))
    const hp = Math.max(0, Math.min(1, u.hp / u.stats.hp))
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
      c.fillRect(x, y + h + 1, w * Math.max(0, Math.min(1, u.mp / u.stats.mp)), 2.3 * size)
      const bx = x - 7 * size
      const by = y + h / 2 + 1
      c.beginPath()
      c.arc(bx, by, 9 * size, 0, tau)
      c.fillStyle = outline
      c.fill()
      c.strokeStyle = own ? '#ffde92' : color
      c.lineWidth = 1.5 * size
      c.stroke()
      const idx = this.levelCount++
      if (idx >= this.levelCap) this.resizeLevels(this.levelCap * 2)
      this.levelX[idx] = bx
      this.levelY[idx] = by
      this.levelNum[idx] = u.level
    }
  }
  private label(slot: number, u: Unit, me: Unit | undefined, f: Frame, bars?: FieldBox[]) {
    const tx = this.projX[slot]
    const ty = this.projY[slot]
    const tie = this.projTie[slot]
    const hero = champion(u),
      own = me !== undefined && me.id === u.id,
      isBoss = boss(u),
      large = building(u) || isBoss
    const c = this.c,
      b = this.b
    const size = this.size
    const w = (hero || large ? (own ? 88 : 76) : u.team === 2 ? 46 : 30) * size
    const h = (hero || large ? 6 : 3.4) * size
    // Melee training keeps both heads almost level. Anchor the target's
    // health below the reticle so the player's name and bars stay readable.
    const base = u.dummy
      ? Math.round(b.screen(u, 0, this.other).y + Math.max(26 * size, 1.52 * b.ppm * stature(u)) * sin + 22 * size)
      : Math.round(ty - (hero ? heroBarRise : 14) * size)
    const named = hero || isBoss
    const half = named ? 62 * size : w / 2 + 3
    // Clones can copy a hero's counters but carry no shutdown reward.
    const gold = u.kind === 'hero' ? shutdownBounty(u.state.streak) : 0
    let px: number, py: number, pw: number, ph: number
    if (hero) {
      if (this.occupied >= this.reservedCap) this.resizeReserved(this.reservedCap * 2)
      const o = this.occupied * 4
      const rects = this.reservedRects
      placeChampionRect(rects, o, tx, base, w, size, gold, b.surface)
      px = rects[o]
      py = rects[o + 1]
      pw = rects[o + 2]
      ph = rects[o + 3]
      const levelCount = this.levelCount
      if (levelCount > 0) {
        const pad = 10 * size
        const right = px + pw
        const top = py - heroNameRise * size
        const bottom = py + 15 * size
        const lx = this.levelX
        const ly = this.levelY
        for (let i = 0; i < levelCount; i++) {
          const bx = lx[i]
          const by = ly[i]
          if (bx + pad < px || bx - pad > right || by + pad < top || by - pad > bottom) continue
          this.paintLevels()
          c.font = this.nameFont
          c.textBaseline = 'bottom'
          break
        }
      }
    } else {
      px = tx - half
      py = base
      pw = half * 2
      ph = (named ? 32 : 17) * size
    }
    const x = Math.round(px + half - w / 2)
    const y = py
    if (x < -w || x > b.surface.width || y < 0 || y > b.surface.height + 10) return
    if (hero) this.occupied++
    else if (large) {
      if (this.occupied >= this.reservedCap) this.resizeReserved(this.reservedCap * 2)
      const o = this.occupied++ * 4
      const rects = this.reservedRects
      rects[o] = px
      rects[o + 1] = py
      rects[o + 2] = pw
      rects[o + 3] = ph
    }
    if (bars) {
      // Capture the full plate including the name and level badge.
      const top = y - (gold ? heroNameRise * size : named ? 19 * size : 2)
      const box = (this.barPool[bars.length] ??= {
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        owner: { id: 0, team: 0, x: 0, y: 0 },
        hero: undefined,
      })
      box.x = px
      box.y = top
      box.w = pw
      box.h = gold ? ph : y + h + (hero ? 9 : 3) - top
      if (u.team !== 2 && canShowEmote(u)) {
        box.owner.id = u.id
        box.owner.team = u.team
        box.owner.x = tx
        box.owner.y = Math.max(0, ty - heroPlateRise * size)
        box.hero = box.owner
      } else box.hero = undefined
      bars.push(box)
    }
    this.health(u, me, own, hero, large, tie === targetTie, x, y, w, h)
    if (named) {
      const ready = u.buffs
      const title =
        ready.stun || ready.airborne
          ? this.stunText
          : ready.stasis
            ? this.stasisText
            : ready.root
              ? this.rootText
              : ready.taunt
                ? this.tauntText
                : ready.fear && ready.fear.until > f.time
                  ? this.fearText
                  : u.recallUntil > f.time
                    ? this.recallText(u.recallUntil - f.time)
                    : own && hidden(b.arena, f, u, b.team)
                      ? this.hiddenText
                      : ''
      let value = title
      if (!value) {
        if (u.dummy) value = this.dummyLabel(u.hp)
        else {
          const names = nameOf(u)
          value = hero && !u.bot && u.name !== names[0] ? u.name : tr(this.lang, names)
        }
      }
      const hats = u.hats
      c.lineWidth = (hats ? 4 : 3) * size
      c.strokeStyle = hats ? '#051221' : '#081426d9'
      if (hats) {
        // Keep white names legible as bright brims sway through the bar.
        c.fillStyle = '#051221cc'
        c.fillRect(x + w / 2 - 56 * size, y - 18 * size, gold ? w / 2 + 56 * size : 80 * size, 17 * size)
      }
      c.fillStyle = title ? '#fff0a2' : 'white'
      const center = x + w / 2 - (gold ? 9 : hats ? 16 : 0) * size
      const limit = (gold ? 88 : hats ? 74 : 115) * size
      c.strokeText(value, center, y - 3 * size, limit)
      c.fillText(value, center, y - 3 * size, limit)
      const coinX = px + pw - (bountyWidth + 2) * size
      if (gold) {
        c.beginPath()
        c.roundRect(coinX, y - size, bountyWidth * size, 14 * size, 7 * size)
        c.fillStyle = '#382019'
        c.fill()
        c.strokeStyle = '#211622'
        c.lineWidth = 2.6 * size
        c.stroke()
        c.strokeStyle = '#f5b84e'
        c.lineWidth = size
        c.stroke()
        // A square aperture and a bright upper lip distinguish the coin from the level.
        const cx = coinX + 8 * size,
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
        c.fillText(bountyText(gold), coinX + 29.5 * size, cy, 30 * size)
        c.textBaseline = 'bottom'
      }
      if (hats) {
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
        c.fillText(hatText(hats), hx + 17 * size, hy + 5 * size, 21 * size)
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
    const d = overlayRatio(w, h, devicePixelRatio, b.surface.tier, b.surface.detail)
    // Match Three's setDrawingBufferSize rounding, including fractional DPR.
    const cw = Math.floor(w * d),
      ch = Math.floor(h * d)
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw
      canvas.height = ch
      this.shade = this.tint = undefined
    }
    c.setTransform(d, 0, 0, d, 0, 0)
    const size = Math.max(0.81, Math.min(1.26, Math.min(w / 970, h / 630)))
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
    for (let i = 0; i < INITIAL_POOL; i++) {
      this.barPool[i] ??= { x: 0, y: 0, w: 0, h: 0, owner: { id: 0, team: 0, x: 0, y: 0 }, hero: undefined }
    }
    const c = this.c
    c.save()
    c.font = this.nameFont
    c.strokeText('+0123456789', 0, 32)
    c.fillText('+0123456789', 0, 32)
    c.font = this.levelFont
    c.strokeText('+0123456789', 0, 32)
    c.fillText('+0123456789', 0, 32)
    c.font = 'italic 900 17px system-ui'
    c.strokeText('+0123456789', 0, 32)
    c.fillText('+0123456789', 0, 32)
    c.font = 'italic 900 28px system-ui'
    c.strokeText('+0123456789', 0, 32)
    c.fillText('+0123456789', 0, 32)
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
    // Rounding can extend the backing store past the last CSS pixel.
    if (!this.mist.draw(c, b, f, vision)) c.clearRect(0, 0, w + 1, h + 1)
    if (me && me.hp > 0 && me.hp < me.stats.hp * 0.26) {
      c.fillStyle = this.lowHealth(w, h)
      c.fillRect(0, 0, w, h)
    }
    if (this.markerActive) {
      const t = f.time - this.marker.start
      if (t > 0.66) this.markerActive = false
      else {
        const target = b.screen(this.marker, 0, this.point)
        const alpha = 1 - t * 1.5
        c.globalAlpha = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha
        c.beginPath()
        c.ellipse(target.x, target.y, 4 + 26 * t, 3 + 20 * t, 0, 0, tau)
        c.strokeStyle = '#a2fff3'
        c.lineWidth = 3
        c.stroke()
        c.globalAlpha = 1
      }
    }
    if (aim && me) this.target(aim, me)
    const audience = me ? b.team : vision
    const events = f.events
    let hasSignal = false
    let hasSticker = false
    for (let i = 0; i < events.length; i++) {
      const type = events[i].type
      if (type === 'signal') hasSignal = true
      else if (type === 'sticker') hasSticker = true
      if (hasSignal && hasSticker) break
    }
    let signals: ReturnType<typeof activeSignals>
    if (hasSignal) signals = activeSignals(events, f.time, audience, this.signals)
    else {
      this.signals.length = 0
      signals = this.signals
    }
    const bars = signals.length ? this.bars : undefined
    if (bars) {
      bars.length = 0
      drawRipples(c, b, signals, f.time, audience === 'full', sin, this.point)
    } else if (this.bars.length) this.bars.length = 0
    this.occupied = 0
    c.textAlign = 'center'
    c.textBaseline = 'bottom'
    c.lineJoin = 'round'
    c.font = this.nameFont
    const count = this.project(labels, me)
    const projIndex = this.projIndex
    for (let i = 0; i < count; i++) {
      this.label(i, labels[projIndex[i]].u, me, f, bars)
    }
    if (this.levelCount) this.paintLevels()
    if (bars) drawBeacons(c, b, signals, f.time, audience === 'full', this.lang, bars, this.point, this.pins)
    if (hasSticker)
      this.stickers.draw(c, b, f, labels, now, heroPlateRise * this.size, Infinity, this.reserveSticker)
    this.combat.drawWithRects(c, b, events, f.time, me?.id, this.reservedRects, this.occupied)
    if (
      this.projCap > MAX_RETAINED_POOL ||
      this.levelCap > MAX_RETAINED_POOL ||
      this.reservedCap > MAX_RETAINED_POOL ||
      this.barPool.length > MAX_RETAINED_POOL
    )
      this.trimPools(count)
  }
  dispose() {
    this.canvas.remove()
  }
}
