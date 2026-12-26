import * as T from 'three'
import { makeActor, type Actor, type Pose } from '../art/index.ts'
import type { Aim } from '../bridge.ts'
import { clamp, dist, norm, pos } from '../sim/math.ts'
import { building, champion } from '../sim/units.ts'
import type { Arena, Frame, Lang, Team, Unit, Vec } from '../sim/types.ts'
import { Effects } from './effects.ts'
import { gold, ice, Ink, red, TAU, white } from './effects/ink.ts'
import { zone } from './effects/live.ts'
import { Overlay, pitch, type Label } from './field-overlay.ts'
import { makePiece } from './pieces.ts'
import { daylight, shadowTexture, type Surface } from './surface.ts'
import { makeTerrain } from './terrain.ts'

const sin = Math.sin(pitch),
  cos = Math.cos(pitch)
const ease = (time: number, duration: number) =>
  time < 0 || time >= duration ? 0 : Math.sin((Math.PI * time) / duration)
const part = (time: number, duration: number) => (time <= 0 || time >= duration ? 0 : time / duration)
type Piece = ReturnType<typeof makePiece>
type Puppet = {
  group: T.Group
  actor?: Actor
  piece?: Piece
  ring?: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>
  shade: T.Mesh
  seen: number
  height: number
  low: boolean
  poseSpeed: number
}

function action(u: Unit, f: Frame, velocity: number): Pose {
  const s = u.lastSlot
  const age = f.time - u.lastCastAt
  const swing = ease(f.time - u.lastAttackAt, 0.38)
  const hit = ease(f.time - u.lastHitAt, 0.25)
  const h = u.hero!
  const stunned = u.buffs.stun || u.buffs.airborne
  const idle = !stunned && velocity < 0.18 && age > 1 && f.time - u.lastAttackAt > 0.7
  const roll = h === 'frog' && s === 1 ? part(age, 0.25) : h === 'bean' && s === 0 ? part(age, 0.6) : 0
  const leap =
    h === 'frog' && s === 2
      ? ease(age, 0.55)
      : h === 'rabbit' && s !== 1
        ? ease(age, 0.26)
        : (h === 'cat' && s === 1) || (h === 'dog' && s === 1)
          ? ease(age, 0.3)
          : h === 'rooster' && s === 1
            ? ease(age, 0.36)
            : 0
  const combo = h === 'frog' && s === 0 && age < 0.46
  const strike = combo ? Math.sin((Math.PI * age) / 0.15) : swing || ease(age, 0.38)
  const whip = h === 'veil' && s === 1 ? ease(age, 0.38) : 0
  const sigma = h === 'sigma' && s === 2
  const glance = h === 'sigma' && f.units.some((v) => v.kind === 'tower' && v.hp > 0 && dist(v, u) < 4.9)
  return {
    battle: true,
    speed: velocity,
    stance: stunned
      ? 'stun'
      : idle && (h === 'frog' || h === 'sigma')
        ? 'ponder'
        : idle && h === 'powder'
          ? 'proud'
          : leap > 0.05 || (h === 'fish' && velocity > 0.3)
            ? 'glide'
            : 'walk',
    roll,
    air: leap || Number(!!u.buffs.airborne) * 0.7,
    hurt: hit,
    punch: roll || sigma ? 0 : strike,
    swing: whip * 1.8 || swing || ease(age, 0.4),
    charge: h === 'veil' && s === 0 ? ease(age, 0.24) : s === 2 ? ease(age, 0.46) : 0,
    slam: s === 2 ? ease(age - 0.39, 0.45) : 0,
    halt: sigma ? ease(age, 1.7) : 0,
    glance: glance ? 0.9 : 0,
    crouch: u.buffs.stealth ? 0.75 : 0,
  }
}

interface SpectatorView {
  focus: Vec
  span: number
  vision: Team | 'full'
  lock?: number
  finale?: { at: Vec; age: number }
}

function shatter(g: Ink, at: Vec, age: number, winner: Team) {
  const color = winner === 0 ? red : ice
  const fade = clamp(1 - age / 1.45, 0, 1)
  const radius = 8 * (1 - fade ** 3)
  g.arc(at, radius, 0.4 * fade, gold, fade, 0.15, 0, TAU, 0.1, fade)
  g.arc(at, radius * 0.85, 0.08, white, fade, 0.14)
  g.arc(at, 1.8 * fade ** 2, 2, white, fade ** 3, 0.1, 0, TAU, 0.1, 16)
  for (let i = 0; i < (g.low ? 30 : 56); i++) {
    const angle = i * 2.4
    const speed = 2 + (i % 7)
    const rise = 3 + (i % 6)
    const y = 2.7 + rise * age - 9.8 * age ** 2
    if (y < 0) continue
    const p = { x: at.x + Math.cos(angle) * speed * age, z: at.z + Math.sin(angle) * speed * age }
    const size = (0.11 + (i % 4) * 0.06) * fade
    g.gem(p, y, size, size * 2.6, i % 3 ? color : gold, fade, angle + age * speed)
  }
}

export class Battle {
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 135)
  private scene = new T.Scene()
  private terrain: ReturnType<typeof makeTerrain>
  private sun: T.DirectionalLight
  private effects: Effects
  private extra?: Ink
  private overlay: Overlay
  private actors = new Map<number, Puppet>()
  private shade = shadowTexture()
  private shadowMat = new T.MeshBasicMaterial({
    map: this.shade,
    depthWrite: false,
    transparent: true,
    opacity: 0.67,
  })
  private shadowGeo = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  private ringGeo = new T.RingGeometry(0.918, 1, 54).rotateX(-Math.PI / 2)
  private rings = [0x79eaff, 0xff5753, 0x9fff86, 0xffb545, 0xffed87].map(
    (color) => new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.91, depthWrite: false }),
  )
  private first = true
  private labels: Label[] = []
  readonly flip: number
  focus: Vec
  peek: Vec | null = null
  aim: Aim | null = null
  ppm = 1
  constructor(
    readonly surface: Surface,
    readonly arena: Arena,
    readonly team: Team,
    lang: Lang,
  ) {
    this.flip = team === 0 ? 1 : -1
    this.focus = pos(arena.bases[team])
    this.terrain = makeTerrain(arena)
    this.scene.add(this.terrain.root)
    this.sun = daylight(this.scene)
    this.scene.add(this.sun.target)
    const shadow = this.sun.shadow
    shadow.mapSize.set(1024, 1024)
    shadow.normalBias = 0.045
    shadow.bias = -0.0004
    shadow.intensity = 0.6
    shadow.radius = 2
    const camera = shadow.camera
    camera.left = camera.bottom = -23
    camera.right = camera.top = 23
    camera.far = 105
    camera.updateProjectionMatrix()
    surface.gl.shadowMap.type = T.PCFShadowMap
    this.effects = new Effects(this.scene)
    this.overlay = new Overlay(this, lang)
  }
  world(x: number, y: number) {
    return {
      x: this.focus.x + ((x - this.surface.width / 2) * this.flip) / this.ppm,
      z: this.focus.z + ((y - this.surface.height / 2) * this.flip) / (sin * this.ppm),
    }
  }
  vector(dx: number, dy: number) {
    return norm({ x: dx * this.flip, z: (dy * this.flip) / sin })
  }
  screen(p: Vec, y = 0) {
    return {
      x: this.surface.width / 2 + (p.x - this.focus.x) * this.ppm * this.flip,
      y: this.surface.height / 2 + ((p.z - this.focus.z) * this.flip * sin - y * cos) * this.ppm,
    }
  }
  mark(p: Vec, t: number) {
    this.overlay.mark(p, t)
  }
  private create(u: Unit, low: boolean): Puppet {
    const group = new T.Group()
    const actor = u.hero ? makeActor(u.hero, u, low) : undefined
    const piece = u.kind === 'hero' || u.kind === 'clone' ? undefined : makePiece(u.kind, u.team, u.tier)
    const model = actor ?? piece!
    const scale = actor ? Math.max(0.94, Math.pow(2.33 / Math.max(0.7, actor.height), 0.6)) * 1.12 : 1
    model.root.scale.multiplyScalar(scale)
    const height = model.height * scale
    const shade = new T.Mesh(this.shadowGeo, this.shadowMat)
    const extent = actor ? 1.12 : Math.max(0.66, u.r * 1.46)
    shade.scale.set(extent, 1, extent * 0.86)
    shade.position.set(0.08, 0.025, 0.02)
    shade.renderOrder = 1
    const ring = new T.Mesh(this.ringGeo, this.rings[0])
    ring.scale.setScalar(actor ? 1.06 : u.r * 1.25)
    ring.position.y = 0.04
    ring.renderOrder = 2
    group.add(shade, ring, model.root)
    group.position.set(u.x, 0, u.z)
    model.root.rotation.y = Math.atan2(u.dir.x, u.dir.z)
    this.scene.add(group)
    return { group, actor, piece, ring, shade, seen: -1, height, low, poseSpeed: 0 }
  }
  private drop(p: Puppet) {
    p.actor?.dispose()
    p.piece?.dispose()
    p.group.removeFromParent()
    p.group.clear()
  }
  private track(u: Unit, dt: number) {
    const { width: w, height: h } = this.surface
    // Extra side visibility on landscape phones, more vertical visibility in portrait.
    const span = Math.max(17.5, (16.8 * h) / w)
    this.ppm = h / span
    const halfX = w / this.ppm / 2,
      halfY = span / 2
    const a = this.arena
    const xMargin = Math.min(halfX * 0.47, a.width / 2),
      zMargin = Math.min(halfY * 0.51, a.height / 2)
    const desired = this.peek ?? {
      x: clamp(u.x + this.flip * (a.mode === 'duel' ? 1.85 : 0.55), xMargin, a.width - xMargin),
      z: clamp(u.z - this.flip * 1.18, zMargin, a.height - zMargin),
    }
    const d = this.first || this.peek || dist(this.focus, desired) > 10 ? 1 : 1 - Math.exp(-dt * 11.5)
    this.focus = {
      x: T.MathUtils.lerp(this.focus.x, desired.x, d),
      z: T.MathUtils.lerp(this.focus.z, desired.z, d),
    }
    this.first = false
    this.project(halfX, halfY)
  }
  private project(halfX: number, halfY: number) {
    const c = this.camera
    const { x, z } = this.focus
    c.position.set(x, 60 * sin, z + 60 * cos * this.flip)
    c.lookAt(x, 0, z)
    c.left = -halfX
    c.right = halfX
    c.top = halfY
    c.bottom = -halfY
    c.updateProjectionMatrix()
  }
  draw(f: Frame, me: Unit, dt: number) {
    this.track(me, dt)
    this.render(f, dt, me)
  }
  spectate(f: Frame, dt: number, view: SpectatorView) {
    this.focus = view.focus
    this.ppm = this.surface.height / view.span
    this.project(this.surface.width / this.ppm / 2, view.span / 2)
    this.render(f, dt, undefined, view)
  }
  private render(f: Frame, dt: number, me?: Unit, view?: SpectatorView) {
    const { width: w, height: h, low } = this.surface
    this.terrain.update(f.time, this.focus, low)
    // Keep a small, texel-aligned shadow frustum over the visible play area.
    this.surface.gl.shadowMap.enabled = this.sun.castShadow = !low
    const sx = Math.round(this.focus.x * 16) / 16,
      sz = Math.round(this.focus.z * 16) / 16
    this.sun.target.position.set(sx, 0, sz)
    this.sun.position.set(sx - 22, 39, sz + 18)
    this.shadowMat.opacity = low ? 0.66 : 0.49
    const followed = me ?? (view?.lock ? f.units.find((u) => u.id === view.lock) : undefined)
    this.labels.length = 0
    for (const p of this.actors.values()) p.group.visible = false
    for (const u of f.units) {
      if (u.hp <= 0) continue
      const t = this.screen(u)
      const bleed = this.ppm * (building(u) ? 6 : 3.7)
      if (t.x < -bleed || t.y < -bleed || t.x > w + bleed || t.y > h + bleed) continue
      const own = u.id === me?.id
      let p = this.actors.get(u.id)
      if (p?.actor && p.actor.root.name !== u.hero) {
        this.drop(p)
        p = undefined
      }
      const compact = low || (!own && dist(u, this.focus) > 10)
      if (!p) {
        p = this.create(u, compact)
        this.actors.set(u.id, p)
      }
      const { group, actor, piece, ring } = p
      const root = (actor ?? piece!).root
      group.visible = true
      const smoothing = own ? 33 : 23
      const v = group.position
      const snap = f.time - p.seen > 0.18 || Math.hypot(u.x - v.x, u.z - v.z) > 2.8
      v.x = snap ? u.x : T.MathUtils.damp(v.x, u.x, smoothing, dt)
      v.z = snap ? u.z : T.MathUtils.damp(v.z, u.z, smoothing, dt)
      const yaw = Math.atan2(u.dir.x, u.dir.z)
      const diff = yaw - root.rotation.y
      root.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (snap ? 1 : 1 - Math.exp(-24 * dt))
      p.seen = f.time
      if (ring) {
        const target = (me?.target ?? view?.lock) === u.id
        ring.visible = champion(u) || target
        ring.material = this.rings[target ? 4 : own ? 2 : u.team === 2 ? 3 : u.team]
        ring.scale.setScalar((actor ? 1.14 : u.r * 1.2) * (target ? 1.08 + 0.05 * Math.sin(9 * f.time) : 1))
      }
      if (actor) {
        if (p.low !== compact) {
          actor.detail(compact)
          p.low = compact
        }
        p.poseSpeed = T.MathUtils.damp(p.poseSpeed, u.moving ? u.stats.speed : 0, 18, dt)
        const pose = action(u, f, p.poseSpeed)
        actor.animate(dt, pose)
        const hop = pose.air ?? 0
        root.position.y =
          hop * (u.hero === 'frog' ? 1.48 : 0.75) +
          (u.hero === 'fish' ? 0.07 + 0.053 * Math.sin(f.time * 4) : 0)
        if (u.buffs.untargetable && u.hero === 'fish') root.position.y = -p.height * 0.68
        const vanished = u.hero === 'veil' && !!u.buffs.untargetable && u.lastSlot === 2
        root.visible = !vanished
        p.shade.visible = !vanished && hop < 0.82
      }
      if (piece && building(u)) {
        const dz = followed ? (u.z - followed.z) * this.flip : 0
        piece.fade(
          !!followed &&
            followed.hp > 0 &&
            Math.abs(followed.x - u.x) < u.r + followed.r &&
            dz > -1.1 &&
            dz < u.r * 0.6 + p.height * 0.85,
        )
      }
      piece?.update(u, f.time, dt)
      this.labels.push({ u, x: v.x, z: v.z, height: p.height + root.position.y })
    }
    for (const [id, p] of this.actors)
      if (!p.group.visible && f.time - p.seen > (p.actor ? 8 : 2)) {
        this.drop(p)
        this.actors.delete(id)
      }
    // The player effects palette uses a friendly side. Keep blue on the
    // same side throughout a broadcast, even when toggling fog or hero lock.
    const reference = me ?? f.units.find((u) => u.team === 0)
    if (reference) this.effects.update(f, reference, dt, low)
    if (view) {
      const mines = f.zones.filter((z) => z.team === 1 && z.tag === 'trickster-mine')
      if (mines.length || view.finale) this.extra ??= new Ink(this.scene)
      if (this.extra) {
        this.extra.begin(low)
        // Player effects deliberately omit hostile mines.
        for (const mine of mines) zone(this.extra, mine, mine.team, f.time)
        if (view.finale && f.winner !== null) shatter(this.extra, view.finale.at, view.finale.age, f.winner)
        this.extra.end()
      }
    }
    this.surface.gl.render(this.scene, this.camera)
    this.overlay.draw(f, me, view?.finale ? [] : this.labels, this.aim, view?.vision)
  }
  dispose() {
    this.overlay.dispose()
    this.terrain.dispose()
    this.effects.dispose()
    this.extra?.dispose()
    for (const p of this.actors.values()) this.drop(p)
    this.actors.clear()
    this.shade.dispose()
    this.shadowGeo.dispose()
    this.shadowMat.dispose()
    this.ringGeo.dispose()
    for (const m of this.rings) m.dispose()
    this.sun.shadow.dispose()
    this.surface.gl.shadowMap.enabled = false
    this.scene.clear()
  }
}
