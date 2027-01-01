import { isRanked } from '../src/meta/entitlements.ts'
import type { Ladder, LadderRow, OnlineProgress, Outcome, Ranked, RankedChange } from '../src/progression.ts'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'
import { nickname } from '../src/ui/lobby/address.ts'

export function initialRanked(): Ranked {
  return {
    season: 1,
    stars: 0,
    protection: 50,
    mmr: 1000,
    wins: 0,
    losses: 0,
    peakStars: 0,
    streak: 0,
    mvps: 0,
    cooldownUntil: 0,
  }
}

const fields = new Set([...Object.keys(initialRanked()), 'activeMatchCode'])

export function validRanked(value: unknown): value is Ranked {
  return isRanked(value) && Object.keys(value).every((key) => fields.has(key))
}

// Pre-2.9 result IDs include ranked games and have no outcome flags. Use
// overlapping lower bounds, never infer unranked wins from the wallet or Save.
export function recoverOnline(ranked: Ranked, results: number, last?: RankedChange): OnlineProgress {
  // The last ranked game is the only one with a retained AFK flag. A win
  // advances the streak even when the player was absent.
  const absent = last?.afk === true
  const wins = Math.max(0, ranked.wins - Number(absent && ranked.streak > 0))
  const matches = Math.max(results, wins, ranked.wins + ranked.losses - Number(absent))
  return { matches, wins }
}

export function settleRanked(current: Ranked, result: Outcome): { ranked: Ranked; change: RankedChange } {
  const ranked = { ...current }
  const change = { id: result.id, delta: 0, protected: false, afk: false, bonus: 0 }
  if (!result.ranked) return { ranked, change }

  const { won, afk, medal, underdog, opponentMmr } = result
  delete ranked.activeMatchCode
  change.afk = afk
  change.protected = !won && !afk && current.stars > 0 && current.protection === 100
  if (won) {
    ranked.wins++
    ranked.streak++
    if (!afk) change.delta = 1
  } else {
    ranked.losses++
    ranked.streak = 0
    if (!change.protected && current.stars > 0) change.delta = -1
  }
  if (medal === 'MVP') ranked.mvps++
  ranked.stars += change.delta
  ranked.peakStars = Math.max(current.peakStars, ranked.stars)

  // Only a shield held before this game can absorb its loss.
  if (change.protected) ranked.protection = 0
  if (!afk) {
    const bonus = (medal ? 20 : 0) + (won && underdog ? 15 : 0)
    change.bonus = Math.min(100 - ranked.protection, bonus)
    ranked.protection += change.bonus
  }

  const expected = 1 / (1 + 10 ** ((opponentMmr - current.mmr) / 400))
  ranked.mmr = Math.max(0, Math.min(5000, Math.round(current.mmr + 32 * (Number(won) - expected))))
  return { ranked, change }
}

interface Entry {
  id: string
  ranked: Ranked
  name: string
  avatar: HeroId
}

export type LadderEntry = Omit<LadderRow, 'position'> & { id: string }

export function publicLadderRow(entry: LadderEntry, index: number): LadderRow {
  const { id, name, avatar, stars, wins, losses, mvps } = entry
  const nick = nickname(name)
  // Discard the whole nickname rather than publishing part of an address or account identifier.
  const unsafe = nick === id || /[@\uff20\ufe6b\p{Cf}]|[a-f\d]{24}|\d{16}/iu.test(nick)
  return {
    position: index + 1,
    name: unsafe || !nick ? '—' : nick,
    avatar: HERO_IDS.includes(avatar) ? avatar : 'frog',
    stars,
    wins,
    losses,
    mvps,
  }
}

function publicRow({ id, ranked, name, avatar }: Entry, index: number): LadderRow {
  const { stars, wins, losses, mvps } = ranked
  return publicLadderRow({ id, name, avatar, stars, wins, losses, mvps }, index)
}

export function ladder(entries: readonly Entry[], self?: string): Ladder {
  const players = entries
    .filter(({ ranked }) => validRanked(ranked) && (ranked.wins > 0 || ranked.losses > 0))
    .sort(({ ranked: a }, { ranked: b }) => b.stars - a.stars || b.wins - a.wins || b.mmr - a.mmr)
  const board: Ladder = { season: 1, top: players.slice(0, 50).map(publicRow) }
  const index = self === undefined ? -1 : players.findIndex((player) => player.id === self)
  if (index >= 0) board.me = publicRow(players[index], index)
  return board
}
