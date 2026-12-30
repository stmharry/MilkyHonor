import { tr, tx } from '../i18n.ts'
import { clamp } from '../sim/math.ts'
import {
  type CooldownSignalId,
  isCooldownSignal,
  isEmote,
  isSignalId,
  signalColor,
  signalWords,
} from '../sim/signals.ts'
import type { GameEvent, Lang, SignalId, Team } from '../sim/types.ts'
import type { Battle } from './battle.ts'

const lifetime = 2.4
type BeaconId = Exclude<SignalId, CooldownSignalId>
type SignalEvent = GameEvent & { tag: BeaconId; team: Team }

// At most ten heroes can signal. Insert the newest event per speaker in
// priority order, even across out-of-order room snapshots. The renderer
// supplies its own scratch list and treats the frame events as read-only.
export function activeSignals(
  events: GameEvent[],
  now: number,
  vision: Team | 'full',
  latest: SignalEvent[] = [],
) {
  latest.length = 0
  for (const e of events) {
    if (e.type !== 'signal' || (e.team !== 0 && e.team !== 1) || (vision !== 'full' && e.team !== vision))
      continue
    const age = now - e.time
    if (!(age >= 0 && age < lifetime) || !isSignalId(e.tag) || !Number.isInteger(e.source) || e.source <= 0)
      continue
    if (isCooldownSignal(e.tag)) continue
    if (!(e.x >= 0 && e.z >= 0 && Number.isFinite(e.x) && Number.isFinite(e.z))) continue
    let slot = 0
    let end = latest.length
    for (let i = 0; i < latest.length; i++) {
      const prev = latest[i]
      if (prev.time > e.time || (prev.time === e.time && prev.id >= e.id)) slot++
      if (prev.source === e.source) {
        end = i
        break
      }
    }
    if (slot > end || slot >= 10) continue
    for (let i = Math.min(end, 9); i > slot; i--) latest[i] = latest[i - 1]
    latest[slot] = e as SignalEvent
  }
  return latest
}

type Point = { x: number; y: number }
export type FieldBox = Point & { w: number; h: number; hero?: Point & { id: number; team: Team } }

export function emoteAnchor(e: SignalEvent, bars: FieldBox[], out: Point = { x: 0, y: 0 }) {
  // Only a drawn hero label is an anchor. Never fall back to the roster or a stale event position.
  for (const bar of bars) {
    if (bar.hero?.id !== e.source || bar.hero.team !== e.team) continue
    out.x = bar.hero.x
    out.y = bar.hero.y
    return out
  }
}

const pinOffsets = [0, 1, -1, 2, -2]
type Beacon = FieldBox & { below: boolean }
const blank = (): Beacon => ({ x: 0, y: 0, w: 0, h: 0, below: false })

function placeSpeech(box: Beacon, width: number, occupied: FieldBox[]) {
  const { w, h } = box
  const ceiling = Math.max(44, box.y - 2 * (h + 10))
  // Only earlier beacons carry a pointer direction. A shoulder slide can
  // meet another bubble, so recheck it before accepting the placement.
  for (let pass = 0; pass <= occupied.length; pass++) {
    let blocked = false
    for (const r of occupied) {
      if (!('below' in r)) continue
      const left = r.x - w - 4
      const right = r.x + r.w + 4
      const top = r.y - h - 9
      if (box.x <= left || box.x >= right || box.y <= top || box.y >= r.y + r.h + 9) continue
      // Ease around the nearer corner as the horizontal overlap grows.
      // Once clear vertically, bring the pointer back over its owner.
      const side = box.x - left < right - box.x ? left : right
      const depth = Math.abs(side - box.x)
      const slide = Math.min(h, box.y - top, w / 4)
      if (pass === 0 && side >= 6 && side + w <= width - 6 && depth < 2 * slide) {
        if (depth < slide) {
          box.x = side
          box.y -= (box.y - top) * (depth / slide)
        } else {
          box.x += Math.sign(side - box.x) * (2 * slide - depth)
          box.y = top
        }
      } else box.y = top
      if (box.y < ceiling) return
      blocked = true
      break
    }
    if (!blocked) return box
  }
}

export function placeBeacon(
  at: Point,
  w: number,
  h: number,
  speech: boolean,
  screen: { width: number; height: number },
  occupied: FieldBox[],
  out: Beacon = blank(),
) {
  const { width, height } = screen
  if (w + 12 > width || at.x < 0 || at.x > width || at.y < 0 || at.y > height) return
  const x = clamp(at.x - w / 2, 6, width - w - 6)
  if (speech) {
    if (44 + h > height - 8) return
    out.x = x
    out.y = Math.max(44, at.y - 10 - h)
    out.w = w
    out.h = h
    out.below = false
    return placeSpeech(out, width, occupied)
  }
  // A ground pin can point up if the top edge is crowded.
  const gap = 22
  next: for (const offset of pinOffsets) {
    const below = offset < 0
    const y = below ? at.y + gap + (-offset - 1) * (h + 10) : at.y - gap - h - offset * (h + 10)
    if (y < 44 || y + h > height - 8) continue
    for (const r of occupied)
      if (x < r.x + r.w + 4 && x + w + 4 > r.x && y < r.y + r.h + 9 && y + h + 9 > r.y) continue next
    out.x = x
    out.y = y
    out.w = w
    out.h = h
    out.below = below
    return out
  }
}

const fade = (age: number) => clamp((lifetime - age) / 0.45, 0, 1)
const tau = 2 * Math.PI
const teamInk = ['#66f3ed', '#ff928b']

export function drawRipples(
  c: CanvasRenderingContext2D,
  b: Battle,
  events: SignalEvent[],
  now: number,
  full: boolean,
  tilt: number,
  point: Point,
) {
  const radius = clamp(b.ppm * 1.45, 24, 56)
  for (const e of events) {
    if (isEmote(e.tag)) continue
    const { x, y } = b.screen(e, 0, point)
    if (x < 0 || y < 0 || x > b.surface.width || y > b.surface.height) continue
    const age = now - e.time
    const alpha = fade(age)
    const ink = full ? teamInk[e.team] : signalColor[e.tag]
    c.save()
    c.translate(x, y)
    c.scale(1, tilt)
    c.strokeStyle = ink
    for (let i = 0; i < 2; i++) {
      const phase = (age * 1.2 + i / 2) % 1
      c.globalAlpha = alpha * (1 - phase)
      c.lineWidth = 3 - 1.5 * phase
      c.beginPath()
      c.arc(0, 0, radius * (0.32 + phase * 0.68), 0, tau)
      c.stroke()
    }
    c.globalAlpha = alpha
    c.rotate(Math.PI / 4)
    c.fillStyle = '#071e30'
    c.fillRect(-6, -6, 12, 12)
    c.lineWidth = 2
    c.strokeRect(-6, -6, 12, 12)
    c.fillStyle = '#fff9dc'
    c.fillRect(-2, -2, 4, 4)
    c.restore()
  }
}

// Small monoline seals, independent of emoji fonts. Paths use a 20 by 20 grid.
const seals: Record<BeaconId, string> = {
  gather: 'M2 5L7 10L2 15M18 5L13 10L18 15M10 2V5M10 15V18',
  retreat: 'M2 12L10 5L18 12M4 17L10 12L16 17',
  missing: 'M5 7C5 1 15 1 15 7C15 10 10 10 10 13M10 17V17.3',
  tyrant: 'M2 3L7 8H13L18 3L16 12L10 18L4 12ZM8 11L10 13L12 11',
  overlord: 'M4 13L2 5L7 9L10 3L13 9L18 5L16 13ZM5 17H15',
  beacon: 'M10 18V3Q14 1 17 4V11Q13 8 10 10M3 18H16',
  shoes: 'M3 5H8L11 10L17 12V16H3ZM4 13H9M10 9L8 10',
  red: 'M11 2Q11 7 15 9L16 6Q21 16 10 18Q0 17 4 7L6 10Z',
  treat: 'M5 7H15L14 17H6ZM4 7H16M10 7L12 2H15M9 13H9.2M12 11H12.2',
  wait: 'M4 3H16M4 17H16M6 3C6 10 14 10 14 17M14 3C14 10 6 10 6 17',
  nice: 'M10 2L12.5 7L18 8L14 12L15 18L10 15L5 18L6 12L2 8L7.5 7Z',
  ult: 'M12 2L3 12H9L8 18L17 8H11Z',
}
const paths: Partial<Record<BeaconId, Path2D>> = {}
const speechFirst = (a: SignalEvent, b: SignalEvent) => Number(isEmote(b.tag)) - Number(isEmote(a.tag))

export function drawBeacons(
  c: CanvasRenderingContext2D,
  b: Battle,
  events: SignalEvent[],
  now: number,
  full: boolean,
  lang: Lang,
  occupied: FieldBox[],
  point: Point,
  pool: Beacon[],
) {
  if (!events.length) return
  const scale = clamp(b.surface.height / 580, 0.88, 1.22)
  const h = 28 * scale
  c.save()
  c.font = 'bold ' + Math.round(13 * scale) + 'px system-ui, Cloudrise, sans-serif'
  c.textBaseline = 'middle'
  c.textAlign = 'left'
  c.lineCap = c.lineJoin = 'round'
  let count = 0
  // Sort our scratch list stably. A ground pin moving around a health bar
  // can yield to a speaker, but must never push the speaker around.
  if (events.length > 1) events.sort(speechFirst)
  for (const e of events) {
    const id = e.tag,
      speech = isEmote(id)
    const at = speech ? emoteAnchor(e, occupied, point) : b.screen(e, 0, point)
    if (!at) continue
    let text = tr(lang, signalWords[id])
    if (full) {
      const side = e.team === 0 ? tx(lang, '藍', 'Blue', '蓝') : tx(lang, '紅', 'Red', '红')
      text = side + ' · ' + text
    }
    const textWidth = Math.min(c.measureText(text).width, (full ? 160 : 124) * scale, b.surface.width * 0.36)
    const w = textWidth + 40 * scale
    const box = placeBeacon(at, w, h, speech, b.surface, occupied, (pool[count] ??= blank()))
    if (!box) continue
    count++
    occupied.push(box)
    const age = now - e.time
    const ink = full ? teamInk[e.team] : signalColor[id]
    c.globalAlpha = fade(age)
    c.save()
    c.translate(box.x, box.y)
    const tip = clamp(at.x - box.x, 12, w - 12)
    const edge = box.below ? 0 : h
    c.fillStyle = ink
    c.beginPath()
    c.moveTo(tip - 5, edge)
    c.lineTo(tip, edge + (box.below ? -6 : 6))
    c.lineTo(tip + 5, edge)
    c.fill()
    c.beginPath()
    c.roundRect(0, 0, w, h, speech ? h / 2 : 6 * scale)
    c.fillStyle = speech ? '#fff6dc' : '#082435'
    c.fill()
    c.strokeStyle = '#031527'
    c.lineWidth = 4
    c.stroke()
    c.strokeStyle = ink
    c.lineWidth = 2
    c.stroke()
    c.fillStyle = speech ? '#102538' : '#fff8e2'
    c.fillText(text, 30 * scale, h / 2, textWidth)
    c.translate(15 * scale, h / 2)
    c.scale(scale, scale)
    c.fillStyle = '#092333'
    c.beginPath()
    c.arc(0, 0, 11, 0, tau)
    c.fill()
    c.translate(-10, -10 + Math.sin(age * 7) * 0.9)
    c.strokeStyle = signalColor[id]
    c.stroke((paths[id] ??= new Path2D(seals[id])))
    c.restore()
  }
  c.restore()
}
