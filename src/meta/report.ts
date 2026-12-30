import type { Frame, HeroId, Mode, Score, Team } from '../sim/types.ts'
import type { Augment } from '../sim/augments.ts'
import { ratings, type Award } from './performance.ts'

export interface Standing extends Award {
  id: number
  hero: HeroId
  name: string
  bot: boolean
  team: Team
  score: Score
  values: number[]
  axes: number[]
  level: number
  items: string[]
  augments: Augment[]
}

export interface Report {
  mode: Mode
  seconds: number
  kills: [number, number]
  players: Standing[]
  me: Standing
  won: boolean
}

function metrics(score: Score, kills: number) {
  const { kills: k, assists: a, deaths: d, damage, taken, earned, towers } = score
  return [
    Math.round(damage),
    Math.round(taken),
    Math.min(100, Math.round((100 * (k + a)) / Math.max(1, kills))),
    Math.round(earned),
    Math.round(towers),
    (k + a) / Math.max(1, d),
  ]
}

// Always use the end-of-match scoreboard. The visible world may omit even living opponents.
export function report(frame: Frame, id: number): Report | undefined {
  if (frame.winner === null || frame.roster.some((u) => u.dummy)) return
  const players: Standing[] = []
  const awards = ratings(frame)
  for (const u of frame.roster) {
    const award = awards.get(u.id)
    if (!award || !u.hero || u.team === 2) continue
    const score = { ...u.score }
    players.push({
      id: u.id,
      hero: u.hero,
      name: u.name,
      bot: !!u.bot,
      team: u.team,
      score,
      ...award,
      level: u.level,
      items: u.items?.slice(0, 6) ?? [],
      augments: frame.mode === 'aram' ? u.augments?.slice() ?? [] : [],
      values: metrics(score, frame.kills[u.team]),
      axes: [],
    })
  }
  const me = players.find((p) => p.id === id)
  if (!me) return

  // Participation is already a percentage. Other axes compare with the match leader.
  const max = me.values.map((_, i) => (i === 2 ? 100 : Math.max(1, ...players.map((p) => p.values[i]))))
  for (const p of players) p.axes = p.values.map((v, i) => v / max[i])
  return {
    mode: frame.mode,
    seconds: Math.floor(frame.time),
    kills: [...frame.kills],
    players,
    me,
    won: me.team === frame.winner,
  }
}
