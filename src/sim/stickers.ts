import type { Input } from './types.ts'

export const stickerIds = ['smug', 'grin', 'shook', 'gg', 'sly', 'sweat', 'cheers', 'huh'] as const
export type StickerId = (typeof stickerIds)[number]
export type StickerWheel = [StickerId, StickerId, StickerId, StickerId]
export const STICKER_COOLDOWN = 2.5
export const STICKER_DURATION = 2.6

export function isStickerId(value: unknown): value is StickerId {
  return typeof value === 'string' && stickerIds.some((id) => id === value)
}

export function stickerLoadout(raw?: unknown): StickerWheel {
  if (Array.isArray(raw) && raw.length === 4 && new Set(raw).size === 4) {
    const [a, b, c, d] = raw
    if (isStickerId(a) && isStickerId(b) && isStickerId(c) && isStickerId(d)) return [a, b, c, d]
  }
  return ['smug', 'grin', 'shook', 'gg']
}

// These edges share input sequencing but never carry a change of direction.
export function isSocial(input: Input) {
  return input.signal !== undefined || input.sticker !== undefined || input.autoEmote !== undefined
}
