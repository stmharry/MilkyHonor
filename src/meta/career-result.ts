import type { CareerResult } from '../career.ts'
import type { Frame } from '../sim/types.ts'
import type { Report } from './report.ts'

/** The scoreboard's towers stat is damage, including crystal hits. Turrets
 * remain public at zero HP, so the same count works on both sides of fog. */
export function careerResult(frame: Frame, { me, mode, won }: Report): CareerResult {
  const { hero, medal, score } = me
  let towers = 0
  for (const u of frame.units) {
    if (u.kind === 'tower' && u.team === 1 - me.team && u.hp <= 0) towers++
  }
  return { hero, mode, won, medal, takedowns: score.kills + score.assists, damage: Math.floor(score.damage), towers }
}
