/** Canonical wire values. Only user input may be trimmed or uppercased. */
export function roomCode(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9A-Z]{4,6}$/.test(value)
}

export function partyCode(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{4}$/.test(value)
}

const urlSafe = /^[A-Za-z0-9_-]+$/

// The random suffix is always 28 characters, even when it starts with room alphabet characters.
export function speechRoom(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const code = value.slice(0, -28)
  if (roomCode(code) && urlSafe.test(value)) return code
}

export function speechToken(value: unknown): value is string {
  // A standalone host can also issue an opaque 32-character token with no room prefix.
  return typeof value === 'string' && ((value.length === 32 && urlSafe.test(value)) || speechRoom(value) !== undefined)
}
