import * as T from 'three'
import { bindCoating } from '../art/coatings-shader.ts'
import { Finish } from '../art/companions/surface.ts'
import { cornea, skinShader } from '../art/hero.ts'
import { finishShowcase } from '../art/showcase-finish.ts'
import { finishSculpt } from './sculpt-finish.ts'

// These meshes describe shader features only. They are never drawn and
// require no model downloads, vertex uploads, bone textures or image data.
// Keep the materials as program owners across actor and sculpture disposal.
export function studioPrograms(gl: T.WebGLRenderer, camera: T.Camera, scene: T.Scene) {
  const group = new T.Group()
  const materials: T.Material[] = []
  const plain = new T.BufferGeometry()
  const frog = new T.BufferGeometry()
  const delta = new T.Float32BufferAttribute([], 3)
  // Three includes both attributes in its program key even when the
  // material does not sample a normal map.
  for (const geo of [plain, frog]) {
    geo.setAttribute('position', delta)
    geo.setAttribute('normal', delta)
  }
  frog.morphAttributes.position = [delta, delta]
  frog.morphAttributes.normal = [delta, delta]
  const skeleton = new T.Skeleton([])
  const map = new T.Texture()

  function add(mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>) {
    finishShowcase(mesh)
    group.add(mesh)
    materials.push(mesh.material)
  }
  for (const variant of [false, true]) {
    add(new T.Mesh(plain, cornea(variant, new T.Vector2())))
    for (const sculpted of [false, true]) {
      const bodies = [
        new T.SkinnedMesh(plain, Finish.material(0.62, variant ? new T.Color() : undefined)),
        new T.SkinnedMesh(frog, skinShader(variant, Array.from({ length: 4 }, () => new T.Vector3()), { value: 0 })),
      ]
      for (const mesh of bodies) {
        mesh.skeleton = skeleton
        add(mesh)
        bindCoating(mesh, 'classic')
        if (sculpted) finishSculpt(mesh.material, map, map, 1, { value: 1 })
      }
    }
  }
  add(new T.Mesh(plain, new T.MeshStandardMaterial({ vertexColors: true })))
  const ready = gl.compileAsync(group, camera, scene).then(() => {})
  return {
    ready,
    dispose() {
      for (const mat of materials) mat.dispose()
      plain.dispose()
      frog.dispose()
      skeleton.dispose()
      map.dispose()
    },
  }
}
