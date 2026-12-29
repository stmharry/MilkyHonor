import * as T from 'three'
import type { Signature, Skin } from '../sim/types.ts'
import { mix, smooth } from './math.ts'
import { signatureFinishes } from './signature-finish.ts'

const palette = { mint: 0x53efb2, peach: 0xff8774, sky: 0x66baff, lilac: 0xc29aff }
type Coating = Exclude<Skin, 'classic' | keyof typeof palette>

// Match companions/surface.ts. The middle channel controls soft edge
// scattering, while polished reflection (including gold) is the last one.
function coating(low: number, high: number, roughness: number, scatter: number, polish: number) {
  return { low: new T.Color(low), high: new T.Color(high), roughness, scatter, polish }
}

const coatings = {
  roast: coating(0x612c1a, 0xc67b42, 0.63, 0.58, 0.11),
  sesame: coating(0x191724, 0x655f71, 0.74, 0.42, 0.09),
  matcha: coating(0x39691d, 0xbada45, 0.49, 0.62, 0.23),
  berry: coating(0xe5235c, 0xffa9bf, 0.46, 0.76, 0.18),
  gold: coating(0xce6202, 0xffed86, 0.19, 0.14, 0.98),
  porcelain: coating(0xedfbff, 0x072a99, 0.17, 0.28, 0.59),
  cow: coating(0xfff9ed, 0x17151f, 0.81, 0.67, 0.04),
  cyber: coating(0x00faff, 0xff099d, 0.26, 0.18, 0.44),
  starlight: coating(0x100f49, 0x773ac8, 0.34, 0.31, 0.38),
  ink: coating(0x191d28, 0xfff3d8, 0.9, 0.61, 0.02),
  firstLight: coating(0x792f65, 0xff8b59, 0.38, 0.62, 0.36),
  silverMist: coating(0x384d76, 0xd7edff, 0.24, 0.29, 0.78),
} satisfies Record<Coating, ReturnType<typeof coating>>

const { sin, cos, abs } = Math
const obsidian = new T.Color(0x0a0a21),
  vermilion = new T.Color(0xe12e1b)
const ice = new T.Color(0xc6f6ff),
  star = new T.Color(0xffcd46)
const dawn = new T.Color(0xffed93),
  pearl = new T.Color(0xf9ffff)

// Sample in rest space so the print crosses primitive seams, moves with the
// joints, and doesn't depend on triangle order or the active detail level.
function print(skin: Coating, c: T.Color, x: number, y: number, z: number, nz: number) {
  const { low, high } = coatings[skin]
  c.copy(low)
  switch (skin) {
    case 'roast':
    case 'sesame':
    case 'matcha':
    case 'berry':
      return c.lerp(high, smooth(0.12, 0.94, y))
    case 'gold': {
      const gleam = smooth(-0.8, 0.93, sin(13 * y + 6 * x - 3 * z))
      return c.lerp(high, 0.14 + 0.34 * y + 0.52 * gleam)
    }
    case 'porcelain': {
      // Two level borders framing a scrolling vine around the belly.
      const band = Math.min(abs(y - 0.23), abs(y - 0.83))
      const wave = 0.51 + 0.083 * sin(18 * x + 9 * z + 1.2 * sin(18 * z - 6 * y))
      const brush = Math.min(band, abs(y - wave))
      return c.lerp(high, 1 - smooth(0.019, 0.047, brush))
    }
    case 'cow': {
      const patch =
        sin(19 * x + 2 * sin(8 * y + 11 * z)) +
        cos(18 * y - 7 * z + sin(24 * x)) +
        0.66 * sin(16 * z - 8 * x + 4 * y) +
        0.23 * cos(39 * y + 28 * z)
      return patch > 0.41 ? c.copy(high) : c
    }
    case 'cyber': {
      const rim = 1 - smooth(0.16, 0.58, abs(nz))
      const trace = 1 - smooth(0.05, 0.24, abs(sin(10 * y + 4 * x - 2 * z)))
      const side = smooth(0.42, 0.64, y - 0.52 * x)
      return c.lerp(high, side).lerp(obsidian, 1 - Math.max(rim, trace))
    }
    case 'starlight': {
      const sky = smooth(0.12, 0.95, y + 0.11 * sin(9 * x + 4 * z))
      c.lerp(high, sky)
      // A sparse field of differently coloured pinpoints. At most a
      // handful of neighbouring samples light up around each centre.
      const light = sin(55 * x + 18 * z) * sin(58 * y - 19 * x) * cos(54 * z - 21 * y)
      return c.lerp(light > 0 ? star : ice, smooth(0.84, 0.965, abs(light)))
    }
    case 'ink': {
      const wash = y + 0.1 * sin(12 * x + 5 * z) + 0.042 * cos(24 * z + 11 * y) + 0.13 * x
      const stroke = abs(y - 0.63 - 0.24 * x - 0.042 * sin(9 * z + 7 * x))
      return c
        .lerp(high, smooth(0.23, 0.73, wash))
        .lerp(vermilion, smooth(0.034, 0.009, stroke) * smooth(-0.14, 0.04, x))
    }
    case 'firstLight': {
      // Sunburst fans above the horizon, mirrored on the back.
      const horizon = 0.34 + 0.06 * cos(9 * x + 4 * z)
      const altitude = y - horizon
      const sun = Math.hypot(x, altitude)
      const rays = cos(12 * Math.atan2(x, altitude))
      const fan = smooth(0.47, 0.94, rays) * smooth(0.46, 0.18, sun)
      return c
        .lerp(high, smooth(-0.18, 0.29, altitude))
        .lerp(
          dawn,
          Math.max(
            smooth(0.033, 0.009, abs(altitude)),
            smooth(-0.04, 0, altitude) * Math.max(fan, smooth(0.167, 0.129, sun)),
          ),
        )
    }
    case 'silverMist': {
      // Two winding mist banks with narrow silver edges.
      const cloud = y + 0.083 * sin(12 * x - 6 * z + 0.78 * sin(23 * z))
      const ribbon = abs(abs(cloud - 0.48) - 0.152)
      return c
        .lerp(high, smooth(0.14, 0.87, cloud))
        .lerp(ice, smooth(0.093, 0.024, ribbon) * 0.59)
        .lerp(pearl, smooth(0.029, 0.011, ribbon))
    }
  }
}

// Frog and Powder have a uniform uncoated surface. Their two independent
// samplings each need one default array shared by all five legacy looks.
const defaults = new WeakMap<T.BufferAttribute | T.InterleavedBufferAttribute, T.BufferAttribute>()
function plainFinish(source: T.BufferAttribute | T.InterleavedBufferAttribute) {
  const known = defaults.get(source)
  if (known) return known
  const data = new Uint8Array(3 * source.count)
  for (let i = 0; i < data.length; i += 3) data[i] = Math.round(255 * 0.718)
  const finish = new T.BufferAttribute(data, 3, true)
  defaults.set(source, finish)
  return finish
}

export function dye(mesh: T.SkinnedMesh, skin: Skin, signature?: Signature) {
  const { color: original, skinIndex, position, normal, mark } = mesh.geometry.attributes
  const surface = mesh.geometry.attributes.finish ?? plainFinish(original)
  if (skin === 'classic' && !signature) return { color: original, finish: surface }

  const color = original.clone()
  const preserve = mesh.skeleton.bones.map((b) =>
    /^(blink|gaze|mouth|lips|beak|comb|wattle|brew|bite)/.test(b.name),
  )
  const role = mesh.userData.role
  const c = new T.Color(),
    tint = new T.Color()
  const legacy = skin === 'mint' || skin === 'peach' || skin === 'sky' || skin === 'lilac'
  const base = legacy ? new T.Color(palette[skin]) : undefined
  const white = new T.Color()
  const coating = !legacy && skin !== 'classic' ? skin : undefined
  const material = coating && coatings[coating]
  const motif = signature && signatureFinishes[signature]
  const field = new T.Color()
  // The custom coating owns most of the field. The signature owns the
  // polished inlay, including its response to the light on a full turn.
  const coverage = skin === 'classic' ? 0 : 0.72
  const response =
    material && motif
      ? {
          roughness: mix(motif.roughness, material.roughness, coverage),
          scatter: mix(motif.scatter, material.scatter, coverage),
          polish: mix(motif.polish, material.polish, coverage),
        }
      : (material ?? motif)
  const finish = response ? surface.clone() : surface
  let bottom = Infinity,
    top = -Infinity
  if (response) {
    for (let i = 0; i < position.count; i++) {
      bottom = Math.min(bottom, position.getY(i))
      top = Math.max(top, position.getY(i))
    }
  }
  const scale = 1 / (top - bottom || 1)
  for (let i = 0; i < color.count; i++) {
    if (preserve[skinIndex.getX(i)]) continue
    c.fromBufferAttribute(original, i)
    const high = Math.max(c.r, c.g, c.b),
      low = Math.min(c.r, c.g, c.b)
    const soft = surface.getY(i)
    if (base) {
      // Preserve the original four dye recipes exactly, including Mai's tint.
      if (role === 'egg' && c.g > c.r) continue
      if (role === 'mai') {
        if (soft <= 0.5 || high >= 0.07) continue
        tint.copy(base).multiplyScalar(high).multiplyScalar(7)
      } else {
        const amount = 0.93 * smooth(0.09, 0.42, high) * smooth(0.09, 0.36, high - low)
        tint
          .copy(base)
          .multiplyScalar(high)
          .lerp(white, 0.34 * low)
        tint.lerpColors(c, tint, amount)
      }
    }
    if (!response) {
      color.setXYZ(i, tint.r, tint.g, tint.b)
      continue
    }

    if (mark?.getX(i) < 0) continue
    if (role === 'mai') {
      // Only the blue-black guard hairs, never the blaze, roan or muzzle.
      if (soft <= 0.5 || high >= 0.07) continue
    } else {
      // Spare linework, pale bibs, Egg's shell-painted eyes and lips,
      // and Dog's teeth and tongue, which move with his whole head.
      if (high <= 0.09 || high - low <= 0.09 || low >= 0.45) continue
      if (role === 'egg' && (c.g > c.r || soft < 0.1)) continue
      if (role === 'dog' && soft < 0.9) continue
      // The cream field on Sigma is shaded through the abdominal grooves.
      if (role === 'sigma' && c.b > 0.25) continue
      // Keep Bottle's painted graduations legible over the milk patch.
      if (role === 'bottle' && soft < 0.7) continue
    }
    const x = position.getX(i) * scale,
      y = (position.getY(i) - bottom) * scale,
      z = position.getZ(i) * scale
    const shade = role === 'mai' ? Math.min(1, 0.68 + 7 * high) : 0.68 + 0.32 * high
    if (coating) print(coating, tint, x, y, z, normal.getZ(i)).multiplyScalar(shade)
    const { roughness, scatter, polish } = response
    if (motif) {
      const inlay = motif.sample(field, x, y, z)
      field.multiplyScalar(shade)
      tint.lerpColors(field, tint, coverage).lerp(motif.inlay, inlay)
      finish.setXYZ(i, mix(roughness, 0.17, inlay), mix(scatter, 0.1, inlay), mix(polish, 0.86, inlay))
    } else {
      finish.setXYZ(i, roughness, scatter, polish)
    }
    // The hound's bib fades into the fur along curved rows shared by the
    // forelegs and chest. Follow that painted falloff through the new dye.
    if (role === 'dog' && low > 0.17) tint.lerp(c, smooth(0.17, 0.45, low))
    color.setXYZ(i, tint.r, tint.g, tint.b)
  }
  return { color, finish }
}
