import {
  SKINS,
  SLOT_ITEMS,
  SLOTS,
  type Accessory,
  type AccessorySlot,
  type Look,
  type Skin,
} from './types.ts'

export const slotOf = (item: Accessory): AccessorySlot =>
  SLOTS.find((slot) => (SLOT_ITEMS[slot] as readonly Accessory[]).includes(item))!

/** Check the cosmetic portion of a pick or unit. Only save import understands the old single slot. */
export function validLook(value: unknown): value is Look {
  if (!value || typeof value !== 'object' || Array.isArray(value) || 'accessory' in value) return false
  const look = value as Look
  if (
    'skin' in look &&
    (!Object.hasOwn(look, 'skin') || (look.skin !== undefined && !SKINS.includes(look.skin)))
  )
    return false
  for (const slot of SLOTS) {
    if (!(slot in look)) continue
    const item = look[slot]
    if (
      !Object.hasOwn(look, slot) ||
      (item !== undefined && !(SLOT_ITEMS[slot] as readonly Accessory[]).includes(item))
    )
      return false
  }
  return true
}

/** Strip other loadout fields when forwarding or saving an outfit. */
export function copyLook({ skin, head, face, back }: Look): Look {
  return { ...(skin && { skin }), ...(head && { head }), ...(face && { face }), ...(back && { back }) }
}

export function lookItems(look: Look): (Skin | Accessory)[] {
  const result: (Skin | Accessory)[] = [look.skin ?? 'classic']
  for (const slot of SLOTS) {
    const item = look[slot]
    if (item) result.push(item)
  }
  return result
}

export const sameLook = (a: Look, b: Look) =>
  (a.skin ?? 'classic') === (b.skin ?? 'classic') &&
  a.head === b.head &&
  a.face === b.face &&
  a.back === b.back
