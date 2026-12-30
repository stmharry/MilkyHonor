import * as T from 'three'
import type { UploadStage } from './upload.ts'
import type { Unit } from '../sim/types.ts'
import { applyPieceFinish } from './pieces/finish.ts'

// Every vertex of a soldier belongs to exactly one hinge. Each row of this
// texture holds one soldier's pose, in world space, including scale and facing.
// The same indexed surface then draws both teams with independent animations.
export function poseTable(joints: number, rows: number) {
  return new T.DataTexture(new Float32Array(16 * joints * rows), 4 * joints, rows, T.RGBAFormat, T.FloatType)
}

type Soldier = T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial | T.MeshPhongMaterial>

// Three supplies separate corners for each face. Keep just the 42 distinct
// directions for the support search, shared by all archetypes.
function shadowShell() {
  const sphere = new T.IcosahedronGeometry(1, 1)
  const corners = sphere.getAttribute('position')
  const directions: T.Vector3[] = []
  const faces = Array.from({ length: corners.count }, (_, i) => {
    const v = new T.Vector3().fromBufferAttribute(corners, i)
    const index = directions.findIndex((d) => d.equals(v))
    return index < 0 ? directions.push(v) - 1 : index
  })
  sphere.dispose()
  return { directions, faces }
}
const shell = shadowShell()

// Sculpt emits each loft (or individual gem facet) as a contiguous island.
// Group nearby islands on the same hinge, keeping protrusions such as the
// blade, shield and horns separate from the larger shapes behind them.
function minionIndices(source: T.BufferGeometry, hinge: Uint8Array) {
  const positions = source.getAttribute('position')
  const indices = Array.from(source.index!.array)
  const count = indices.length
  const parts: { joint: number; center: T.Vector3; vertices: number[] }[] = []
  const box = new T.Box3()
  const point = new T.Vector3()
  for (let t = 0; t < count;) {
    const first = indices[t]
    let last = first
    do {
      last = Math.max(last, indices[t + 1], indices[t + 2])
      t += 3
    } while (t < count && indices[t] <= last)
    box.makeEmpty()
    for (let i = first; i <= last; i++) box.expandByPoint(point.fromBufferAttribute(positions, i))
    const center = box.getCenter(new T.Vector3())
    const joint = hinge[first]
    // About one gauntlet across in bind space, before heavy-unit scaling.
    let part = parts.find((p) => p.joint === joint && p.center.distanceToSquared(center) < 0.21 ** 2)
    if (!part) {
      part = { joint, center, vertices: [] }
      parts.push(part)
    }
    for (let i = first; i <= last; i++) part.vertices.push(i)
  }

  // Wrap each part once at warm-up. Snap the corners of a coarse sphere
  // to the outermost source vertex in each direction. A collapsed triangle
  // casts nothing. Every surviving vertex retains its exact animated pose.
  const { directions, faces } = shell
  const support = new Uint32Array(directions.length)
  for (const { vertices } of parts) {
    for (let i = 0; i < directions.length; i++) {
      const corner = directions[i]
      let farthest = -Infinity
      for (const v of vertices) {
        const d = corner.dot(point.fromBufferAttribute(positions, v))
        if (d > farthest) {
          farthest = d
          support[i] = v
        }
      }
    }
    for (let i = 0; i < faces.length; i += 3) {
      const a = support[faces[i]],
        b = support[faces[i + 1]],
        c = support[faces[i + 2]]
      if (a !== b && b !== c && c !== a) indices.push(a, b, c)
    }
  }
  return indices
}

const poseVertex = `
        ivec2 k = ivec2(int(hinge) * 4, gl_InstanceID);
        mat4 joint = mat4(
          texelFetch(waveBones, k, 0),
          texelFetch(waveBones, k + ivec2(1, 0), 0),
          texelFetch(waveBones, k + ivec2(2, 0), 0),
          texelFetch(waveBones, k + ivec2(3, 0), 0)
        );
`

function waveDepth(table: { value: T.DataTexture }) {
  const depth = new T.MeshDepthMaterial()
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.waveBones = table
    shader.vertexShader =
      'uniform highp sampler2D waveBones; attribute float hinge;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        ${poseVertex}
        vec3 transformed = (joint * vec4(position,1.)).xyz;`,
      )
  }
  return depth
}

function waveMaterial(table: { value: T.DataTexture }) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.53, metalness: 0.09 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.waveBones = table
    shader.vertexShader =
      `
      uniform highp sampler2D waveBones;
      attribute float hinge;
      attribute vec3 otherColor;
      attribute vec4 soldier;
      varying vec3 hitLight;
    ` +
      shader.vertexShader
        .replace(
          '#include <color_vertex>',
          `
        #include <color_vertex>
        vColor.rgb = mix(color, otherColor, soldier.x);
        hitLight = soldier.yzw;
      `,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
        #include <beginnormal_vertex>
        ${poseVertex}
        objectNormal = mat3(joint) * objectNormal;
      `,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = (joint * vec4(position, 1.)).xyz;')
    shader.fragmentShader =
      'varying vec3 hitLight;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += hitLight;',
      )
  }
  applyPieceFinish(material)
  return material
}

class Wave {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.MeshStandardMaterial>
  private table: { value: T.DataTexture }
  private state: T.InstancedBufferAttribute
  private otherReady = false
  private transform = new T.Matrix4()
  constructor(
    first: Soldier,
    private firstSide: Unit['team'],
  ) {
    const source = first.geometry
    const geo = new T.InstancedBufferGeometry()
    for (const attr of ['position', 'normal', 'color', 'finish'])
      geo.setAttribute(attr, source.getAttribute(attr).clone())
    geo.setAttribute('otherColor', source.getAttribute('color').clone())
    const skin = source.getAttribute('skinIndex')
    const hinge = new Uint8Array(skin.count)
    for (let i = 0; i < skin.count; i++) hinge[i] = skin.getX(i)
    geo.setAttribute('hinge', new T.BufferAttribute(hinge, 1))
    this.table = { value: poseTable(first.skeleton.bones.length, 24) }
    this.state = new T.InstancedBufferAttribute(new Float32Array(24 * 4), 4).setUsage(T.DynamicDrawUsage)
    geo.setAttribute('soldier', this.state)
    this.mesh = new T.Mesh(geo, waveMaterial(this.table))
    this.mesh.name = 'wave-' + first.parent!.name
    if (firstSide === 2) {
      // Jungle camps share this batcher but keep their full depth surface.
      geo.setIndex(source.index!.clone())
    } else {
      const count = source.index!.count
      geo.setIndex(minionIndices(source, hinge))
      const depthCount = geo.index!.count - count
      geo.setDrawRange(0, count)
      // Three reads drawRange inside renderBufferDirect, between these
      // hooks. Restore on colour entry too in case a shadow draw threw.
      this.mesh.onBeforeShadow = () => geo.setDrawRange(count, depthCount)
      this.mesh.onAfterShadow = this.mesh.onBeforeRender = () => geo.setDrawRange(0, count)
    }
    this.mesh.customDepthMaterial = waveDepth(this.table)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    // The match already checks camera and team vision. The bind-space sphere
    // does not cover all the independently positioned instances in this draw.
    this.mesh.frustumCulled = false
    geo.instanceCount = 0
  }
  private grow() {
    const geo = this.mesh.geometry
    const old = this.table.value
    const n = this.state.count * 2
    const table = poseTable(old.image.width / 4, n)
    table.image.data!.set(old.image.data!)
    old.dispose()
    this.table.value = table
    // Release the previous vertex bindings before replacing their capacity.
    geo.dispose()
    const state = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage)
    state.array.set(this.state.array)
    this.state = state
    geo.setAttribute('soldier', state)
  }
  add(source: Soldier, side: Unit['team']) {
    const geo = this.mesh.geometry
    if (geo.instanceCount === this.state.count) this.grow()
    const row = geo.instanceCount++
    const other = this.firstSide !== side
    if (other && !this.otherReady) {
      const color = geo.getAttribute('otherColor') as T.BufferAttribute
      color.array.set(source.geometry.getAttribute('color').array)
      color.needsUpdate = true
      this.otherReady = true
    }
    const { r, g, b } = source.material.emissive
    this.state.setXYZW(row, Number(other), r, g, b)
    const { bones, boneInverses } = source.skeleton
    const data = this.table.value.image.data!
    for (let i = 0; i < bones.length; i++) {
      this.transform.multiplyMatrices(bones[i].matrixWorld, boneInverses[i])
      this.transform.toArray(data, (row * bones.length + i) * 16)
    }
  }
  flush() {
    this.mesh.visible = this.mesh.geometry.instanceCount > 0
    if (!this.mesh.visible) return
    this.table.value.needsUpdate = true
    this.state.needsUpdate = true
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.customDepthMaterial?.dispose()
    this.table.value.dispose()
  }
}

export class Waves {
  // Keep the CPU skeletons outside the scene. They are sampled exactly once
  // after smoothing, immediately before committing this frame's visible rows.
  readonly rigs = new T.Group()
  private waves: Wave[] = []
  private depthPrimed = false
  constructor(private scene: T.Scene) {}
  begin() {
    for (let i = 0; i < this.waves.length; i++) {
      const wave = this.waves[i]
      if (wave) wave.mesh.geometry.instanceCount = 0
    }
  }
  warm(stage: UploadStage, slot: number, soldier: Soldier, side: Unit['team']) {
    let wave = this.waves[slot]
    if (wave) {
      // Prime opponent colours while retaining any visible rows.
      const { mesh } = wave
      const count = mesh.geometry.instanceCount
      try {
        wave.add(soldier, side)
        // Joining mid-wave in Battery can populate every slot before
        // staging ever sees a new batch. All waves share the depth program.
        // Bind it once with zero instances so no live rows are drawn.
        if (!this.depthPrimed) {
          const proxy = new T.Mesh(mesh.geometry, mesh.material)
          proxy.customDepthMaterial = mesh.customDepthMaterial
          proxy.castShadow = true
          proxy.frustumCulled = false
          mesh.geometry.instanceCount = 0
          stage.draw(proxy)
          this.depthPrimed = true
        }
      } finally {
        mesh.geometry.instanceCount = count
      }
      return
    }
    this.waves[slot] = wave = new Wave(soldier, side)
    wave.add(soldier, side)
    wave.flush()
    stage.draw(wave.mesh)
    this.depthPrimed = true
    wave.mesh.geometry.instanceCount = 0
    wave.mesh.visible = false
    this.scene.add(wave.mesh)
  }
  add(slot: number, soldier: Soldier, side: Unit['team']) {
    let wave = this.waves[slot]
    if (!wave) {
      this.waves[slot] = wave = new Wave(soldier, side)
      this.scene.add(wave.mesh)
    }
    wave.add(soldier, side)
  }
  end() {
    let visible = 0
    for (let i = 0; i < this.waves.length; i++) {
      const wave = this.waves[i]
      if (wave) {
        wave.flush()
        if (wave.mesh.visible) visible++
      }
    }
    return visible
  }
  dispose() {
    for (const wave of this.waves) wave?.dispose()
    this.depthPrimed = false
    this.waves.length = 0
    this.rigs.clear()
  }
}
