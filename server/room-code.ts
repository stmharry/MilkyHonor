import { randomInt } from 'node:crypto'

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function roomCodeLength(value: unknown): 4 | 5 | 6 {
  return value === '6' ? 6 : value === '5' ? 5 : 4
}

export function generateRoomCode(length: 4 | 5 | 6 = 4): string {
  if (length === 4) return String(randomInt(10000)).padStart(4, '0')
  let code = ''
  for (let i = 0; i < length; i++) code += alphabet[randomInt(alphabet.length)]
  return code
}
