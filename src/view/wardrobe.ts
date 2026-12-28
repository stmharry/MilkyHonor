import * as T from 'three'
import type { UploadStage } from './upload.ts'
import type { HeroId } from '../sim/types.ts'
import { poseTable } from './waves.ts'

type Piece = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
type Slot = {
  hero: HeroId
  name: string
  source: T.BufferGeometry
  roughness: number
  metalness: number
  indices: Uint32Array
  pose: T.Matrix4
  used: boolean
  drawn: boolean
}

// One rigid transform per item. The source stays attached to its animated bone
// (and to the hat socket). The combined surface receives the same lighting as
// the originals, without adding a colour and a shadow call per accessory.
// 96 mat4 uniforms alone exceed WebGL 2's minimum vertex uniform budget.
// Both passes read the same four texels per fit, as for the wave skeletons.
const capacity = 96
const mountVertex = `
  uniform highp sampler2D worn;
  attribute vec3 fitting;
  mat4 wornPose() {
    int row = int(fitting.x);
    return mat4(
      texelFetch(worn, ivec2(0, row), 0),
      texelFetch(worn, ivec2(1, row), 0),
      texelFetch(worn, ivec2(2, row), 0),
      texelFetch(worn, ivec2(3, row), 0)
    );
  }
`

export class Wardrobe {
  private slots: Slot[] = []
  private byPosition = new Map<T.TypedArray, Slot[]>()
  private poses = { value: poseTable(1, capacity) }
  private posesPending = false
  private count = 0
  private dirty = false
  private mesh = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ vertexColors: true }))

  constructor() {
    const mesh = this.mesh
    mesh.name = 'field-accessories'
    mesh.castShadow = mesh.receiveShadow = true
    // The scene updates live bones after end(). Sample once before whichever
    // pass runs first. Battery mode can skip the shadow pass altogether.
    mesh.onBeforeShadow = mesh.onBeforeRender = () => {
      if (!this.posesPending) return
      this.posesPending = false
      const table = this.poses.value
      for (let i = 0; i < this.slots.length; i++) {
        const slot = this.slots[i]
        if (slot.drawn) slot.pose.toArray(table.image.data!, 16 * i)
      }
      table.needsUpdate = true
    }
    mesh.customDepthMaterial = new T.MeshDepthMaterial()
    mesh.customDepthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.worn = this.poses
      shader.vertexShader =
        mountVertex +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          'vec3 transformed=(wornPose()*vec4(position,1.)).xyz;',
        )
    }
    mesh.frustumCulled = false
    mesh.material.onBeforeCompile = (shader) => {
      shader.uniforms.worn = this.poses
      shader.vertexShader =
        mountVertex +
        'varying vec2 finishPair;\n' +
        shader.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            `
            #include <beginnormal_vertex>
            mat4 mount = wornPose();
            finishPair = fitting.yz;
            mat3 axes = mat3(mount);
            objectNormal = axes * (objectNormal / vec3(
              dot(axes[0],axes[0]), dot(axes[1],axes[1]), dot(axes[2],axes[2])));
          `,
          )
          .replace('#include <begin_vertex>', 'vec3 transformed = (mount * vec4(position, 1.)).xyz;')
      shader.fragmentShader =
        'varying vec2 finishPair;\n' +
        shader.fragmentShader
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = finishPair.x;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = finishPair.y;')
    }
  }

  begin() {
    this.count = 0
    for (let i = 0; i < this.slots.length; i++) this.slots[i].used = false
  }
  add(hero: HeroId, piece: Piece) {
    // Leases can change when a TV seat returns. Match the immutable template
    // arrays and finish, since two looks can have the same named ornament.
    const { name, geometry: source, material } = piece
    const key = source.attributes.position.array
    let fits = this.byPosition.get(key)
    if (!fits) this.byPosition.set(key, (fits = []))
    piece.visible = false
    this.count++
    for (let i = 0; i < fits.length; i++) {
      const slot = fits[i]
      if (
        slot.used ||
        slot.hero !== hero ||
        slot.name !== name ||
        slot.roughness !== material.roughness ||
        slot.metalness !== material.metalness ||
        slot.source.index!.array !== source.index!.array ||
        slot.source.attributes.normal.array !== source.attributes.normal.array ||
        slot.source.attributes.color.array !== source.attributes.color.array
      )
        continue
      slot.pose = piece.matrixWorld
      slot.used = true
      return
    }
    const slot = {
      hero,
      name,
      source,
      roughness: material.roughness,
      metalness: material.metalness,
      indices: new Uint32Array(source.index!.count),
      pose: piece.matrixWorld,
      used: true,
      drawn: false,
    }
    fits.push(slot)
    this.slots.push(slot)
    this.dirty = true
  }

  private pack() {
    // Include every signature piece on top of the three ordinary slots and
    // all reserved copies. Grow once during priming for a single field draw.
    if (this.slots.length > this.poses.value.image.height) {
      this.poses.value.dispose()
      this.poses.value = poseTable(1, this.slots.length)
    }
    let vertices = 0,
      elements = 0
    for (const slot of this.slots) {
      vertices += slot.source.attributes.position.count
      elements += slot.indices.length
    }
    const geo = new T.BufferGeometry()
    const layout = ['position', 'normal', 'color', 'fitting']
    for (const key of layout) geo.setAttribute(key, new T.BufferAttribute(new Float32Array(vertices * 3), 3))
    let start = 0
    const params = geo.attributes.fitting
    for (let i = 0; i < this.slots.length; i++) {
      const { source, roughness, metalness, indices } = this.slots[i]
      for (const key of ['position', 'normal', 'color'])
        geo.attributes[key].array.set(source.attributes[key].array, start * 3)
      for (let k = 0; k < indices.length; k++) indices[k] = source.index!.getX(k) + start
      const end = start + source.attributes.position.count
      for (; start < end; start++) params.setXYZ(start, i, roughness, metalness)
    }
    geo.setIndex(new T.BufferAttribute(new Uint32Array(elements), 1).setUsage(T.DynamicDrawUsage))
    this.mesh.geometry.dispose()
    this.mesh.geometry = geo
    this.dirty = false
  }

  warm(stage: UploadStage) {
    // Seal the combined vertex layout, including every decoy slot. Battle
    // will rebuild only the index list for the currently visible fittings.
    // TV may already have sampled live bones between upload steps. Keep
    // world coordinates off the staging pass, even for those seats.
    const neutral = new T.Matrix4()
    for (const slot of this.slots) slot.pose = neutral
    this.end(stage.scene)
    this.mesh.removeFromParent()
    stage.draw(this.mesh)
    this.begin()
  }
  end(scene: T.Scene) {
    if (!this.count) {
      this.mesh.removeFromParent()
      return 0
    }
    let changed = this.dirty
    if (this.dirty) this.pack()
    this.posesPending = true
    if (!this.mesh.parent) scene.add(this.mesh)
    for (let i = 0; !changed && i < this.slots.length; i++)
      changed = this.slots[i].used !== this.slots[i].drawn
    if (!changed) return 1
    // Omit hidden costume triangles entirely, even when their old transforms
    // are still cached. A steady visible set updates only the pose table.
    const geo = this.mesh.geometry,
      index = geo.index!
    let n = 0
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i].drawn = this.slots[i].used
      if (!this.slots[i].used) continue
      const { indices } = this.slots[i]
      index.array.set(indices, n)
      n += indices.length
    }
    index.needsUpdate = true
    geo.setDrawRange(0, n)
    return 1
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.customDepthMaterial?.dispose()
    this.slots.length = 0
    this.byPosition.clear()
    this.poses.value.dispose()
  }
}
