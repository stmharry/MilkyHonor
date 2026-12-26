import type { Words } from '../sim/types.ts'
export * from './copy/eliminations.ts'
export * from './copy/arena.ts'
export * from './copy/skirmishes.ts'
export * from './copy/desk.ts'

export const camps: Record<string, Words> = {
  red: ['紅增益到手。', 'Red buff secured.', '红增益到手。'],
  blue: ['拿到藍增益。', 'Blue buff secured.', '拿到蓝增益。'],
  sprite: ['河蟹入袋。', 'River Crab cleared.', '河蟹到手。'],
  boar: ['拿下奶豬。', 'Milk Boar down.', '拿下奶猪。'],
  wisp: ['收下奶精。', 'Cream Wisp down.', '拿下奶精。'],
}
