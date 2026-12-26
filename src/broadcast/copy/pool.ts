import type { Words } from '../../sim/types.ts'

export type ScriptStyle = 'hype' | 'tactics' | 'roast' | 'banter' | 'signature'
const labels = new WeakMap<Words, ScriptStyle>()

/** Hype, tactics, roasts and sideline banter are shuffled together. Hero cues are
 * selected separately, only for a matching play. */
export function pool(hype: Words[], tactics: Words[], roast: Words[], banter: Words[]): Words[] {
  const result: Words[] = []
  for (const [style, lines] of Object.entries({ hype, tactics, roast, banter })) {
    for (const line of lines) {
      labels.set(line, style as ScriptStyle)
      result.push(line)
    }
  }
  return result
}
export const styleOf = (line: Words) => labels.get(line) ?? 'signature'
export type Signatures = { kill: Words[]; ultimate: Words[]; skill: Words[]; slot: 0 | 1 }
