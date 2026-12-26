import type { Arena, Frame, Mode, Unit, Vec } from './types.ts'
import { dist, toward } from './math.ts'

export const duelWavePeriod = 13
export const canyonSiege = 720

/** Late duels need an objective that rewards taking control of center. */
export const rallyRune = (f: Pick<Frame, 'mode' | 'time'>) => f.mode === 'duel' && f.time >= 390

export const FOUNTAIN_RADIUS = 4.2
export const LAUNCH_BANNER_SECONDS = 1.15
export const openingGate = (mode: Mode) => (mode === 'duel' ? 2 : 3)

/** Project a landing onto the opening ring. Use the authoritative snapshot
 * clock on clients, even while extrapolating across a late packet. */
export function gatePosition(arena: Arena, time: number, u: Pick<Unit, 'kind' | 'team'>, to: Vec): Vec {
  if (time >= openingGate(arena.mode) || u.team === 2 || (u.kind !== 'hero' && u.kind !== 'clone')) return to
  const base = arena.bases[u.team]
  return dist(base, to) <= FOUNTAIN_RADIUS ? to : toward(base, to, FOUNTAIN_RADIUS)
}
