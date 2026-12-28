import { nickname } from './ui/lobby/address.ts'

export interface HandleAvailability {
  valid: boolean
  available: boolean
  reason?: 'invalid' | 'taken'
}
export type HandleClaim = { handle: string } | { error: 'invalid' | 'taken' }

/** Preserve spelling for display. Only the registry compares normalized keys. */
export function handleKey(value: string): string {
  return value.trim().normalize('NFKC').toLowerCase()
}

export function parseHandle(value: unknown): string {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value)) return ''
  const name = nickname(value)
  if (!name || [...name].length > 14 || !/[^\s\p{M}\p{Default_Ignorable_Code_Point}]/u.test(name)) return ''
  // Keep every claimed name valid on public season boards and in a session.
  return /[@<>&]/u.test(name.normalize('NFKC')) ? '' : name
}
