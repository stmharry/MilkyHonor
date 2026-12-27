import * as T from 'three'
import type { Skin } from '../sim/types.ts'
import { dye } from './cosmetics.ts'

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute
type Lease = { geometry: T.BufferGeometry; owners: number; release(): void }

// Keys are CPU templates, bounded by the roster, detail levels and fittings.
// Only the five palettes can produce variants. Both companion detail levels
// read the same paint, even across rematches with no live render geometry.
const paints = new WeakMap<Attribute, Map<Skin, Attribute>>()
const active = new WeakMap<T.BufferGeometry, Map<Skin, Lease>>()

function paint(mesh: T.SkinnedMesh, skin: Skin) {
  const original = mesh.geometry.attributes.color
  let variants = paints.get(original)
  if (!variants) paints.set(original, (variants = new Map()))
  let color = variants.get(skin)
  if (!color) {
    color = dye(mesh, skin)
    variants.set(skin, color)
  }
  return color
}

// Three removes every BufferAttribute on geometry disposal. Share the CPU
// arrays, but give each independently disposable geometry its own GPU keys.
// The procedural builders emit packed (never interleaved) attributes.
function view(a: Attribute) {
  return new T.BufferAttribute(a.array, a.itemSize, a.normalized)
}

export function acquire(mesh: T.Mesh, skin: Skin = 'classic'): Lease {
  const source = mesh.geometry
  const variants = active.get(source) ?? new Map<Skin, Lease>()
  const known = variants.get(skin)
  if (known) {
    known.owners++
    return known
  }

  const geometry = new T.BufferGeometry()
  for (const name in source.attributes) {
    const attribute =
      name === 'color' && skin !== 'classic' && mesh instanceof T.SkinnedMesh
        ? paint(mesh, skin)
        : source.attributes[name]
    geometry.setAttribute(name, view(attribute))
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
      variants.delete(skin)
      geometry.dispose()
    },
  }
  variants.set(skin, lease)
  active.set(source, variants)
  return lease
}
