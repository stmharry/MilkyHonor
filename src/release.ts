import { HERO_IDS, type HeroId } from './sim/types.ts'
declare const __VERSION__: string
export const version = __VERSION__
export const milestone: number = 3
export const pool: HeroId[] = milestone >= 3 ? [...HERO_IDS] : ['frog', 'mouse', 'fish', 'egg', 'cat']
