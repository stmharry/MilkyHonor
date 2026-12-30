import * as T from 'three'
import { stature } from '../sim/augments.ts'
import { HatTowers } from './hats.ts'
import type { Pose } from '../art/index.ts'
import type { Aim } from '../bridge.ts'
import { clamp, dist, norm, pos } from '../sim/math.ts'
import { LAUNCH_BANNER_SECONDS, openingGate } from '../sim/rules.ts'
import { building, champion } from '../sim/units.ts'
import type { Arena, Frame, HeroId, Lang, Team, Unit, Vec } from '../sim/types.ts'
import type { Feedback } from '../net/feedback.ts'
import { RemoteMotion } from '../net/interpolation.ts'
import { CrystalFinale, DETONATION, FINALE_DURATION } from './finale.ts'
import type { Sfx } from './sfx.ts'
import { Effects } from './effects.ts'
import { HitPulse } from './hit-pulse.ts'
import { Overlay, pitch, type Label } from './field-overlay.ts'
import { Puppets } from './puppets.ts'
import { aimSun, inCover } from './sunlight.ts'
import { UploadStage } from './upload.ts'
import { TurretResponse } from './turret-response.ts'
import { BattleShadows, daylight, type Surface } from './surface.ts'
import { makeTerrain } from './terrain.ts'
import { TerrainShadows } from './terrain/shadows.ts'

const sin = Math.sin(pitch),
  cos = Math.cos(pitch)
const ease = (time: number, duration: number) =>
  time < 0 || time >= duration ? 0 : Math.sin((Math.PI * time) / duration)
const part = (time: number, duration: number) => (time <= 0 || time >= duration ? 0 : time / duration)
type ActionAges = { attackAge?: number; castAge?: number }

export function battlePose(u: Unit, f: Frame, velocity: number, feedback?: ActionAges, out: Pose = {}): Pose {
  const s = u.lastSlot
  // Enter the windup on the press itself. Keep the same lead after confirmation.
  const age = feedback?.castAge === undefined ? f.time - u.lastCastAt : feedback.castAge + 0.025
  const attack = feedback?.attackAge === undefined ? f.time - u.lastAttackAt : feedback.attackAge + 0.025
  // An older basic attack must not mask a newly pressed cast.
  const swing = feedback && age < attack ? 0 : ease(attack, 0.38)
  const hit = ease(f.time - u.lastHitAt, 0.25)
  const h = u.hero!
  const stunned = u.buffs.stun || u.buffs.airborne
  const idle = !stunned && velocity < 0.18 && age > 1 && attack > 0.7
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
  out.glance = 0
  if (h === 'sigma') {
    for (let i = 0; i < f.units.length; i++) {
      const v = f.units[i]
      if (v.kind === 'tower' && v.hp > 0 && dist(v, u) < 4.9) {
        out.glance = 0.9
        break
      }
    }
  }
  out.battle = true
  const casting = age >= 0 && age < (h === 'mai' && s === 2 ? 1.6 : 0.9)
  out.slot = casting ? s : undefined
  out.castAge = casting ? age : undefined
  out.speed = velocity
  out.stance = stunned
    ? 'stun'
    : idle && (h === 'frog' || h === 'sigma')
      ? 'ponder'
      : idle && h === 'powder'
        ? 'proud'
        : leap > 0.05 || (h === 'fish' && velocity > 0.3)
          ? 'glide'
          : 'walk'
  out.roll = roll
  out.air = leap || Number(!!u.buffs.airborne) * 0.7
  out.hurt = hit
  out.punch = roll || sigma ? 0 : strike
  out.swing = whip * 1.8 || swing || ease(age, 0.4)
  out.charge = h === 'veil' && s === 0 ? ease(age, 0.24) : s === 2 ? ease(age, 0.46) : 0
  out.slam = s === 2 ? ease(age - 0.39, 0.45) : 0
  out.halt = sigma ? ease(age, 1.7) : 0
  out.crouch = u.buffs.stealth ? 0.75 : 0
  return out
}

interface SpectatorView {
  focus: Vec
  span: number
  vision: Team | 'full'
  lock?: number
}

type Sample = (unit: Unit, out: Vec) => boolean
type Ending = {
  effect: CrystalFinale
  at: Vec
  start: Vec
  span: number
  age: number
  rest: number
}

type PrepProgress = (fraction: number, heroesDone: number, heroesTotal: number) => void

class UploadProgress {
  heroesDone = 0
  readonly heroesTotal: number
  completed = 0
  batches: number
  readonly listeners = new Set<PrepProgress>()
  readonly kits = new Set<HeroId>()

  constructor(roster: readonly Unit[], hats: boolean) {
    for (const u of roster) if (u.hero) this.kits.add(u.hero)
    this.heroesTotal = roster.reduce((n, u) => n + Number(!!u.hero), 0)
    // Hats, towers, overlays, two crystal teams, shared effects, each
    // distinct kit and the final Ink upload. Puppets adds its own batches.
    this.batches = (hats ? 7 : 6) + this.kits.size
  }

  advance(ready: boolean) {
    // Only completing the generator (including stage disposal) can report 1.
    this.completed = ready ? this.batches : Math.min(this.completed + 1, this.batches - 1)
    if (this.listeners.size) for (const listener of this.listeners) this.report(listener)
  }

  report(callback: PrepProgress) {
    // Sculpting and compiling a hero costs several small scenery uploads.
    // Give each rig six shares so a Classic load doesn't spend most of its
    // time on the first ten points and then race through the structures.
    const extra = 5
    const done = this.completed + extra * this.heroesDone
    const total = this.batches + extra * this.heroesTotal
    callback(done / total, this.heroesDone, this.heroesTotal)
  }
}

export class Battle {
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 135)
  private scene = new T.Scene()
  private terrain: ReturnType<typeof makeTerrain>
  private sun: T.DirectionalLight
  private effects: Effects
  private readonly compactModel: boolean
  private towers: TurretResponse
  private overlay: Overlay
  private actors = new Puppets(this.scene)
  private hats?: HatTowers
  private shadows = new BattleShadows()
  private shadowTime = -1
  private landscape?: TerrainShadows
  private point = { x: 0, y: 0 }
  private tracked = { x: 0, z: 0 }
  private ages: ActionAges = {}
  private pose: Pose = {}
  private finaleFrame?: Frame
  private ending?: Ending
  private finales = new Map<Team, { at: Vec; effect: CrystalFinale }>()
  private audienceMotion?: RemoteMotion
  private lastSpectated?: Frame
  private first = true
  private labels: Label[] = []
  private labelPool: Label[] = []
  readonly flip: number
  focus: Vec
  peek: Vec | null = null
  aim: Aim | null = null
  targetId = 0
  lockedId = 0
  private readonly impact = new HitPulse()
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private readonly kicked = { x: 0, z: 0 }
  ppm = 1
  constructor(
    readonly surface: Surface,
    readonly arena: Arena,
    readonly team: Team,
    lang: Lang,
    private readonly sound?: Pick<Sfx, 'finale'>,
  ) {
    this.flip = team === 0 ? 1 : -1
    this.focus = pos(arena.bases[team])
    // Lock the rig tessellation for this match. Adaptive quality still
    // adjusts the framebuffer, decorations and shadow pass independently.
    this.compactModel = surface.battery
    this.terrain = makeTerrain(arena, surface.battery)
    this.scene.environment = surface.environment
    this.scene.environmentIntensity = 0.27
    this.scene.add(this.terrain.root)
    // The orthographic focus is 60 m from the lens. Keep the playfield
    // clear around the player and haze the far bank and recessed terraces.
    this.scene.fog = new T.Fog(0xaddeda, 59, 103)
    this.sun = daylight(this.scene)
    this.scene.add(this.sun.target)
    const shadow = this.sun.shadow
    shadow.intensity = 0.83
    this.towers = new TurretResponse(this.scene, arena)
    if (arena.mode === 'aram') this.hats = new HatTowers(this.scene)
    this.effects = new Effects(this.scene, arena)
    this.overlay = new Overlay(this, lang)
    surface.enterBattle()
  }
  private warming?: Generator<void>
  private linking?: Promise<T.Object3D>
  private progress?: UploadProgress
  private ready = false
  private released = false

  private createLandscape() {
    const { root, scenery } = this.terrain
    return (this.landscape = new TerrainShadows(this.surface.gl, scenery, root, this.sun))
  }

  private *upload(roster: readonly Unit[], progress: UploadProgress) {
    const stage = new UploadStage(this.surface, this.scene)
    try {
      yield* this.actors.prime(stage, this.arena, roster, this.compactModel, progress)
      if (this.hats) {
        this.hats.warm(stage)
        yield
      }
      if (this.linking) this.actors.warmGround(stage)
      this.towers.warm(stage)
      yield
      this.overlay.warm()
      // One reusable set for the roster, clones, buildings and nearby waves.
      const seed = roster[0]
      if (seed) while (this.labelPool.length < 64) this.labelPool.push({ u: seed, x: 0, z: 0, height: 0 })
      yield
      for (const team of [0, 1] as const) {
        if (!this.ending) this.finale(team).effect.warm(stage)
        yield
      }
      yield* this.effects.prime(stage, progress.kits)
      // Depth materials are selected by a real sun pass. Stage those too
      // on the bridge, or whenever the match starts with shadows off.
      if ((this.surface.low || this.linking) && !this.landscape) this.createLandscape().warm()
    } finally {
      stage.dispose()
    }
  }

  // Spend at most one small batch in a turn. Each yield is at a complete
  // rig or archetype, never in a half-applied outfit or WebGL pass.
  advanceUpload(roster: readonly Unit[]) {
    if (this.ready || this.released) return
    const p = (this.progress ??= new UploadProgress(roster, !!this.hats))
    const warming = (this.warming ??= this.upload(roster, p))
    const until = performance.now() + 5
    do {
      if (warming.next().done) {
        this.warming = undefined
        this.ready = true
      }
      p.advance(this.ready)
    } while (!this.ready && !this.released && performance.now() < until)
  }

  async prepare(f: Frame, onProgress?: PrepProgress) {
    if (this.released) return
    const p = (this.progress ??= new UploadProgress(f.roster, !!this.hats))
    if (onProgress) {
      onProgress(0, 0, p.heroesTotal)
      if (p.completed) p.report(onProgress)
      p.listeners.add(onProgress)
    }
    try {
      if (this.arena.mode === 'aram' && !this.ready && !this.warming) {
        this.linking ??= this.shadows.prepare(this.surface.gl, this.sun, this.scene, this.camera)
      }
      while (!this.ready && !this.released) {
        this.advanceUpload(f.roster)
        if (!this.ready && !this.released)
          await new Promise<void>((done) => requestAnimationFrame(() => done()))
      }
      if (this.linking) await this.linking
    } finally {
      if (onProgress) p.listeners.delete(onProgress)
    }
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
  screen(p: Vec, y = 0, out = { x: 0, y: 0 }) {
    out.x = this.surface.width / 2 + (p.x - this.focus.x) * this.ppm * this.flip
    out.y = this.surface.height / 2 + ((p.z - this.focus.z) * this.flip * sin - y * cos) * this.ppm
    return out
  }
  mark(p: Vec, t: number) {
    this.overlay.mark(p, t)
  }
  private track(u: Unit, dt: number, impact: number, training: boolean) {
    const { width: w, height: h } = this.surface
    // Extra side visibility on landscape phones, more vertical visibility in portrait.
    const span = Math.max(17.5, (16.8 * h) / w)
    this.ppm = h / span
    const halfX = w / this.ppm / 2,
      halfY = span / 2
    const a = this.arena
    const xMargin = Math.min(halfX * 0.47, a.width / 2),
      zMargin = Math.min(halfY * 0.51, a.height / 2)
    const x =
      this.peek?.x ??
      clamp(u.x + this.flip * (a.mode !== 'classic' ? 1.85 : 0.55), xMargin, a.width - xMargin)
    // Reserve the short phone's top strip for the open training drawer.
    // Keep framing stable when it folds and while the player aims.
    const extra = training ? clamp((465 - h) / 53, 0, 2.7) : 0
    const z = this.peek?.z ?? clamp(u.z - this.flip * (1.18 + extra), zMargin, a.height - zMargin)
    const d =
      this.first || this.peek || Math.hypot(this.focus.x - x, this.focus.z - z) > 10
        ? 1
        : 1 - Math.exp(-dt * 11.5)
    this.tracked.x = T.MathUtils.lerp(this.tracked.x, x, d)
    this.tracked.z = T.MathUtils.lerp(this.tracked.z, z, d)
    this.focus = this.tracked
    // Offset the shot and projected labels together, leaving the tracking
    // spring untouched. One takedown moves the field by at most two CSS px.
    if (impact > 0) {
      this.kicked.x = this.tracked.x
      this.kicked.z = this.tracked.z + (this.flip * impact * 2) / (this.ppm * sin)
      this.focus = this.kicked
    }
    this.first = false
    this.project(halfX, halfY)
  }
  private project(halfX: number, halfY: number) {
    const c = this.camera
    const { x, z } = this.focus
    c.position.set(x, 60 * sin, z + 60 * cos * this.flip)
    c.lookAt(x, 0, z)
    if (c.right === halfX && c.top === halfY) return
    c.left = -halfX
    c.right = halfX
    c.top = halfY
    c.bottom = -halfY
    c.updateProjectionMatrix()
  }
  draw(f: Frame, me: Unit, dt: number, sample?: Sample, feedback?: Feedback) {
    if (f.winner === null) {
      const enabled =
        !this.surface.low &&
        !this.surface.battery &&
        !this.reduceMotion.matches &&
        !this.aim &&
        !this.peek &&
        !document.hidden &&
        dt > 0
      this.track(me, dt, this.impact.update(f, me, dt, enabled), !!f.roster[1]?.dummy)
    }
    return this.render(f, dt, me, undefined, sample, feedback)
  }
  spectate(f: Frame, dt: number, view: SpectatorView) {
    if (f.winner === null) {
      this.focus = view.focus
      this.ppm = this.surface.height / view.span
      this.project(this.surface.width / this.ppm / 2, view.span / 2)
      const motion = (this.audienceMotion ??= new RemoteMotion())
      if (this.lastSpectated !== f) {
        motion.capture(f, 0)
        this.lastSpectated = f
      }
      motion.advance(dt)
    }
    return this.render(f, dt, undefined, view, this.sampleAudience)
  }
  private sampleAudience = (u: Unit, out: Vec) => this.audienceMotion?.sample(u, out) ?? false

  private finale(team: Team) {
    let ready = this.finales.get(team)
    if (!ready) {
      const crystal = this.arena.structures.find((s) => s.kind === 'crystal' && s.team === team)
      const at = pos(crystal ?? this.arena.bases[team])
      ready = { at, effect: new CrystalFinale(this.scene, at, team) }
      this.finales.set(team, ready)
    }
    return ready
  }

  // One presentation clock, independent of the terminal simulation tick.
  // Start from the current shot, including a manual camera or minimap peek.
  private finish(winner: Team, dt: number) {
    const { height: h, width: w, low } = this.surface
    if (!this.ending) {
      const team = winner === 0 ? 1 : 0
      this.ending = {
        ...this.finale(team),
        start: pos(this.focus),
        span: clamp(h / this.ppm, 12, 40),
        age: 0,
        rest: 0,
      }
      document.body.dataset.finale = 'overload'
      this.sound?.finale('overload')
    }
    const shot = this.ending
    const before = shot.age
    const age = (shot.age = Math.min(FINALE_DURATION, before + dt))
    if (before < DETONATION && age >= DETONATION) {
      document.body.dataset.finale = 'impact'
      this.sound?.finale('detonate')
    }
    if (before < 2 && age >= 2) document.body.dataset.finale = 'embers'
    const travel = clamp(age / 0.24, 0, 1)
    const pan = 1 - (1 - travel) ** 3
    const impact = age - DETONATION
    const shake = impact < 0 ? 0.055 * (age / DETONATION) ** 2 : 0.31 * Math.exp(-7 * impact)
    this.tracked.x = T.MathUtils.lerp(shot.start.x, shot.at.x, pan) + Math.sin(age * 110) * shake
    this.tracked.z =
      T.MathUtils.lerp(shot.start.z, shot.at.z - 1.45 * this.flip, pan) + Math.sin(age * 75) * shake
    this.focus = this.tracked
    const widen = 1 - Math.exp(-4 * Math.max(0, impact))
    const target = Math.max(14, (13.6 * h) / w) + 2.45 * widen
    const span = T.MathUtils.lerp(shot.span, target, pan)
    this.ppm = h / span
    this.project(w / this.ppm / 2, span / 2)
    if (before >= FINALE_DURATION) shot.rest += dt
    shot.effect.draw(age + shot.rest, low)
    return age
  }

  private render(
    f: Frame,
    dt: number,
    me?: Unit,
    view?: SpectatorView,
    sample?: Sample,
    feedback?: Feedback,
  ) {
    if (f.winner !== null) {
      const age = this.finish(f.winner, dt)
      // The wreckage owns the only animation clock once the crest appears.
      if (age === FINALE_DURATION) dt = 0
      // Drain transient effects without changing the final scoreboard or
      // replaying the generic tower blast on top of the crystal's overload.
      const frame = (this.finaleFrame ??= { ...f, shots: [], events: [] })
      const { events, shots } = frame
      Object.assign(frame, f)
      frame.time = f.time + age
      frame.shots = shots
      frame.events = events
      events.length = 0
      for (const e of f.events) {
        if (e.type !== 'end' && !(e.type === 'tower' && e.tag === 'crystal')) events.push(e)
      }
      f = frame
      sample = undefined
    }
    const { width: w, height: h, low, tier } = this.surface
    const environment = this.surface.environment
    // A seek, resume or rebuilt context cannot use the last depth texture.
    if (this.scene.environment !== environment || f.time < this.shadowTime || f.time - this.shadowTime > 0.1)
      this.shadows.invalidate()
    this.shadowTime = f.time
    this.scene.environment = environment
    this.effects.setAtmosphere(this.focus, tier)
    if (!view && !this.ready && f.time < openingGate(f.mode)) this.advanceUpload(f.roster)
    aimSun(
      this.sun,
      this.focus.x,
      this.focus.z,
      this.camera.right,
      this.camera.top / sin,
      tier,
      this.surface.detail,
      this.surface.phone,
    )
    // Keep blue as the friendly palette throughout a broadcast, even under hero lock.
    let followed = me,
      reference = me
    if (!me) {
      for (let i = 0; i < f.units.length; i++) {
        const u = f.units[i]
        if (!reference && u.team === 0) reference = u
        if (view?.lock && u.id === view.lock) followed = u
        if (reference && (!view?.lock || followed)) break
      }
    }
    const now = reference ? this.effects.update(f, reference, dt, low, feedback, !!view) : f.time
    if (!low && !this.landscape) this.createLandscape()
    this.terrain.update(now, this.camera, low, tier, f.units)
    this.towers.update(f, me, low)
    const vision = view?.vision ?? this.team
    // Offline actions can also arrive between ticks. Follow the effects clock
    // unless prediction already knows the exact time since the button press.
    const ages = me && !this.ending ? this.ages : undefined
    if (ages && me) {
      ages.attackAge = feedback?.attackAge ?? Math.max(0, now - me.lastAttackAt)
      ages.castAge = feedback?.castAge ?? Math.max(0, now - me.lastCastAt)
    }
    let count = 0
    this.actors.begin(low)
    this.hats?.begin()
    // All visible bodies share the same frame step. Evaluate each spring
    // once, retaining the exact MathUtils.damp interpolation order.
    const ownerStep = 1 - Math.exp(-33 * dt)
    const followStep = 1 - Math.exp(-23 * dt)
    const turnStep = 1 - Math.exp(-24 * dt)
    const gaitStep = 1 - Math.exp(-18 * dt)
    for (let i = 0; i < f.units.length; i++) {
      const u = f.units[i]
      if (u.hp <= 0 || (u.x === -1 && u.z === -1)) continue
      const t = this.screen(u, 0, this.point)
      const bleed = this.ppm * (building(u) ? 6 : 3.7)
      // A tower of hats can enter the bottom of the screen before its owner.
      const bottom = u.hats ? this.ppm * Math.min(11, 4.5 + 0.5 * u.hats) : bleed
      if (t.x < -bleed || t.y < -bleed || t.x > w + bleed || t.y > h + bottom) continue
      const own = u.id === me?.id
      const target = (me ? this.targetId : view?.lock) === u.id
      const p = this.actors.take(u, this.compactModel)
      if (p.cover) p.cover.value = Number(inCover(this.arena, f, u, vision))
      const { group, actor, piece, ring } = p
      const root = (actor ?? piece!).root
      const size = u.augments ? stature(u) : 1
      if (group.scale.x !== size || (p.resumed && size !== 1)) {
        group.scale.setScalar(size)
        p.shade.extent = 1.12 * size
      }
      const v = group.position
      const dx = u.x - v.x, dz = u.z - v.z
      const snap = f.time < p.seen || f.time - p.seen > 0.75 || dx * dx + dz * dz > 16
      if (sample) {
        // Network actors have already been interpolated or predicted. A
        // second damping pass would restart the surge after every packet.
        if (own || !sample(u, v)) {
          v.x = u.x
          v.z = u.z
        }
      } else {
        const step = own ? ownerStep : followStep
        v.x = snap ? u.x : (1 - step) * v.x + step * u.x
        v.z = snap ? u.z : (1 - step) * v.z + step * u.z
      }
      if (u.dir.x || u.dir.z) {
        const yaw = Math.atan2(u.dir.x, u.dir.z)
        // Setting an Euler component also rebuilds the quaternion. Leave
        // settled poses alone, including stationary towers and soldiers.
        const rotation = root.rotation
        if (yaw !== rotation.y) {
          const diff = yaw - rotation.y
          rotation.y = own || snap ? yaw : rotation.y + Math.atan2(Math.sin(diff), Math.cos(diff)) * turnStep
        }
      }
      p.seen = f.time
      ring.visible = champion(u) || target
      ring.color = target ? 4 : own ? 2 : u.team === 2 ? 3 : u.team
      ring.radius = (actor ? 1.14 * size : u.r * 1.2) * (target ? 1.08 : 1)
      if (actor) {
        p.poseSpeed = (1 - gaitStep) * p.poseSpeed + gaitStep * (u.moving ? u.stats.speed : 0)
        const pose = battlePose(u, f, p.poseSpeed, own ? ages : undefined, this.pose)
        // Settle damped poses on re-entry, including short gaps in vision.
        actor.animate(p.resumed ? 2 : dt, pose)
        const hop = pose.air ?? 0
        root.position.y =
          hop * (u.hero === 'frog' ? 1.48 : 0.75) +
          (u.hero === 'fish' ? 0.07 + 0.053 * Math.sin(f.time * 4) : 0)
        if (u.buffs.untargetable && u.hero === 'fish') root.position.y = -p.height * 0.68
        const visible = !(u.hero === 'veil' && u.buffs.untargetable && u.lastSlot === 2)
        root.visible = visible
        p.shade.visible = visible && hop < 0.82
        if (visible && u.hats && !(u.hero === 'fish' && u.buffs.untargetable)) {
          this.hats?.stack(root, u, now, size)
        }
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
      if (root.visible && !low) {
        if (snap) this.shadows.invalidate()
        this.shadows.caster(u.id)
      }
      // The friendly crystal sits directly under the opening countdown.
      if (
        u.kind !== 'crystal' ||
        u.team !== me?.team ||
        f.time >= openingGate(f.mode) + LAUNCH_BANNER_SECONDS
      ) {
        const label = (this.labelPool[count] ??= { u, x: 0, z: 0, height: 0 })
        this.labels[count] = label
        label.u = u
        label.x = v.x
        label.z = v.z
        // Follow the animated head. The hat tower grows behind the overlay.
        label.height = (p.height + root.position.y) * size
        count++
      }
    }
    this.labels.length = count
    this.hats?.end()
    this.actors.end(f.time)
    this.shadows.render(this.surface, this.sun, this.scene, this.camera, false, this.landscape)
    if (this.ending) this.overlay.finale(f, this.labels, FINALE_DURATION - this.ending.age)
    else this.overlay.draw(f, me, this.labels, this.aim, view?.vision, now)
    return this.ending?.age === FINALE_DURATION
  }
  dispose() {
    if (this.released) return
    this.released = true
    this.warming?.return(undefined)
    this.warming = undefined
    this.towers.dispose()
    for (const { effect } of this.finales.values()) effect.dispose()
    this.finales.clear()
    if (this.ending) delete document.body.dataset.finale
    this.overlay.dispose()
    this.landscape?.dispose()
    this.terrain.dispose()
    this.effects.dispose()
    this.actors.dispose()
    this.hats?.dispose()
    this.labels.length = this.labelPool.length = 0
    this.finaleFrame = this.lastSpectated = undefined
    this.sun.shadow.dispose()
    this.scene.clear()
    this.surface.leaveBattle()
  }
}
