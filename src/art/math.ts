export const TAU = Math.PI * 2
export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const f = clamp((x - a) / (b - a))
  return f * f * (3 - 2 * f)
}
export const decay = (speed: number, dt: number) => 1 - Math.exp(-speed * dt)
