import * as T from 'three'
import { stature } from '../sim/augments.ts'
import type { Arena, Frame, Unit } from '../sim/types.ts'
import { building, waveUnit } from '../sim/units.ts'
import { crystalCoreY, towerCoreY } from './pieces/landmarks.ts'
import { Ruins } from './ruins.ts'
import type { UploadStage } from './upload.ts'

// Both marks use a narrow strip. The range strip wraps around the edge of
// the actual attack radius, leaving the middle of the fight entirely clear.
function strip(segments: number, clock: { value: number }, vertexShader: string, fragmentShader: string) {
  const geometry = new T.InstancedBufferGeometry()
  const position: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= segments; i++) {
    position.push(i / segments, -1, 0, i / segments, 1, 0)
    const j = i * 2
    if (i) indices.push(j - 2, j, j + 1, j - 2, j + 1, j - 1)
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setIndex(indices)
  const material = new T.ShaderMaterial({
    uniforms: { clock },
    vertexShader,
    fragmentShader,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
    depthWrite: false,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = 3
  return mesh
}

function instances(mesh: ReturnType<typeof strip>, name: string, capacity: number) {
  const data = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  data.setUsage(T.DynamicDrawUsage)
  mesh.geometry.setAttribute(name, data)
  return data
}

function ranges(clock: { value: number }) {
  const mesh = strip(
    128,
    clock,
    `
    attribute vec4 circle;
    varying vec3 mark;
    void main() {
      float a = position.x * 6.2831853;
      float d = mix(-0.86, 0.23, position.y * 0.5 + 0.5);
      vec2 p = circle.xy + vec2(cos(a), sin(a)) * (circle.z + d);
      mark = vec3(position.x, d, circle.w);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, 0.064, p.y, 1.);
    }`,
    `
    uniform float clock;
    varying vec3 mark;
    void main() {
      float d = mark.y;
      float aa = max(0.008, fwidth(d) * 0.56);
      bool lock = mark.z > 0.5;
      bool covered = mark.z < -0.5;
      float pulse = lock ? 0.5 + 0.5 * sin(clock * 9.) : 0.;
      float width = (lock ? 0.069 : 0.044) + 0.018 * pulse;
      float line = 1. - smoothstep(width - aa, width + aa, abs(d));
      float rim = 1. - smoothstep(width, width + 0.095, abs(d));
      float wash = smoothstep(-0.85, 0., d) * (1. - smoothstep(0., 0.21, d));
      // Small lozenges along the inner rim draw inward on a lock.
      float tick = abs(fract(mark.x * 24.) - 0.5) * 2.63;
      float cut = tick + abs(d + 0.21 + pulse * 0.18) * 0.79;
      float notch = 1. - smoothstep(0.10 - aa, 0.10 + aa, cut);
      vec3 accent = covered ? vec3(0.41, 0.95, 0.82) : vec3(1., 0.43, 0.13);
      if (lock) accent = vec3(1., 0.009, 0.044);
      vec3 edge = covered ? vec3(0.02, 0.18, 0.16) : vec3(0.54, 0.034, 0.017);
      if (lock) edge = vec3(0.69, 0.003, 0.046);
      vec3 rgb = mix(edge, accent, line);
      rgb = mix(rgb, lock ? vec3(1., 0.39, 0.23) : accent, notch);
      float alpha = 0.49 * rim + 0.43 * line + 0.78 * notch + wash * (lock ? 0.19 + 0.22 * pulse : 0.09);
      gl_FragColor = vec4(rgb, min(1., alpha) * (lock ? 1. : 0.78));
      #include <colorspace_fragment>
    }`,
  )
  mesh.name = 'Tower reach'
  return mesh
}

function beams(clock: { value: number }) {
  const mesh = strip(
    1,
    clock,
    `
    attribute vec4 jewel;
    attribute vec4 victim;
    varying vec4 ray;
    void main() {
      vec4 a = modelViewMatrix * vec4(jewel.xyz, 1.);
      vec4 b = modelViewMatrix * vec4(victim.xyz, 1.);
      vec2 axis = b.xy - a.xy;
      vec4 p = mix(a, b, position.x);
      p.xy += vec2(-axis.y, axis.x) / max(length(axis), 0.001) * position.y * 0.19;
      ray = vec4(position.xy, jewel.w, victim.w);
      gl_Position = projectionMatrix * p;
    }`,
    `
    uniform float clock;
    varying vec4 ray;
    void main() {
      float d = abs(ray.y);
      float aa = min(0.45, fwidth(ray.y) * 0.5);
      float streak = 1. - smoothstep(0., 0.18, abs(fract(ray.x - clock * 1.56) - 0.5));
      float width = 0.125 + 0.06 * streak + 0.036 * ray.w;
      float thread = 1. - smoothstep(width - aa, width + aa, d);
      float glow = 1. - smoothstep(0.02, 1., d);
      vec3 tint = ray.z < 0.5 ? vec3(0.012, 0.46, 1.) : vec3(1., 0.082, 0.036);
      tint = mix(tint, vec3(1., 0.005, 0.031), ray.w);
      vec3 rgb = mix(tint, vec3(1., 0.93, 0.69), thread * (0.69 + 0.31 * streak));
      gl_FragColor = vec4(rgb, min(1., thread + glow * glow * (0.67 + 0.25 * ray.w)));
      #include <colorspace_fragment>
    }`,
  )
  mesh.name = 'Lotus lock'
  return mesh
}

// Two soft lenses per live core share a single draw. The upper one
// faces the camera and the lower one rests on the stone. Depth testing
// leaves the lamp behind any foreground hero or tower.
function lamps(clock: { value: number }) {
  const mesh = strip(
    1,
    clock,
    `
    attribute vec4 lamp;
    varying vec2 disc;
    varying vec3 pulse;
    uniform float clock;
    void main() {
      disc=vec2(position.x*2.-1.,position.y);
      float t=clock*2.04+lamp.x*.43+lamp.z*.13;
      float keep=abs(lamp.y)<3.1?1.:0.;
      float base=lamp.y<0.?1.:0.;
      float k=.91+.08*cos(t)+.035*cos(t*1.72);
      pulse=vec3(lamp.w,base,k*(.84+.21*keep));
      if (base>.5) {
        vec2 p=lamp.xz+disc*(3.15+keep*1.12);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,.089,p.y,1.);
      } else {
        vec4 p=modelViewMatrix*vec4(lamp.xyz,1.);
        p.xy+=disc*(1.82+keep*.91)*(.963+.04*k);
        p.z+=.78+.38*keep;
        gl_Position=projectionMatrix*p;
      }
    }`,
    `
    varying vec2 disc;
    varying vec3 pulse;
    void main() {
      float r2=dot(disc,disc);
      float w=max(0.,1.-r2);
      float glow=w*w/(1.+r2*4.2);
      vec3 tint=mix(vec3(.018,.55,1.),vec3(1.,.16,.036),pulse.x);
      float lamp=glow*(.41+.14*w);
      if (pulse.y<.5) {
        // A soft edge, not a new reticle. Let the cut planes show through.
        lamp=glow*(.59-.42*smoothstep(.75,1.,w));
        tint=mix(tint,vec3(.9,.98,1.),.31*glow);
      }
      gl_FragColor=vec4(tint,lamp*pulse.z);
      #include <colorspace_fragment>
    }`,
  )
  mesh.name = 'Lotus light'
  mesh.renderOrder = 1
  mesh.material.blending = T.AdditiveBlending
  mesh.frustumCulled = false
  return mesh
}

// IDs on public buildings can outlast the target's visibility or life.
// Look up both endpoints anew even on a repeated tick or spectator seek.
function live(f: Frame, id: number) {
  for (let i = 0; i < f.units.length; i++) {
    const u = f.units[i]
    if (u.id === id && u.hp > 0 && u.x >= 0 && u.z >= 0) return u
  }
}

function lockTarget(f: Frame, tower: Unit) {
  const u = tower.target ? live(f, tower.target) : undefined
  if (!u || u.team === tower.team || u.team === 2 || u.buffs.untargetable || u.buffs.stasis) return
  // During the cooldown, target can still name the last victim after it
  // has escaped and another actor has entered the tower's reach.
  if (Math.hypot(tower.x - u.x, tower.z - u.z) <= tower.stats.range + u.r + 0.025) return u
}

export class TurretResponse {
  private readonly clock = { value: 0 }
  private readonly rings = ranges(this.clock)
  private readonly lamps = lamps(this.clock)
  private readonly lens: T.InstancedBufferAttribute
  private readonly rays = beams(this.clock)
  private readonly circle: T.InstancedBufferAttribute
  private readonly jewel: T.InstancedBufferAttribute
  private readonly victim: T.InstancedBufferAttribute
  private readonly ruins: Ruins
  private readonly root = new T.Group()

  constructor(scene: T.Scene, arena: Arena) {
    const capacity = Math.max(1, arena.structures.length)
    this.lens = instances(this.lamps, 'lamp', capacity * 2)
    this.circle = instances(this.rings, 'circle', capacity)
    this.jewel = instances(this.rays, 'jewel', capacity)
    this.victim = instances(this.rays, 'victim', capacity)
    this.ruins = new Ruins(this.clock, capacity)
    this.root.add(this.rings, this.rays, this.lamps, this.ruins.stone, this.ruins.smoke)
    // The unwrapped strips have no meaningful bounds before vertex shading.
    this.rings.frustumCulled = this.rays.frustumCulled = false
    this.finish(0, 0, 0, false)
    scene.add(this.root)
  }

  warm(stage: UploadStage) {
    const scene = this.root.parent
    this.root.removeFromParent()
    try {
      this.circle.setXYZW(0, 0, 0, 5, 0)
      this.jewel.setXYZW(0, 0, towerCoreY, 0, 0)
      this.victim.setXYZW(0, 3, 1, 0, 1)
      this.ruins.place(0, 0, 0)
      this.lens.setXYZW(0, 0, towerCoreY, 0, 0)
      this.finish(1, 1, 1, false, 1)
      stage.draw(this.root)
    } finally {
      this.finish(0, 0, 0, false)
      scene?.add(this.root)
    }
  }

  update(f: Frame, me: Unit | undefined, low: boolean): number {
    this.clock.value = f.time
    const player = me?.kind === 'hero' && me.team !== 2 ? live(f, me.id) : undefined
    let rings = 0,
      rays = 0,
      fallen = 0,
      lights = 0
    for (let i = 0; i < f.units.length; i++) {
      const tower = f.units[i]
      if (!building(tower) || tower.x < 0 || tower.z < 0) continue
      if (tower.hp <= 0) {
        // Crystal wreckage belongs to the finale.
        if (tower.kind === 'tower') this.ruins.place(fallen++, tower.x, tower.z)
        continue
      }
      if (f.winner !== null) continue
      const height = tower.kind === 'tower' ? towerCoreY : crystalCoreY
      this.lens.setXYZW(lights++, tower.x, height, tower.z, tower.team)
      if (!low) this.lens.setXYZW(lights++, tower.x, -height, tower.z, tower.team)
      const target = lockTarget(f, tower)
      const locked = !!target && target.id === player?.id
      // On TV only the team-coloured beams remain, even in a hero close-up.
      if (player && player.team !== tower.team) {
        const r = tower.stats.range + player.r
        const dx = tower.x - player.x
        const dz = tower.z - player.z
        if (dx * dx + dz * dz < (r + 3.6) ** 2) {
          const covered = target && target.team === player.team && waveUnit(target)
          this.circle.setXYZW(rings++, tower.x, tower.z, r, locked ? 1 : covered ? -1 : 0)
        }
      }
      if (target?.kind !== 'hero') continue
      this.jewel.setXYZW(rays, tower.x, height, tower.z, tower.team)
      this.victim.setXYZW(rays++, target.x, 0.98 * stature(target), target.z, Number(locked))
    }
    this.finish(rings, rays, fallen, low, lights)
    return Number(lights > 0) + Number(rings > 0) + Number(rays > 0) + (fallen ? (low ? 2 : 3) : 0)
  }

  private finish(rings: number, rays: number, fallen: number, low: boolean, lights = 0) {
    this.lamps.geometry.instanceCount = lights
    this.lamps.visible = lights > 0
    if (lights) this.lens.needsUpdate = true
    this.rings.geometry.instanceCount = rings
    this.rings.visible = rings > 0
    if (rings) this.circle.needsUpdate = true
    this.rays.geometry.instanceCount = rays
    this.rays.visible = rays > 0
    if (rays) this.jewel.needsUpdate = this.victim.needsUpdate = true
    this.ruins.finish(fallen, low)
  }

  dispose() {
    this.root.removeFromParent()
    for (const mesh of [this.rings, this.rays, this.lamps, this.ruins.stone, this.ruins.smoke]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      if (mesh instanceof T.InstancedMesh) mesh.dispose()
    }
    this.root.clear()
  }
}
