import type { Frame } from './types.ts'

export const duelWavePeriod = 13
export const canyonSiege = 720

/** Late duels need an objective that rewards taking control of center. */
export const rallyRune = (f: Pick<Frame, 'mode' | 'time'>) => f.mode === 'duel' && f.time >= 390
