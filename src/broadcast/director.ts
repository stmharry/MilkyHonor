import { clamp, dist } from '../sim/math.ts'
import type { Arena, Frame, Lang, Vec } from '../sim/types.ts'
import { Battle } from '../view/battle.ts'
import { pitch } from '../view/field-overlay.ts'
import type { Surface } from '../view/surface.ts'
import { AutoDirector, fieldView, type Shot } from './heat.ts'
import type { CameraMode, Vision } from './types.ts'

const sin = Math.sin(pitch)
const editable = 'input, textarea, select, [contenteditable], [role="textbox"], dialog'
const interactive = editable + ', button, a, label, [role="button"], [role="slider"], [tabindex]'
const point = (e: MouseEvent) => ({ x: e.clientX, z: e.clientY })

export class Director {
  private battle: Battle
  private auto = new AutoDirector()
  private abort = new AbortController()
  private pointers = new Map<number, Vec>()
  private selected: CameraMode = 'auto'
  private focus: Vec
  private lead?: Vec
  private tick = -1
  private span = 19
  private source?: Frame
  private view?: Frame
  private vision: Vision = 'full'
  private shot?: Shot
  private endAge = 0

  constructor(surface: Surface, arena: Arena, lang: Lang) {
    this.battle = new Battle(surface, arena, 0, lang)
    this.focus = { x: arena.width / 2, z: arena.height / 2 }
    const { signal } = this.abort
    window.addEventListener('keydown', this.key, { signal })
    window.addEventListener('pointerdown', this.down, { signal })
    window.addEventListener('pointermove', this.move, { signal })
    window.addEventListener('pointerup', this.up, { signal })
    window.addEventListener('pointercancel', this.up, { signal })
    window.addEventListener('blur', () => this.pointers.clear(), { signal })
    window.addEventListener('wheel', this.wheel, { signal, passive: false })
  }

  get mode(): CameraMode {
    return this.selected
  }

  setMode(value: CameraMode) {
    if (value !== 'free') this.pointers.clear()
    this.lead = undefined
    this.selected = value
  }

  private key = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return
    if (e.target instanceof Element && e.target.closest(editable)) return
    if (!this.source || !/^\d$/.test(e.key)) return
    const roster = this.source.roster
    const hero = [...roster.filter((u) => u.team === 0), ...roster.filter((u) => u.team === 1)][
      (Number(e.key) + 9) % 10
    ]
    if (hero) {
      e.preventDefault()
      this.setMode(hero.id)
    }
  }

  private onField(e: MouseEvent) {
    const el = e.target
    if (e.defaultPrevented || !(el instanceof Element) || el.closest(interactive)) return false
    return (
      el === this.battle.surface.gl.domElement ||
      el === document.body ||
      el === document.documentElement ||
      el.matches('#panels, #match, #field-ink')
    )
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 || this.pointers.size >= 2 || !this.onField(e)) return
    if (e.isTrusted) this.battle.surface.gl.domElement.setPointerCapture(e.pointerId)
    this.pointers.set(e.pointerId, point(e))
  }

  private up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId)
  }

  private move = (e: PointerEvent) => {
    const old = this.pointers.get(e.pointerId)
    if (!old) return
    const next = point(e)
    if (this.selected !== 'free' && dist(old, next) < 3) return
    this.pointers.set(e.pointerId, next)
    const other = Array.from(this.pointers.values()).find((p) => p !== next)
    if (!other) return this.pan(old, next, 1)
    const middle = (p: Vec) => ({ x: (p.x + other.x) / 2, z: (p.z + other.z) / 2 })
    this.pan(middle(old), middle(next), Math.max(12, dist(old, other)) / Math.max(12, dist(next, other)))
  }

  private wheel = (e: WheelEvent) => {
    if (!this.onField(e) || !e.deltaY) return
    e.preventDefault()
    const step = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.battle.surface.height : 1
    this.pan(point(e), point(e), Math.exp(clamp(e.deltaY * step * 0.0015, -0.5, 0.5)))
  }

  // Keep the ground point beneath the cursor or pinch midpoint under it as
  // the scale changes. Multiple input events can arrive between two renders.
  private pan(from: Vec, to: Vec, scale: number) {
    this.setMode('free')
    const { width, height } = this.battle.surface
    const { arena } = this.battle
    const before = this.span / this.pixels
    this.span = clamp(this.span * scale, 10, 38)
    const after = this.span / this.pixels
    const dx = (from.x - width / 2) * before - (to.x - width / 2) * after
    const dz = (from.z - height / 2) * before - (to.z - height / 2) * after
    this.focus = {
      x: clamp(this.focus.x + dx, 0, arena.width),
      z: clamp(this.focus.z + dz / sin, 0, arena.height),
    }
  }

  private get pixels() {
    const { width, height } = this.battle.surface
    return Math.min(width, height)
  }

  draw(frame: Frame, dt: number, vision: Vision) {
    const { arena, surface } = this.battle
    const first = !this.source
    if (!this.view || this.source !== frame || this.tick !== frame.tick || this.vision !== vision) {
      if (this.vision !== vision || frame.tick < this.tick) {
        this.auto = new AutoDirector()
        this.lead = undefined
      }
      this.tick = frame.tick
      this.source = frame
      this.vision = vision
      this.view = fieldView(arena, frame, vision)
      this.shot = this.auto.select(this.view)
    }
    const view = this.view
    const lock = typeof this.selected === 'number' ? this.selected : undefined
    const hero = lock === undefined ? undefined : view.units.find((u) => u.id === lock)
    const target = this.selected === 'auto' ? this.shot : hero && { x: hero.x, z: hero.z, span: 17 }
    const crystal =
      frame.winner === null
        ? undefined
        : arena.structures.find((u) => u.kind === 'crystal' && u.team !== frame.winner)
    if (!crystal) this.endAge = 0
    if (crystal) {
      // The server stops ticking on impact. Advance visual effects only and
      // cut to the finish even if a manual shot was on the opposite lane.
      this.endAge += dt
      const t = clamp(this.endAge / 1.4, 0, 1)
      this.focus = { x: crystal.x, z: crystal.z - 1.8 }
      this.span = 15 + 5 * t * (2 - t)
    } else if (target) {
      // Two damped stages ease into long moves and smooth 10 Hz position
      // updates. Pull back during a long crossing, then settle on the group.
      const follow = first ? 1 : 1 - Math.exp(-dt * (hero ? 15 : 11))
      const lead = this.lead ?? this.focus
      this.lead = {
        x: lead.x + (target.x - lead.x) * follow,
        z: lead.z + (target.z - 1.35 - lead.z) * follow,
      }
      this.focus = {
        x: this.focus.x + (this.lead.x - this.focus.x) * follow,
        z: this.focus.z + (this.lead.z - this.focus.z) * follow,
      }
      const widen = clamp((dist(this.focus, target) - 10) / 4, 0, 7)
      this.span += (target.span + widen - this.span) * (first ? 1 : 1 - Math.exp(-dt * 2.8))
    }
    this.battle.spectate(crystal ? { ...view, time: view.time + this.endAge } : view, dt, {
      focus: this.focus,
      span: (this.span * surface.height) / this.pixels,
      vision,
      lock,
      finale: crystal && { at: crystal, age: this.endAge },
    })
  }

  dispose() {
    this.abort.abort()
    this.pointers.clear()
    this.battle.dispose()
  }
}
