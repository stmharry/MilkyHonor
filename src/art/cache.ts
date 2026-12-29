import * as T from 'three'
import type { Signature, Skin } from '../sim/types.ts'
import { dye } from './coatings.ts'

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute
type Lease = { geometry: T.BufferGeometry; owners: number; release(): void }

// Keys are CPU templates, bounded by the roster, detail levels and fittings.
// Both companion detail levels read the same pair of attributes, even
// across rematches with no live render geometry.
type PaintKey = Skin | `${Signature}/${Skin}`
const paints = new WeakMap<Attribute, Map<PaintKey, ReturnType<typeof dye>>>()
const active = new WeakMap<T.BufferGeometry, Map<PaintKey, Lease>>()

function paint(mesh: T.SkinnedMesh, key: PaintKey, skin: Skin, signature?: Signature, recentOnly = false) {
  const original = mesh.geometry.attributes.color
  let variants = paints.get(original)
  if (!variants) paints.set(original, (variants = new Map()))
  let pair = variants.get(key)
  if (!pair) pair = dye(mesh, skin, signature)
  else if (recentOnly) variants.delete(key)
  variants.set(key, pair)
  // Gallery shapes have separate color attributes. Retain only the current
  // and previous dyes there, including when comparing two signature looks.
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
  const key: PaintKey = signature ? `${signature}/${skin}` : skin
  const variants = active.get(source) ?? new Map<PaintKey, Lease>()
  const known = variants.get(key)
  if (known) {
    known.owners++
    return known
  }

  const geometry = new T.BufferGeometry()
  // Active duplicates still share a lease. The gallery can try every dye in
  // succession without retaining a full set of dense paint buffers per hero.
  const pair = mesh instanceof T.SkinnedMesh ? paint(mesh, key, skin, signature, recentOnly) : undefined
  for (const name in source.attributes) {
    if (pair && (name === 'color' || name === 'finish')) continue
    geometry.setAttribute(name, view(source.attributes[name]))
  }
  if (pair) {
    geometry.setAttribute('color', view(pair.color))
    geometry.setAttribute('finish', view(pair.finish))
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
