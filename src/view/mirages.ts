import * as T from 'three'
import type { HeroId } from '../sim/types.ts'
import type { UploadStage } from './upload.ts'
import { poseTable } from './waves.ts'

type Body = T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>
type Shader = Parameters<T.Material['onBeforeCompile']>[0]

// Tea's four doubles and Little's repeated copies can all be on screen at
// once. Share their surface, never their poses. The same joint lookup runs
// for colour and depth so a shadow cannot give the original away.
function skin(shader: Shader, texture: T.DataTexture) {
  shader.uniforms.miragePose = { value: texture }
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <skinning_pars_vertex>',
      `
    uniform highp sampler2D miragePose;
    attribute vec4 skinWeight;
    attribute vec4 skinIndex;
    mat4 hingeAt(float joint) {
      ivec2 p = ivec2(4 * int(joint), gl_InstanceID);
      return mat4(
        texelFetch(miragePose, p, 0),
        texelFetch(miragePose, p + ivec2(1,0), 0),
        texelFetch(miragePose, p + ivec2(2,0), 0),
        texelFetch(miragePose, p + ivec2(3,0), 0)
      );
    }`,
    )
    .replace(
      '#include <skinbase_vertex>',
      `
      mat4 pose = hingeAt(skinIndex.x) * skinWeight.x;
      if (skinWeight.y != 0.) pose += hingeAt(skinIndex.y) * skinWeight.y;
      if (skinWeight.z != 0.) pose += hingeAt(skinIndex.z) * skinWeight.z;
      if (skinWeight.w != 0.) pose += hingeAt(skinIndex.w) * skinWeight.w;
    `,
    )
    .replace('#include <skinnormal_vertex>', 'objectNormal = mat3(pose) * objectNormal;')
    .replace('#include <skinning_vertex>', 'transformed = (pose * vec4(transformed, 1.)).xyz;')
}

const rows = 20

class Mirage {
  reserved = 0
  private texture: T.DataTexture
  private pose = new T.Matrix4()
  private glow = new T.InstancedBufferAttribute(new Float32Array(rows * 4), 4).setUsage(T.DynamicDrawUsage)
  private geometry = new T.InstancedBufferGeometry()
  private depth = new T.MeshDepthMaterial()
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.MeshStandardMaterial>
  constructor(
    readonly hero: HeroId,
    source: Body,
  ) {
    this.texture = poseTable(source.skeleton.bones.length, rows)
    const g = this.geometry
    // Own the GPU attributes, sharing only the immutable CPU arrays. Both
    // detail levels of a companion use the same vertices and index lists.
    for (const [name, a] of Object.entries(source.geometry.attributes))
      g.setAttribute(name, new T.BufferAttribute(a.array, a.itemSize, a.normalized))
    g.setAttribute('flash', this.glow)
    g.setIndex(new T.BufferAttribute(source.geometry.index!.array, 1))
    g.instanceCount = 0
    const material = source.material.clone()
    const finish = source.material.onBeforeCompile
    const key = source.material.customProgramCacheKey()
    material.customProgramCacheKey = () => 'mirage-' + key
    material.emissive.set(0)
    material.onBeforeCompile = (shader, renderer) => {
      finish.call(material, shader, renderer)
      skin(shader, this.texture)
      shader.vertexShader =
        'attribute vec4 flash; varying vec4 lightHit;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlightHit=flash;')
      shader.fragmentShader =
        'varying vec4 lightHit;\n' +
        shader.fragmentShader
          .replace('uniform float leafShade;', '#define leafShade lightHit.w\n')
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += lightHit.xyz;')
    }
    this.depth.onBeforeCompile = (shader) => skin(shader, this.texture)
    this.mesh = new T.Mesh(g, material)
    this.mesh.customDepthMaterial = this.depth
    this.mesh.name = 'mirage-' + hero
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
  }

  matches(hero: HeroId, body: Body) {
    const g = body.geometry
    return (
      this.hero === hero &&
      this.mesh.material.userData.coatKey === body.material.userData.coatKey &&
      this.geometry.index!.array === g.index!.array &&
      this.geometry.attributes.position.array === g.attributes.position.array &&
      this.geometry.attributes.color.array === g.attributes.color.array &&
      this.geometry.attributes.finish.array === g.attributes.finish.array
    )
  }
  begin() {
    this.geometry.instanceCount = 0
  }
  add(body: Body, cover = 0) {
    const g = this.geometry
    const row = g.instanceCount++
    const { start, count } = body.geometry.drawRange
    if (!row || !start) g.setDrawRange(start, count)
    const { bones, boneInverses } = body.skeleton
    for (let i = 0; i < bones.length; i++) {
      this.pose.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).multiply(body.bindMatrix)
      this.pose.toArray(this.texture.image.data!, (row * bones.length + i) * 16)
    }
    const { r, g: green, b } = body.material.emissive
    this.glow.setXYZW(row, r, green, b, cover)
  }
  flush(scene: T.Scene) {
    if (!this.geometry.instanceCount) {
      this.mesh.removeFromParent()
      return 0
    }
    if (!this.mesh.parent) scene.add(this.mesh)
    this.texture.needsUpdate = this.glow.needsUpdate = true
    return 1
  }
  dispose() {
    this.mesh.removeFromParent()
    this.texture.dispose()
    this.mesh.material.dispose()
    this.depth.dispose()
    this.geometry.dispose()
  }
}

export class Mirages {
  readonly rigs = new T.Group()
  private batches: Mirage[] = []

  begin() {
    for (const batch of this.batches) batch.begin()
  }
  warm(stage: UploadStage, hero: HeroId, body: Body, copies: number) {
    // Count every seat using this surface, including mirrored teams. TV can
    // already have live batches when incremental preparation reaches a seat.
    for (const batch of this.batches) {
      if (!batch.matches(hero, body)) continue
      const n = Math.min(copies, rows - batch.reserved)
      batch.reserved += n
      copies -= n
      if (!copies) return
    }
    while (copies > 0) {
      const batch = new Mirage(hero, body)
      this.batches.push(batch)
      batch.reserved = Math.min(copies, rows)
      copies -= batch.reserved
      batch.add(body)
      batch.flush(stage.scene)
      batch.mesh.removeFromParent()
      stage.draw(batch.mesh)
      batch.begin()
    }
  }
  add(hero: HeroId, body: Body, cover = 0) {
    for (const batch of this.batches) {
      if (batch.mesh.geometry.instanceCount < rows && batch.matches(hero, body)) {
        batch.add(body, cover)
        return
      }
    }
    const next = new Mirage(hero, body)
    this.batches.push(next)
    next.add(body, cover)
  }
  end(scene: T.Scene) {
    let visible = 0
    for (const batch of this.batches) visible += batch.flush(scene)
    return visible
  }
  dispose() {
    for (const batch of this.batches) batch.dispose()
    this.rigs.clear()
    this.batches.length = 0
  }
}
