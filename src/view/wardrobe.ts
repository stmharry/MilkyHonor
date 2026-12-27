import * as T from 'three'
import type { UploadStage } from './upload.ts'
import type { HeroId } from '../sim/types.ts'

type Piece = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
type Slot = {
  hero: HeroId
  name: string
  source: T.BufferGeometry
  roughness: number
  metalness: number
  indices: Uint32Array
  used: boolean
  drawn: boolean
}

// One rigid transform per item. The source stays attached to its animated bone
// (and to the hat socket). The combined surface receives the same lighting as
// the originals, without adding a colour and a shadow call per accessory.
const capacity = 40
export class Wardrobe {
  private slots: Slot[] = []
  private poses = Array.from({ length: capacity }, () => new T.Matrix4())
  private count = 0
  private dirty = false
  private mesh = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ vertexColors: true }))

  constructor() {
    const mesh = this.mesh
    mesh.name = 'field-accessories'
    mesh.castShadow = mesh.receiveShadow = true
    mesh.customDepthMaterial = new T.MeshDepthMaterial()
    mesh.customDepthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.worn = { value: this.poses }
      shader.vertexShader =
        `uniform mat4 worn[${capacity}]; attribute vec3 fitting;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          'vec3 transformed=(worn[int(fitting.x)]*vec4(position,1.)).xyz;',
        )
    }
    mesh.frustumCulled = false
    mesh.material.onBeforeCompile = (shader) => {
      shader.uniforms.worn = { value: this.poses }
      shader.vertexShader =
        `uniform mat4 worn[${capacity}]; attribute vec3 fitting; varying vec2 finishPair;\n` +
        shader.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            `
            #include <beginnormal_vertex>
            mat4 mount = worn[int(fitting.x)];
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
    // Reuse the fit when a decoy disappears, or when fog detaches its owner.
    let i = 0
    while (i < this.slots.length) {
      const slot = this.slots[i]
      if (!slot.used && slot.hero === hero && slot.name === piece.name) break
      i++
    }
    if (i === capacity) {
      // Future modes with a larger roster can still draw their original pieces.
      piece.visible = true
      return
    }
    piece.visible = false
    if (i === this.slots.length) {
      const { name, geometry: source, material } = piece
      this.slots.push({
        hero,
        name,
        source,
        roughness: material.roughness,
        metalness: material.metalness,
        indices: new Uint32Array(source.index!.count),
        used: false,
        drawn: false,
      })
      this.dirty = true
    }
    // Three updates these matrices in place before uploading uniforms.
    this.poses[i] = piece.matrixWorld
    this.slots[i].used = true
    this.count++
  }

  private pack() {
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
    if (!this.mesh.parent) {
      this.end(stage.scene)
      this.mesh.removeFromParent()
      stage.draw(this.mesh)
    }
    this.begin()
  }
  end(scene: T.Scene) {
    if (!this.count) {
      this.mesh.removeFromParent()
      return 0
    }
    let changed = this.dirty
    if (this.dirty) this.pack()
    if (!this.mesh.parent) scene.add(this.mesh)
    for (let i = 0; !changed && i < this.slots.length; i++)
      changed = this.slots[i].used !== this.slots[i].drawn
    if (!changed) return 1
    // Omit hidden costume triangles entirely, even when their old transforms
    // are still cached. No repacking or uploads for a steady visible set.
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
    this.poses.length = 0
  }
}
