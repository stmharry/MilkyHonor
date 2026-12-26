import type { Bridge } from '../../bridge.ts'
import { lit } from '../../sim/maps.ts'
import { clamp } from '../../sim/math.ts'
import type { Arena, Frame, HeroId, Team, Unit, Vec } from '../../sim/types.ts'

type Pen = CanvasRenderingContext2D
const tau = Math.PI * 2
const colors = ['#59caff', '#ff786a', '#f8db85']
const ink = '#072331'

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
  private photos = new Map<HeroId, HTMLImageElement>()
  private drag?: number
  private nextFog = -1
  private lastTick = -1
  private events = new AbortController()

  constructor(
    private canvas: HTMLCanvasElement,
    private b: Bridge,
  ) {
    const a = b.arena
    this.land = terrain(a)
    canvas.width = this.land.width
    canvas.height = this.land.height
    this.c = canvas.getContext('2d')!
    this.c.setTransform(b.team ? -4 : 4, 0, 0, b.team ? -4 : 4, b.team * canvas.width, b.team * canvas.height)
    this.fog = sheet(40, Math.round((40 * a.height) / a.width))
    const opt = { signal: this.events.signal }
    const peek = (e: PointerEvent) => {
      if (this.drag !== e.pointerId) return
      if (b.blocked()) return this.release()
      const r = canvas.getBoundingClientRect()
      b.peek(mapPoint(a, b.team, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height))
    }
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        e.stopPropagation()
        if (b.blocked() || this.drag !== undefined || e.button !== 0) return
        e.preventDefault()
        canvas.setPointerCapture(e.pointerId)
        this.drag = e.pointerId
        peek(e)
      },
      opt,
    )
    canvas.addEventListener('pointermove', peek, opt)
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opt)
    const done = (e: PointerEvent) => {
      if (e.pointerId === this.drag) this.release()
    }
    canvas.addEventListener('pointerup', done, opt)
    canvas.addEventListener('pointercancel', done, opt)
    canvas.addEventListener('lostpointercapture', done, opt)
    window.addEventListener('blur', () => this.release(), opt)
  }

  release() {
    if (this.drag === undefined) return
    const id = this.drag
    this.drag = undefined
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
    this.b.peek(null)
  }

  dispose() {
    this.release()
    this.events.abort()
    this.photos.clear()
  }

  private hero(u: Unit) {
    const { c, b } = this
    const self = u.id === b.id
    const r = (self ? 4.8 : 4) * (b.mode === 'duel' ? 0.63 : 1)
    dot(c, u, r + 0.6, ink, ink)
    dot(c, u, r, colors[u.team], self ? '#fff7bd' : colors[u.team], self ? 1.25 : 0.8)
    if (u.hero) {
      let img = this.photos.get(u.hero)
      if (!img) {
        const src = b.portrait(u.hero)
        if (!src) return
        img = new Image()
        img.src = src
        this.photos.set(u.hero, img)
      }
      if (img.complete && img.naturalWidth) {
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
  }

  update(f: Frame) {
    const { b, c, canvas, fog } = this
    if (b.blocked()) this.release()
    if (this.lastTick === f.tick && this.drag === undefined) return
    this.lastTick = f.tick
    const a = b.arena
    c.drawImage(this.land, 0, 0, a.width, a.height)
    // Sample the same wall and brush checks as the server. Never use roster positions.
    if (f.time >= this.nextFog) {
      this.nextFog = f.time + 0.25
      const { width: w, height: h } = fog.canvas
      fog.clearRect(0, 0, w, h)
      fog.fillStyle = 'rgba(2,15,33,.6)'
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const p = mapPoint(a, 0, (x + 0.5) / w, (y + 0.5) / h)
          if (!lit(a, f, b.team, p)) fog.fillRect(x, y, 1, 1)
        }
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
      if (f.runes[i] <= f.time) dot(c, r, 1.1, '#baffd4', ink, 0.4)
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
    const bounds = canvas.ownerDocument.documentElement
    const w = bounds.clientWidth,
      h = bounds.clientHeight
    const corners = [b.world(0, 0), b.world(w, 0), b.world(w, h), b.world(0, h)]
    corners.push(corners[0])
    path(c, corners, '#082330aa', 1.6)
    path(c, corners, '#fff9de', 0.8)
  }
}
