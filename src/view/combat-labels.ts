import type { GameEvent } from '../sim/types.ts'
import type { Battle } from './battle.ts'

// Older servers can send fractional amounts even to an updated client.
export function combatText(amount: number, healing: boolean) {
  const shown = Math.round(amount)
  if (!Number.isSafeInteger(shown) || shown < 1) return ''
  return (healing ? '+' : '') + shown
}

type NumberPath = {
  id: number
  frame: number
  amount: number
  side: number
  dx: number
  dy: number
  x: number
  y: number
  half: number
  text: string
  color: string
  crit: boolean
  alpha: number
}

const numberPath = (): NumberPath => ({
  id: 0,
  frame: 0,
  amount: 0,
  side: 0,
  dx: 0,
  dy: 0,
  x: 0,
  y: 0,
  half: 0,
  text: '',
  color: '',
  crit: false,
  alpha: 0,
})

type Bar = { x: number; y: number; w: number; h: number }
const rows = [0, -1, 1, -2, 2, -3, 3, -4, 4]
const columns = [0, 1, -1]

/** Anchor at the reported impact, never at a hidden unit or a cached world position. */
export class CombatLabels {
  private paths = new Map<number, NumberPath>()
  private spare: NumberPath[] = []
  warm() {
    while (this.spare.length < 32) this.spare.push(numberPath())
  }
  private point = { x: 0, y: 0 }
  private frame = 0
  private reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')

  private place(path: NumberPath, b: Battle, bars: readonly Bar[] | undefined, count: number, rise: number) {
    const side = path.side
    path.side = 0
    let fallback = false
    // Equal rise speeds keep the gap between numbers throughout their life.
    // Pick an offset only on arrival, so expiration never reflows a combo.
    for (const row of rows) {
      for (const column of columns) {
        const dx = side * column * Math.max(62, path.half * 2)
        // A short multi-hit burst already has a few pixels of time offset.
        // Keep enough spacing to fit the next hit in a neighbouring row.
        const dy = row * (path.crit ? 36 : 31)
        const x = path.x + dx,
          y = path.y + dy
        if (
          x < path.half ||
          x > b.surface.width - path.half ||
          y < (path.crit ? 32 : 22) ||
          y > b.surface.height - (path.crit ? 4 : 0)
        )
          continue
        let free = true
        for (const other of this.paths.values()) {
          if (other === path || other.side || other.frame !== this.frame) continue
          if (
            Math.abs(x - other.x) < path.half + other.half &&
            Math.abs(y - other.y) < (path.crit || other.crit ? 34 : 26)
          ) {
            free = false
            break
          }
        }
        if (!free) continue
        // Prefer a lane clear of the name and level badge as well as the
        // health bar. Leave a little headroom for the rise. In a packed
        // fight prefer readable figures over stacking them in one position.
        if (bars) {
          for (let i = 0; i < count; i++) {
            const bar = bars[i]
            if (x + path.half < bar.x || x - path.half > bar.x + bar.w) continue
            if (
              y + (path.crit ? 4 : 2) < bar.y - 0.6 * bar.h ||
              y - (path.crit ? 32 : 18) - rise * 0.65 > bar.y + 0.55 * bar.h + 2
            )
              continue
            free = false
            break
          }
        }
        if (!free && fallback) continue
        path.dx = dx
        path.dy = dy
        if (free) {
          path.x = x
          path.y = y
          return
        }
        fallback = true
      }
    }
    path.x += path.dx
    path.y += path.dy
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
    if (self === undefined) {
      for (const path of this.paths.values()) this.spare.push(path)
      this.paths.clear()
      return
    }
    this.frame++
    const rise = this.reduced && this.reduced.matches ? 0 : 38
    for (const e of events) {
      const age = now - e.time
      if (
        !(age >= 0 && age < 0.78) ||
        (e.type !== 'hit' && e.type !== 'heal') ||
        (e.source !== self && e.target !== self) ||
        e.target === 0 ||
        !e.amount ||
        !(e.x >= 0 && e.z >= 0 && Number.isFinite(e.x) && Number.isFinite(e.z))
      )
        continue
      const heal = e.type === 'heal'
      const crit = !!e.crit
      const color = heal ? '#81ffa8' : e.target === self ? '#ff987f' : crit ? '#ffe477' : '#fff4c7'
      let path = this.paths.get(e.id)
      if (!path || path.amount !== e.amount || path.color !== color || path.crit !== crit) {
        const text = combatText(e.amount, heal)
        if (!text) continue
        path ??= this.spare.pop() ?? numberPath()
        path.id = e.id
        path.amount = e.amount
        path.side = heal ? 1 : -1
        path.dx = path.dy = 0
        path.text = text
        path.crit = crit
        path.color = color
        path.half = crit ? 7 + text.length * 10 : 4 + text.length * 6
        this.paths.set(e.id, path)
      }
      const p = b.screen(e, 1.5, this.point)
      path.frame = this.frame
      path.x = p.x + path.dx
      path.y = p.y + path.dy - rise * age - 9
      path.alpha = Math.min(1, (0.78 - age) * 4)
    }
    // Reproject every continuing hit before choosing slots for arrivals.
    let normal = false,
      critical = false
    for (const path of this.paths.values()) {
      if (path.frame !== this.frame) {
        this.paths.delete(path.id)
        this.spare.push(path)
        continue
      }
      if (path.side) this.place(path, b, bars, count, rise)
      if (path.crit) critical = true
      else normal = true
    }
    if (!normal && !critical) return
    c.lineWidth = 3.3
    c.lineJoin = 'round'
    c.textAlign = 'center'
    c.textBaseline = 'bottom'
    c.strokeStyle = '#281524dc'
    if (normal) this.paint(c, false)
    if (critical) this.paint(c, true)
    c.globalAlpha = 1
  }

  private paint(c: CanvasRenderingContext2D, crit: boolean) {
    c.font = crit ? 'italic 900 28px system-ui' : 'italic 900 17px system-ui'
    for (const path of this.paths.values()) {
      if (path.crit !== crit) continue
      c.globalAlpha = path.alpha
      c.fillStyle = path.color
      if (crit) {
        // A deep offset keyline and a thin copper bevel survive both pale
        // paving and bright spell effects without a shadow blur per glyph.
        c.lineWidth = 7
        c.strokeStyle = '#220f20'
        c.strokeText(path.text, path.x, path.y + 1.5)
        c.lineWidth = 3
        c.strokeStyle = '#9c341a'
      }
      c.strokeText(path.text, path.x, path.y)
      c.fillText(path.text, path.x, path.y)
    }
  }
}
