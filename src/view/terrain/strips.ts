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
  veil?: number
  spans?: Span[]
  order?: number
}

/** Extent along the ground once every point is slid down its sightline. */
type Span = { min: number; max: number }

/**
 * An opaque slab at ground level that hides whatever hangs beneath it.
 * `south` and `north` are the two field cameras, looking from +z and -z.
 */
export type Deck = { minX: number; maxX: number; minZ: number; maxZ: number }
export const south = 1,
  north = 2
// Metres a sightline travels along z per metre of drop, from the 50° pitch.
export const slope = 1 / Math.tan((50 * Math.PI) / 180)
// Joints in the paving are up to 4 cm deep. Their floor stays in view.
const joint = -0.05

/** The cameras that see none of a body below the deck, given its reach in (x, z ± y * slope). */
export function veiled(
  deck: Deck,
  top: number,
  [minX, maxX]: readonly [number, number],
  [minS, maxS]: readonly [number, number],
  [minN, maxN]: readonly [number, number],
) {
  if (top >= joint || minX < deck.minX || maxX > deck.maxX) return 0
  return (
    (minS >= deck.minZ && maxS <= deck.maxZ ? south : 0) |
    (minN >= deck.minZ && maxN <= deck.maxZ ? north : 0)
  )
}

/** The same for one triangle, where each corner follows its own sightline up to the deck. */
export function veiledFace(deck: Deck, a: ArrayLike<number>, i: number, j: number, k: number) {
  const along = (p: number) => a[p + 2] - a[p + 1] * slope
  const against = (p: number) => a[p + 2] + a[p + 1] * slope
  return veiled(
    deck,
    Math.max(a[i + 1], a[j + 1], a[k + 1]),
    [Math.min(a[i], a[j], a[k]), Math.max(a[i], a[j], a[k])],
    [Math.min(along(i), along(j), along(k)), Math.max(along(i), along(j), along(k))],
    [Math.min(against(i), against(j), against(k)), Math.max(against(i), against(j), against(k))],
  )
}

const heading = new THREE.Vector3()
/** Which field camera this is. Any other angle sees past the precomputed edges. */
export function viewpoint(camera: THREE.Camera) {
  if (!(camera instanceof THREE.OrthographicCamera)) return 0
  camera.getWorldDirection(heading)
  if (Math.abs(heading.x) > 1e-3 || Math.abs(Math.abs(heading.z / heading.y) - slope) > 1e-3) return 0
  return heading.y > 0 ? 0 : heading.z < 0 ? south : north
}

// The base of a rounded crown, hidden from both cameras by its own shoulders.
const under = south | north | 4
const [a, b, c, facing, authored] = Array.from({ length: 5 }, () => new THREE.Vector3())
/**
 * Only crowns carry authored normals, and each one is a closed shell. Their
 * far faces never show. The margin allows for a full gust leaning the shell.
 */
function underside(data: Float32Array, i: number) {
  authored.set(0, 0, 0)
  for (let j = i + 7; j < i + triangle; j += stride) {
    if (!data[j] && !data[j + 1] && !data[j + 2]) return false
    authored.x += data[j]
    authored.y += data[j + 1]
    authored.z += data[j + 2]
  }
  a.fromArray(data, i)
  b.fromArray(data, i + stride)
  c.fromArray(data, i + 2 * stride)
  THREE.Triangle.getNormal(a, b, c, facing)
  if (facing.dot(authored) < 0) facing.negate()
  return facing.y + Math.abs(facing.z) * slope < -0.2 * Math.hypot(1, slope)
}

// Metres travelled per metre of drop along the field key (-23, 37, 15).
const windX = 0.63,
  windZ = -0.41
// The soft edge of a shadow reaches a little beyond its caster.
const blur = 0.15

/** Whether a box, or its shadow at any height down to `floor`, can touch the view. */
export function reaches(
  frustum: THREE.Frustum,
  { min, max }: THREE.Box3,
  floor?: number,
  span?: Span,
  lean = 0,
) {
  const drop = floor === undefined ? 0 : Math.max(0, max.y - floor)
  const spread = floor === undefined ? 0 : blur
  for (let i = 0; i < 6; i++) {
    const { normal: n, constant } = frustum.planes[i]
    // The top and bottom of the screen run along the sightline. A box around
    // a tall tree or a deep pier overlaps them well before its contents do.
    const flush = span && Math.abs(n.x) < 1e-6 && Math.abs(n.y + lean * n.z) < 1e-3
    const near = flush
      ? n.z * (n.z > 0 ? span.max : span.min)
      : n.x * (n.x > 0 ? max.x : min.x) + n.y * (n.y > 0 ? max.y : min.y) + n.z * (n.z > 0 ? max.z : min.z)
    const cast = drop * (windX * n.x - n.y + windZ * n.z)
    if (near + Math.max(0, cast) + spread + constant < 0) return false
  }
  return true
}

/** Whether the deck catches the whole shadow of a body standing over it. */
export function lands(deck: Deck, { min, max }: THREE.Box3) {
  return (
    min.y >= 0 &&
    min.x + windX * min.y - blur >= deck.minX &&
    max.x + windX * max.y + blur <= deck.maxX &&
    min.z + windZ * max.y - blur >= deck.minZ &&
    max.z + windZ * min.y + blur <= deck.maxZ
  )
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
  // `veils` are the cameras that miss an instance. The shadow of a `grounded`
  // one ends on the deck, however deep the view goes.
  { veils, grounded }: { veils?: Uint8Array; grounded?: boolean[] } = {},
) {
  const size = stream instanceof THREE.InstancedInterleavedBuffer ? stream.stride : stream.itemSize
  const data = stream.array
  const original = data.slice()
  const visible = new Uint8Array(bounds.length).fill(1)
  stream.setUsage(THREE.DynamicDrawUsage)
  return (frustum?: THREE.Frustum, floor?: number, view = 0) => {
    let dirty = false
    for (let i = 0; i < bounds.length; i++) {
      const hidden = veils && veils[i] & view
      const shade = floor !== undefined && grounded?.[i] ? Math.max(0, floor) : floor
      const keep = !hidden && (!frustum || reaches(frustum, bounds[i], shade)) ? 1 : 0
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

function include({ min, max }: THREE.Box3, data: Float32Array, i: number, spans: Span[]) {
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
    const low = motion >= 2 ? Math.min(0, y) : y
    for (let k = 0; k < spans.length; k++) {
      const lean = k ? slope : -slope
      const a = y * lean,
        b = low * lean
      spans[k].min = Math.min(spans[k].min, z + Math.min(a, b) - sway)
      spans[k].max = Math.max(spans[k].max, z + Math.max(a, b) + sway)
    }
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
    // Shadows need both halves of a crown. Bring them back side by side.
    for (const block of [...this.blocks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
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
  trim(frustum: THREE.Frustum, low: boolean, floor?: number, view = 0) {
    let start = Infinity,
      end = 0
    for (let i = 0; i < this.blocks.length; i++) {
      const block = this.blocks[i]
      if (low && block.extra) continue
      if (block.veil && block.veil & view) continue
      // Blocks inside the range so far are drawn regardless.
      if (block.start >= start && block.end <= end) continue
      const span = view ? block.spans?.[view - 1] : undefined
      if (!reaches(frustum, block.bounds, floor, span, view === south ? slope : -slope)) continue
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
  veil: number
  count: number
  offset: number
  bounds: THREE.Box3
  spans: Span[]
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
  constructor(private deck?: Deck) {}
  // On the bridge, cut along the inside and outside of each parapet. The
  // paved halves then hold every body on the deck, and a camera over the
  // lane skips the masonry and the gardens beyond them.
  private row(z: number) {
    if (!this.deck) return Math.floor((z + 8) / depth)
    const { minZ, maxZ } = this.deck
    const cuts = [minZ - 0.9, minZ + 1.1, (minZ + maxZ) / 2, maxZ - 1.1, maxZ + 0.9]
    return cuts.filter((cut) => z >= cut).length
  }
  // Stonework under the deck gets a strip per side of the bridge, so the
  // camera on the far side drops the draw. Anything the wind moves stays put.
  private veil(data: Float32Array, i: number) {
    if (!this.deck) return 0
    if (underside(data, i)) return under
    if (data[i + 6] || data[i + stride + 6] || data[i + 2 * stride + 6]) return 0
    return veiledFace(this.deck, data, i, i + stride, i + 2 * stride)
  }
  tile(data: Float32Array, i: number, extra: boolean) {
    const veil = this.veil(data, i)
    const z = (data[i + 2] + data[i + stride + 2] + data[i + 2 * stride + 2]) / 3
    const r = !veil || veil === under ? this.row(z) : veil === north ? Infinity : -Infinity
    const column = Math.floor((data[i] + data[i + stride] + data[i + 2 * stride]) / 3 / length)
    // Neighbouring triangles of one model usually share a tile.
    const last = this.last
    if (last && this.z === r && last.column === column && last.extra === extra && last.veil === veil)
      return last
    let row = this.rows.get(r)
    if (!row) this.rows.set(r, (row = { tiles: new Map(), size: 0 }))
    const key = 8 * (2 * column + Number(extra)) + veil
    let tile = row.tiles.get(key)
    if (!tile) {
      const spans = this.deck ? [0, 1].map(() => ({ min: Infinity, max: -Infinity })) : []
      tile = {
        column,
        extra,
        veil,
        count: 0,
        offset: 0,
        bounds: new THREE.Box3(),
        spans,
        row,
        id: this.tiles.length,
      }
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
export function partition(sources: Source[], material: THREE.Material, deck?: Deck) {
  const grid = new Grid(deck)
  const placed = sources.map(({ data, count, extra }) => {
    const ids = new Uint16Array(count / triangle)
    for (let i = 0, n = 0; i < count; i += triangle, n++) {
      const tile = grid.tile(data, i, extra)
      ids[n] = tile.id
      tile.count += triangle
      include(tile.bounds, data, i, tile.spans)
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
  const rows = [...grid.rows].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, row]) => row)
  const strips = rows.map((row) => {
    const g = new THREE.BufferGeometry()
    const blocks: Block[] = []
    for (const tile of [...row.tiles.values()].sort(
      // Leave whatever both cameras miss past the end.
      (a, b) => Number(a.veil >= 3) - Number(b.veil >= 3) || rank(a) - rank(b) || a.column - b.column,
    )) {
      const start = row.size / stride,
        count = tile.count / stride
      tile.offset = row.size
      row.size += tile.count
      blocks.push({
        start,
        end: start + count,
        extra: tile.extra,
        bounds: tile.bounds,
        veil: tile.veil,
        spans: tile.spans,
        order: rank(tile) + tile.column / 1e4,
      })
      if (tile.extra) continue
      const last = g.groups.at(-1)
      if (last && last.start + last.count === start) last.count += count
      else g.addGroup(start, count, 0)
    }
    return new Strip(g, blocks, material)
  })

  const normal = new THREE.Vector3()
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
