import * as T from 'three'
import { SLOT_ITEMS, SLOTS, SKINS, type Accessory, type HeroId, type Look, type Skin } from '../sim/types.ts'
import { signatureOf } from '../sim/looks.ts'
import type { Actor as Rig } from './contracts.ts'
import { clearOrnaments, dress } from './cosmetics.ts'
import { clearRegalia, regalia } from './signatures.ts'
import { clearCompanionCache } from './companions/rig.ts'
import { clearForms } from './form.ts'
import { acquire } from './cache.ts'
import { dyeKey } from './coatings.ts'
import { bindCoating } from './coatings-shader.ts'
import { clearShowcaseGeometry, showcaseGeometry } from './detail.ts'
import { finishShowcase } from './showcase-finish.ts'
import { Hero } from './hero.ts'
import { companionArt } from './companions.ts'

export type { Pose, Stance } from './hero.ts'

export interface Actor extends Omit<Rig,'useBattleGeometry'> {
  /** Standing height in metres, including all worn accessories. */
  readonly height: number
  readonly accessories: readonly ReturnType<typeof dress>[]
  /** Reuse the existing sculpture if only its shader palette changes. */
  recoat?(skin: Skin): boolean
  /** Release the first-draw body after a sculpture takes its place. */
  releasePreviewBody?(): void
  dispose(): void
}

const stature:Record<HeroId,number>={
  frog:1,egg:.63,dog:.603,mai:.574,rooster:.534,fish:.612,sigma:1.048,
  trickster:.471,veil:1,mouse:.636,little:.78,bean:.51,powder:1,
  cat:.646,rabbit:.568,soy:.847,tea:.566,bottle:.812,
}

// Measure once in the full standing pose, before changing detail or moving
// into the world. Keep the renderer's transform independent of rig scale.
const bounds = new Map<HeroId,T.Box3>()

/** Drop CPU templates at surface shutdown. Live actors keep their leases. */
export function clearActorCache():void {
  bounds.clear()
  clearShowcaseGeometry()
  clearCompanionCache()
  clearForms()
  clearOrnaments()
  clearRegalia()
}

/** Battle and showcase actors keep one surface for their entire lifetime.
 * Boolean detail remains switchable for authoring and model inspection. */
export function makeActor(hero:HeroId, look:Look={}, detail:boolean|'showcase'|'battle'=false):Actor {
  const gallery = detail === 'showcase'
  const fixed = typeof detail==='string'
  const rig = hero==='frog'||hero==='powder' ? new Hero(hero==='powder') : companionArt(hero)
  const root = new T.Group()
  root.name = hero
  root.userData.role = hero
  if (fixed) root.userData.detail = detail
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
  // Keep even untrusted looks within the finite cache key space.
  const skin = look.skin && SKINS.includes(look.skin) ? look.skin : 'classic'
  const available = signatureOf(hero)
  const signature = look.signature === available ? available : undefined
  const outfit:Look = { skin, signature, head:look.head, face:look.face, back:look.back }
  const accessories:ReturnType<typeof dress>[]=[]
  for (const slot of SLOTS) {
    const item=outfit[slot]
    if (item && (SLOT_ITEMS[slot] as readonly Accessory[]).includes(item))
      accessories.push(dress(mesh,hero,item))
    else if (item !== undefined) delete outfit[slot]
  }
  if (signature) accessories.push(...regalia(mesh,hero,signature,outfit))
  const leases:ReturnType<typeof acquire>[]=[]
  let previewBody:ReturnType<typeof acquire>|undefined
  function releasePreviewBody() {
    previewBody?.release()
    previewBody=undefined
  }
  if(detail==='battle')rig.useBattleGeometry()
  const materials=new Set<T.Material>()
  rig.root.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    if(gallery) {
      // Refine the completed bind pose, including eye domes and every
      // detachable socket. Keep full-template indices for foot support.
      node.geometry=showcaseGeometry(node.geometry)
    }
    if(fixed||node!==mesh){
      const lease=node===mesh?acquire(mesh,skin,signature,gallery):acquire(node)
      node.geometry=lease.geometry
      if(gallery&&node===mesh) previewBody=lease
      else leases.push(lease)
    }
    if(gallery)finishShowcase(node)
    for(const material of [node.material].flat())materials.add(material)
  })
  // A rig selects its unpainted template and contact samples first. Keep
  // each visited resolution until disposal so repeated switches are free.
  const coat=bindCoating(mesh,skin,signature)
  const levels:T.BufferGeometry[]=[]
  let current:boolean|undefined
  function setDetail(low:boolean) {
    if(current===low)return
    current=low
    rig.detail(low)
    const slot=Number(low)
    if(!levels[slot]){
      const lease=acquire(mesh,skin,signature)
      levels[slot]=lease.geometry
      leases.push(lease)
    }
    mesh.geometry=levels[slot]
    coat.bounds.copy(mesh.geometry.userData.coatBounds)
  }
  if (fixed) coat.bounds.copy(mesh.geometry.userData.coatBounds)
  else setDetail(detail)
  root.updateMatrixWorld(true)
  let height = box.max.y-box.min.y
  if (accessories.length) {
    const worn = new T.Box3()
    for (const piece of accessories) worn.expandByObject(piece,true)
    height = Math.max(height,worn.max.y)
  }
  let disposed = false
  return {
    root, height, accessories, releasePreviewBody,
    recoat(next) {
      if (disposed || !gallery || !SKINS.includes(next) || dyeKey(next,signature)!==dyeKey(skin,signature)) return false
      coat.select(next)
      return true
    },
    animate(dt,pose) { if (!disposed) rig.animate(dt,pose) },
    detail(low) { if (!disposed && !fixed) setDetail(low) },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      mesh.skeleton.dispose()
      releasePreviewBody()
      for (const lease of leases) lease.release()
      for (const material of materials) material.dispose()
      root.clear()
    }
  }
}
