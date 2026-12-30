export type RenderTier = 0 | 1 | 2

// Framebuffer limits are independent of HUD text resolution. Detail keeps the
// full tier on larger displays. Auto can shed fill cost before losing shadows.
const tiers = [
  { dpr: 3, pixels: 5_400_000, shadow: 1024 },
  { dpr: 2, pixels: 2_750_000, shadow: 768 },
  { dpr: 1.125, pixels: 1_000_000, shadow: 0 },
] as const

const field = [{ dpr: 2, pixels: 3_600_000 }, { dpr: 1.5, pixels: 2_100_000 }, tiers[2]] as const

// Use the same budget in both orientations. Leave tablets, desktop windows
// and the transparent gallery at their original resolution.
export function densePhone(width: number, height: number, dpr: number) {
  return dpr > 2 && Math.min(width, height) <= 500 && Math.max(width, height) <= 1100
}

export function sceneRatio(
  width: number,
  height: number,
  dpr: number,
  tier: RenderTier,
  detail: boolean,
  battle = false,
) {
  if (battle && detail && tier === 0 && densePhone(width, height, dpr))
    return Math.min(dpr, 2.25, Math.sqrt(2_250_000 / (width * height)))
  const limits = battle && !detail ? field[tier] : tiers[tier]
  const pixels = detail && !tier ? 8_400_000 : limits.pixels
  return Math.min(dpr || 1, limits.dpr, Math.sqrt(pixels / (width * height)))
}

// Retain full-rate Detail shadows on dense phones, one step above Auto.
export function shadowSize(tier: RenderTier, detail = false, phone = false) {
  return detail && tier === 0 ? (phone ? 1536 : 2048) : tiers[tier].shadow
}

/** Auto changes resolution first, preserving the shadow shaders for moderate load.
 * Use whole windows to avoid reacting to a single slow upload or a tab switch. */
export class RenderBudget {
  tier: RenderTier = 0
  private cap: 30 | 60 = 60
  private count = 0
  private elapsed = 0
  private busy = 0
  private paced = 0
  private poor = 0
  private good = 0
  private cooldown = 9
  private sinceUpgrade = Infinity
  private stalls = 0

  private resetSamples() {
    this.stalls = this.poor = this.good = 0
    this.count = this.elapsed = this.busy = this.paced = 0
  }

  private reduce() {
    if (this.sinceUpgrade <= 4) this.cooldown = Math.min(90, this.cooldown * 2)
    this.sinceUpgrade = Infinity
    this.tier = this.tier === 0 ? 1 : 2
    this.resetSamples()
  }

  sample(dt: number, workMs: number, cap: 30 | 60 = 60) {
    if (!(dt > 0) || !Number.isFinite(dt)) return
    if (this.cap !== cap) {
      this.cap = cap
      this.resetSamples()
    }
    // Ignore an isolated long pause. Several slow presentations in a row
    // mean the GPU is backed up, even if submitting each frame was cheap.
    // Discarding every one of them would leave Auto at full size forever.
    if (dt > 0.45) {
      if (this.tier < 2 && (this.stalls += 2) >= 6) this.reduce()
      return
    }
    if (this.stalls) this.stalls--
    this.count++
    this.elapsed += dt
    this.busy += workMs
    if (dt >= 0.03 && dt <= 0.037) this.paced++
    if (this.elapsed < 1.1) return
    // Compare both caps against the same 60 FPS thresholds, keeping the
    // measurement window and stall detection in real seconds.
    const fps = (this.count / this.elapsed) * (60 / cap)
    // A steady 30 Hz cadence with idle CPU time can be an OS refresh cap.
    // Keep the intermediate resolution, avoiding a permanent shadow loss.
    const capped = cap === 60 && this.paced >= this.count * 0.94 && this.busy < this.count * 12
    this.count = this.elapsed = this.busy = this.paced = 0
    this.sinceUpgrade++
    // A GPU-bound fight can settle in the low fifties with almost no CPU
    // work. Shed fill first. Only sustained heavier load should cost shadows.
    const slow = this.tier === 0 ? fps < 54 : fps < 48 && !capped
    this.poor = slow ? this.poor + 1 : 0
    this.good = fps > 57 ? this.good + 1 : 0
    if (this.poor >= 2 && this.tier < 2) {
      this.reduce()
    } else if (this.good >= this.cooldown && this.tier > 0) {
      this.tier = this.tier === 2 ? 1 : 0
      this.sinceUpgrade = this.good = 0
    } else if (this.good >= 30 && this.tier === 0) {
      this.cooldown = 9
    }
  }
}

// Fog and labels share a full-screen composited layer. Match the field's
// budget, retaining a CSS pixel per pixel of text on very large displays.
export function overlayRatio(width: number, height: number, dpr: number, tier: RenderTier, detail: boolean) {
  const scene = sceneRatio(width, height, dpr, tier, detail, true)
  const limit = detail ? Math.min(2, Math.sqrt(6_300_000 / (width * height))) : 1.75
  return Math.min(dpr || 1, Math.max(1, Math.min(limit, scene)))
}
