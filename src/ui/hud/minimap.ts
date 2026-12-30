import type { Bridge } from '../../bridge.ts'
import { FogGrid } from '../../view/fog-grid.ts'
import { clamp } from '../../sim/math.ts'
import { isCooldownSignal, isEmote, isSignalId, signalColor } from '../../sim/signals.ts'
import type { Arena, Frame, HeroId, Signal, Team, Unit, Vec } from '../../sim/types.ts'

type Pen = CanvasRenderingContext2D
const tau = Math.PI * 2
const colors = ['#59caff', '#ff786a', '#f8db85']
const ink = '#072331'
const tapMs = 250
const tapTravel = 7 // CSS pixels, independent of the backing canvas resolution
const rippleSeconds = 2.4

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

// Map coordinates follow the camera. Rotation is its own inverse.
export function mapPoint(arena: Arena, team: Team, x: number, y: number): Vec {
  return { x: arena.width * clamp(team ? 1 - x : x, 0, 1), z: arena.height * clamp(team ? 1 - y : y, 0, 1) }
}

function dot(c: Pen, p: Vec, r: number, fill: string, edge?: string, w = 0.65) {
  c.beginPath()
  c.arc(p.x, p.z, r, 0, tau)
  c.fillStyle = fill
  c.fill()
  if (edge) {
    c.lineWidth = w
    c.strokeStyle = edge
    c.stroke()
  }
}

function path(c: Pen, points: Vec[], color: string, width: number) {
  if (!points.length) return
  c.beginPath()
  c.moveTo(points[0].x, points[0].z)
  for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].z)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}

function ripple(c: Pen, p: Vec, color: string, age: number, scale: number) {
  c.save()
  const opacity = Math.min(1, (rippleSeconds - age) / 0.4)
  for (let offset = 0; offset < 1; offset += 0.5) {
    const phase = (age + offset) % 1
    c.globalAlpha = opacity * (1 - phase)
    c.beginPath()
    c.arc(p.x, p.z, (3 + 11 * phase) * scale, 0, tau)
    c.lineWidth = 2.6 * scale
    c.strokeStyle = ink
    c.stroke()
    c.lineWidth = 1.4 * scale
    c.strokeStyle = color
    c.stroke()
  }
  c.globalAlpha = opacity
  dot(c, p, 1.9 * scale, color, ink, 0.9 * scale)
  dot(c, p, 0.85 * scale, '#fffde8')
  c.restore()
}

function terrain(a: Arena) {
  const c = sheet(a.width * 4, a.height * 4)
  c.scale(4, 4)
  c.fillStyle = '#256358'
  c.fillRect(0, 0, a.width, a.height)
  c.lineJoin = c.lineCap = 'round'
  path(c, a.river, '#237d9b', a.riverWidth + 2)
  path(c, a.river, '#43b4c2', a.riverWidth)
  for (const lane of Object.values(a.roads)) {
    path(c, lane, '#365953', 6)
    path(c, lane, '#b0a67a', 4.5)
    path(c, lane, '#ddca93', 2.6)
  }
  a.bases.forEach((p, i) => dot(c, p, 6, colors[i] + '77', colors[i]))
  for (const p of a.rocks) dot(c, p, p.r + 0.3, '#163c46', '#52847a', 0.45)
  for (const p of a.brush) {
    dot(c, p, p.r, '#65b860')
    path(c, [{ x: p.x - 0.8, z: p.z - 0.8 }, p, { x: p.x + 0.7, z: p.z - 1 }], '#b0da74', 0.5)
  }
  for (const p of a.camps) {
    const boss = p.kind === 'overlord' || p.kind === 'tyrant'
    dot(c, p, boss ? 4 : 1.5, ink, boss ? '#f5bf66' : '#bca369')
    if (boss) dot(c, p, 1.6, p.kind === 'overlord' ? '#eaadff' : '#ff9d50')
  }
  return c.canvas
}

export class Minimap {
  private c: Pen
  private land: HTMLCanvasElement
  private fog: Pen
  private fogGrid: FogGrid
  private image: ImageData
  private pixels: Uint32Array
  private photos = new Map<HeroId, HTMLImageElement>()
  private drag?: { id: number; x: number; y: number; start: number; tap: boolean; at?: Vec }
  private hold?: ReturnType<typeof setTimeout>
  private nextFog = -1
  private lastTick = -1
  private events = new AbortController()

  constructor(
    private canvas: HTMLCanvasElement,
    private b: Bridge,
    send?: (s: Signal) => void,
  ) {
    const a = b.arena
    this.warm(b.frame?.().roster)
    this.land = terrain(a)
    canvas.width = this.land.width
    canvas.height = this.land.height
    this.c = canvas.getContext('2d')!
    this.c.setTransform(b.team ? -4 : 4, 0, 0, b.team ? -4 : 4, b.team * canvas.width, b.team * canvas.height)
    const h = Math.round((40 * a.height) / a.width)
    this.fog = sheet(40, h)
    this.fogGrid = new FogGrid(a, 40, h, [2, 15, 33, 153])
    this.image = this.fog.createImageData(40, h)
    this.pixels = new Uint32Array(this.image.data.buffer)
    const opt = { signal: this.events.signal }
    const track = (e: PointerEvent) => {
      const drag = this.drag
      if (!drag || drag.id !== e.pointerId) return
      if (b.blocked()) return this.release()
      const r = canvas.getBoundingClientRect()
      if (!r.width || !r.height) return this.release()
      const x = (e.clientX - r.left) / r.width
      const y = (e.clientY - r.top) / r.height
      const at = mapPoint(a, b.team, x, y)
      // Once a drag starts, returning to the press point cannot turn it into a tap.
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > tapTravel || x < 0 || x > 1 || y < 0 || y > 1)
        drag.tap = false
      if (e.type !== 'pointerup') {
        if (!send || !drag.tap) return b.peek(at)
        // A tap should never displace the camera, even for one frame. Start
        // the peek on the first real drag or when a stationary hold matures.
        drag.at = at
        if (e.type === 'pointerdown') {
          this.hold = setTimeout(() => {
            if (drag !== this.drag || !drag.tap || !drag.at) return
            if (b.blocked()) return this.release()
            drag.tap = false
            b.peek(drag.at)
          }, tapMs)
        }
        return
      }
      this.release()
      if (drag.tap && e.timeStamp - drag.start <= tapMs) send?.({ id: 'beacon', at })
    }
    // Both pings and peeks use pointer events, so no touch needs a synthesized click.
    canvas.addEventListener('touchstart', (e) => e.preventDefault(), { ...opt, passive: false })
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        e.stopPropagation()
        if (b.blocked() || this.drag !== undefined || e.button !== 0) return
        e.preventDefault()
        canvas.setPointerCapture(e.pointerId)
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: e.timeStamp, tap: true }
        track(e)
      },
      opt,
    )
    canvas.addEventListener('pointermove', track, opt)
    canvas.addEventListener('pointerup', track, opt)
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opt)
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === this.drag?.id) this.release()
    }
    canvas.addEventListener('pointercancel', cancel, opt)
    canvas.addEventListener('lostpointercapture', cancel, opt)
    window.addEventListener('blur', () => this.release(), opt)
  }

  release() {
    if (this.drag === undefined) return
    const { id } = this.drag
    clearTimeout(this.hold)
    this.hold = undefined
    this.drag = undefined
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    this.b.peek(null)
  }

  dispose() {
    this.release()
    this.events.abort()
    this.photos.clear()
  }

  private warm(roster?: Unit[]) {
    // The scoreboard publishes both lineups, even while enemies are in fog.
    // Only use the hero ID here. Positions always come from visible units.
    if (!roster) return
    for (const u of roster) if (u.kind === 'hero' && u.hero && !u.dummy) this.photo(u.hero)
  }

  private photo(id: HeroId) {
    const saved = this.photos.get(id)
    if (saved) return saved
    const src = this.b.portrait(id)
    if (!src) return
    const img = new Image()
    this.photos.set(id, img)
    img.decoding = 'async'
    img.src = src
    // Drawing checks readiness each tick. No asynchronous redraw can outlive
    // this map or paint a hero that has since disappeared.
    void img.decode?.().catch(() => {})
    return img
  }

  private hero(u: Unit) {
    const { c, b } = this
    const self = u.id === b.id
    const r = (self ? 4.8 : 4) * (b.mode === 'duel' ? 0.63 : b.mode === 'aram' ? 0.81 : 1)
    dot(c, u, r + 0.6, ink, ink)
    dot(c, u, r, colors[u.team], self ? '#fff7bd' : colors[u.team], self ? 1.25 : 0.8)
    if (u.dummy) {
      dot(c, u, r * .64, '#fff7dd', '#fff7dd')
      dot(c, u, r * .32, colors[u.team], colors[u.team])
    } else if (u.hero) {
      const img = this.photo(u.hero)
      if (img?.complete && img.naturalWidth) {
        c.save()
        c.translate(u.x, u.z)
        if (b.team) c.rotate(Math.PI)
        c.beginPath()
        c.arc(0, 0, r - 0.6, 0, tau)
        c.clip()
        c.fillStyle = ink
        c.fillRect(-r, -r, r * 2, r * 2)
        c.drawImage(img, -r, -r, r * 2, r * 2)
        c.restore()
      }
    }
    if (self) {
      c.save()
      c.translate(u.x, u.z)
      c.rotate(Math.atan2(u.dir.z, u.dir.x))
      path(
        c,
        [
          { x: r + 0.8, z: -1.6 },
          { x: r + 3, z: 0 },
          { x: r + 0.8, z: 1.6 },
        ],
        '#fff6b1',
        1.25,
      )
      c.restore()
    }
    if (u.team === b.team && u.cd[2] <= 0) {
      // Upper right on screen even when the map is rotated for red.
      const offset = (b.team ? -1 : 1) * r * 0.8
      dot(c, { x: u.x + offset, z: u.z - offset }, r * 0.42, '#67ff92', ink, r * 0.22)
    }
  }

  update(f: Frame) {
    if (this.events.signal.aborted) return
    const { b, c, fog } = this
    if (b.blocked()) this.release()
    if (this.lastTick === f.tick && this.drag === undefined) return
    if (this.lastTick < 0) this.warm(f.roster)
    this.lastTick = f.tick
    const a = b.arena
    c.drawImage(this.land, 0, 0, a.width, a.height)
    // Sample the same wall and brush checks as the server. Never use roster positions.
    if (f.time >= this.nextFog) {
      this.nextFog = f.time + 0.25
      this.fogGrid.paint(f, b.team, 0, 0, this.image.width, this.image.height, this.pixels)
      fog.putImageData(this.image, 0, 0)
    }
    c.drawImage(fog.canvas, 0, 0, a.width, a.height)
    if (f.mode === 'classic' && f.time < 16) {
      const me = b.me(),
        road = me.lane === 'roam' ? 'farm' : me.lane
      const home = a.bases[b.team]
      const track =
        road === 'jungle'
          ? [home, ...a.camps.filter((p) => p.kind === 'red' && Math.abs(p.z - home.z) < a.height / 2)]
          : [...a.roads[road]!]
      if (road !== 'jungle' && b.team) track.reverse()
      c.save()
      c.globalAlpha = Math.min(1, (16 - f.time) / 2)
      c.setLineDash([3, 2])
      c.lineDashOffset = -f.time * 6
      path(c, track.slice(0, Math.ceil(track.length * 0.6)), '#fff58c', 1.8)
      c.restore()
    }
    for (const wall of f.walls) dot(c, wall, wall.r, '#dfcfa3')
    a.runes.forEach((r, i) => {
      if (!(f.runes[i] <= f.time)) return
      if (f.mode !== 'aram') return dot(c, r, 1.1, '#baffd4', ink, 0.4)
      // Public, ready shrines use a cross to distinguish them from ultimate dots.
      dot(c, r, 2.35, '#27ed94', ink, 0.65)
      c.fillStyle = '#05362c'
      c.fillRect(r.x - 1.65, r.z - 0.55, 3.3, 1.1)
      c.fillRect(r.x - 0.55, r.z - 1.65, 1.1, 3.3)
    })
    let me: Unit | undefined
    for (const u of f.units) {
      if (u.hp <= 0 || u.x < 0 || u.kind === 'hero') continue
      const color = colors[u.team]
      if (u.kind === 'tower') {
        dot(c, u, 2.45, color, ink, 0.9)
        dot(c, u, 0.9, ink)
      } else if (u.kind === 'crystal') {
        c.save()
        c.translate(u.x, u.z)
        c.rotate(Math.PI / 4)
        c.fillStyle = color
        c.fillRect(-3, -3, 6, 6)
        c.lineWidth = 1
        c.strokeStyle = '#fffbd1'
        c.strokeRect(-3, -3, 6, 6)
        c.restore()
      } else if (u.kind === 'tyrant' || u.kind === 'overlord') {
        dot(c, u, 3.2, u.kind === 'tyrant' ? '#ff9d50' : '#db93ff', '#fff6bf', 1)
      } else dot(c, u, u.team === 2 ? 1.45 : u.kind === 'clone' ? 2 : 1.05, color, ink, 0.4)
    }
    for (const u of f.units)
      if (u.kind === 'hero' && u.hp > 0 && u.x >= 0) {
        if (u.id === b.id) me = u
        else this.hero(u)
      }
    if (me) this.hero(me)
    const { width: w, height: h } = b.viewport
    const corners = [b.world(0, 0), b.world(w, 0), b.world(w, h), b.world(0, h)]
    corners.push(corners[0])
    path(c, corners, '#082330aa', 1.6)
    path(c, corners, '#fff9de', 0.8)
    // Team markers stay visible over fog without consulting the sender's position.
    for (const e of f.events) {
      if (e.type !== 'signal' || e.team !== b.team || !isSignalId(e.tag) || isEmote(e.tag) || isCooldownSignal(e.tag)) continue
      const age = f.time - e.time
      if (age >= 0 && age < rippleSeconds) ripple(c, e, signalColor[e.tag], age, f.mode === 'duel' ? 0.63 : 1)
    }
  }
}
