import * as T from 'three'
import type { HeroId, Look } from '../sim/types.ts'
import type { Actor as Rig } from './contracts.ts'
import { dress, dye } from './cosmetics.ts'
import { Hero } from './hero.ts'
import { companionArt } from './companions.ts'

export type { Pose, Stance } from './hero.ts'

export interface Actor extends Rig {
  /** Standing height in metres, including the selected accessory. */
  readonly height: number
  readonly accessory?: ReturnType<typeof dress>
  dispose(): void
}

const stature:Record<HeroId,number>={
  frog:1,egg:.63,dog:.603,rooster:.534,fish:.612,sigma:1.048,
  trickster:.471,veil:1,mouse:.636,little:.78,bean:.51,powder:1,
  cat:.646,rabbit:.568,soy:.847,tea:.566,bottle:.812,
}

// Measure once in the full standing pose, before changing detail or moving
// into the world. Keep the renderer's transform independent of rig scale.
const bounds = new Map<HeroId,T.Box3>()
export function makeActor(hero:HeroId, look:Look={}, compact=false):Actor {
  const rig = hero==='frog'||hero==='powder' ? new Hero(hero==='powder') : companionArt(hero)
  const root = new T.Group()
  root.name = hero
  root.userData.role = hero
  root.add(rig.root)
  rig.root.scale.setScalar(stature[hero])
  let box = bounds.get(hero)
  if (!box) {
    root.updateMatrixWorld(true)
    box = new T.Box3().setFromObject(root,true)
    bounds.set(hero,box)
  }
  rig.root.position.y = -box.min.y
  const mesh = rig.root.getObjectByProperty('isSkinnedMesh',true) as T.SkinnedMesh
  const accessory = look.accessory && dress(mesh,hero,look.accessory)
  const skin = look.skin
  const painted = new Set<T.BufferGeometry>()
  function setDetail(low:boolean) {
    rig.detail(low)
    if (skin && skin!=='classic' && !painted.has(mesh.geometry)) {
      dye(mesh,skin)
      painted.add(mesh.geometry)
    }
  }
  setDetail(compact)
  root.updateMatrixWorld(true)
  const height = Math.max(box.max.y-box.min.y,accessory ? new T.Box3().setFromObject(accessory,true).max.y : 0)
  let disposed = false
  return {
    root, height, accessory,
    animate(dt,pose) { if (!disposed) rig.animate(dt,pose) },
    detail(low) { if (!disposed) setDetail(low) },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      // Both samplings of the frog surface can have live GPU buffers.
      const geometries = new Set(rig instanceof Hero ? rig.skins : [])
      const materials = new Set<T.Material>()
      rig.root.traverse(node=>{
        if (!(node instanceof T.Mesh)) return
        geometries.add(node.geometry)
        for (const material of [node.material].flat()) materials.add(material)
        if (node instanceof T.SkinnedMesh) node.skeleton.dispose()
      })
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) material.dispose()
      root.clear()
    }
  }
}
