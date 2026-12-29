import * as T from 'three'

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute

/** One subdivision of the full rest pose. Compact triangles can follow it
 * in the same index buffer, but must never contribute faces or normals. */
export function refineShowcase(source: T.BufferGeometry): T.BufferGeometry {
  const position = source.attributes.position
  const n = position.count
  const index = source.index?.array
  const { start, count } = source.drawRange
  const end = Math.min(start + count, index?.length ?? n)
  const size = end - start
  const triangles = new Uint32Array(size * 4)
  // Each vertex owns a short list of edges to higher numbered vertices.
  // Keep the actual indices distinct even at UV and paint seams.
  const head = new Int32Array(n).fill(-1)
  const next = new Int32Array(size)
  const left = new Uint32Array(size),
    right = new Uint32Array(size)
  const face = new Int32Array(size)
  const directions = new Float32Array(size)
  const limit = new Float32Array(n).fill(Infinity)
  let edges = 0

  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  const normal = new T.Vector3()
  function midpoint(i: number, j: number, f: number) {
    const x = Math.min(i, j),
      y = Math.max(i, j)
    let e = head[x]
    while (e !== -1 && right[e] !== y) e = next[e]
    if (e === -1) {
      e = edges++
      next[e] = head[x]
      head[x] = e
      left[e] = x
      right[e] = y
    }
    // A collapsed end ring contributes no second face at a pole.
    if (f) {
      if (!face[e]) face[e] = f
      else {
        if (face[e] < 0 || normal.dot(c.fromArray(directions, face[e] - 1)) < 0.65) limit[x] = limit[y] = 0
        face[e] = -1
      }
    }
    return n + e
  }
  for (let i = start, t = 0; i < end; i += 3) {
    const x = index ? index[i] : i
    const y = index ? index[i + 1] : i + 1
    const z = index ? index[i + 2] : i + 2
    a.fromBufferAttribute(position, x)
    b.fromBufferAttribute(position, y).sub(a)
    c.fromBufferAttribute(position, z).sub(a)
    normal.crossVectors(b, c)
    // Keep all three offsets below a fifth of the shortest altitude.
    // Near a taper even a modest bulge could invert a child triangle.
    const longestSq = Math.max(b.lengthSq(), c.lengthSq(), b.distanceToSquared(c))
    const f = normal.lengthSq() > 1e-14 * longestSq ? i - start + 1 : 0
    if (f) {
      const bound = 0.2 * Math.sqrt(normal.lengthSq() / longestSq)
      limit[x] = Math.min(limit[x], bound)
      limit[y] = Math.min(limit[y], bound)
      limit[z] = Math.min(limit[z], bound)
      normal.normalize().toArray(directions, f - 1)
    }
    const xy = midpoint(x, y, f),
      yz = midpoint(y, z, f),
      zx = midpoint(z, x, f)
    triangles[t++] = x
    triangles[t++] = xy
    triangles[t++] = zx
    triangles[t++] = xy
    triangles[t++] = y
    triangles[t++] = yz
    triangles[t++] = zx
    triangles[t++] = yz
    triangles[t++] = z
    triangles[t++] = xy
    triangles[t++] = yz
    triangles[t++] = zx
  }

  const result = new T.BufferGeometry()
  result.setIndex(new T.BufferAttribute(n + edges > 65535 ? triangles : new Uint16Array(triangles), 1))
  result.setDrawRange(0, triangles.length)
  // Builder attributes are packed. Average in storage units so normalized
  // finishes retain their encoding and half steps round to the nearest byte.
  function expand(attribute: Attribute, interpolate = true) {
    const { array, itemSize: width, normalized } = attribute
    const data = new (array.constructor as T.TypedArrayConstructor)((n + edges) * width)
    data.set(array)
    const integer = !(array instanceof Float32Array || array instanceof Float64Array)
    if (interpolate) {
      for (let e = 0, k = n * width; e < edges; e++) {
        const x = left[e] * width,
          y = right[e] * width
        for (let j = 0; j < width; j++) {
          const value = (array[x + j] + array[y + j]) * 0.5
          data[k++] = integer ? Math.round(value) : value
        }
      }
    }
    const out = new T.BufferAttribute(data, width, normalized)
    out.name = attribute.name
    return out
  }
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const special = name === 'position' || name === 'normal' || name === 'skinIndex' || name === 'skinWeight'
    result.setAttribute(name, expand(attribute, !special))
  }
  result.morphTargetsRelative = source.morphTargetsRelative
  for (const [name, targets] of Object.entries(source.morphAttributes)) {
    result.morphAttributes[name as keyof T.BufferGeometry['morphAttributes']] = targets.map((t) => expand(t))
  }
  const { position: points, normal: normals, skinIndex, skinWeight } = result.attributes
  if (skinIndex && skinWeight) blendSkin(skinIndex, skinWeight, n, left, right, edges)

  // Cut stones and stars use isolated flat triangles. Even shallow facets
  // must retain their own planes and highlights when the corners coincide.
  for (let t = 0; t < triangles.length; t += 12) {
    if (face[triangles[t + 9] - n] < 0 || face[triangles[t + 10] - n] < 0 || face[triangles[t + 11] - n] < 0)
      continue
    const x = triangles[t],
      y = triangles[t + 4],
      z = triangles[t + 8]
    a.fromBufferAttribute(normals, x)
    if (a.equals(b.fromBufferAttribute(normals, y)) && a.equals(c.fromBufferAttribute(normals, z)))
      limit[x] = limit[y] = limit[z] = 0
  }

  // Only inspect boundary vertices for coincident seams. Reunite the two
  // columns of an oval and the fans of duplicated polar vertices for the
  // curvature calculation. A cap and its wall keep separate shading.
  const groups = new Map<string, number[]>()
  const anchor = new Int32Array(n).fill(-1)
  function boundary(i: number) {
    if (anchor[i] !== -1) return
    a.fromBufferAttribute(points, i).multiplyScalar(1e6).round()
    const key = a.x + ',' + a.y + ',' + a.z
    const group = groups.get(key)
    if (group) group.push(i)
    else groups.set(key, [i])
    anchor[i] = group?.[0] ?? i
  }
  for (let e = 0; e < edges; e++) {
    if (face[e] < 0) continue
    boundary(left[e])
    boundary(right[e])
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    normal.setScalar(0)
    let bound = Infinity
    for (const i of group) {
      normal.add(a.fromBufferAttribute(normals, i))
      bound = Math.min(bound, limit[i])
    }
    normal.normalize()
    const hard = !bound || group.some((i) => normal.dot(a.fromBufferAttribute(normals, i)) < 0.87)
    for (const i of group) {
      limit[i] = hard ? 0 : bound
      if (!hard) normals.setXYZ(i, normal.x, normal.y, normal.z)
    }
  }
  for (let i = 0; i < n; i++) {
    normal.fromBufferAttribute(normals, i).normalize()
    if (!normal.lengthSq()) normal.set(0, 1, 0)
    normals.setXYZ(i, normal.x, normal.y, normal.z)
  }

  const chord = new T.Vector3()
  for (let e = 0; e < edges; e++) {
    const x = left[e],
      y = right[e],
      mid = n + e
    a.fromBufferAttribute(normals, x)
    b.fromBufferAttribute(normals, y)
    normal.addVectors(a, b).normalize()
    if (!normal.lengthSq()) normal.copy(a)
    normals.setXYZ(mid, normal.x, normal.y, normal.z)
    c.fromBufferAttribute(points, anchor[x] < 0 ? x : anchor[x])
    chord.fromBufferAttribute(points, anchor[y] < 0 ? y : anchor[y]).sub(c)
    c.addScaledVector(chord, 0.5)
    // Cubic Hermite midpoint from the endpoint tangent planes. Use only
    // its normal displacement to avoid sliding paint along thin surfaces.
    // Opposing slopes bound a round arc. Leave folds and creases linear.
    const u = chord.dot(a),
      v = chord.dot(b)
    const bound = Math.min(limit[x], limit[y])
    if (bound && a.dot(b) > 0.45 && u * v < 0) {
      const offset = (v - u) * 0.0625 * (normal.dot(a) + normal.dot(b))
      c.addScaledVector(normal, T.MathUtils.clamp(offset, -bound, bound))
    }
    points.setXYZ(mid, c.x, c.y, c.z)
  }
  result.computeBoundingSphere()
  return result
}

// Slots are local to each endpoint. Combine repeated joint IDs before
// retaining the strongest four influences and restoring a unit weight sum.
function blendSkin(
  ids: Attribute,
  weights: Attribute,
  n: number,
  left: Uint32Array,
  right: Uint32Array,
  edges: number,
) {
  const joints = new Uint32Array(8),
    amounts = new Float64Array(8)
  for (let e = 0; e < edges; e++) {
    const x = left[e],
      y = right[e],
      mid = n + e
    if (weights.getX(x) === 1 && weights.getX(y) === 1 && ids.getX(x) === ids.getX(y)) {
      ids.setX(mid, ids.getX(x))
      weights.setX(mid, 1)
      continue
    }
    let count = 0
    for (let k = 0; k < 8; k++) {
      const i = k < 4 ? x : y,
        slot = k % 4
      const weight = weights.getComponent(i, slot)
      if (weight <= 0) continue
      const id = ids.getComponent(i, slot)
      let j = 0
      while (j < count && joints[j] !== id) j++
      if (j === count) {
        joints[j] = id
        amounts[j] = 0
        count++
      }
      amounts[j] += weight
    }
    let total = 0
    const keep = Math.min(count, 4)
    for (let k = 0; k < keep; k++) {
      let best = k
      for (let j = k + 1; j < count; j++) {
        if (amounts[j] > amounts[best] || (amounts[j] === amounts[best] && joints[j] < joints[best])) best = j
      }
      ids.setComponent(mid, k, joints[best])
      joints[best] = joints[k]
      const weight = amounts[best]
      amounts[best] = amounts[k]
      amounts[k] = weight
      total += weight
    }
    for (let k = 0; k < keep; k++) weights.setComponent(mid, k, amounts[k] / total)
  }
}
