export type RenderTier = 0 | 1 | 2

// Framebuffer limits are independent of HUD text resolution. Detail keeps the
// full tier on larger displays. Auto can shed fill cost before losing shadows.
const tiers = [
  { dpr: 2, pixels: 2_550_000, shadow: 1024 },
  { dpr: 1.5, pixels: 1_600_000, shadow: 512 },
  { dpr: 1.125, pixels: 1_000_000, shadow: 0 },
] as const

export function sceneRatio(width: number, height: number, dpr: number, tier: RenderTier, detail: boolean) {
  const limits = tiers[tier]
  const pixels = detail ? 4_000_000 : limits.pixels
  return Math.min(dpr || 1, limits.dpr, Math.sqrt(pixels / (width * height)))
}

export function shadowSize(tier: RenderTier, compact: boolean) {
  return tiers[compact && tier === 0 ? 1 : tier].shadow
}

// The small mesh retains the painted bands, eyes and joints. At 28 render
// pixels per metre a typical companion is only about 50 pixels tall. Avoid
// spending the shadow pass on subpixel curves in those small silhouettes.
export function compactCrowd(tier: RenderTier, detail: boolean, pixelsPerMetre: number) {
  return !detail && pixelsPerMetre < (tier === 0 ? 28 : 39)
}

/** Auto changes resolution first, preserving the shadow shaders for moderate load.
 * Use whole windows to avoid reacting to a single slow upload or a tab switch. */
export class RenderBudget {
  tier: RenderTier = 0
  private count = 0
  private elapsed = 0
  private busy = 0
  private paced = 0
  private poor = 0
  private good = 0
  private cooldown = 9
  private sinceUpgrade = Infinity

  sample(dt: number, workMs: number) {
    if (!(dt > 0 && dt <= 0.45)) return
    this.count++
    this.elapsed += dt
    this.busy += workMs
    if (dt >= 0.03 && dt <= 0.037) this.paced++
    if (this.elapsed < 1.1) return
    const fps = this.count / this.elapsed
    // A steady 30 Hz cadence with idle CPU time can be an OS refresh cap.
    // Keep the intermediate resolution, avoiding a permanent shadow loss.
    const capped = this.paced >= this.count * 0.94 && this.busy < this.count * 12
    this.count = this.elapsed = this.busy = this.paced = 0
    this.sinceUpgrade++
    this.poor = fps < 48 && (!capped || this.tier === 0) ? this.poor + 1 : 0
    this.good = fps > 55 ? this.good + 1 : 0
    if (this.poor >= 2 && this.tier < 2) {
      if (this.sinceUpgrade <= 4) this.cooldown = Math.min(90, this.cooldown * 2)
      this.sinceUpgrade = Infinity
      this.tier = this.tier === 0 ? 1 : 2
      this.poor = 0
    } else if (this.good >= this.cooldown && this.tier > 0) {
      this.tier = this.tier === 2 ? 1 : 0
      this.sinceUpgrade = this.good = 0
    } else if (this.good >= 30 && this.tier === 0) {
      this.cooldown = 9
    }
  }
}

// Avoid supersampling text and fog beyond the scene budget on large Retina
// displays. Preserve at least one backing pixel per CSS pixel for names.
export function overlayRatio(width: number, height: number, dpr: number, low: boolean, detail: boolean) {
  const limit = low ? 1_500_000 : detail ? 4_000_000 : 2_550_000
  return Math.min(dpr || 1, low ? 1.25 : 2, Math.max(1, Math.sqrt(limit / (width * height))))
}
