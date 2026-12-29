// Single-skin GLB writer. Each compressed view points into the one BIN
// chunk. Buffer 1 is only an address space for the Meshopt decoded views.
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { grain } from './grain.mjs'

const codec = 'EXT_meshopt_compression',
  transform = 'KHR_texture_transform',
  webp = 'EXT_texture_webp'
const required = [codec, 'KHR_mesh_quantization', webp, transform]
const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
const padded = (n) => (n + 3) & ~3
const unit = (x) => Math.round(255 * Math.max(0, Math.min(1, x)))

function container(doc, chunks) {
  const json = Buffer.from(JSON.stringify(doc))
  const data = Buffer.concat(chunks)
  const offset = 20 + padded(json.length)
  const glb = Buffer.alloc(offset + 8 + data.length)
  glb.write('glTF')
  glb.writeUInt32LE(2, 4)
  glb.writeUInt32LE(glb.length, 8)
  glb.writeUInt32LE(offset - 20, 12)
  glb.write('JSON', 16)
  json.copy(glb, 20)
  glb.fill(32, 20 + json.length, offset)
  glb.writeUInt32LE(data.length, offset)
  glb.write('BIN', offset + 4)
  data.copy(glb, offset + 8)
  return glb
}

export async function bakeMaps(id, size = 128) {
  await MeshoptDecoder.ready
  const { normal, response } = grain(id, size)
  const encode = (data) =>
    sharp(data, { raw: { width: size, height: size, channels: 3 } })
      .webp({ lossless: true, effort: 5 })
      .toBuffer()
  return [await encode(normal), await encode(response)]
}

// Export the neutral bind hierarchy from the inverses. The live actor has
// already blinked and settled to the floor, so its current matrices are
// deliberately not used as the default pose of the exported armature.
function armature(skeleton, matrices) {
  const { bones, boneInverses } = skeleton
  const nodes = bones.map(({ name, parent }, i) => {
    const local = boneInverses[i].clone().invert()
    const j = bones.indexOf(parent)
    if (j !== -1) local.premultiply(boneInverses[j])
    const children = bones.flatMap((b, k) => (b.parent === bones[i] ? [k] : []))
    return { name, matrix: local.toArray().map((v) => +v.toFixed(8)), ...(children.length ? { children } : {}) }
  })
  const joints = bones.map((_, i) => i)
  const roots = joints.filter((i) => !bones.includes(bones[i].parent))
  const root = nodes.push({ name: 'Armature', children: roots }) - 1
  const skin = { skeleton: root, joints, inverseBindMatrices: matrices }
  return { nodes, root, skin }
}

// The sample ID is the address of an existing paint / contact / morph
// sample. Store three bytes (Mai exceeds 65535) and diffuse visibility.
// Weight residuals always go to the strongest joint. Their sum stays 255.
function streams(mesh, sculpt, source) {
  const { moved, normals, height, ao } = sculpt
  const { skinWeight, skinIndex, color } = mesh.geometry.attributes
  const n = source.length
  const position = new Float32Array(n * 3),
    normal = new Float32Array(n * 4)
  const sample = new Uint8Array(n * 4),
    paint = new Uint8Array(n * 4)
  const joints = new Uint8Array(n * 4),
    weights = new Uint8Array(n * 4),
    uv = new Uint16Array(n * 2)
  for (let i = 0; i < n; i++) {
    const id = source[i],
      d = i * 4
    let high = 0,
      remaining = 255
    for (let j = 0; j < 4; j++) {
      const w = unit(skinWeight.getComponent(id, j))
      if (w > weights[d + high]) high = j
      weights[d + j] = w
      remaining -= w
      if (w) joints[d + j] = skinIndex.getComponent(id, j)
    }
    weights[d + high] += remaining
    for (let j = 0; j < 3; j++) {
      position[i * 3 + j] = moved[3 * id + j]
      normal[d + j] = normals[3 * id + j]
      sample[d + j] = id >>> (8 * j)
      paint[d + j] = unit(color.getComponent(id, j) * (0.68 + 0.32 * ao[id]))
    }
    sample[d + 3] = unit(ao[id])
    paint[d + 3] = 255
    // One texel per two UV quanta. Camera-facing UVs form the front of
    // the projection, extended around the sides by the gallery shader.
    uv[2 * i] = Math.round(2048 + (768 * moved[3 * id]) / height)
    uv[2 * i + 1] = Math.round(2048 - (768 * moved[3 * id + 1]) / height)
  }
  return { position, normal, paint, joints, weights, uv, sample }
}

function bounds(coded, n) {
  const xyz = new Float32Array(n * 3)
  // Derive accessor limits from *decoded* positions, including rounding.
  MeshoptDecoder.decodeGltfBuffer(bytes(xyz), n, 12, coded, 'ATTRIBUTES', 'EXPONENTIAL')
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < xyz.length; i++) {
    min[i % 3] = Math.min(xyz[i], min[i % 3])
    max[i % 3] = Math.max(xyz[i], max[i % 3])
  }
  return { min, max }
}

export function encode(id, mesh, sculpt, maps, limit) {
  const { source, indices } = sculpt.reduce(limit)
  const n = source.length
  const chunks = [],
    views = [],
    accessors = []
  let length = 0,
    decoded = 0
  const store = (data) => {
    const block = { buffer: 0, byteOffset: length, byteLength: data.byteLength }
    length += padded(data.byteLength)
    chunks.push(bytes(data), Buffer.alloc(length - block.byteOffset - data.byteLength))
    return block
  }
  const accessor = (view, type, count, componentType, options = {}) =>
    accessors.push({ bufferView: views.push(view) - 1, type, count, componentType, ...options }) - 1
  function compress(data, type, componentType, normalized = false, filter = undefined) {
    const triangles = type === 'SCALAR'
    const mode = triangles ? 'TRIANGLES' : 'ATTRIBUTES'
    const count = triangles ? indices.length : n
    const byteStride = data.byteLength / count
    const packed = MeshoptEncoder.encodeGltfBuffer(bytes(data), count, byteStride, mode)
    const ext = { ...store(packed), byteStride, count, mode, filter }
    const view = {
      buffer: 1,
      byteOffset: decoded,
      byteLength: data.byteLength,
      ...(triangles ? { target: 34963 } : { target: 34962, byteStride }),
      extensions: { [codec]: ext },
    }
    decoded += padded(data.byteLength)
    const options = filter === 'EXPONENTIAL' ? bounds(packed, count) : normalized ? { normalized: true } : {}
    return accessor(view, type, count, componentType, options)
  }

  const { position, normal, paint, joints, weights, uv, sample } = streams(mesh, sculpt, source)
  const attributes = {
    POSITION: compress(
      MeshoptEncoder.encodeFilterExp(position, n, 12, 15, 'SharedComponent'),
      'VEC3',
      5126,
      false,
      'EXPONENTIAL',
    ),
    NORMAL: compress(MeshoptEncoder.encodeFilterOct(normal, n, 4, 8), 'VEC3', 5120, true, 'OCTAHEDRAL'),
    TEXCOORD_0: compress(uv, 'VEC2', 5123, true),
    COLOR_0: compress(paint, 'VEC4', 5121, true),
    JOINTS_0: compress(joints, 'VEC4', 5121),
    WEIGHTS_0: compress(weights, 'VEC4', 5121, true),
    _SAMPLE: compress(sample, 'VEC4', 5121),
  }
  const primitive = {
    attributes,
    indices: compress(indices, 'SCALAR', indices.BYTES_PER_ELEMENT === 2 ? 5123 : 5125),
    material: 0,
  }
  const inverse = mesh.skeleton.boneInverses
  const bind = new Float32Array(inverse.flatMap((m) => m.toArray()))
  const { nodes, root, skin } = armature(mesh.skeleton, accessor(store(bind), 'MAT4', inverse.length, 5126))
  const shape = nodes.push({ name: id, mesh: 0, skin: 0 }) - 1
  const images = maps.map((data) => ({ bufferView: views.push(store(data)) - 1, mimeType: 'image/webp' }))
  const textures = maps.map((_, source) => ({ extensions: { [webp]: { source } } }))
  const tile = (index) => ({ index, extensions: { [transform]: { scale: [65535 / 256, 65535 / 256] } } })
  const material = {
    name: id + '-studio',
    pbrMetallicRoughness: {
      metallicFactor: 0,
      roughnessFactor: mesh.material.roughness,
      metallicRoughnessTexture: tile(1),
    },
    normalTexture: tile(0),
    occlusionTexture: tile(1),
  }
  const doc = {
    asset: { version: '2.0', generator: 'Honor of Naiwa / sculpture studio' },
    extensionsUsed: required,
    extensionsRequired: required,
    buffers: [{ byteLength: length }, { byteLength: decoded, extensions: { [codec]: { fallback: true } } }],
    bufferViews: views,
    accessors,
    nodes,
    skins: [skin],
    scene: 0,
    scenes: [{ nodes: [root, shape] }],
    meshes: [
      {
        primitives: [primitive],
        extras: { hero: id, sourceCount: mesh.geometry.attributes.position.count, height: sculpt.height },
      },
    ],
    images,
    textures,
    materials: [material],
  }
  return { glb: container(doc, chunks), vertices: n, triangles: indices.length / 3 }
}
