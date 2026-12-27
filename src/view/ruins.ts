import * as T from 'three'
import { applyPieceFinish } from './pieces/finish.ts'
import { brass, gold, ivory, Part, Sculpt, type Point } from './pieces/sculpt.ts'

const soot = 0x3b3035
const jade = 0x245457

// Keep the sixteen facets of the live footing. The masonry splits all the
// way through the gilt lip, exposing a dark bed under the broken porcelain.
function plinth() {
  const sculpt = new Sculpt()
  const p = new Part(sculpt)
  const stone = p.surface('stone')
  stone.loft(
    0x49605d,
    [
      [0, 1.34],
      [0.06, 1.4],
      [0.13, 1.4],
      [0.16, 1.32],
      [0.16, 0],
    ],
    16,
    true,
  )
  stone.loft(
    soot,
    [
      [0.15, 1.31],
      [0.18, 1.27],
      [0.18, 0],
    ],
    16,
  )
  const step = Math.PI / 8
  const heights = [0.35, 0.4, 0.34, 0, 0.28, 0.25, 0.41, 0.46, 0.35, 0.32, 0, 0.29, 0.34, 0.46, 0.44, 0.39]
  // Adjacent blocks share the same zigzag fault, with a small gap on
  // either side. Vary the height across a block to tip it into the crater.
  const seam = (i: number, r: number, y: number, side: number, bend = 0): Point => {
    const a = step * i + 0.05 * Math.sin(i * 3 * step) + side * 0.022 + bend * (i % 2 ? -1 : 1)
    return [Math.sin(a) * r, y, Math.cos(a) * r]
  }
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i]
    if (!h) continue
    const edge = (j: number, side: number, top: number) => [
      seam(j, 1.34, 0.15, side),
      seam(j, 1.36, top - 0.07, side),
      seam(j, 1.31, top, side),
      seam(j, 1.2, top + 0.007, side),
      seam(j, 0.96, top - 0.015, side, 0.074),
      seam(j, 0.69 + 0.09 * Math.sin(j * step * 5), 0.21, side, -0.032),
      seam(j, 0.61, 0.16, side),
    ]
    const a = edge(i, 1, h)
    const b = edge(i + 1, -1, h + 0.035 * Math.sin(i * 2))
    const layers = [0xa28a71, brass, gold, ivory, i % 3 ? 0x99826f : jade, soot]
    for (let k = 0; k < layers.length; k++) {
      p.face(layers[k], a[k], b[k], b[k + 1], a[k + 1], i % 5 ? 1 : 0.7)
      if (k > 0) {
        stone.face(0x665047, a[0], a[k], a[k + 1])
        stone.face(0x665047, b[0], b[k + 1], b[k])
      }
    }
  }
  // Two shortened flutes still show the gold spines of the lotus.
  for (const angle of [2.82, 3.59]) {
    const trunk = p.at(0, 0, 0, angle).at(0, 0.19, 0.72, 0, 0.27, -0.19)
    const h = angle < 3 ? 0.62 : 0.41
    trunk.loft(
      ivory,
      [
        [0, 0.33, 0.24],
        [h - 0.12, 0.24, 0.17],
        [h, 0.13, 0.1, -0.09],
        [h, 0],
      ],
      6,
      true,
    )
    trunk.gem(brass, 0, h * 0.54, 0.19, 0.1, h * 0.48, 0.05, 4)
  }
  // Fallen eave wedges and coal, predominantly inside the old collision disc.
  for (let i = 0; i < 19; i++) {
    const outside = i < 6
    const r = outside ? 1.51 + 0.16 * Math.sin(i * 3.7) : 0.14 + (i % 5) * 0.12
    const s = 0.094 + 0.044 * (i % 4)
    const shard = p.at(0, 0, 0, i * 2.4).at(0, outside ? 0.055 : 0.21, r, i, 0.23, i * 0.74)
    shard.gem([jade, 0x68504a, 0x996443, ivory, soot][i % 5], 0, 0, 0, s * 1.3, s * 0.74, s, 4)
    if (!outside && i % 3 === 0) {
      shard.surface('fire').gem(0xff6b24, s * 0.71, 0, 0, s * 0.75, 0.047, 0.05, 4)
    }
  }
  const { geometry } = sculpt.finish()
  geometry.deleteAttribute('skinIndex')
  geometry.deleteAttribute('skinWeight')
  return geometry
}

// Each instance is one ruin. Interleave smoke and cinders so battery can
// shorten the same index range without changing materials or particle ages.
function wisps(clock: { value: number }, capacity: number) {
  const positions: number[] = []
  const indices: number[] = []
  for (let i = 0; i < 12; i++) {
    const j = i * 4
    positions.push(-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i)
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  // position.z is a particle index. Bound the full drift and billboard instead.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 1.3, 0), 4.5)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { clock },
    vertexShader: `
      uniform float clock;
      varying vec2 local;
      varying vec2 life;
      void main() {
        float i = position.z;
        vec3 origin = instanceMatrix[3].xyz;
        float phase = dot(origin.xz, vec2(0.31, -0.17));
        float gust = smoothstep(0.18, 1., sin(phase - 1.34 * clock));
        float seed = i * 2.4 + phase;
        bool coal = mod(i, 3.) > 0.5;
        float t = fract(clock * (coal ? 0.78 : 0.39) + i * 0.584 + phase);
        vec3 p = origin + vec3(0.38 * sin(seed), 0.28, 0.38 * cos(seed));
        p.y += (coal ? 1.25 : 2.14) * t;
        p.xz += vec2(1., -0.57) * t * t * (0.72 + gust * 0.68);
        p.x += t * sin(7. * t + seed) * 0.23;
        local = position.xy;
        life = vec2(t, coal ? 1. : 0.);
        vec4 v = modelViewMatrix * vec4(p, 1.);
        v.xy += local * (coal ? vec2(0.145, 0.175) : vec2(0.34 + 0.63 * t));
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      varying vec2 local;
      varying vec2 life;
      void main() {
        float t = life.x;
        float r = dot(local, local);
        if (life.y > 0.5) {
          float core = 1. - smoothstep(0.015, 0.11, r);
          vec3 heat = mix(vec3(1., 0.108, 0.009), vec3(1., 0.79, 0.21), core);
          float flame = core + 0.6 * max(0., 1. - r) * max(0., 1. - r);
          gl_FragColor = vec4(heat, min(1., flame) * smoothstep(0., 0.1, t) * (1. - t*t));
        } else {
          float veil = 1. - smoothstep(0., 1., r);
          vec3 ash = mix(vec3(0.063, 0.042, 0.05), vec3(0.32, 0.285, 0.259), t);
          gl_FragColor = vec4(ash, 0.45 * veil * smoothstep(0., 0.16, t) * (1. - t));
        }
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.name = 'Drifting ash and cinders'
  mesh.renderOrder = 2
  return mesh
}

export class Ruins {
  readonly stone: T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>
  readonly smoke: ReturnType<typeof wisps>
  private readonly matrix = new T.Matrix4()
  private dirty = false

  constructor(clock: { value: number }, capacity: number) {
    const material = new T.MeshStandardMaterial({ vertexColors: true })
    applyPieceFinish(material)
    this.stone = new T.InstancedMesh(plinth(), material, capacity)
    this.stone.name = 'Shattered lotus plinths'
    this.stone.castShadow = this.stone.receiveShadow = true
    this.smoke = wisps(clock, capacity)
  }

  place(index: number, x: number, z: number) {
    // Rebuild only changed slots, including after a seek or a reordered frame.
    const offset = index * 16 + 12
    const data = this.stone.instanceMatrix.array
    if (data[offset] === Math.fround(x) && data[offset + 2] === Math.fround(z)) return
    this.matrix.makeRotationY(x * 0.59 + z * 1.13).setPosition(x, 0, z)
    this.stone.setMatrixAt(index, this.matrix)
    this.smoke.setMatrixAt(index, this.matrix)
    this.dirty = true
  }

  finish(count: number, low: boolean) {
    const changed = count !== this.stone.count || this.dirty
    this.smoke.geometry.setDrawRange(0, low ? 36 : 72)
    this.smoke.count = this.stone.count = count
    this.smoke.visible = this.stone.visible = count > 0
    if (count && changed) {
      this.stone.computeBoundingSphere()
      this.smoke.computeBoundingSphere()
    }
    if (this.dirty) {
      this.smoke.instanceMatrix.needsUpdate = this.stone.instanceMatrix.needsUpdate = true
      this.dirty = false
    }
  }
}
