// Offline only. Work on the *undressed* display rig, in its unposed bind
// coordinates. Keep a map back to these vertices through every bake step.
import { Quaternion, Vector3 } from 'three'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { visibility } from './occlusion.mjs'

const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3()

function face(points, i, j, k, out) {
  a.fromArray(points, 3 * i)
  return out.crossVectors(b.fromArray(points, 3 * j).sub(a), c.fromArray(points, 3 * k).sub(a))
}

// A UV seam, split paint boundary or collapsed polar ring can have several
// vertices at the same point. They must move together, even on a sharp rim
// where their normals differ. Preserve the distinct normals on the rim.
function offsets(mesh, relief) {
  const { position, normal, color, skinIndex, skinWeight, finish, mark } = mesh.geometry.attributes
  const n = position.count
  mesh.geometry.computeBoundingBox()
  const height = mesh.geometry.boundingBox.getSize(a).y
  const seams = new Map()
  const groups = []
  for (let i = 0; i < n; i++) {
    let joint = 0
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, joint)) joint = j
    const bone = mesh.skeleton.bones[skinIndex.getComponent(i, joint)].name
    const { x, y, z } = a.fromBufferAttribute(position, i)
    const v = b.fromBufferAttribute(normal, i)
    const move = relief({
      x,
      y,
      z,
      nx: v.x,
      ny: v.y,
      nz: v.z,
      bone,
      height,
      r: color.getX(i),
      g: color.getY(i),
      b: color.getZ(i),
      rough: finish.getX(i),
      soft: finish.getY(i),
      polish: finish.getZ(i),
      mark: mark?.getX(i) ?? 1,
    })
    if (typeof move === 'number') v.multiplyScalar(move)
    else v.fromArray(move)
    if (!(v.length() <= height * 0.0261)) throw Error('Invalid displacement on ' + mesh.name + ' ' + i)
    const key = a.multiplyScalar(1e6).round().toArray().join(',')
    let g = seams.get(key)
    if (!g) seams.set(key, (g = { delta: new Vector3(), count: 0, factor: 1 }))
    g.delta.add(v)
    g.count++
    groups.push(g)
  }
  for (const g of seams.values()) g.delta.divideScalar(g.count)
  return { groups, height }
}

function displace(mesh, relief) {
  const geometry = mesh.geometry
  const p = geometry.attributes.position.array,
    indices = geometry.index.array
  const { groups, height } = offsets(mesh, relief)
  const moved = new Float32Array(p.length)
  const sourceFace = new Vector3(),
    newFace = new Vector3()
  // Protect tiny folds at soldered edges from folding back through the
  // surface. A bad triangle attenuates all three corners as a group.
  for (let pass = 0; pass <= 12; pass++) {
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i]
      a.fromArray(p, 3 * i)
        .addScaledVector(g.delta, g.factor)
        .toArray(moved, 3 * i)
    }
    const relax = new Set()
    for (let t = 0; t < indices.length; t += 3) {
      const i = indices[t],
        j = indices[t + 1],
        k = indices[t + 2]
      face(p, i, j, k, sourceFace)
      if (sourceFace.lengthSq() < 1e-18) continue
      if (face(moved, i, j, k, newFace).dot(sourceFace) < 0.19 * sourceFace.lengthSq()) {
        relax.add(groups[i])
        relax.add(groups[j])
        relax.add(groups[k])
      }
    }
    if (!relax.size) break
    for (const g of relax) g.factor *= 0.57
  }

  // Rotate the smooth authored normal by the local change of tangent plane.
  // Re-estimating it from the final triangles alone would facet the eyelids.
  const before = new Float64Array(p.length),
    after = new Float64Array(p.length)
  for (let t = 0; t < indices.length; t += 3) {
    const i = indices[t],
      j = indices[t + 1],
      k = indices[t + 2]
    face(p, i, j, k, sourceFace)
    face(moved, i, j, k, newFace)
    for (const v of [i, j, k]) {
      a.fromArray(before, 3 * v)
        .add(sourceFace)
        .toArray(before, 3 * v)
      a.fromArray(after, 3 * v)
        .add(newFace)
        .toArray(after, 3 * v)
    }
  }
  const q = new Quaternion(),
    normals = new Float32Array(p.length)
  const smooth = new Map()
  for (let i = 0; i < groups.length; i++) {
    const dir = c.fromBufferAttribute(geometry.attributes.normal, i)
    const from = a.fromArray(before, 3 * i).normalize(),
      to = b.fromArray(after, 3 * i).normalize()
    if (from.dot(to) > 0.25) dir.applyQuaternion(q.setFromUnitVectors(from, to))
    let entry = smooth.get(groups[i])
    if (!entry) smooth.set(groups[i], (entry = []))
    entry.push(i)
    dir.normalize().toArray(normals, 3 * i)
  }
  for (const group of smooth.values())
    if (group.length > 1) {
      a.setScalar(0)
      for (const i of group) a.add(b.fromArray(normals, 3 * i))
      a.normalize()
      if (group.every((i) => a.dot(b.fromArray(normals, 3 * i)) > 0.91))
        for (const i of group) a.toArray(normals, 3 * i)
    }
  return { moved, normals, height }
}

// Keep the fine high-poly master while measuring contact shadows. If the
// compressed file is large, spend its triangles on eyes, flexing joints,
// painted edges and the sculpt's relief instead of flat, hidden surfaces.
export async function sculpt(mesh, relief) {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])
  const { moved, normals, height } = displace(mesh, relief)
  const { color, finish, skinWeight, mark } = mesh.geometry.attributes
  const indices = new Uint32Array(mesh.geometry.index.array)
  const ao = visibility(moved, normals, indices)
  const importance = new Float32Array(color.count * 9)
  for (let i = 0; i < color.count; i++) {
    const at = i * 9
    for (let k = 0; k < 3; k++) {
      importance[at + k] = color.getComponent(i, k)
      importance[at + 3 + k] = normals[3 * i + k]
    }
    importance[at + 6] = finish.getY(i)
    importance[at + 7] = skinWeight.getX(i)
    importance[at + 8] = mark ? Math.max(-1, Math.min(1, mark.getX(i) * 12)) : 0
  }
  return {
    moved,
    normals,
    height,
    ao,
    triangles: indices.length / 3,
    reduce(limit) {
      const target = 3 * Math.floor(limit)
      const triangles =
        target >= indices.length
          ? indices.slice()
          : MeshoptSimplifier.simplifyWithAttributes(
              indices,
              moved,
              3,
              importance,
              9,
              [0.065, 0.065, 0.065, 0.014, 0.014, 0.014, 0.055, 0.026, 0.055],
              null,
              target,
              0.02,
            )[0]
      const [remap, length] = MeshoptEncoder.reorderMesh(triangles, true, true)
      const source = new Uint32Array(length)
      for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) source[remap[i]] = i
      return { indices: length < 65536 ? new Uint16Array(triangles) : triangles, source }
    },
  }
}
