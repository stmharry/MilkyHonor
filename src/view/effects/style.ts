import { Color } from 'three'
import { signatureOf } from '../../sim/looks.ts'
import type { HeroId, Side, Signature, Unit, Vec } from '../../sim/types.ts'
import { TAU, type Ink, ink, white } from './ink.ts'

function paint(base: number, accent: number, rays: number) {
  return { base: new Color(base), accent: new Color(accent), rays }
}
export type Paint = ReturnType<typeof paint>
export const paints: Record<HeroId, Paint> = {
  frog: paint(0x09ce86, 0xf5ff83, 4),
  powder: paint(0xff673e, 0xffdb73, 5),
  bean: paint(0xd18931, 0xffed98, 6),
  sigma: paint(0x3979ff, 0xb1ffff, 3),
  dog: paint(0xee5332, 0xffd284, 4),
  mai: paint(0x6ec8ff, 0xe6fcff, 4),
  cat: paint(0x994fff, 0xffaffc, 3),
  mouse: paint(0xffad16, 0xfff89d, 4),
  rabbit: paint(0xff70b0, 0xffefc0, 2),
  rooster: paint(0xff4826, 0xffcc32, 7),
  fish: paint(0x109aff, 0xafffff, 6),
  soy: paint(0x38ad49, 0xf1ff67, 4),
  tea: paint(0xc45bff, 0x90fff2, 5),
  little: paint(0x05cab5, 0xffeeac, 5),
  egg: paint(0xff921e, 0xfff8c6, 8),
  veil: paint(0x4896ef, 0xddffff, 3),
  bottle: paint(0xff8966, 0x8dffce, 4),
  trickster: paint(0x91ba23, 0xedff54, 3),
}
export const signaturePaints: Record<Signature, Paint> = {
  pondSovereign: paint(0x00a697, 0xffaeda, 8),
  starCourier: paint(0x5851ff, 0xffdd7a, 5),
  gildedTitan: paint(0xff9b12, 0xfff7a6, 6),
  frostByte: paint(0x2162ef, 0x48ffec, 6),
  moonPhantom: paint(0x4840a9, 0xbef4ff, 4),
  celestialOracle: paint(0xc253ff, 0xffdfad, 7),
}

export function signaturePaint(u?: Unit) {
  if (!u?.signature || !u.hero || signatureOf(u.hero) !== u.signature) return
  return signaturePaints[u.signature]
}

const sides = [paint(0x168aff, 0x8afcff, 4), paint(0xfe4029, 0xffce7d, 4), paint(0xee963d, 0xffe4a5, 4)]
export function style(tag: string | undefined, side: Side, source?: HeroId, signature?: Signature): Paint {
  const dash = tag?.indexOf('-') ?? -1
  const id = (dash < 0 ? tag : tag!.slice(0, dash)) as HeroId | undefined
  // A copied kit has the original brush tag but belongs to Little. A redacted
  // source can still use the public tag, never another player's outfit.
  const hero = id && Object.hasOwn(paints, id) ? id : source
  if (signature && source && hero === source && signatureOf(source) === signature)
    return signaturePaints[signature]
  return hero ? paints[hero] : sides[side]
}

// The pedestal and ultimate share a rising fan. Keep the center open so the
// actor reads through it, even when the showcase camera is nearly horizontal.
export function signaturePulse(g: Ink, p: Vec, id: Signature, t: number) {
  if (t < 0 || t >= 1) return
  const { base, accent, rays } = signaturePaints[id]
  const k = 1 - t
  const r = 1 - 0.47 * k ** 3
  const spin = (id === 'moonPhantom' ? -1 : 1) * (1 - k * k) * 2.3
  const alpha = Math.min(1, 3 * k)
  g.arc(p, r, 0.24, ink, 0.76 * alpha, 0.06)
  g.arc(p, r - 0.025, 0.19, base, alpha, 0.07, 0, TAU, 0.26, 0.52 * k)
  g.arc(p, r - 0.04, 0.055, accent, alpha, 0.08)
  for (let j = 0; j < rays; j++) {
    const a = spin + (TAU * j) / rays
    const h = 0.18 + (1.32 - 0.38 * (j % 2)) * (1 - k * k)
    const foot = g.radial(p, a - 0.62, r * 0.73)
    const fold = g.radial(p, a - 0.24, r * 0.94)
    const tip = g.radial(p, a, r * 0.86)
    const w = (id === 'pondSovereign' ? 0.16 : 0.09) * k
    g.ribbon(foot, fold, 0.1, h * 0.65, 0, w, base, 0.4 * alpha, alpha)
    g.ribbon(fold, tip, h * 0.65, h, w, 0, accent, alpha)
    g.gem(tip, h, 0.08 * alpha, 0.17 * alpha, accent, alpha, a)
    if (!g.low) g.arc(p, r, 0.06, white, alpha, h * 0.74, a - 0.57, 0.64, 1, 0.1, true)
  }
}
export function crown(g: Ink, p: Vec, y: number, r: number, s: Paint, a: number, spin: number) {
  for (let j = 0; j < s.rays; j++) {
    const angle = spin + (TAU * j) / s.rays
    g.ribbon(
      g.radial(p, angle, r * 0.6),
      g.radial(p, angle, r),
      y,
      y + 0.07,
      0.12 * r,
      0,
      s.accent,
      a * 0.35,
      a,
    )
  }
  g.gem(p, y, 0.18 * r, 0.38 * r, white, a, spin)
}
