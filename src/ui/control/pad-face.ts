// Raw Gamepad indices in the order printed on the calibration prompts.
// Store a report family, never the controller's name or device identifier.
export type PadFace = [number, number, number, number] // A, B, X, Y
export const faceProfiles = ['joycon', 'switch', 'sideways', 'upright', 'generic'] as const
export type FaceProfile = (typeof faceProfiles)[number]
export interface PadOptions {
  userAgent?: string
  padFace?: PadFace
  padFaceProfile?: FaceProfile
  swapXY?: boolean
}

export function validFace(value: unknown): value is PadFace {
  return Array.isArray(value) && value.length === 4 && [0, 1, 2, 3].every((n) => value.includes(n))
}

const standard: PadFace = [0, 1, 2, 3]
const nintendo: PadFace = [1, 0, 3, 2]
const sideways: PadFace = [0, 2, 1, 3]
const upright: PadFace = [1, 0, 2, 3]
const swappedSideways: PadFace = [0, 2, 3, 1]
const swappedGeneric: PadFace = [0, 1, 3, 2]

export function faceMap(profile: FaceProfile | undefined, opts: PadOptions): PadFace {
  if (!profile) return standard
  if (opts.padFace && (!opts.padFaceProfile || profile === opts.padFaceProfile)) return opts.padFace
  // The old Switch toggle opted out of an automatic X/Y flip. Preserve
  // explicit overrides until the player calibrates or restores defaults.
  switch (profile) {
    case 'generic':
      return opts.swapXY ? swappedGeneric : standard
    case 'sideways':
      return opts.swapXY ? swappedSideways : sideways
    case 'upright':
      return opts.swapXY ? nintendo : upright
    case 'joycon': {
      const ua = opts.userAgent ?? globalThis.navigator?.userAgent ?? ''
      // Safari can advertise a standard combined device but send A,X,B,Y.
      if (
        !opts.swapXY &&
        /AppleWebKit/i.test(ua) &&
        !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/i.test(ua)
      )
        return sideways
      return nintendo
    }
    case 'switch':
      return nintendo
  }
}

// Require a return to neutral between answers. A chord or duplicate must
// never count, even if the player releases just one of the two buttons.
export class FaceCalibration {
  private answers: number[] = []
  private ready: boolean
  constructor(held: number) {
    this.ready = !held
  }
  get step() {
    return this.answers.length
  }
  press(mask: number): PadFace | undefined {
    const fresh = this.ready
    this.ready = !mask
    if (!fresh || !mask || mask & (mask - 1)) return
    const raw = Math.log2(mask)
    if (this.answers.includes(raw)) return
    this.answers.push(raw)
    if (validFace(this.answers)) return this.answers
  }
}
