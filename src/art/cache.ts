import * as T from 'three'
import type { Skin } from '../sim/types.ts'
import { dye } from './coatings.ts'

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute
type Lease = { geometry: T.BufferGeometry; owners: number; release(): void }

// Keys are CPU templates, bounded by the roster, detail levels and fittings.
// Both companion detail levels read the same pair of attributes, even
// across rematches with no live render geometry.
const paints = new WeakMap<Attribute, Map<Skin, ReturnType<typeof dye>>>()
const active = new WeakMap<T.BufferGeometry, Map<Skin, Lease>>()

function paint(mesh: T.SkinnedMesh, skin: Skin) {
  const original = mesh.geometry.attributes.color
  let variants = paints.get(original)
  if (!variants) paints.set(original, (variants = new Map()))
  let pair = variants.get(skin)
  if (!pair) {
    pair = dye(mesh, skin)
    variants.set(skin, pair)
  }
  return pair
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
  const pair = mesh instanceof T.SkinnedMesh ? paint(mesh, skin) : undefined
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
      variants.delete(skin)
      geometry.dispose()
    },
  }
  variants.set(skin, lease)
  active.set(source, variants)
  return lease
}
