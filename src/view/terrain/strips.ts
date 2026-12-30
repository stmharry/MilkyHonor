import * as THREE from 'three'

// position, color, motion, normal
export const stride = 10
const triangle = 3 * stride

// Rows run west to east. Each row is one mesh and one draw, so its depth sets
// the number of calls, while short tiles trim both ends of the range. The
// offset aligns a split with the 16 m centreline of the narrow arena.
const depth = 12,
  length = 3
// Tiles in a run of equal detail. Longer runs save battery draws but leave
// more unseen detail inside the full-quality range.
const run = 6

/** One authored batch, split by the detail it carries. */
export type Source = { data: Float32Array; count: number; extra: boolean }
export type Block = {
  start: number
  end: number
  extra: boolean
  bounds: THREE.Box3
}

// Metres travelled per metre of drop along the field key (-23, 37, 15).
const east = 0.63,
  north = -0.41
// The soft edge of a shadow reaches a little beyond its caster.
const blur = 0.15

/** Whether a box, or its shadow at any height down to `floor`, can touch the view. */
export function reaches(frustum: THREE.Frustum, { min, max }: THREE.Box3, floor?: number) {
  const drop = floor === undefined ? 0 : Math.max(0, max.y - floor)
  const spread = floor === undefined ? 0 : blur
  for (let i = 0; i < 6; i++) {
    const { normal: n, constant } = frustum.planes[i]
    const near =
      n.x * (n.x > 0 ? max.x : min.x) + n.y * (n.y > 0 ? max.y : min.y) + n.z * (n.z > 0 ? max.z : min.z)
    const cast = drop * (east * n.x - n.y + north * n.z)
    if (near + Math.max(0, cast) + spread + constant < 0) return false
  }
  return true
}

// WebGL has no base-instance offset. Keep a visible prefix in the same
// buffer, in author order (important for translucent curls). A camera move
// within the same set of bounds costs no upload. A group can own multiple
// instances scattered through that order.
export function instanceWindow(
  geometry: THREE.InstancedBufferGeometry,
  stream: THREE.InstancedBufferAttribute | THREE.InstancedInterleavedBuffer,
  bounds: THREE.Box3[],
  groups?: Uint16Array,
) {
  const size = stream instanceof THREE.InstancedInterleavedBuffer ? stream.stride : stream.itemSize
  const data = stream.array
  const original = data.slice()
  const visible = new Uint8Array(bounds.length).fill(1)
  stream.setUsage(THREE.DynamicDrawUsage)
  return (frustum?: THREE.Frustum, floor?: number) => {
    let dirty = false
    for (let i = 0; i < bounds.length; i++) {
      const keep = !frustum || reaches(frustum, bounds[i], floor) ? 1 : 0
      if (keep !== visible[i]) {
        visible[i] = keep
        dirty = true
      }
    }
    if (!dirty) return
    let target = 0
    for (let i = 0; i < stream.count; i++) {
      if (!visible[groups ? groups[i] : i]) continue
      for (let p = i * size, end = p + size; p < end; p++) data[target++] = original[p]
    }
    geometry.instanceCount = target / size
    if (target) stream.needsUpdate = true
  }
}

function include({ min, max }: THREE.Box3, data: Float32Array, i: number) {
  for (let j = i; j < i + triangle; j += stride) {
    const x = data[j],
      y = data[j + 1],
      z = data[j + 2],
      motion = data[j + 6]
    // Match the limits in gardenMaterials. Full wind moves a vertex by up to
    // 0.23 m along an axis. A trodden sheaf reaches 0.67 m and folds down.
    const sway = motion >= 2 ? 0.75 : motion > 0 ? 0.3 * motion : 0
    min.x = Math.min(min.x, x - sway)
    min.y = Math.min(min.y, motion >= 2 ? Math.min(0, y) : y)
    min.z = Math.min(min.z, z - sway)
    max.x = Math.max(max.x, x + sway)
    max.y = Math.max(max.y, y)
    max.z = Math.max(max.z, z + sway)
  }
}

export class Strip {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>
  readonly blocks: Block[]
  constructor(geometry: THREE.BufferGeometry, blocks: Block[], material: THREE.Material) {
    this.blocks = blocks
    this.mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    this.mesh.castShadow = true
  }
  // Share the original interleaved vertices. The two shadow passes only
  // need complementary indices with their own independently trimmed ranges.
  shadows(staticDepth: THREE.MeshDepthMaterial) {
    const source = this.mesh.geometry
    const { motion, position } = source.attributes
    const indices = position.count > 65535 ? new Uint32Array(position.count) : new Uint16Array(position.count)
    const live: Block[] = [],
      fixed: Block[] = []
    let start = 0,
      end = position.count
    for (const block of this.blocks) {
      const from = start,
        to = end
      for (let i = block.start; i < block.end; i += 3) {
        // A single free corner makes the whole face dynamic. Negative
        // weights animate waterfall paint, never its surface position.
        const moving = motion.getX(i) > 0 || motion.getX(i + 1) > 0 || motion.getX(i + 2) > 0
        const j = moving ? start : (end -= 3)
        indices[j] = i
        indices[j + 1] = i + 1
        indices[j + 2] = i + 2
        if (moving) start += 3
      }
      if (start !== from) live.push({ ...block, start: from, end: start })
      if (end !== to) fixed.push({ ...block, start: end, end: to })
    }
    const index = new THREE.BufferAttribute(indices, 1)
    const make = (blocks: Block[], material: THREE.Material) => {
      if (!blocks.length) return
      const geometry = new THREE.BufferGeometry()
      geometry.setIndex(index)
      geometry.setAttribute('position', position)
      if (blocks === live) geometry.setAttribute('motion', motion)
      return new Strip(geometry, blocks, material)
    }
    const moving = make(live, this.mesh.customDepthMaterial!)
    if (moving) moving.mesh.customDepthMaterial = this.mesh.customDepthMaterial
    this.mesh.castShadow = false
    return { moving, rigid: make(fixed, staticDepth) }
  }
  /** Trim the draw to the tiles in view. `floor` keeps offscreen casters whose shadows fall into it. */
  trim(frustum: THREE.Frustum, low: boolean, floor?: number) {
    let start = Infinity,
      end = 0
    for (let i = 0; i < this.blocks.length; i++) {
      const block = this.blocks[i]
      if (low && block.extra) continue
      // Blocks inside the range so far are drawn regardless.
      if (block.start >= start && block.end <= end) continue
      if (!reaches(frustum, block.bounds, floor)) continue
      start = Math.min(start, block.start)
      end = Math.max(end, block.end)
    }
    const visible = (this.mesh.visible = end > start)
    if (visible) this.mesh.geometry.setDrawRange(start, end - start)
    return visible
  }
}

type Tile = {
  column: number
  extra: boolean
  count: number
  offset: number
  bounds: THREE.Box3
  row: Row
  id: number
}
type Row = { tiles: Map<number, Tile>; size: number; data?: Float32Array }

// Authored batches overlap their neighbours, and cliffs and arches are far
// wider than a tile. Place each triangle by its own centre instead.
class Grid {
  readonly rows = new Map<number, Row>()
  readonly tiles: Tile[] = []
  private last?: Tile
  private z = 0
  tile(data: Float32Array, i: number, extra: boolean) {
    const r = Math.floor(((data[i + 2] + data[i + stride + 2] + data[i + 2 * stride + 2]) / 3 + 8) / depth)
    const column = Math.floor((data[i] + data[i + stride] + data[i + 2 * stride]) / 3 / length)
    // Neighbouring triangles of one model usually share a tile.
    const last = this.last
    if (last && this.z === r && last.column === column && last.extra === extra) return last
    let row = this.rows.get(r)
    if (!row) this.rows.set(r, (row = { tiles: new Map(), size: 0 }))
    const key = 2 * column + Number(extra)
    let tile = row.tiles.get(key)
    if (!tile) {
      tile = { column, extra, count: 0, offset: 0, bounds: new THREE.Box3(), row, id: this.tiles.length }
      this.tiles.push(tile)
      row.tiles.set(key, tile)
    }
    this.z = r
    return (this.last = tile)
  }
}

/**
 * Sort whole triangles into tight tiles. The order within a tile is kept.
 * Drains `sources` and allocates each row on first use to limit the build heap.
 */
export function partition(sources: Source[], material: THREE.Material) {
  const grid = new Grid()
  const placed = sources.map(({ data, count, extra }) => {
    const ids = new Uint16Array(count / triangle)
    for (let i = 0, n = 0; i < count; i += triangle, n++) {
      const tile = grid.tile(data, i, extra)
      ids[n] = tile.id
      tile.count += triangle
      include(tile.bounds, data, i)
    }
    return ids
  })
  let floor = 0
  for (const { bounds } of grid.tiles) floor = Math.min(floor, bounds.min.y)

  // Alternate the order of plain and extra detail, so the plain stretches of
  // neighbouring runs touch and battery draws both with a single group.
  const rank = ({ column, extra }: Tile) => {
    const block = Math.floor(column / run)
    return 2 * block + Number(extra === (block % 2 !== 0))
  }
  const rows = [...grid.rows].sort((a, b) => a[0] - b[0]).map(([, row]) => row)
  const strips = rows.map((row) => {
    const g = new THREE.BufferGeometry()
    const blocks: Block[] = []
    for (const tile of [...row.tiles.values()].sort((a, b) => rank(a) - rank(b) || a.column - b.column)) {
      const start = row.size / stride,
        count = tile.count / stride
      tile.offset = row.size
      row.size += tile.count
      blocks.push({ start, end: start + count, extra: tile.extra, bounds: tile.bounds })
      if (tile.extra) continue
      const last = g.groups.at(-1)
      if (last && last.start + last.count === start) last.count += count
      else g.addGroup(start, count, 0)
    }
    return new Strip(g, blocks, material)
  })

  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    normal = new THREE.Vector3()
  sources.reverse()
  for (const ids of placed) {
    const { data } = sources.pop()!
    for (let n = 0; n < ids.length;) {
      const first = n,
        id = ids[n]
      while (n < ids.length && ids[n] === id) n++
      const tile = grid.tiles[id]
      const out = (tile.row.data ??= new Float32Array(tile.row.size))
      const start = tile.offset
      const end = (tile.offset += (n - first) * triangle)
      out.set(data.subarray(first * triangle, n * triangle), start)
      for (let i = start; i < end; i += triangle) {
        // Flat masonry leaves its normals to the face.
        if (out[i + 7] || out[i + 8] || out[i + 9]) continue
        a.fromArray(out, i)
        b.fromArray(out, i + stride)
        c.fromArray(out, i + 2 * stride)
        THREE.Triangle.getNormal(a, b, c, normal)
        for (let j = i; j < i + triangle; j += stride) normal.toArray(out, j + 7)
      }
    }
  }
  for (let i = 0; i < rows.length; i++) {
    const g = strips[i].mesh.geometry
    const buffer = new THREE.InterleavedBuffer(rows[i].data!, stride)
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
    g.setAttribute('motion', new THREE.InterleavedBufferAttribute(buffer, 1, 6))
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(buffer, 3, 7))
  }
  return { strips, floor }
}
