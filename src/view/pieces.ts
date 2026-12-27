import * as T from 'three'
import type { Kind, Side, Unit } from '../sim/types.ts'
import { blue, Part, red, Sculpt, type Motion } from './pieces/sculpt.ts'
import { applyPieceFinish } from './pieces/finish.ts'
import { crystal, tower } from './pieces/landmarks.ts'
import { soldier } from './pieces/soldiers.ts'
import { boar, boss, crab, guardian, wisp } from './pieces/wild.ts'

type PieceKind = Exclude<Kind, 'hero' | 'clone'>

function bake(kind: PieceKind, team: Side, tier: number) {
  const sculpt = new Sculpt()
  const p = new Part(sculpt)
  const c = team === 1 ? red : blue
  switch (kind) {
    case 'crystal':
      crystal(p, c)
      break
    case 'tower':
      tower(p, c, tier)
      break
    case 'red':
    case 'blue':
      guardian(p, kind === 'blue')
      break
    case 'sprite':
      crab(p)
      break
    case 'boar':
      boar(p)
      break
    case 'wisp':
      wisp(p)
      break
    case 'tyrant':
    case 'overlord':
      boss(p, kind === 'overlord')
      break
    default:
      soldier(p, c, kind)
  }
  return { ...sculpt.finish(), users: 0 }
}

const sizes: Partial<Record<PieceKind, number>> = { super: 1.52, vanguard: 1.8, siege: 1.14, sprite: 0.87 }
const models = new Map<string, ReturnType<typeof bake>>()

function impulse(elapsed: number, duration: number) {
  if (elapsed < 0 || elapsed >= duration) return 0
  const t = elapsed / duration
  return t < 0.2 ? Math.sin(t * 2.5 * Math.PI) : 0.5 + 0.5 * Math.cos(((t - 0.2) * Math.PI) / 0.8)
}

export function makePiece(kind: PieceKind, team: Side, tier: number) {
  const line = kind === 'tower' ? T.MathUtils.clamp(tier, 1, 3) : 0
  const key = kind + '-' + team + '-' + line
  const model = models.get(key) ?? bake(kind, team, line)
  if (model.users === 0) models.set(key, model)
  model.users++
  const { geometry, joints } = model
  const root = new T.Group()
  root.name = kind
  const structure = kind === 'tower' || kind === 'crystal'
  const material = new T.MeshStandardMaterial({ vertexColors: true, alphaToCoverage: structure })
  const light = applyPieceFinish(material)
  const mesh = new T.SkinnedMesh(geometry, material)
  const bones = joints.map(() => new T.Bone())
  const bind = joints.map(({ parent, pivot }, i) => {
    const origin = pivot.clone()
    if (parent >= 0) origin.sub(joints[parent].pivot)
    const host = bones[parent] ?? mesh
    host.add(bones[i])
    bones[i].position.copy(origin)
    return origin
  })
  const skeleton = new T.Skeleton(bones)
  mesh.bind(skeleton)
  const large = kind === 'tyrant' || kind === 'overlord'
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.boundingSphere = geometry.boundingSphere!.clone()
  mesh.boundingSphere.radius *= 1.45 // allow full extension on lunges
  const size = sizes[kind] ?? 1
  mesh.scale.setScalar(size)
  const height = geometry.boundingBox!.max.y * size
  root.add(mesh)
  root.updateMatrixWorld(true)

  const m: Motion = { time: 0, travel: 0, breath: 0, stride: 0, step: 0, attack: 0, hurt: 0, damage: 0, blink: 1 }
  let gait = 0
  let released = false
  return {
    root,
    mesh,
    height,
    reset() {
      gait = m.travel = 0
      this.fade(false)
      light.value = 1
      material.emissive.set(0)
      // All other motion channels and joint offsets are sampled from the
      // new unit by update() before the first draw.
    },
    fade(occluding: boolean) {
      // Keep depth, shadow casting and the compiled program stable. With
      // coverage instead of blending, even many layers leave the hero clear.
      material.opacity = occluding ? 0.31 : 1
    },
    update(unit: Unit, time: number, dt: number) {
      if (released) return
      const phase = unit.id * 2.39996
      m.time = time + phase
      m.breath = Math.sin(time * (large ? 2.22 : 3.39) + phase)
      m.attack = impulse(time - unit.lastAttackAt, large ? 0.55 : 0.354)
      if (structure) m.damage = 1 - unit.hp / Math.max(1, unit.stats.hp)
      m.hurt = impulse(time - unit.lastHitAt, 0.217)
      m.blink = Math.min(1, 0.105 + Math.abs(((time + phase) % 3.81) - 1.905) * 12)
      gait = T.MathUtils.damp(gait, unit.moving ? 1 : 0, 18, dt)
      if (unit.moving) m.travel += (dt * unit.stats.speed) / size
      const cycle = m.travel * (large ? 2.52 : 4.57)
      m.stride = Math.sin(cycle) * gait
      m.step = Math.cos(cycle) * gait
      for (let i = 1; i < bones.length; i++) {
        const b = bones[i]
        b.position.copy(bind[i])
        joints[i].pose(b, m)
      }
      light.value = 1 + .1 * m.breath + .55 * m.attack
      material.emissive.setRGB(0.48 * m.hurt, 0.165 * m.hurt, 0.09 * m.hurt)
    },
    dispose() {
      if (released) return
      released = true
      root.removeFromParent()
      root.clear()
      skeleton.dispose()
      material.dispose()
      if (--model.users === 0) {
        geometry.dispose()
        models.delete(key)
      }
    },
  }
}
