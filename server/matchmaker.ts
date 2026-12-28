import { tier } from '../src/meta/profile.ts'
import type { QueueMode } from '../src/net/queue-types.ts'
import { LANES, type Lane, type Team } from '../src/sim/types.ts'
import type { Assignment, Entrant, Pop, Ticket } from './matched.ts'

const seats = LANES.length

// Among full lobbies take the earliest possible tickets. If no full lobby
// fits, keep the front of the queue and admit every compatible party in order.
function pack(queue: Ticket[]): Ticket[] {
  queue.sort((a, b) => Number(!!b.priority) - Number(!!a.priority) || a.since - b.since)
  // A later party can always be replaced by an earlier one of the same size.
  // At most 10 + 4 + 2 + 2 + 2 tickets can matter, even on a full server.
  const counts = Array<number>(seats + 1).fill(0)
  const candidates = queue.filter(
    ({ members }) => ++counts[members.length] <= 2 * Math.floor(seats / members.length),
  )
  // One bit per ticket, highest bit first, so larger masks win FIFO ties.
  // Descending capacities prevent using the same ticket on both sides.
  const masks = Array.from({ length: seats + 1 }, () => Array<number>(seats + 1).fill(-1))
  masks[0][0] = 0
  let partial = 0
  for (const [i, ticket] of candidates.entries()) {
    const size = ticket.members.length
    const bit = 1 << (candidates.length - 1 - i)
    for (let blue = seats; blue >= 0; --blue) {
      for (let red = seats; red >= 0; --red) {
        const previous = Math.max(masks[blue - size]?.[red] ?? -1, masks[blue][red - size] ?? -1)
        if (previous < 0) continue
        masks[blue][red] = Math.max(masks[blue][red], previous | bit)
        partial = Math.max(partial, masks[blue][red])
      }
    }
  }
  const chosen = masks[seats][seats] < 0 ? partial : masks[seats][seats]
  return candidates.filter((_, i) => chosen & (1 << (candidates.length - 1 - i)))
}

function plans(tickets: readonly Ticket[], now: number) {
  const pending: { mode: QueueMode; tickets: Ticket[]; since: number; at: number }[] = []
  for (const mode of ['ranked', 'aram'] as const) {
    const queue = tickets.filter(
      ({ members }) => members.length > 0 && members.length <= seats && members.every((p) => p.mode === mode),
    )
    if (!queue.length) continue
    const batch = pack(queue)
    const humans = batch.reduce((n, t) => n + t.members.length, 0)
    if (humans === 1 && !batch[0].members[0].allowBots) continue
    const since = Math.min(...batch.map((t) => t.since))
    const at = humans === 2 * seats ? now : since + (humans === 1 ? 15_000 : 10_000)
    pending.push({ mode, tickets: batch, since, at })
  }
  return pending.sort((a, b) => a.since - b.since)
}

export function nextPop(tickets: readonly Ticket[], now: number): number {
  return Math.max(now, Math.min(...plans(tickets, now).map((p) => p.at)))
}

// One primary outranks every possible secondary across both teams.
const primaryScore = 2 * seats + 1

function lanes(team: Entrant[], mode: QueueMode) {
  if (mode === 'aram') return { score: 0, slots: LANES.slice(0, team.length) }
  // Reserve explicit preferences first. Fill uses the remaining slots, so
  // it never blocks a later request or requires searching lane permutations.
  const path: (Lane | undefined)[] = []
  let best = { score: -1, slots: path }
  function visit(score: number) {
    if (score + (team.length - path.length) * primaryScore <= best.score) return
    if (path.length === team.length) {
      best = { score, slots: path.slice() }
      return
    }
    const { primary, secondary } = team[path.length]
    if (primary !== 'fill' && !path.includes(primary)) {
      path.push(primary)
      visit(score + primaryScore)
      path.pop()
    }
    if (secondary !== 'fill' && !path.includes(secondary)) {
      path.push(secondary)
      visit(score + 1)
      path.pop()
    }
    path.push(undefined)
    visit(score)
    path.pop()
  }
  visit(0)
  const free = LANES.filter((lane) => !best.slots.includes(lane))
  return { score: best.score, slots: best.slots.map((lane) => lane ?? free.shift()!) }
}

export function matchmake(tickets: readonly Ticket[], now: number): Pop | undefined {
  const plan = plans(tickets, now).find((p) => p.at <= now)
  if (!plan) return
  const { mode, tickets: batch } = plan
  let best: { gap: number; mmr: number; stars: number; score: number; players: Assignment[] } | undefined
  // Fix the first party on blue to remove mirrored splits. Only the selected
  // lobby is searched (at most 512 splits, 126 of them legal for ten solos).
  for (let mask = 0; mask < 1 << batch.length; mask += 2) {
    const teams: [Entrant[], Entrant[]] = [[], []]
    let mmr = 0
    let stars = 0
    for (const [i, ticket] of batch.entries()) {
      const side = (mask >> i) & 1
      for (const player of ticket.members) {
        teams[side].push(player)
        mmr += side ? -player.mmr : player.mmr
        stars += side ? -player.stars : player.stars
      }
    }
    if (teams.some((t) => t.length > seats)) continue
    const gap = Math.abs(teams[0].length - teams[1].length)
    mmr = Math.abs(mmr)
    stars = Math.abs(stars)
    const difference = best ? gap - best.gap || mmr - best.mmr || stars - best.stars : -1
    if (difference > 0) continue
    const assignments = teams.map((team) => lanes(team, mode))
    const score = assignments[0].score + assignments[1].score
    if (!difference && best && score <= best.score) continue
    const players = teams.flatMap((team, side) =>
      team.map((p, i) => ({ ...p, team: side as Team, lane: assignments[side].slots[i] })),
    )
    best = { gap, mmr, stars, score, players }
  }
  if (!best) return
  const { players } = best
  const level = tier(players.reduce((sum, p) => sum + p.stars, 0) / players.length)
  return { mode, tickets: batch, players, difficulty: level === 0 ? 'easy' : level < 3 ? 'normal' : 'hard' }
}
