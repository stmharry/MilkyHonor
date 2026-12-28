import type { Feat, Moment, PartyBoard, PartyPlayer, SavedMatch } from '../src/broadcast/history.ts'
import { isAccountId } from '../src/broadcast/history.ts'

function partyDay(now: number) {
  const date = new Date(now)
  const day = date.getDate() - (date.getHours() < 4 ? 1 : 0)
  // Construct each local cutoff independently. Clock changes can make a day 23 or 25 hours.
  const cutoff = (d: number) => new Date(date.getFullYear(), date.getMonth(), d, 4).getTime()
  return { since: cutoff(day), until: cutoff(day + 1) }
}

function humanSeats(match: SavedMatch) {
  const seats = new Map<string, number | null>()
  for (const [index, player] of match.players.entries()) {
    if (!player.human) continue
    const name = player.name.trim().normalize('NFC')
    // Fold both forms of sigma and sharp S, keeping dotless i distinct from I.
    const folded = name.toLowerCase().replace(/[^\u0131]+/gu, (s) => s.toUpperCase()).normalize('NFC')
    if (!folded) continue
    const key = isAccountId(player.accountId) ? 'account:' + player.accountId : 'guest:' + folded
    // Count neither seat if a guest name or account occurs twice in this game.
    seats.set(key, seats.has(key) ? null : index)
  }
  return seats
}

function newStanding(match: SavedMatch, index: number): PartyPlayer {
  const player = match.players[index]
  return {
    ...(isAccountId(player.accountId) && { accountId: player.accountId }),
    name: player.name.trim().normalize('NFC'),
    hero: player.hero,
    games: 0,
    wins: 0,
    mvps: 0,
    svps: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    damage: 0,
    bestKills: 0,
    bestDamage: 0,
    bestMulti: 0,
    pentas: 0,
    lastMatch: match.id,
    killsMatch: match.id,
    damageMatch: match.id,
  }
}

function* peaks(moments: readonly Moment[], actor: number) {
  let peak: Moment | undefined
  const seen = new Set<number>()
  for (const moment of moments) {
    if (moment.kind !== 'kill' || moment.actor !== actor || seen.has(moment.id)) continue
    seen.add(moment.id)
    // The simulator increments multi on each kill and resets it when a new chain starts.
    if (peak && moment.multi <= peak.multi) yield peak
    peak = moment.multi >= 2 ? moment : undefined
  }
  if (peak) yield peak
}

function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function leaderboard(matches: readonly SavedMatch[], now: number): PartyBoard {
  const { since, until } = partyDay(now)
  const tonight = matches
    .filter((m) => m.endedAt >= since && m.endedAt <= now && m.endedAt < until)
    .sort((a, b) => b.endedAt - a.endedAt || compare(a.id, b.id))
  const games = new Set<string>()
  const standings = new Map<string, PartyPlayer>()
  const feats: Feat[] = []

  for (const match of tonight) {
    if (games.has(match.id)) continue
    games.add(match.id)

    for (const [key, index] of humanSeats(match)) {
      if (index === null) continue
      const p = match.players[index]
      let row = standings.get(key)
      // Newest first, so equal records keep their most recent match link.
      if (!row) {
        row = newStanding(match, index)
        standings.set(key, row)
      }
      row.games++
      if (p.team === match.winner) row.wins++
      if (p.medal === 'MVP') row.mvps++
      if (p.medal === 'SVP') row.svps++
      row.kills += p.kills
      row.deaths += p.deaths
      row.assists += p.assists
      row.damage += p.damage
      if (p.kills > row.bestKills) {
        row.bestKills = p.kills
        row.killsMatch = match.id
      }
      if (p.damage > row.bestDamage) {
        row.bestDamage = p.damage
        row.damageMatch = match.id
      }
      for (const { multi, time } of peaks(match.moments, index)) {
        row.bestMulti = Math.max(row.bestMulti, multi)
        if (multi >= 5) row.pentas++
        feats.push({
          matchId: match.id, endedAt: match.endedAt, at: time, name: row.name, hero: p.hero, multi,
          ...(row.accountId && { accountId: row.accountId }),
        })
      }
    }
  }

  const players = [...standings.values()].sort(
    (a, b) =>
      b.mvps - a.mvps ||
      b.wins - a.wins ||
      b.svps - a.svps ||
      b.kills - a.kills ||
      b.damage - a.damage ||
      compare(a.name, b.name),
  )
  feats.sort((a, b) => b.multi - a.multi || b.endedAt - a.endedAt || b.at - a.at)
  return { since, until, games: games.size, players, feats: feats.slice(0, 100) }
}
