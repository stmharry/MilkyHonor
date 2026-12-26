import type { Frame, HeroId, Mode, Score, Team } from '../sim/types.ts'

export interface Standing {
  id: number
  hero: HeroId
  name: string
  bot: boolean
  team: Team
  score: Score
  values: number[]
  axes: number[]
  medal: '' | 'MVP' | 'SVP'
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
  if (frame.winner === null) return
  const players: Standing[] = []
  for (const u of frame.roster) {
    if (u.kind !== 'hero' || !u.hero || u.team === 2) continue
    const score = { ...u.score }
    players.push({
      id: u.id,
      hero: u.hero,
      name: u.name,
      bot: !!u.bot,
      team: u.team,
      score,
      medal: '',
      values: metrics(score, frame.kills[u.team]),
      axes: [],
    })
  }
  const me = players.find((p) => p.id === id)
  if (!me) return

  // Participation is already a percentage. Other axes compare with the match leader.
  const max = me.values.map((_, i) => (i === 2 ? 100 : Math.max(1, ...players.map((p) => p.values[i]))))
  for (const p of players) p.axes = p.values.map((v, i) => v / max[i])
  const rating = (p: Standing) => p.axes.reduce((sum, x) => sum + x, 0)
  for (const side of [0, 1]) {
    const best = players
      .filter((p) => p.team === side)
      .sort((a, b) => rating(b) - rating(a) || a.score.deaths - b.score.deaths || a.id - b.id)[0]
    if (best) best.medal = side === frame.winner ? 'MVP' : 'SVP'
  }
  return {
    mode: frame.mode,
    seconds: Math.floor(frame.time),
    kills: [...frame.kills],
    players,
    me,
    won: me.team === frame.winner,
  }
}
