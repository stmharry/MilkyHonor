import * as T from 'three'
import type { Actor } from '../art/index.ts'

const maxFeet = 4
// Left and right edges, heel, toe and the lowest point of the sole.
const directions = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [0, 0],
]

// Pick low points in bind space so a raised foot still gets its own shadow.
// The short legs on several rigs have no separate ankle. The front paws of
// the quadrupeds are hands, and the rounded heroes roll on their undersides.
function soles(mesh: T.SkinnedMesh, role: string) {
  const bones = mesh.skeleton.bones
  const paws = role === 'dog' || role === 'mai' || role === 'cat'
  const feet = bones.some((b) => b.name.startsWith('boot.')) ? /^boot\./ : /^(ankle|foot|leg)\./
  const selected = bones.map(({ name }) => {
    if (role === 'trickster') return name === 'base'
    if (role === 'egg' || role === 'fish') return name === 'body' || name === 'fluke'
    return feet.test(name) || (paws && name.startsWith('hand.'))
  })
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const tips: number[][] = []
  const scores: number[][] = []
  for (let i = 0; i < position.count; i++) {
    let k = 0
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j
    const joint = skinIndex.getComponent(i, k)
    if (!selected[joint]) continue
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const best = (scores[joint] ??= [])
    const indices = (tips[joint] ??= [])
    for (let d = 0; d < directions.length; d++) {
      const score = directions[d][0] * x + directions[d][1] * z - 1.6 * y
      if (best[d] === undefined || score > best[d]) {
        best[d] = score
        indices[d] = i
      }
    }
  }
  return tips.filter(Boolean).slice(0, maxFeet)
}

/** One soft footprint per paw and a diffuse shadow across the stance. */
export class StudioContact {
  private mesh?: T.SkinnedMesh
  private tips: number[][] = []
  private samples = directions.map(() => new T.Vector3())
  private bounds = new T.Box3()
  private scale = new T.Vector3()
  private transform = new T.Matrix4()
  private strength = new Float32Array(maxFeet + 1)
  private shadows: T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial>

  constructor(scene: T.Scene) {
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // Multiply only the existing colour. Even if a paw reaches the edge
      // of a narrow plinth, the clear canvas stays completely transparent.
      blending: T.CustomBlending,
      blendSrc: T.ZeroFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
      uniforms: { strength: { value: this.strength } },
      vertexShader: `
        uniform float strength[${maxFeet + 1}];
        varying vec2 offset;
        varying float density;
        void main() {
          offset = position.xz;
          density = strength[gl_InstanceID];
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 offset;
        varying float density;
        void main() {
          float r2 = dot(offset, offset);
          float shade = density * exp2(-7. * r2) * (1. - smoothstep(.64, 1., r2));
          gl_FragColor = vec4(0., 0., 0., shade);
        }`,
    })
    const plane = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    const shadows = (this.shadows = new T.InstancedMesh(plane, material, maxFeet + 1))
    shadows.instanceMatrix.setUsage(T.DynamicDrawUsage)
    shadows.matrixAutoUpdate = shadows.frustumCulled = shadows.visible = false
    shadows.renderOrder = -1
    scene.add(shadows)
  }

  set(actor: Actor) {
    this.mesh = actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
    this.tips = soles(this.mesh, actor.root.name)
    this.shadows.visible = false
  }

  private ellipse(index: number, x: number, z: number, rx: number, rz: number, yaw: number, opacity: number) {
    this.transform
      .makeRotationY(yaw)
      .scale(this.scale.set(rx, 1, rz))
      .setPosition(x, 0, z)
    this.shadows.setMatrixAt(index, this.transform)
    this.strength[index] = opacity
  }

  draw() {
    const { mesh, tips, shadows, samples, bounds } = this
    if (!mesh?.parent || !tips.length) return
    // Update both the turntable and the attached skin's inverse bind matrix
    // before sampling. Keep the gallery's yaw and uniform scale on the floor.
    mesh.parent.updateWorldMatrix(true, false)
    mesh.parent.updateMatrixWorld(true)
    const world = shadows.matrix.copy(mesh.matrixWorld)
    const lift = world.elements[13] / world.getMaxScaleOnAxis()
    world.elements[13] = 0.003
    shadows.matrixWorldNeedsUpdate = true
    bounds.makeEmpty()
    for (let i = 0; i < tips.length; i++) {
      let low = Infinity
      for (let j = 0; j < samples.length; j++) {
        const p = mesh.getVertexPosition(tips[i][j], samples[j])
        bounds.expandByPoint(p)
        low = Math.min(low, p.y)
      }
      const left = samples[0],
        right = samples[1],
        heel = samples[2],
        toe = samples[3]
      const gap = Math.max(0, low + lift)
      const blur = 0.1 + 1.6 * gap
      this.ellipse(
        i,
        (left.x + right.x + heel.x + toe.x) / 4,
        (left.z + right.z + heel.z + toe.z) / 4,
        1.2 * Math.hypot(right.x - left.x, right.z - left.z) + blur,
        1.2 * Math.hypot(toe.x - heel.x, toe.z - heel.z) + blur,
        Math.atan2(toe.x - heel.x, toe.z - heel.z),
        0.57 * Math.exp(-10 * gap),
      )
    }
    const { min, max } = bounds
    const gap = Math.max(0, min.y + lift)
    this.ellipse(
      tips.length,
      (min.x + max.x) / 2,
      (min.z + max.z) / 2,
      max.x - min.x + 0.72 + gap,
      max.z - min.z + 0.72 + gap,
      0,
      0.24 * Math.exp(-3 * gap),
    )
    shadows.count = tips.length + 1
    shadows.instanceMatrix.needsUpdate = true
    shadows.visible = true
  }

  dispose() {
    this.mesh = undefined
    this.tips = []
    this.shadows.removeFromParent()
    this.shadows.dispose()
    this.shadows.geometry.dispose()
    this.shadows.material.dispose()
  }
}
