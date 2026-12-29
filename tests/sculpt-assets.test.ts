import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import sharp, { type ChannelStats } from 'sharp'
import { SkinnedMesh } from 'three'
import { clearActorCache, makeActor } from '../src/art/index.ts'
import { sculptManifest } from '../src/art/sculpt-manifest.ts'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'

const directory = 'public/models/showcase'
const compression = ['KHR_meshopt_compression', 'EXT_meshopt_compression'] as const

type Span = { buffer: number; byteOffset?: number; byteLength: number }
type Compressed = Span & { byteStride: number; count: number; mode: string; filter?: string }
type TextureRef = { index: number }
interface Sculpt {
  asset: { version: string }
  extensionsUsed: string[]
  buffers: { byteLength: number; uri?: string }[]
  bufferViews: (Span & { extensions?: Partial<Record<(typeof compression)[number], Compressed>> })[]
  accessors: { bufferView: number; type: string; count: number; componentType: number }[]
  nodes: { name?: string; mesh?: number; skin?: number; children?: number[] }[]
  skins: { joints: number[] }[]
  meshes: {
    extras: { hero: HeroId; sourceCount: number; height: number }
    primitives: { mode?: number; attributes: Record<string, number>; indices?: number; material: number }[]
  }[]
  materials: {
    normalTexture: TextureRef
    occlusionTexture: TextureRef
    pbrMetallicRoughness: { metallicRoughnessTexture: TextureRef }
  }[]
  textures: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[]
  images: { bufferView: number; mimeType: string; uri?: string }[]
}

function parseGlb(file: Buffer) {
  assert.equal(file.toString('latin1', 0, 4), 'glTF')
  assert.equal(file.readUInt32LE(4), 2)
  assert.equal(file.readUInt32LE(8), file.length)
  let offset = 12
  function chunk(type: string) {
    const length = file.readUInt32LE(offset)
    assert.equal(length % 4, 0)
    assert.equal(file.toString('latin1', offset + 4, offset + 8), type)
    offset += 8 + length
    assert.ok(offset <= file.length)
    return file.subarray(offset - length, offset)
  }
  const doc: Sculpt = JSON.parse(chunk('JSON').toString('utf8'))
  const bin = chunk('BIN\0')
  assert.equal(offset, file.length)
  assert.equal(doc.asset.version, '2.0')
  const meshopt = compression.find((name) => doc.extensionsUsed.includes(name))
  assert.ok(meshopt, 'missing Meshopt extension')
  for (const resource of [...doc.buffers, ...doc.images]) assert.equal(resource.uri, undefined)
  const size = doc.buffers[0].byteLength
  assert.ok(size > 0 && size <= bin.length && bin.length - size < 4)

  // Meshopt can use a second, virtual buffer for the decompressed views.
  // Only the encoded bytes and uncompressed views must live in the BIN chunk.
  function embedded({ buffer, byteOffset = 0, byteLength }: Span) {
    assert.equal(buffer, 0)
    assert.ok(Number.isInteger(byteOffset) && byteOffset >= 0)
    assert.ok(Number.isInteger(byteLength) && byteLength > 0 && byteOffset + byteLength <= size)
    return bin.subarray(byteOffset, byteOffset + byteLength)
  }
  for (const view of doc.bufferViews) embedded(view.extensions?.[meshopt] ?? view)
  return { doc, embedded, meshopt }
}

function checkRig(hero: HeroId, { doc, embedded, meshopt }: ReturnType<typeof parseGlb>) {
  const { skins, nodes } = doc
  assert.equal(skins.length, 1)
  const { joints } = skins[0]
  assert.equal(new Set(joints).size, joints.length)
  const parents = new Map<number, number>()
  nodes.forEach((node, index) => {
    for (const child of node.children ?? []) {
      assert.ok(!parents.has(child), 'multiple parents for node ' + child)
      parents.set(child, index)
    }
  })
  const actor = makeActor(hero, {}, 'showcase')
  try {
    const body = actor.root.getObjectByProperty('isSkinnedMesh', true)
    assert.ok(body instanceof SkinnedMesh)
    const { bones } = body.skeleton
    assert.deepEqual(
      joints.map((id) => nodes[id].name),
      bones.map((bone) => bone.name),
    )
    // Compare parent slots within the skin, independent of the scene wrapper.
    assert.deepEqual(
      joints.map((id) => joints.indexOf(parents.get(id) ?? -1)),
      bones.map((bone) => bones.findIndex((parent) => parent === bone.parent)),
    )
    const { attributes, indices } = doc.meshes[0].primitives[0]
    const decode = (id: number) => {
      const view = doc.bufferViews[doc.accessors[id].bufferView]
      const c = view.extensions![meshopt]!
      const bytes = new Uint8Array(view.byteLength)
      MeshoptDecoder.decodeGltfBuffer(bytes, c.count, c.byteStride, embedded(c), c.mode, c.filter)
      return bytes
    }
    const { sourceCount, height, hero: name } = doc.meshes[0].extras
    const { position, skinIndex, skinWeight } = body.geometry.attributes
    assert.equal(name, hero)
    assert.equal(sourceCount, position.count)
    const slots = decode(attributes._SAMPLE)
    const bind = new Float32Array(decode(attributes.POSITION).buffer)
    const weights = decode(attributes.WEIGHTS_0)
    const ids = decode(attributes.JOINTS_0)
    const assigned = new Set<number>()
    let raised = 0,
      darkest = 255
    for (let j = 0; j < slots.length; j += 4) {
      const i = slots[j] + slots[j + 1] * 256 + slots[j + 2] * 65536
      assert(i < sourceCount && !assigned.has(i), 'invalid or repeated paint sample')
      assigned.add(i)
      darkest = Math.min(darkest, slots[j + 3])
      const d = j * 0.75
      const delta =
        Math.hypot(
          bind[d] - position.getX(i),
          bind[d + 1] - position.getY(i),
          bind[d + 2] - position.getZ(i),
        ) / height
      assert(delta < 0.027, 'sculpt beyond the fit envelope')
      if (delta > 0.0005) raised++
      let sum = 0
      for (let k = 0; k < 4; k++) {
        const w = weights[j + k]
        sum += w
        assert(Math.abs(w / 255 - skinWeight.getComponent(i, k)) <= 0.008)
        if (w) assert.equal(ids[j + k], skinIndex.getComponent(i, k))
      }
      assert.equal(sum, 255)
    }
    assert(raised > 100, 'body has no sculpted relief')
    assert(darkest < 248, 'body has no geometric occlusion')
    const faces = decode(indices!)
    const FaceArray = doc.accessors[indices!].componentType === 5123 ? Uint16Array : Uint32Array
    for (const v of new FaceArray(faces.buffer)) assert(v < assigned.size)
  } finally {
    actor.dispose()
    clearActorCache()
  }
}

function checkBody({ doc, meshopt }: ReturnType<typeof parseGlb>) {
  assert.equal(doc.meshes.length, 1)
  const bodies = doc.nodes.filter((node) => node.mesh !== undefined || node.skin !== undefined)
  assert.equal(bodies.length, 1)
  assert.equal(bodies[0].mesh, 0)
  assert.equal(bodies[0].skin, 0)
  let compressed = false
  function accessor(index: number) {
    const data = doc.accessors[index]
    assert.ok(data && Number.isSafeInteger(data.count) && data.count > 0, 'invalid accessor ' + index)
    const view = doc.bufferViews[data.bufferView]
    assert.ok(view, 'missing buffer view for accessor ' + index)
    if (view.extensions?.[meshopt]) compressed = true
    return data
  }

  const shapes = {
    POSITION: ['VEC3'],
    NORMAL: ['VEC3'],
    JOINTS_0: ['VEC4'],
    WEIGHTS_0: ['VEC4'],
    COLOR_0: ['VEC3', 'VEC4'],
    TEXCOORD_0: ['VEC2'],
    _SAMPLE: ['VEC4'],
  }
  let triangles = 0
  const materials = new Set<number>()
  for (const { mode = 4, attributes, indices, material } of doc.meshes[0].primitives) {
    assert.equal(mode, 4, 'expected TRIANGLES')
    const vertices = accessor(attributes.POSITION).count
    for (const [name, types] of Object.entries(shapes)) {
      assert.ok(Number.isInteger(attributes[name]), 'missing ' + name)
      const data = accessor(attributes[name])
      assert.equal(data.count, vertices, name)
      assert.ok(types.includes(data.type), name + ' has type ' + data.type)
    }
    let count = vertices
    if (indices !== undefined) {
      const index = accessor(indices)
      assert.equal(index.type, 'SCALAR')
      assert.ok([5121, 5123, 5125].includes(index.componentType), 'expected unsigned indices')
      count = index.count
    }
    assert.equal(count % 3, 0)
    triangles += count / 3
    materials.add(material)
  }
  assert.ok(compressed, 'body must use Meshopt')
  assert.ok(triangles >= 18_000, triangles + ' triangles')
  return materials
}

async function checkMaps({ doc, embedded }: ReturnType<typeof parseGlb>, materials: Set<number>) {
  const channels = new Map<number, ChannelStats[]>()
  async function map(ref: TextureRef) {
    assert.ok(ref && doc.textures[ref.index], 'missing texture')
    const texture = doc.textures[ref.index]
    const webp = texture.extensions?.EXT_texture_webp
    if (webp) assert.ok(doc.extensionsUsed.includes('EXT_texture_webp'))
    const source = webp ? webp.source : texture.source
    assert.ok(source !== undefined)
    const cached = channels.get(source)
    if (cached) return cached
    const image = doc.images[source]
    const format = webp ? 'webp' : 'png'
    assert.equal(image.mimeType, 'image/' + format)
    const pixels = sharp(embedded(doc.bufferViews[image.bufferView]))
    assert.equal((await pixels.metadata()).format, format)
    const stats = await pixels.stats()
    channels.set(source, stats.channels)
    return stats.channels
  }
  for (const id of materials) {
    const material = doc.materials[id]
    const normal = await map(material.normalTexture)
    const ao = await map(material.occlusionTexture)
    const surface = await map(material.pbrMetallicRoughness.metallicRoughnessTexture)
    // AO and roughness can share a texture. Metalness (blue) may be constant.
    assert.ok(normal.length >= 3 && Math.max(normal[0].stdev, normal[1].stdev) > 0.5, 'flat normal map')
    assert.ok(ao[0].stdev > 0.5, 'flat occlusion channel')
    assert.ok(surface[1].stdev > 0.5, 'flat roughness channel')
  }
}

test('showcase manifest and files cover exactly the 18 heroes', () => {
  assert.equal(HERO_IDS.length, 18)
  assert.deepEqual(Object.keys(sculptManifest).sort(), [...HERO_IDS].sort())
  assert.deepEqual(readdirSync(directory).sort(), HERO_IDS.map((id) => id + '.glb').sort())
})

for (const hero of HERO_IDS) {
  test(hero + ' showcase sculpt matches its manifest, body, maps and rig', async () => {
    const file = readFileSync(directory + '/' + hero + '.glb')
    assert.ok(file.length <= 450_000, file.length + ' bytes')
    assert.equal(sculptManifest[hero].bytes, file.length)
    assert.equal(sculptManifest[hero].sha256, createHash('sha256').update(file).digest('hex'))
    const glb = parseGlb(file)
    const materials = checkBody(glb)
    await checkMaps(glb, materials)
    await MeshoptDecoder.ready
    checkRig(hero, glb)
  })
}
