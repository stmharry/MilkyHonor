import { clamp } from '../sim/math.ts'
import { isStickerId, STICKER_DURATION, stickerIds, type StickerId } from '../sim/stickers.ts'
import type { Frame, GameEvent } from '../sim/types.ts'
import { stickerArt } from '../ui/sticker-art.ts'
import type { Battle } from './battle.ts'
import type { Label } from './field-overlay.ts'
import { canShowEmote } from './nameplates.ts'

type Point = { x: number; y: number }
const ink = ['#83f7ee', '#ff978f']
const topSafe = 51

// A single ceiling across the viewport avoids a step at either end of the score.
export function placeSticker(
  at: Point,
  d: number,
  screen: { width: number; height: number },
  clearance: number,
  out: Point,
) {
  const { width, height } = screen
  if (!(at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height)) return false
  if (width < d + 10 || height < topSafe + d + 5) return false
  out.x = clamp(at.x - d / 2, 5, width - d - 5)
  out.y = clamp(at.y - clearance - d, topSafe, height - d - 5)
  return true
}

export class StickerBubbles {
  private readonly images = new Map<StickerId, HTMLImageElement>()
  private readonly reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')
  private readonly box = { x: 0, y: 0 }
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
    nameplateHeight: number,
    remaining = Infinity,
    reserve?: (x: number, y: number, diameter: number) => void,
  ) {
    const { active, anchor, box } = this
    active.length = 0
    for (const e of frame.events) {
      if (e.type !== 'sticker' || now < e.time || now - e.time >= STICKER_DURATION) continue
      let i = 0
      while (i < active.length && active[i].source !== e.source) i++
      if (!active[i] || active[i].id < e.id) active[i] = e
    }
    const d = clamp(battle.surface.height / 10, 42, 64)
    for (const e of active) {
      if (!isStickerId(e.tag) || (e.team !== 0 && e.team !== 1)) continue
      const image = this.images.get(e.tag)
      if (!image?.naturalWidth) continue
      // Only the live actor can supply an anchor, even on a delayed TV or
      // a frame interpolated across the edge of a brush.
      let found = false
      for (const label of labels) {
        const u = label.u
        if (u.id !== e.source || u.team !== e.team || !canShowEmote(u)) continue
        battle.screen(label, label.height, anchor)
        found = true
        break
      }
      if (!found || !placeSticker(anchor, d, battle.surface, nameplateHeight + 9, box)) continue
      reserve?.(box.x, box.y, d)
      const age = now - e.time
      const motion = this.reduce && this.reduce.matches ? 0 : 1
      const t = clamp(age / 0.29, 0, 1) - 1
      const scale = 1 + motion * (2.6 * t + 1.9) * t * t
      const radius = d / 2
      const tail = clamp(anchor.x - (box.x + radius), 5 - radius, radius - 5)
      c.save()
      c.globalAlpha = clamp(Math.min(STICKER_DURATION - age, remaining) / 0.34, 0, 1)
      c.translate(box.x + radius, box.y + radius)
      c.scale(scale, scale)
      c.lineJoin = 'round'
      c.fillStyle = '#082637'
      c.beginPath()
      c.arc(0, 0, radius - 1, 0, 2 * Math.PI)
      c.moveTo(-5, radius - 3)
      c.lineTo(tail, radius + 4)
      c.lineTo(5, radius - 3)
      c.strokeStyle = '#031527'
      c.lineWidth = 4
      c.stroke()
      c.strokeStyle = ink[e.team]
      c.lineWidth = 2
      c.stroke()
      c.fill()
      c.drawImage(image, -radius, -radius, d, d)
      c.restore()
    }
  }
}
