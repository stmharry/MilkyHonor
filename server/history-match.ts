import { randomBytes } from 'node:crypto'
import { isAccountId } from '../src/broadcast/history.ts'
import type { HistoryPlayer, HistoryRow, Moment, SavedMatch, SavedPlayer } from '../src/broadcast/history.ts'
import { reportLog } from '../src/broadcast/report-data.ts'
import type { Highlight, Timeline } from '../src/broadcast/types.ts'
import type { Frame } from '../src/sim/types.ts'

const maxMoments = 512

// Evenly sample in tape order, including both endpoints.
function sample<T>(rows: T[], limit: number): T[] {
  if (rows.length <= limit) return rows
  if (limit <= 1) return rows.slice(0, limit)
  return Array.from({ length: limit }, (_, i) => rows[Math.round((i * (rows.length - 1)) / (limit - 1))])
}

function momentKind(e: Highlight): Moment['kind'] | undefined {
  if (e.type === 'kill' || e.type === 'end') return e.type
  if (e.type === 'rune' && e.tag === 'shrine') return 'shrine'
  // The crystal also emits an end event on the same tick.
  if (e.type === 'tower' && e.tag !== 'crystal') return 'tower'
  if (e.type === 'objective' && (e.tag === 'tyrant' || e.tag === 'overlord')) return e.tag
}

function highlights(events: Highlight[], offsets: Map<number, number>, pins: SavedMatch['milestones']) {
  const moments: Moment[] = []
  for (const e of events) {
    const kind = momentKind(e)
    if (!kind || e.team === 2) continue
    moments.push({
      id: e.id,
      time: e.time,
      team: e.team,
      kind,
      actor: offsets.get(e.source) ?? null,
      victim: kind === 'kill' ? offsets.get(e.target) ?? null : null,
      first: !!e.first,
      ace: !!e.ace,
      steal: !!e.steal,
      multi: e.multi ?? 0,
    })
  }
  if (moments.length <= maxMoments) return moments

  // Keep chart targets and the finale. Give the largest multikills priority
  // for party records, then spread any remaining space across the match.
  const pinned = new Set(pins.map((pin) => pin.id))
  const anchors = moments.filter((m) => m.kind === 'end' || m.first || pinned.has(m.id))
  if (anchors.length >= maxMoments) return sample(anchors, maxMoments)
  const keep = new Set(anchors)
  const combos = moments.filter((m) => m.multi >= 2).sort((a, b) => b.multi - a.multi)
  for (const m of combos) {
    if (keep.size >= maxMoments) break
    keep.add(m)
  }
  const rest = moments.filter((m) => !keep.has(m))
  for (const m of sample(rest, maxMoments - keep.size)) keep.add(m)
  return moments.filter((m) => keep.has(m))
}

export function saveMatch(
  frame: Frame,
  timeline: Timeline,
  humanIds: ReadonlySet<number>,
  endedAt: number,
  accounts?: ReadonlyMap<number, string>,
): SavedMatch | undefined {
  if (frame.winner === null) return
  // reportLog keeps eligible heroes in roster order. Only use seat IDs here,
  // before discarding them in favor of offsets into the public scoreboard.
  const roster = frame.roster
  if (roster.length !== (frame.mode === 'duel' ? 2 : 10)) return
  if (roster.some((u) => u.kind !== 'hero' || !u.hero || u.team === 2)) return
  const offsets = new Map(roster.map((u, i) => [u.id, i]))
  const log = reportLog({ frame, timeline, code: '', calls: [] })
  const milestones = sample(log.milestones, 256)
  function seat(id: number) {
    const human = humanIds.has(id)
    const accountId = human && accounts?.get(id)
    return isAccountId(accountId) ? { human, accountId } : { human }
  }
  return {
    id: randomBytes(16).toString('hex'),
    endedAt,
    mode: log.mode,
    seconds: log.seconds,
    winner: log.winner,
    kills: log.kills,
    players: log.players.map((p, i) => ({
      name: p.name,
      hero: p.hero,
      team: p.team,
      medal: p.medal,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damage: p.damage,
      taken: p.taken,
      healed: p.healed,
      towers: p.towers,
      earned: Math.round(p.earned),
      items: p.items,
      ...seat(roster[i].id),
    })),
    gold: sample(log.gold, 512).map(({ time, blue, red }) => {
      blue = Math.round(blue)
      red = Math.round(red)
      return { time, blue, red, lead: blue - red }
    }),
    milestones,
    moments: highlights(timeline.events, offsets, milestones),
  }
}

function historyPlayer({ name, hero, human }: SavedPlayer): HistoryPlayer {
  return { name, hero, human }
}

export function historyRow(match: SavedMatch): HistoryRow {
  const { id, endedAt, mode, seconds, winner, kills, players } = match
  const row = { id, endedAt, mode, seconds, winner, kills: { blue: kills.blue, red: kills.red } }
  if (mode === 'duel') {
    const victor = players.find((p) => p.team === winner)!
    return { ...row, mvp: null, duelWinner: historyPlayer(victor) }
  }
  const mvp = players.find((p) => p.medal === 'MVP')
  const svp = players.find((p) => p.medal === 'SVP')
  return { ...row, mvp: mvp ? historyPlayer(mvp) : null, svp: svp ? historyPlayer(svp) : null }
}
