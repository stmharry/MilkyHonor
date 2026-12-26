import { Color } from 'three'
import type { HeroId, Side, Vec } from '../../sim/types.ts'
import { TAU, type Ink, white } from './ink.ts'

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
const sides = [paint(0x168aff, 0x8afcff, 4), paint(0xfe4029, 0xffce7d, 4), paint(0xee963d, 0xffe4a5, 4)]
export function style(tag: string | undefined, side: Side, source?: HeroId) {
  const id = tag?.split('-', 1)[0] as HeroId | undefined
  if (id && Object.hasOwn(paints, id)) return paints[id]
  return source ? paints[source] : sides[side]
}
export function radial(p: Vec, a: number, r: number): Vec {
  return { x: p.x + r * Math.cos(a), z: p.z + r * Math.sin(a) }
}
export function lerp(p: Vec, q: Vec, t: number): Vec {
  return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }
}
export function crown(g: Ink, p: Vec, y: number, r: number, s: Paint, a: number, spin: number) {
  for (let j = 0; j < s.rays; j++) {
    const angle = spin + (TAU * j) / s.rays
    g.ribbon(radial(p, angle, r * 0.6), radial(p, angle, r), y, y + 0.07, 0.12 * r, 0, s.accent, a * 0.35, a)
  }
  g.gem(p, y, 0.18 * r, 0.38 * r, white, a, spin)
}
