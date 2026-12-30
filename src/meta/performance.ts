import { HERO_IDS, SCORE_HIGHLIGHTS, type Frame, type Team, type Unit } from '../sim/types.ts'

export type Medal = 'damage' | 'tank' | 'tower' | 'assist' | 'first' | 'ace' | 'legendary'
export interface Award {
  rating: number
  medal: '' | 'MVP' | 'SVP'
  medals: Medal[]
  winner: boolean
}

type Board = Pick<Frame, 'roster' | 'mode' | 'winner' | 'kills'>
const stat = (n = 0) => (Number.isFinite(n) && n > 0 ? Math.min(n, Number.MAX_SAFE_INTEGER) : 0)

function eligible(u: Unit): u is Unit & { team: Team } {
  return (
    u?.kind === 'hero' && !u.dummy && !!u.hero && HERO_IDS.includes(u.hero) &&
    (u.team === 0 || u.team === 1) && Number.isSafeInteger(u.id) && u.id > 0
  )
}

function player({ id, team, score: s }: Unit & { team: Team }, kills: number) {
  const assists = stat(s?.assists)
  const joined = stat(s?.kills) + assists
  const flags = stat(s?.highlights)
  return {
    id,
    team,
    joined,
    assists,
    deaths: stat(s?.deaths),
    kp: kills > 0 ? Math.min(1, joined / kills) : 0,
    damage: stat(s?.damage),
    taken: stat(s?.taken),
    healed: stat(s?.healed),
    towers: stat(s?.towers),
    flags: Number.isInteger(flags) && flags <= 7 ? flags : 0,
  }
}
type Player = ReturnType<typeof player>

// Full credit at twice an even five-player share. In Duel, compare against
// both players' combined output since each player is their entire team.
// Floors keep a single opening hit or heal from maxing out a category.
function targets(players: Player[], duel: boolean) {
  const share = (key: 'damage' | 'taken' | 'healed' | 'towers', floor: number) =>
    Math.max(floor, players.reduce((sum, p) => sum + p[key], 0) * (duel ? 1 : 0.4))
  return {
    damage: share('damage', 3000),
    taken: share('taken', 3000),
    healed: share('healed', 1500),
    towers: share('towers', 1500),
  }
}

function rating(p: Player, goal: ReturnType<typeof targets>) {
  // Seven points for fights. Kills and assists count equally, with no
  // last-hit bonus. Smooth KDA with two initial deaths and KP over four
  // team kills so the first takedown alone cannot fill either bar.
  const kda = Math.min(1, p.joined / (2 * (p.deaths + 2)))
  const participation = Math.min(p.kp, p.joined / 4)
  // Share seven points across roles so healing can substitute for damage
  // or tanking. The final two points reward pressure on structures.
  const damage = Math.min(1, p.damage / goal.damage)
  const tank = Math.min(1, p.taken / goal.taken)
  const heal = Math.min(1, p.healed / goal.healed)
  const push = Math.min(1, p.towers / goal.towers)
  const total = 4 * kda + 3 * participation + Math.min(7, 4 * damage + 3 * tank + 3 * heal) + 2 * push
  return Math.round(total * 10) / 10
}

/** Public scoreboard only. Live ratings and medals use the same rules as settlement. */
export function ratings(frame: Board): Map<number, Award> {
  const awards = new Map<number, Award>()
  const duel = frame.mode === 'duel'
  // Canonicalize before summing floating-point scores. Skip ambiguous seats
  // in malformed snapshots so no duplicate can claim another player's award.
  const roster = Array.isArray(frame.roster) ? frame.roster.filter(eligible).sort((a, b) => a.id - b.id) : []
  const players = roster
    .filter((u, i) => roster[i - 1]?.id !== u.id && roster[i + 1]?.id !== u.id)
    .map((u) => player(u, stat(frame.kills?.[u.team])))
  const sides = [0, 1].map((team) => players.filter((p) => p.team === team))
  const goals = duel ? [targets(players, true)] : sides.map((side) => targets(side, false))
  const winner = duel ? players.find((p) => p.team === frame.winner) : undefined
  for (const p of players) {
    awards.set(p.id, {
      rating: rating(p, goals[duel ? 0 : p.team]),
      medal: '',
      medals: [],
      winner: p === winner,
    })
  }
  if (duel) return awards

  // Break ties on the displayed rating or category by fewer deaths, then
  // lower seat ID. For equal assists, prefer higher kill participation first.
  const tie = (a: Player, b: Player) => a.deaths - b.deaths || a.id - b.id
  const award = (p: Player) => awards.get(p.id)!
  if (frame.winner === 0 || frame.winner === 1) {
    for (const side of sides) {
      const best = side.sort((a, b) => award(b).rating - award(a).rating || tie(a, b))[0]
      if (best) award(best).medal = best.team === frame.winner ? 'MVP' : 'SVP'
    }
  }

  const leader = (key: 'damage' | 'taken' | 'towers' | 'assists') =>
    players
      .filter((p) => p[key] > 0)
      .sort((a, b) => b[key] - a[key] || (key === 'assists' ? b.kp - a.kp : 0) || tie(a, b))[0]
  const damage = leader('damage')
  const tank = leader('taken')
  const tower = leader('towers')
  const assist = leader('assists')
  for (const p of players) {
    const medals = award(p).medals
    if (p.flags & SCORE_HIGHLIGHTS.first) medals.push('first')
    if (p.flags & SCORE_HIGHLIGHTS.legendary) medals.push('legendary')
    if (p.flags & SCORE_HIGHLIGHTS.ace) medals.push('ace')
    if (p === damage) medals.push('damage')
    if (p === tank || (p.deaths === 0 && p.joined >= 3 && p.kp >= 0.75)) medals.push('tank')
    if (p === tower) medals.push('tower')
    if (p === assist) medals.push('assist')
    if (medals.length > 2) medals.length = 2
  }
  return awards
}
