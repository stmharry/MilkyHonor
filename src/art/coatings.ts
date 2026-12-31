import * as T from 'three'
import type { Signature, Skin } from '../sim/types.ts'
import { smooth } from './math.ts'

export const palette = { mint: 0x53efb2, peach: 0xff8774, sky: 0x66baff, lilac: 0xc29aff }
type Coating = Exclude<Skin, 'classic' | keyof typeof palette>

// Match companions/surface.ts. The middle channel controls soft edge
// scattering, while polished reflection (including gold) is the last one.
function coating(
  low: number,
  high: number,
  roughness: number,
  scatter: number,
  polish: number,
  accent = low,
  detail = high,
) {
  return {
    low: new T.Color(low),
    high: new T.Color(high),
    accent: new T.Color(accent),
    detail: new T.Color(detail),
    roughness,
    scatter,
    polish,
  }
}

export const coatings = {
  roast: coating(0x612c1a, 0xc67b42, 0.63, 0.58, 0.11),
  sesame: coating(0x191724, 0x655f71, 0.74, 0.42, 0.09),
  matcha: coating(0x39691d, 0xbada45, 0.49, 0.62, 0.23),
  berry: coating(0xe5235c, 0xffa9bf, 0.46, 0.76, 0.18),
  gold: coating(0xce6202, 0xffed86, 0.19, 0.14, 0.98),
  porcelain: coating(0xedfbff, 0x072a99, 0.17, 0.28, 0.59),
  cow: coating(0xfff9ed, 0x17151f, 0.81, 0.67, 0.04),
  cyber: coating(0x00faff, 0xff099d, 0.26, 0.18, 0.44, 0x0a0a21),
  starlight: coating(0x100f49, 0x773ac8, 0.34, 0.31, 0.38, 0xc6f6ff, 0xffcd46),
  ink: coating(0x191d28, 0xfff3d8, 0.9, 0.61, 0.02, 0xe12e1b),
  firstLight: coating(0x792f65, 0xff8b59, 0.38, 0.62, 0.36, 0xffed93),
  silverMist: coating(0x384d76, 0xd7edff, 0.24, 0.29, 0.78, 0xc6f6ff, 0xf9ffff),
} satisfies Record<Coating, ReturnType<typeof coating>>

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute

// Only standalone legacy tints need their own vertex colours. Signatures
// over those tints use the original colours just like every other print.
export function dyeKey(skin: Skin, signature?: Signature) {
  return !signature && (skin === 'mint' || skin === 'peach' || skin === 'sky' || skin === 'lilac')
    ? skin
    : 'classic'
}

// Frog and Powder have a uniform uncoated surface.
function plainFinish(source: Attribute) {
  const data = new Uint8Array(3 * source.count)
  for (let i = 0; i < data.length; i += 3) data[i] = Math.round(255 * 0.718)
  return new T.BufferAttribute(data, 3, true)
}

// Both companion detail levels use the same immutable vertex attributes.
// Each independent sampling (including the gallery) gets its own mask.
const templates = new WeakMap<Attribute, ReturnType<typeof template>>()
function template(mesh: T.SkinnedMesh) {
  const { color, skinIndex, position, mark } = mesh.geometry.attributes
  const finish = mesh.geometry.attributes.finish ?? plainFinish(color)
  const role = mesh.userData.role
  // Soy's doll face and bob keep their own paint above the frog body.
  const preserve = mesh.skeleton.bones.map((b) =>
    /^(blink|gaze|mouth|lips|beak|comb|wattle|brew|bite)/.test(b.name) ||
    (role === 'soy' && (b.name === 'head' || b.name === 'bob')),
  )
  const data = new Uint8Array(2 * color.count)
  let bottom = Infinity,
    top = -Infinity
  for (let i = 0; i < color.count; i++) {
    const y = position.getY(i)
    bottom = Math.min(bottom, y)
    top = Math.max(top, y)

    const r = color.getX(i),
      g = color.getY(i),
      b = color.getZ(i)
    const high = Math.max(r, g, b),
      low = Math.min(r, g, b)
    // Shade interpolates separately from coverage. Keep it defined even
    // on the unpainted side of an edge to avoid a dark fringe.
    const shade = role === 'mai' ? 0.68 + 7 * high : 0.68 + 0.32 * high
    data[2 * i + 1] = Math.round(255 * Math.min(1, shade))
    if (preserve[skinIndex.getX(i)] || mark?.getX(i) < 0) continue
    const soft = finish.getY(i)
    if (role === 'mai') {
      // Only the blue-black guard hairs, never the blaze, roan or muzzle.
      if (soft <= 0.5 || high >= 0.07) continue
    } else {
      // Spare linework, pale bibs, Egg's shell-painted eyes and lips,
      // and Dog's teeth and tongue, which move with his whole head.
      if (high <= 0.09 || high - low <= 0.09 || low >= 0.45) continue
      if (role === 'egg' && (g > r || soft < 0.1)) continue
      if (role === 'dog' && soft < 0.9) continue
      // Keep Bottle's painted graduations legible over the milk patch.
      if (role === 'bottle' && soft < 0.7) continue
    }
    // The hound's bib fades into the fur along the forelegs and chest.
    const weight = role === 'dog' ? 1 - smooth(0.17, 0.45, low) : 1
    data[2 * i] = Math.round(255 * weight)
  }
  const bounds = new T.Vector2(bottom, 1 / (top - bottom || 1))
  const coatMask = new T.BufferAttribute(data, 2, true)
  return { preserve, base: { color, finish, coatMask, bounds } }
}

export function dye(mesh: T.SkinnedMesh, skin: Skin, signature?: Signature) {
  const { color: original, skinIndex } = mesh.geometry.attributes
  let shared = templates.get(original)
  if (!shared) templates.set(original, (shared = template(mesh)))
  const { base, preserve } = shared
  const key = dyeKey(skin, signature)
  if (key === 'classic') return base

  // The four original recipes predate the print mask and have their own
  // eligibility rules. Keep their colour arithmetic and order unchanged.
  const color = original.clone()
  const role = mesh.userData.role
  const c = new T.Color(),
    tint = new T.Color(),
    pigment = new T.Color(palette[key]),
    white = new T.Color()
  for (let i = 0; i < color.count; i++) {
    if (preserve[skinIndex.getX(i)]) continue
    c.fromBufferAttribute(original, i)
    if (role === 'egg' && c.g > c.r) continue
    const high = Math.max(c.r, c.g, c.b),
      low = Math.min(c.r, c.g, c.b)
    if (role === 'mai') {
      if (base.finish.getY(i) <= 0.5 || high >= 0.07) continue
      tint.copy(pigment).multiplyScalar(high).multiplyScalar(7)
    } else {
      const amount = 0.93 * smooth(0.09, 0.42, high) * smooth(0.09, 0.36, high - low)
      tint
        .copy(pigment)
        .multiplyScalar(high)
        .lerp(white, 0.34 * low)
      tint.lerpColors(c, tint, amount)
    }
    color.setXYZ(i, tint.r, tint.g, tint.b)
  }
  return { ...base, color }
}
