import { clear, inBrush } from '../sim/maps.ts'
import type { Arena, Frame, Team } from '../sim/types.ts'
import { building, champion } from '../sim/units.ts'

function coverage(pixels: Uint32Array, i: number, step = 1) {
  return Number(pixels[i - step] !== 0) + Number(pixels[i] !== 0) + Number(pixels[i + step] !== 0)
}

export class FogGrid {
  private grass: Int16Array
  private local: Arena
  private fog: number
  private point = { x: 0, z: 0 }
  private fringe = new Uint32Array(45)
  private xs: Float64Array
  private zs: Float64Array

  constructor(
    private arena: Arena,
    private columns = arena.width,
    private rows = arena.height,
    rgba = [10, 33, 58, 113],
  ) {
    // Interpret RGBA bytes in the same native order as the ImageData view.
    this.fog = new Uint32Array(new Uint8Array(rgba).buffer)[0]
    const colors = new Uint8ClampedArray(this.fringe.buffer)
    for (let i = 0; i <= 44; i++) {
      const d = i / 44
      // A blue-green wash at the edge falls away to indigo in deep shade.
      colors[i * 4] = 49 - 33 * d
      colors[i * 4 + 1] = 118 - 90 * d * d
      colors[i * 4 + 2] = 133 - 70 * d * d
      colors[i * 4 + 3] = rgba[3] * (0.55 + 0.45 * d * d)
    }
    this.grass = new Int16Array(columns * rows).fill(-2)
    this.local = { ...arena, rocks: [] }
    const cells = (size: number, count: number) =>
      Float64Array.from({ length: count }, (_, i) => (size === count ? i + 0.5 : size * ((i + 0.5) / count)))
    this.xs = cells(arena.width, columns)
    this.zs = cells(arena.height, rows)
  }

  // Field presentation only. Keep every lit sample clear and every hidden
  // sample nonzero, so this two-cell feather can read coverage in place.
  // The minimap and tactical mask continue to use paint() directly.
  // Report whether any sample inside the guard band holds mist.
  paintMist(f: Frame, team: Team, x: number, z: number, w: number, h: number, pixels: Uint32Array) {
    this.paint(f, team, x, z, w, h, pixels)
    let misty = false
    // The field image includes a guard band outside the viewport.
    for (let j = 2; j < h - 2; j++) {
      const row = j * w
      for (let i = row + 2; i < row + w - 2; i++) {
        if (!pixels[i]) continue
        misty = true
        // Eight close neighbours carry four times the weight of the
        // twelve further out. Drift the pigment only along that boundary.
        const near = coverage(pixels, i - w) + coverage(pixels, i) + coverage(pixels, i + w) - 1
        const far =
          coverage(pixels, i - 2 * w) +
          coverage(pixels, i + 2 * w) +
          coverage(pixels, i - 2, w) +
          coverage(pixels, i + 2, w)
        let shade = near * 4 + far
        if (shade < 44) {
          const wx = x + i - row + 0.5,
            wz = z + j + 0.5
          const wind = 0.31 * wx - 0.17 * wz - 1.34 * f.time
          const curl = Math.sin(wind + 1.4 * Math.sin(wx * 0.21 + wz * 0.59))
          shade += Math.round(Math.min(3, shade, 44 - shade) * curl)
        }
        pixels[i] = this.fringe[shade]
      }
    }
    return misty
  }

  // Same samples and sight rules as lit(), visited source-first. Only cache
  // immutable brush cells. Positions (including prediction) and walls are live.
  paint(f: Frame, team: Team, x: number, z: number, w: number, h: number, pixels: Uint32Array) {
    const { arena, local, grass, fog, columns, rows } = this
    const scaleX = columns / arena.width,
      scaleZ = rows / arena.height
    const left = Math.max(0, x),
      right = Math.min(columns, x + w),
      top = Math.max(0, z),
      bottom = Math.min(rows, z + h)
    pixels.fill(0)
    if (left >= right || top >= bottom) return
    for (let j = top; j < bottom; j++) {
      const row = (j - z) * w - x
      pixels.fill(fog, row + left, row + right)
    }

    const p = this.point
    for (const u of f.units) {
      if (u.team !== team || u.hp <= 0) continue
      const range = building(u) ? 13 : champion(u) ? 15 : 10
      const minX = Math.max(left, Math.floor((u.x - range) * scaleX)),
        maxX = Math.min(right - 1, Math.floor((u.x + range) * scaleX)),
        minZ = Math.max(top, Math.floor((u.z - range) * scaleZ)),
        maxZ = Math.min(bottom - 1, Math.floor((u.z + range) * scaleZ))
      if (minX > maxX || minZ > maxZ) continue

      // Every possible sight line stays inside the source's range box.
      local.rocks.length = 0
      for (const rock of arena.rocks) {
        if (Math.abs(rock.x - u.x) <= range + rock.r && Math.abs(rock.z - u.z) <= range + rock.r)
          local.rocks.push(rock)
      }
      const patch = inBrush(arena, u)
      for (let j = minZ; j <= maxZ; j++) {
        p.z = this.zs[j]
        const dz = p.z - u.z
        let n = (j - z) * w + minX - x
        for (let i = minX; i <= maxX; i++, n++) {
          if (!pixels[n]) continue
          p.x = this.xs[i]
          const dx = p.x - u.x
          const d = dx * dx + dz * dz
          if (d > range * range) continue
          if (d > 2.5 ** 2) {
            const index = j * columns + i
            if (grass[index] === -2) grass[index] = inBrush(arena, p)
            if (grass[index] !== -1 && grass[index] !== patch) continue
          }
          if (clear(local, u, p, 0, f.walls)) pixels[n] = 0
        }
      }
    }
  }
}
