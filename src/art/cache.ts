import * as T from 'three'
import type { Signature, Skin } from '../sim/types.ts'
import { dye, dyeKey } from './coatings.ts'

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute
type Lease = { geometry: T.BufferGeometry; owners: number; release(): void }

type PaintKey = ReturnType<typeof dyeKey>
const paints = new WeakMap<Attribute, Map<PaintKey, ReturnType<typeof dye>>>()
const active = new WeakMap<T.BufferGeometry, Map<PaintKey, Lease>>()

function paint(mesh: T.SkinnedMesh, key: PaintKey, recentOnly: boolean) {
  if (key === 'classic') return dye(mesh, key)
  const original = mesh.geometry.attributes.color
  let variants = paints.get(original)
  if (!variants) paints.set(original, (variants = new Map()))
  let pair = variants.get(key)
  if (!pair) pair = dye(mesh, key)
  else if (recentOnly) variants.delete(key)
  variants.set(key, pair)
  // Keep at most two dense legacy tints per gallery shape.
  if (recentOnly && variants.size > 2) variants.delete(variants.keys().next().value!)
  return pair
}

// Three removes every BufferAttribute on geometry disposal. Share the CPU
// arrays, but give each independently disposable geometry its own GPU keys.
// The procedural builders emit packed (never interleaved) attributes.
function view(a: Attribute) {
  return new T.BufferAttribute(a.array, a.itemSize, a.normalized)
}

export function acquire(
  mesh: T.Mesh,
  skin: Skin = 'classic',
  signature?: Signature,
  recentOnly = false,
): Lease {
  const source = mesh.geometry
  const key = mesh instanceof T.SkinnedMesh ? dyeKey(skin, signature) : 'classic'
  const variants = active.get(source) ?? new Map<PaintKey, Lease>()
  const known = variants.get(key)
  if (known) {
    known.owners++
    return known
  }

  const geometry = new T.BufferGeometry()
  const pair = mesh instanceof T.SkinnedMesh ? paint(mesh, key, recentOnly) : undefined
  for (const name in source.attributes) {
    if (pair && (name === 'color' || name === 'finish')) continue
    geometry.setAttribute(name, view(source.attributes[name]))
  }
  if (pair) {
    geometry.setAttribute('color', view(pair.color))
    geometry.setAttribute('finish', view(pair.finish))
    geometry.setAttribute('coatMask', view(pair.coatMask))
    geometry.userData.coatBounds = pair.bounds
  }
  if (source.index) geometry.setIndex(view(source.index))
  geometry.setDrawRange(source.drawRange.start, source.drawRange.count)
  geometry.boundingSphere = source.boundingSphere?.clone() ?? null
  geometry.morphTargetsRelative = source.morphTargetsRelative
  for (const key of ['position', 'normal'] as const) {
    const targets = source.morphAttributes[key]
    if (targets) geometry.morphAttributes[key] = targets.map(view)
  }

  const lease: Lease = {
    geometry,
    owners: 1,
    release() {
      if (--lease.owners) return
      variants.delete(key)
      geometry.dispose()
    },
  }
  variants.set(key, lease)
  active.set(source, variants)
  return lease
}
