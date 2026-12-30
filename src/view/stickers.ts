import { clamp } from '../sim/math.ts'
import { isStickerId, STICKER_DURATION, stickerIds, type StickerId } from '../sim/stickers.ts'
import type { Frame, GameEvent } from '../sim/types.ts'
import { stickerArt } from '../ui/sticker-art.ts'
import type { Battle } from './battle.ts'
import type { FieldBox } from './beacons.ts'
import type { Label } from './field-overlay.ts'

// Offsets in diameters. At the edge of a short screen, turn the bubble
// toward its owner from beside the plate, keeping the body unobscured.
const offsets = [
  [0, -1],
  [-1.15, -1],
  [1.15, -1],
  [0, -2.22],
  [-1.15, -2.22],
  [1.15, -2.22],
  [1.95, -0.4],
  [-1.95, -0.4],
  [1.95, 0],
  [-1.95, 0],
  [1.95, 0.42],
  [-1.95, 0.42],
]
const ink = ['#83f7ee', '#ff978f']

// Stay above the name. If another plate or the score is there, try the
// shoulders of the plate before moving up a row. Never pin a hero to an edge.
export function placeSticker(
  at: { x: number; y: number },
  d: number,
  screen: { width: number; height: number },
  occupied: FieldBox[],
  out: FieldBox,
) {
  const { width, height } = screen
  if (at.x < 0 || at.x > width || at.y < 0 || at.y > height) return false
  for (const [dx, dy] of offsets) {
    const x = clamp(at.x - d / 2 + dx * d, 5, width - d - 5)
    const y = at.y + dy * d - (dy <= -1 ? 9 : 0)
    if (y < 5 || y + d > height - 5 || (y < 51 && x + d > width / 2 - 116 && x < width / 2 + 116)) continue
    let fits = true
    for (const box of occupied) {
      if (x < box.x + box.w + 3 && x + d + 3 > box.x && y < box.y + box.h + 3 && y + d + 3 > box.y) {
        fits = false
        break
      }
    }
    if (!fits) continue
    out.x = x
    out.y = y
    out.w = out.h = d
    return true
  }
  return false
}

export class StickerBubbles {
  private readonly images = new Map<StickerId, HTMLImageElement>()
  private readonly reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')
  private readonly pool: FieldBox[] = []
  private readonly anchor = { x: 0, y: 0 }
  private readonly active: GameEvent[] = []

  constructor() {
    if (typeof Image === 'undefined') return
    for (const id of stickerIds) {
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(stickerArt(id, 192))
      this.images.set(id, image)
    }
  }

  draw(
    c: CanvasRenderingContext2D,
    battle: Battle,
    frame: Frame,
    labels: Label[],
    now: number,
    occupied: FieldBox[],
    remaining = Infinity,
  ) {
    const { active, anchor } = this
    active.length = 0
    for (const e of frame.events) {
      if (e.type !== 'sticker' || now < e.time || now - e.time >= STICKER_DURATION) continue
      let i = 0
      while (i < active.length && active[i].source !== e.source) i++
      if (!active[i] || active[i].id < e.id) active[i] = e
    }
    const d = clamp(battle.surface.height / 10, 42, 64)
    for (let i = 0; i < active.length; i++) {
      const e = active[i]
      if (!isStickerId(e.tag) || (e.team !== 0 && e.team !== 1)) continue
      const image = this.images.get(e.tag)
      if (!image?.naturalWidth) continue
      // Only the live actor can supply an anchor, even on a delayed TV or
      // a frame interpolated across the edge of a brush.
      let found = false
      for (const label of labels) {
        const u = label.u
        if (u.id !== e.source || u.kind !== 'hero' || u.team !== e.team || u.hp <= 0) continue
        if (u.buffs.untargetable && (u.hero === 'fish' || (u.hero === 'veil' && u.lastSlot === 2))) break
        battle.screen(label, label.height, anchor)
        found = true
        break
      }
      if (!found) continue
      if (frame.winner === null) {
        const plate = occupied.find((box) => box.hero?.id === e.source && box.hero.team === e.team)
        if (!plate) continue
        anchor.y = plate.y
      }
      const box = (this.pool[i] ??= { x: 0, y: 0, w: 0, h: 0 })
      if (!placeSticker(anchor, d, battle.surface, occupied, box)) continue
      occupied.push(box)
      const age = now - e.time
      const motion = this.reduce && this.reduce.matches ? 0 : 1
      const t = clamp(age / 0.29, 0, 1) - 1
      const scale = 1 + motion * (2.6 * t + 1.9) * t * t
      const radius = d / 2
      const angle = Math.atan2(box.x + radius - anchor.x, anchor.y - box.y - radius)
      c.save()
      c.globalAlpha = clamp(Math.min(STICKER_DURATION - age, remaining) / 0.34, 0, 1)
      c.translate(box.x + radius, box.y + radius - motion * Math.sin(4 * age) * 1.6)
      c.scale(scale, scale)
      c.rotate(angle)
      c.lineJoin = 'round'
      c.fillStyle = '#082637'
      c.beginPath()
      c.arc(0, 0, radius - 1, 0, 2 * Math.PI)
      c.moveTo(-5, radius - 3)
      c.lineTo(0, radius + 4)
      c.lineTo(5, radius - 3)
      c.strokeStyle = '#031527'
      c.lineWidth = 4
      c.stroke()
      c.strokeStyle = ink[e.team]
      c.lineWidth = 2
      c.stroke()
      c.fill()
      c.rotate(motion * t * 0.22 - angle)
      c.drawImage(image, -radius, -radius, d, d)
      c.restore()
    }
  }
}
