import {
  RECALLS,
  SIGNATURES,
  SKINS,
  SLOT_ITEMS,
  SLOTS,
  type Accessory,
  type AccessorySlot,
  type HeroId,
  type Look,
  type Recall,
  type Signature,
  type Skin,
} from './types.ts'

export const slotOf = (item: Accessory): AccessorySlot =>
  SLOTS.find((slot) => (SLOT_ITEMS[slot] as readonly Accessory[]).includes(item))!

const signatures = Object.values(SIGNATURES)
export function signatureOf(hero: HeroId): Signature | undefined {
  return Object.hasOwn(SIGNATURES, hero) ? SIGNATURES[hero as keyof typeof SIGNATURES] : undefined
}

/** Check the cosmetic portion of a pick or unit. Only save import understands the old single slot. */
export function validLook(value: unknown, hero?: HeroId): value is Look {
  if (!value || typeof value !== 'object' || Array.isArray(value) || 'accessory' in value) return false
  const look = value as Look & { hero?: HeroId }
  if (
    'skin' in look &&
    (!Object.hasOwn(look, 'skin') || (look.skin !== undefined && !SKINS.includes(look.skin)))
  )
    return false
  if ('signature' in look) {
    if (!Object.hasOwn(look, 'signature')) return false
    const id = look.signature
    if (id !== undefined && (
      !signatures.includes(id) ||
      (hero !== undefined && signatureOf(hero) !== id) ||
      ('hero' in look && (!look.hero || signatureOf(look.hero) !== id))
    )) return false
  }
  if (
    'recall' in look &&
    (!Object.hasOwn(look, 'recall') || (look.recall !== undefined && !RECALLS.includes(look.recall)))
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
export function copyLook({ skin, signature, recall, head, face, back }: Look): Look {
  return {
    ...(skin && { skin }),
    ...(signature && { signature }),
    ...(recall && { recall }),
    ...(head && { head }),
    ...(face && { face }),
    ...(back && { back }),
  }
}

export function lookItems(look: Look): (Skin | Accessory | Signature | Recall)[] {
  const result: (Skin | Accessory | Signature | Recall)[] = [look.skin ?? 'classic']
  if (look.signature) result.push(look.signature)
  if (look.recall && look.recall !== 'classic') result.push(look.recall)
  for (const slot of SLOTS) {
    const item = look[slot]
    if (item) result.push(item)
  }
  return result
}

export const sameLook = (a: Look, b: Look) =>
  (a.skin ?? 'classic') === (b.skin ?? 'classic') &&
  a.signature === b.signature &&
  (a.recall ?? 'classic') === (b.recall ?? 'classic') &&
  a.head === b.head &&
  a.face === b.face &&
  a.back === b.back
