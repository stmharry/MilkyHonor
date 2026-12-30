import type { GameEvent } from '../sim/types.ts'
import type { Battle } from './battle.ts'

const MAX_COMBAT_CACHE = 4096
const INITIAL_CAPACITY = 32
const MAX_RETAINED_CAPACITY = 128
const damageTexts = new Array<string>(MAX_COMBAT_CACHE).fill('')
const healTexts = new Array<string>(MAX_COMBAT_CACHE).fill('')

// Older servers can send fractional amounts even to an updated client.
export function combatText(amount: number, healing: boolean) {
  const shown = Math.round(amount)
  if (!Number.isSafeInteger(shown) || shown < 1) return ''
  if (shown < MAX_COMBAT_CACHE) {
    if (healing) return healTexts[shown] || (healTexts[shown] = '+' + shown)
    return damageTexts[shown] || (damageTexts[shown] = String(shown))
  }
  return (healing ? '+' : '') + shown
}

type Bar = { x: number; y: number; w: number; h: number }
const rows = [0, -1, 1, -2, 2, -3, 3, -4, 4]
const columns = [0, 1, -1]

/** Anchor at the reported impact, never at a hidden unit or a cached world position. */
export class CombatLabels {
  private cap = INITIAL_CAPACITY
  private count = 0
  private id = new Float64Array(INITIAL_CAPACITY)
  private frameOf = new Int32Array(INITIAL_CAPACITY)
  private side = new Int8Array(INITIAL_CAPACITY)
  private crit = new Uint8Array(INITIAL_CAPACITY)
  private amount = new Float64Array(INITIAL_CAPACITY)
  private dx = new Float64Array(INITIAL_CAPACITY)
  private dy = new Float64Array(INITIAL_CAPACITY)
  private x = new Float64Array(INITIAL_CAPACITY)
  private y = new Float64Array(INITIAL_CAPACITY)
  private half = new Float64Array(INITIAL_CAPACITY)
  private alpha = new Float64Array(INITIAL_CAPACITY)
  private text = new Array<string>(INITIAL_CAPACITY).fill('')
  private color = new Array<string>(INITIAL_CAPACITY).fill('')
  private point = { x: 0, y: 0 }
  private frame = 0
  private reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')

  warm() {
    // Backing typed arrays are preallocated at INITIAL_CAPACITY.
  }

  private resizeBuffers(nextCap: number) {
    const keep = Math.min(this.count, nextCap)
    const id = new Float64Array(nextCap)
    const frameOf = new Int32Array(nextCap)
    const side = new Int8Array(nextCap)
    const crit = new Uint8Array(nextCap)
    const amount = new Float64Array(nextCap)
    const dx = new Float64Array(nextCap)
    const dy = new Float64Array(nextCap)
    const x = new Float64Array(nextCap)
    const y = new Float64Array(nextCap)
    const half = new Float64Array(nextCap)
    const alpha = new Float64Array(nextCap)
    const text = new Array<string>(nextCap).fill('')
    const color = new Array<string>(nextCap).fill('')
    if (keep > 0) {
      id.set(this.id.subarray(0, keep))
      frameOf.set(this.frameOf.subarray(0, keep))
      side.set(this.side.subarray(0, keep))
      crit.set(this.crit.subarray(0, keep))
      amount.set(this.amount.subarray(0, keep))
      dx.set(this.dx.subarray(0, keep))
      dy.set(this.dy.subarray(0, keep))
      x.set(this.x.subarray(0, keep))
      y.set(this.y.subarray(0, keep))
      half.set(this.half.subarray(0, keep))
      alpha.set(this.alpha.subarray(0, keep))
      for (let i = 0; i < keep; i++) {
        text[i] = this.text[i]
        color[i] = this.color[i]
      }
    }
    this.cap = nextCap
    this.id = id
    this.frameOf = frameOf
    this.side = side
    this.crit = crit
    this.amount = amount
    this.dx = dx
    this.dy = dy
    this.x = x
    this.y = y
    this.half = half
    this.alpha = alpha
    this.text = text
    this.color = color
  }

  private clear() {
    for (let i = 0; i < this.count; i++) {
      this.text[i] = ''
      this.color[i] = ''
    }
    this.count = 0
    if (this.cap > MAX_RETAINED_CAPACITY) this.resizeBuffers(INITIAL_CAPACITY)
  }

  private findIndex(id: number): number {
    const ids = this.id
    const n = this.count
    for (let i = 0; i < n; i++) {
      if (ids[i] === id) return i
    }
    return -1
  }

  private place(
    idx: number,
    b: Battle,
    bars: readonly Bar[] | undefined,
    rects: Float64Array | undefined,
    barCount: number,
    rise: number,
  ) {
    const side = this.side[idx]
    this.side[idx] = 0
    const isCrit = this.crit[idx] !== 0
    const half = this.half[idx]
    const baseX = this.x[idx]
    const baseY = this.y[idx]
    const stepX = side * Math.max(62, half * 2)
    const stepY = isCrit ? 36 : 31
    const maxX = b.surface.width - half
    const minY = isCrit ? 32 : 22
    const maxY = b.surface.height - (isCrit ? 4 : 0)
    const barBot = isCrit ? 4 : 2
    const barTop = (isCrit ? 32 : 18) + rise * 0.65
    const activeCount = this.count
    const sides = this.side
    const xs = this.x
    const ys = this.y
    const halves = this.half
    const crits = this.crit
    let fallback = false
    // Equal rise speeds keep the gap between numbers throughout their life.
    // Pick an offset only on arrival, so expiration never reflows a combo.
    for (let r = 0; r < rows.length; r++) {
      // A short multi-hit burst already has a few pixels of time offset.
      // Keep enough spacing to fit the next hit in a neighbouring row.
      const dy = rows[r] * stepY
      const y = baseY + dy
      if (y < minY || y > maxY) continue
      for (let col = 0; col < columns.length; col++) {
        const dx = columns[col] * stepX
        const x = baseX + dx
        if (x < half || x > maxX) continue
        let free = true
        for (let k = 0; k < activeCount; k++) {
          if (k === idx || sides[k]) continue
          if (Math.abs(x - xs[k]) < half + halves[k] && Math.abs(y - ys[k]) < (isCrit || crits[k] ? 34 : 26)) {
            free = false
            break
          }
        }
        if (!free) continue
        // Prefer a lane clear of the name and level badge as well as the
        // health bar. Leave a little headroom for the rise. In a packed
        // fight prefer readable figures over stacking them in one position.
        if (rects) {
          for (let i = 0, o = 0; i < barCount; i++, o += 4) {
            const rx = rects[o]
            if (x + half < rx || x - half > rx + rects[o + 2]) continue
            const ry = rects[o + 1]
            const rh = rects[o + 3]
            if (y + barBot < ry - 0.6 * rh || y - barTop > ry + 0.55 * rh + 2) continue
            free = false
            break
          }
        } else if (bars) {
          for (let i = 0; i < barCount; i++) {
            const bar = bars[i]
            if (x + half < bar.x || x - half > bar.x + bar.w) continue
            if (y + barBot < bar.y - 0.6 * bar.h || y - barTop > bar.y + 0.55 * bar.h + 2) continue
            free = false
            break
          }
        }
        if (!free && fallback) continue
        this.dx[idx] = dx
        this.dy[idx] = dy
        if (free) {
          xs[idx] = x
          ys[idx] = y
          return
        }
        fallback = true
      }
    }
    xs[idx] = baseX + this.dx[idx]
    ys[idx] = baseY + this.dy[idx]
  }

  private render(
    c: CanvasRenderingContext2D,
    b: Battle,
    events: GameEvent[],
    now: number,
    self: number | undefined,
    bars: readonly Bar[] | undefined,
    rects: Float64Array | undefined,
    barCount: number,
  ) {
    if (self === undefined) {
      if (this.count) this.clear()
      return
    }
    const eventCount = events.length
    if (!eventCount && !this.count) return
    const frame = ++this.frame
    const rise = this.reduced && this.reduced.matches ? 0 : 38
    for (let i = 0; i < eventCount; i++) {
      const e = events[i]
      const type = e.type
      if (type !== 'hit' && type !== 'heal') continue
      const age = now - e.time
      if (
        !(age >= 0 && age < 0.78) ||
        (e.source !== self && e.target !== self) ||
        e.target === 0 ||
        !e.amount ||
        !(e.x >= 0 && e.z >= 0 && Number.isFinite(e.x) && Number.isFinite(e.z))
      )
        continue
      const heal = type === 'heal'
      const critFlag = e.crit ? 1 : 0
      const color = heal ? '#81ffa8' : e.target === self ? '#ff987f' : critFlag ? '#ffe477' : '#fff4c7'
      let idx = this.findIndex(e.id)
      if (idx < 0 || this.amount[idx] !== e.amount || this.color[idx] !== color || this.crit[idx] !== critFlag) {
        const text = combatText(e.amount, heal)
        if (!text) continue
        if (idx < 0) {
          if (this.count >= this.cap) this.resizeBuffers(this.cap * 2)
          idx = this.count++
        }
        this.id[idx] = e.id
        this.amount[idx] = e.amount
        this.side[idx] = heal ? 1 : -1
        this.dx[idx] = 0
        this.dy[idx] = 0
        this.text[idx] = text
        this.crit[idx] = critFlag
        this.color[idx] = color
        this.half[idx] = critFlag ? 7 + text.length * 10 : 4 + text.length * 6
      }
      const p = b.screen(e, 1.5, this.point)
      this.frameOf[idx] = frame
      this.x[idx] = p.x + this.dx[idx]
      this.y[idx] = p.y + this.dy[idx] - rise * age - 9
      const alpha = (0.78 - age) * 4
      this.alpha[idx] = alpha < 1 ? alpha : 1
    }
    // Reproject every continuing hit before choosing slots for arrivals.
    const oldCount = this.count
    let write = 0
    for (let i = 0; i < oldCount; i++) {
      if (this.frameOf[i] !== frame) continue
      if (write !== i) {
        this.id[write] = this.id[i]
        this.frameOf[write] = this.frameOf[i]
        this.side[write] = this.side[i]
        this.crit[write] = this.crit[i]
        this.amount[write] = this.amount[i]
        this.dx[write] = this.dx[i]
        this.dy[write] = this.dy[i]
        this.x[write] = this.x[i]
        this.y[write] = this.y[i]
        this.half[write] = this.half[i]
        this.alpha[write] = this.alpha[i]
        this.text[write] = this.text[i]
        this.color[write] = this.color[i]
      }
      write++
    }
    for (let i = write; i < oldCount; i++) {
      this.text[i] = ''
      this.color[i] = ''
    }
    this.count = write
    if (!write) {
      if (this.cap > MAX_RETAINED_CAPACITY) this.resizeBuffers(INITIAL_CAPACITY)
      return
    }
    let normal = false,
      critical = false
    for (let i = 0; i < write; i++) {
      if (this.side[i]) this.place(i, b, bars, rects, barCount, rise)
      if (this.crit[i]) critical = true
      else normal = true
    }
    c.lineWidth = 3.3
    c.lineJoin = 'round'
    c.textAlign = 'center'
    c.textBaseline = 'bottom'
    c.strokeStyle = '#281524dc'
    if (normal) this.paint(c, 0)
    if (critical) this.paint(c, 1)
    c.globalAlpha = 1
  }

  draw(
    c: CanvasRenderingContext2D,
    b: Battle,
    events: GameEvent[],
    now: number,
    self?: number,
    bars?: readonly Bar[],
    count = bars?.length ?? 0,
  ) {
    this.render(c, b, events, now, self, bars, undefined, count)
  }

  /** Packed Float64Array [x, y, w, h] obstacle path used by Overlay. */
  drawWithRects(
    c: CanvasRenderingContext2D,
    b: Battle,
    events: GameEvent[],
    now: number,
    self: number | undefined,
    rects: Float64Array,
    count: number,
  ) {
    this.render(c, b, events, now, self, undefined, rects, count)
  }

  private paint(c: CanvasRenderingContext2D, critFlag: 0 | 1) {
    c.font = critFlag ? 'italic 900 28px system-ui' : 'italic 900 17px system-ui'
    const n = this.count
    const crits = this.crit
    const alphas = this.alpha
    const colors = this.color
    const texts = this.text
    const xs = this.x
    const ys = this.y
    let lastAlpha = -1
    let lastColor = ''
    for (let i = 0; i < n; i++) {
      if (crits[i] !== critFlag) continue
      const a = alphas[i]
      if (a !== lastAlpha) {
        lastAlpha = a
        c.globalAlpha = a
      }
      const color = colors[i]
      if (color !== lastColor) {
        lastColor = color
        c.fillStyle = color
      }
      const txt = texts[i]
      const x = xs[i]
      const y = ys[i]
      if (critFlag) {
        // A deep offset keyline and a thin copper bevel survive both pale
        // paving and bright spell effects without a shadow blur per glyph.
        c.lineWidth = 7
        c.strokeStyle = '#220f20'
        c.strokeText(txt, x, y + 1.5)
        c.lineWidth = 3
        c.strokeStyle = '#9c341a'
      }
      c.strokeText(txt, x, y)
      c.fillText(txt, x, y)
    }
  }
}
