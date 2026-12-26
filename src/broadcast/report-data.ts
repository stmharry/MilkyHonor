import { report } from '../meta/report.ts'
import { items } from '../sim/items.ts'
import type { BroadcastResult, Highlight } from './types.ts'

function milestones(e: Highlight, shrines: Set<number>) {
  const pins: ('first' | 'ace' | 'tower' | 'tyrant' | 'overlord' | 'shrine')[] = []
  // Mark the first pickup per team. All subsequent heals stay in the timeline.
  if (e.type === 'rune' && e.tag === 'shrine' && !shrines.has(e.team)) {
    shrines.add(e.team)
    pins.push('shrine')
  }
  if (e.first) pins.push('first')
  if (e.ace) pins.push('ace')
  if (e.type === 'tower' && e.tag !== 'crystal') pins.push('tower')
  if (e.type === 'objective' && (e.tag === 'tyrant' || e.tag === 'overlord')) pins.push(e.tag)
  return pins.map((kind) => ({ time: e.time, team: e.team, kind, id: e.id }))
}

// This projection doubles as the download format. Keep wire objects, room codes,
// unit state and any future fields added to the simulation out of the file.
export function reportLog({ frame, timeline, calls }: BroadcastResult) {
  const board = report(frame, frame.roster[0]?.id)
  if (!board || frame.winner === null) throw new Error('Missing final scoreboard')
  const players = board.players.map(({ id, name, hero, team, score, medal }) => {
    const unit = frame.roster.find((u) => u.id === id)!
    const { kills, deaths, assists, damage, taken, healed, earned, towers } = score
    return {
      name,
      hero,
      team,
      medal,
      kills,
      deaths,
      assists,
      damage: Math.round(damage),
      taken: Math.round(taken),
      healed: Math.round(healed),
      earned: Math.round(earned),
      towers: Math.round(towers),
      items: Array.from({ length: 6 }, (_, i) => {
        const key = unit.items[i]
        return key && key !== 'empty' && Object.hasOwn(items, key) ? key : null
      }),
    }
  })

  const shrines = new Set<number>()
  const totals = [0, 0]
  for (const player of players) totals[player.team] += player.earned
  // The final frame need not fall on a regular sampling boundary.
  const gold = timeline.gold
    .filter((p) => p.time < frame.time)
    .map((p) => {
      const blue = Math.round(p.blue)
      const red = Math.round(p.red)
      return { time: p.time, blue, red, lead: blue - red }
    })
  gold.push({ time: frame.time, blue: totals[0], red: totals[1], lead: totals[0] - totals[1] })

  return {
    mode: board.mode,
    seconds: frame.time,
    winner: frame.winner,
    kills: { blue: board.kills[0], red: board.kills[1] },
    players,
    gold,
    milestones: timeline.events.flatMap((e) => milestones(e, shrines)),
    calls: calls.map(({ id, time, team, title, body, priority }) => ({
      id,
      time,
      team,
      title,
      body,
      priority,
    })),
  }
}

export type ReportLog = ReturnType<typeof reportLog>
