import * as T from 'three'
import { clamp } from '../sim/math.ts'
import type { Team, Vec } from '../sim/types.ts'
import { gold, Ink, TAU, white } from './effects/ink.ts'
import { makePiece } from './pieces.ts'
import { blue, Part, red, Sculpt, type Enamel } from './pieces/sculpt.ts'
import { sampler } from './terrain/garden.ts'
import type { UploadStage } from './upload.ts'

export const FINALE_DURATION = 2.4
export const DETONATION = 0.45

const soot = new T.Color(0x211725)
const fire = new T.Color(0xff591b)
const gravity = 26
const rebounds = [0.32, 0.1]
const seam = [0.8, 0.94, 1.03, 0.84, 0.39]
const shardCount = 80
const fade = (t: number) => clamp(1 - t, 0, 1)

// Preserve the original sixteen-sided footing and eight leaf sockets. Only
// stumps of the porcelain and twisted pieces of the gilding survive the blast.
function wreckage(c: Enamel) {
  const random = sampler(429)
  const sculpt = new Sculpt()
  const p = new Part(sculpt)
  p.loft(
    0x493b47,
    [
      [0, 1.94],
      [0.1, 2],
      [0.19, 1.91],
      [0.2, 1.18],
      [0.09, 0.92],
      [0.09, 0],
    ],
    16,
    true,
  )
  p.band(0x896040, 0.14, 1.99, 0.048, 16)
  p.around(16, 1.58, (rim, i) => {
    const h = 0.28 + random() * 0.25
    const block = rim.at(0, 0, random() * 0.18, 0, random() * 0.27, random() * 0.32 - 0.16)
    block.loft(
      i % 3 ? 0x594959 : 0x82716c,
      [
        [0.08, 0.37, 0.38],
        [h, 0.35, 0.31],
        [h + 0.09, 0.26, 0.25],
        [h + 0.09, 0],
      ],
      6,
      true,
    )
    if (i % 2) return
    block.gem(0xa27648, 0, h, 0.23, 0.29, 0.13, 0.08)
    block.gem(i % 4 ? 0xc6ab8c : c.deep, 0, h, -0.1, 0.23, 0.18 + random() * 0.49, 0.17, 5)
  })
  for (let i = 0; i < 48; i++) {
    const r = i % 3 ? 2 + random() ** 2 * 1.66 : random() * 1.33
    const size = 0.07 + random() ** 2 * 0.23
    const rock = p.at(0, 0, 0, i * 2.4).at(0, r < 2 ? 0.12 : 0.01, r, i, random())
    rock.gem(i % 5 ? 0x443846 : 0x967457, 0, 0, 0, size, size * 0.84, size * 1.26, 4)
  }
  return new T.Mesh(
    sculpt.finish().geometry,
    new T.MeshPhongMaterial({ vertexColors: true, flatShading: true }),
  )
}

function splinters() {
  const sculpt = new Sculpt()
  new Part(sculpt).loft(
    0xffffff,
    [
      [-1, 0, 0, -0.3],
      [-0.31, 1, 0.77],
      [0.42, 0.67, 0.55, 0.2],
      [1, 0, 0, 0.48],
    ],
    5,
    true,
  )
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    flatShading: true,
    shininess: 42,
    specular: 0x89877e,
  })
  return new T.InstancedMesh(sculpt.finish().geometry, material, shardCount)
}

// A soft additive disc per light, including the hot trails and flare. The
// horizontal plane looks the same from either end of the field.
function lights() {
  const disc = new T.RingGeometry(0, 1, 16, 5)
  const positions = disc.getAttribute('position')
  const rgba = new T.BufferAttribute(new Float32Array(positions.count * 4), 4)
  for (let i = 0; i < positions.count; i++) {
    const r = Math.hypot(positions.getX(i), positions.getY(i))
    rgba.setXYZW(i, 1, 1, 1, Math.max(0, 1 - r) ** 2.6)
  }
  disc.setAttribute('color', rgba)
  disc.rotateX(-Math.PI / 2)
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: T.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new T.InstancedMesh(disc, material, shardCount + 12)
  mesh.renderOrder = 6
  return mesh
}

function trajectories(c: Enamel) {
  const random = sampler(508)
  return Array.from({ length: shardCount }, (_, i) => {
    const size = i % 5 === 0 ? 0.21 + random() * 0.11 : 0.06 + random() * 0.125
    const y = 1.8 + random() * 1.82
    const vy = 1 + random() * 10
    const impact = Math.sqrt(vy * vy + 2 * gravity * y)
    return {
      size,
      y,
      vy,
      impact,
      hit: (vy + impact) / gravity,
      angle: i * 2.4 + random() * 0.25,
      speed: 2.3 + random() * 7,
      length: 1.56 + random() * 1.55,
      spin: (i % 2 ? 1 : -1) * (4 + random() * 11),
      color: new T.Color(i % 4 === 1 ? 0xffba37 : i % 3 ? c.gem : c.mid),
    }
  })
}

export class CrystalFinale {
  private readonly root = new T.Group()
  // Even at full detail the simultaneous rings, trails, scars and shard
  // shadows fit in 8192 vertices. Avoid reserving two full combat buffers.
  private readonly ink = new Ink(this.root, 8192)
  private readonly core: ReturnType<typeof makePiece>
  private readonly ruin: ReturnType<typeof wreckage>
  private readonly paths: ReturnType<typeof trajectories>
  private readonly shards = splinters()
  private readonly glow = lights()
  private readonly tint: T.Color
  private readonly transform = new T.Object3D()
  private readonly color = new T.Color()
  private settled = false
  private disposed = false

  constructor(
    private readonly scene: T.Scene,
    private readonly at: Vec,
    team: Team,
  ) {
    const enamel = team ? red : blue
    this.tint = new T.Color(enamel.gem)
    this.core = makePiece('crystal', team, 0)
    this.paths = trajectories(enamel)
    this.ruin = wreckage(enamel)
    this.ruin.name = 'Shattered footing'
    this.shards.name = 'Crystal shards'
    this.glow.name = 'Crystal radiance'
    this.ruin.position.set(at.x, 0, at.z)
    this.shards.frustumCulled = this.glow.frustumCulled = false
    this.root.add(this.core.root, this.ruin, this.shards, this.glow)
    this.draw(0, false)
  }

  warm(stage: UploadStage): void {
    if (this.disposed) return
    // Impact fills both instance colour buffers and exercises the longest
    // trail list. Include the intact rig in the same private shadow pass.
    this.draw(DETONATION, false)
    this.root.removeFromParent()
    this.core.root.visible = true
    this.core.root.position.copy(this.ruin.position)
    // The stage camera covers the origin, not the team's actual base.
    this.root.position.set(-this.at.x, 0, -this.at.z)
    try {
      stage.draw(this.root)
    } finally {
      this.root.position.set(0, 0, 0)
      this.root.visible = false
    }
  }

  draw(age: number, low: boolean) {
    if (this.disposed) return
    if (!this.root.parent) this.scene.add(this.root)
    this.root.visible = true
    // After the last bounce only the ember light changes. Keep the settled
    // geometry on the GPU until a seek or a quality change.
    const hold = Math.max(0, age - FINALE_DURATION)
    this.glow.material.color.setScalar(1 + 0.22 * Math.sin(hold * 3) + 0.1 * Math.sin(hold * 7))
    if (age >= FINALE_DURATION && this.settled && this.ink.low === low) return
    this.settled = age >= FINALE_DURATION
    const t = clamp(age, 0, FINALE_DURATION) - DETONATION
    this.ink.begin(low)
    this.shards.count = this.glow.count = 0
    this.core.root.visible = t < 0
    this.ruin.visible = t >= 0
    if (t < 0) this.overload(1 + t / DETONATION)
    else {
      this.scars(t)
      this.shatter(t)
      this.blast(t)
    }
    this.ink.end()
    for (const mesh of [this.shards, this.glow]) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }

  private light(p: Vec, y: number, radius: number, c: T.Color, power: number, height = radius) {
    if (power < 0.01) return
    const m = this.transform.matrix.makeScale(radius, 1, height * 1.3).setPosition(p.x, y, p.z)
    this.glow.setMatrixAt(this.glow.count, m)
    this.glow.setColorAt(this.glow.count++, this.color.copy(c).multiplyScalar(power ** 2))
  }

  private overload(u: number) {
    const { ink: g, at, core } = this
    const heat = u * u
    const shake = 0.12 * heat
    core.root.position.set(at.x + shake * Math.sin(51 * u), 0, at.z + shake * Math.sin(70 * u))
    // Private instance of the two hinges authored in landmarks.crystal.
    const mesh = core.root.children[0] as T.SkinnedMesh<T.BufferGeometry, T.MeshPhongMaterial>
    const [, heart, orbit] = mesh.skeleton.bones
    const size = 1 + 0.35 * heat + 0.045 * u * Math.sin(u * 24)
    heart.scale.setScalar(size)
    heart.rotation.y = -0.35 * u - 0.7 * heat
    orbit.rotation.y = u + 2.7 * heat
    orbit.scale.setScalar(1 + 0.31 * u)
    mesh.material.emissive.setRGB(0.58, 0.31, 0.1).multiplyScalar(heat)
    this.light(at, 3, 3.4 + u, gold, 0.15 + 0.52 * heat)
    this.light(at, 3, 2.5, white, u ** 7)
    this.light(at, 3, 7 * u, gold, u ** 5, 0.31)

    // Zigzag seams follow the taper of the heart under its gilded belt.
    for (let i = 0; i < 7; i++) {
      const angle = (i * TAU) / 7 - heart.rotation.y
      let p = g.radial(core.root.position, angle, 0.36 * size)
      let y = 2.94 + 1.32 * size
      for (let j = 0; j < seam.length; j++) {
        const r = seam[j]
        const q = g.radial(core.root.position, angle + 0.26 * Math.sin(j * 3 + i * 7), r * size)
        const next = y - 0.48 * size
        const a = clamp(4 * u - j * 0.36 - (i % 3) * 0.29, 0, 1)
        g.ribbon(p, q, y, next, 0.074 * u, 0.1 * u, gold, a)
        g.ribbon(p, q, y, next, 0.032 * u, 0.048 * u, white, a)
        p = q
        y = next
      }
    }
    const reach = 2 + 4 * (1 - u) ** 2
    g.arc(at, reach, 0.12, gold, 0.45 + u * 0.5, 0.09, 0, TAU, 0, 0.67)
    for (let i = 0; i < (g.low ? 22 : 42); i++) {
      const a = i * 2.4 + heat
      const f = (i * 0.38197 + u * 1.3) % 1
      const r = 0.85 + (1 - f) * (reach + 1)
      const q = g.radial(at, a, r)
      const y = 0.13 + f ** 2 * (i % 3 ? 3 : 5.8)
      const alpha = Math.sin(Math.PI * f)
      g.ribbon(
        g.radial(at, a - 0.16, r + 1.5),
        q,
        y * 0.52,
        y,
        0.01,
        0.062,
        i % 2 ? gold : this.tint,
        0,
        alpha,
      )
      g.gem(q, y, 0.064, 0.15, white, alpha, a)
    }
  }

  private shatter(t: number) {
    const { ink: g, at, shards, transform } = this
    const hot = fade(t / 0.78)
    for (let i = 0; i < (g.low ? 45 : shardCount); i++) {
      const s = this.paths[i]
      // Solve impacts in closed form. Tangential speed and spin lose energy
      // on contact as well, so a late frame can jump straight to the rubble.
      let travel = Math.min(s.hit, t)
      let y = s.y + t * (s.vy - 0.5 * gravity * t)
      let elapsed = t - s.hit
      for (const restitution of rebounds) {
        if (elapsed < 0) break
        const rebound = s.impact * restitution
        const duration = (2 * rebound) / gravity
        const dt = Math.min(elapsed, duration)
        travel += dt * restitution
        y = dt * (rebound - 0.5 * gravity * dt)
        elapsed -= duration
      }
      const d = 0.56 + s.speed * travel
      const q = g.radial(at, s.angle, d)
      const keep = d < 4.8 ? 0.72 : i % 4 === 0 ? 0.37 : 0
      const size = s.size * Math.max(keep, fade((t - 1.09 - 0.04 * (i % 7)) / 0.59))
      if (size < 0.006) continue
      const spin = s.angle + s.spin * travel
      const pitch = Math.PI / 2 + Math.sin(spin) * Math.min(1.5, y * 3)
      y += size + (d < 2 ? 0.14 : 0)
      transform.position.set(q.x, y, q.z)
      transform.rotation.set(pitch, spin * 0.65, spin, 'YXZ')
      transform.scale.set(size, size * s.length, size)
      transform.updateMatrix()
      shards.setMatrixAt(shards.count, transform.matrix)
      shards.setColorAt(shards.count++, this.color.copy(s.color).lerp(white, hot ** 4))
      this.light(q, y, size * 5, s.color, 0.52 * hot + 0.13 * fade(t / 1.5))
      if (hot > 0 && t < s.hit) {
        const dt = Math.min(t, 0.13 * hot)
        g.ribbon(
          g.radial(at, s.angle, d - dt * s.speed),
          q,
          y - dt * (s.vy - gravity * (t - 0.5 * dt)),
          y,
          0.006,
          size * 0.9,
          s.color,
          0,
          0.78 * hot,
        )
      }
      if (y < 1.6) g.arc(q, size * 1.55, size * 1.55, soot, 0.46 * fade(y / 1.6), 0.04, 0, TAU, 1)
    }
  }

  private blast(t: number) {
    const { ink: g, at, tint } = this
    for (let i = 0; i < 3; i++) {
      const f = (t - 0.145 * i) / (1.05 + 0.08 * i)
      if (f < 0 || f >= 1) continue
      const k = 1 - f
      const r = 1.6 + (12 - i * 1.85) * (1 - k ** 2)
      const c = i === 1 ? tint : gold
      g.arc(at, r, 1.48 * k, c, k * 0.68, 0.12, 0, TAU, 0)
      g.arc(at, r, 0.32 * k, c, k, 0.12, 0, TAU, 0, k * 0.96)
      g.arc(at, r, 0.04 + 0.079 * k, white, k, 0.14)
      for (let j = 0; j < 8; j++)
        g.arc(at, r + 0.38, 0.14 * k, c, k, 0.15, (j * TAU) / 8 + f + i, 0.53, 0.24, 0.46 * k, true)
    }

    const beam = fade(t / 0.88)
    if (!beam) return
    const flash = fade(t / 0.37) ** 2
    this.light(at, 2.8, 9, gold, 0.89 * flash + 0.28 * beam)
    this.light(at, 2.8, 4.7, white, flash)
    this.light(at, 2.8, 13, white, flash, 0.53)
    this.light(at, 5, 2.8 * beam, gold, 0.89 * beam, 12)
    g.arc(at, 1.78 * beam, 1.16 * beam, gold, 0.64 * beam, 0.12, 0, TAU, 0, 14)
    g.arc(at, 0.91 * beam, 0.75 * beam, white, beam, 0.12, 0, TAU, 0.15, 17)
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12 + t * 2
      const q = g.radial(at, a, 1.5 * beam)
      g.ribbon(
        q,
        g.radial(at, a, 1.32 * beam),
        0.28,
        4 + (i % 5) * 2,
        0.082 * beam,
        0.01,
        i % 3 ? gold : tint,
        beam,
        0,
      )
    }
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4
      const end = g.radial(at, a, (4.2 + (i % 5)) * (1 - 0.43 * flash))
      g.ribbon(at, end, 2.8, 0.9 + (i % 6), 0.24 * beam, 0.01, i % 2 ? white : gold, beam ** 2, 0)
    }
  }

  private scars(t: number) {
    const { ink: g, at } = this
    const heat = fade(t / 1.88)
    const pulse = 0.5 + 0.11 * Math.sin(t * 18) + 0.37 * heat
    const random = sampler(981)
    // Negative width feathers the scorch away from the surviving rim.
    g.arc(at, 1.9, -1.42, soot, 0.84, 0.052, 0, TAU, 0)
    for (let i = 0; i < 13; i++) {
      const a = ((i + random() * 0.6) * TAU) / 13
      let p = g.radial(at, a, 0.26)
      const reach = 3.4 + random() * 2.05
      for (let j = 1; j <= 6; j++) {
        const q = g.radial(at, a + (random() - 0.5) * 0.23, 0.26 + ((reach - 0.26) * j) / 6)
        const w = 0.16 * (1 - j / 7)
        const y = j < 3 ? 0.108 : 0.062
        g.ribbon(p, q, y, y, w, w * 0.67, soot, 0.94)
        g.ribbon(p, q, y, y, w * 0.38, w * 0.19, fire, pulse, pulse * (1 - j / 7))
        if (j === 4) g.ribbon(p, g.radial(p, a + 0.69, 1.05), y, y, w * 0.81, 0, soot, 0.88)
        p = q
      }
    }
    for (let i = 0; i < 8; i++) g.arc(at, 1.23, 0.15, fire, pulse, 0.236, (i * TAU) / 8, 0.6, 0.1, 0, true)
    this.light(at, 0.16, 3.3, fire, 0.84 * pulse)
    this.light(at, 0.22, 1.28, gold, 0.58 * pulse)
    const end = fade((t + DETONATION - 2) / (FINALE_DURATION - 2))
    for (let i = 0; i < (g.low ? 32 : 65); i++) {
      const f = (random() + t * (0.64 + random() * 0.5)) % 1
      const a = i * 2.4 + f * 0.42
      const q = g.radial(at, a, random() * (2.1 + heat * 3) + f * 0.42)
      const y = 0.19 + f * (1.4 + random() * 3.5) * (0.25 + 0.75 * heat) * end
      const size = (0.026 + random() * 0.049) * end
      g.gem(q, y, size, size * 2, i % 3 ? gold : fire, end * Math.sin(f * Math.PI), a)
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.removeFromParent()
    this.core.dispose()
    this.ink.dispose()
    for (const mesh of [this.shards, this.ruin, this.glow]) {
      mesh.removeFromParent()
      if (mesh instanceof T.InstancedMesh) mesh.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}
