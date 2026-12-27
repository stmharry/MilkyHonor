import { heroes } from '../sim/heroes.ts'
import { HERO_IDS, LANES, type HeroId, type Lane, type PickConfig, type Team } from '../sim/types.ts'
import { defaults } from './profile.ts'

type Seat = { team: Team; lane: Lane }
type Choice = Seat & { hero: HeroId }

// Keep previews stable while a player changes equipment or a cosmetic.
function candidates(seed: number) {
  const pool = [...HERO_IDS]
  for (let i = pool.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = Math.floor((seed / 4294967296) * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool
}

// A flexible hero can play two positions. Move an earlier automatic pick
// to a different eligible hero if a later seat needs their only option.
export function matchSeats(
  seed: number,
  banned: readonly HeroId[],
  hero: HeroId,
  lane: Lane,
): Choice[] | undefined {
  if (banned.includes(hero) || !heroes[hero].lanes.includes(lane)) return
  const pool = candidates(seed).filter((id) => id !== hero && !banned.includes(id))
  const assignments = new Map<HeroId, Seat>()
  const assign = (seat: Seat, visited: Set<HeroId>): boolean => {
    for (const id of pool) {
      if (visited.has(id) || !heroes[id].lanes.includes(seat.lane)) continue
      visited.add(id)
      const assigned = assignments.get(id)
      if (!assigned || assign(assigned, visited)) {
        assignments.set(id, seat)
        return true
      }
    }
    return false
  }
  for (const team of [0, 1] as const) {
    for (const at of LANES) {
      if (team === 0 && at === lane) continue
      if (!assign({ team, lane: at }, new Set())) return
    }
  }
  return [{ hero, lane, team: 0 }, ...Array.from(assignments, ([hero, seat]) => ({ hero, ...seat }))]
}

// Do not let the AI ban the last remaining answer to a contested position.
// A player ban on one of the three roamers can itself force a flex pick
// to roam. Never introduce an additional such restriction with the AI ban.
export function draftBans(seed: number, ban: HeroId, preferred: HeroId): [HeroId, HeroId] {
  for (const enemy of candidates(seed ^ 0xa651)) {
    if (enemy === ban || enemy === preferred) continue
    const removed: [HeroId, HeroId] = [ban, enemy]
    if (
      HERO_IDS.every(
        (id) =>
          removed.includes(id) ||
          heroes[id].lanes.every(
            (lane) => !matchSeats(seed, [ban], id, lane) || !!matchSeats(seed, removed, id, lane),
          ),
      )
    )
      return removed
  }
  throw Error('Roster cannot fill every position after bans')
}

// Leave the build unset until Game can see both teams and deal a bot style.
export function draftBot({ team, lane, hero }: Choice): PickConfig {
  const { build: _build, ...loadout } = defaults(hero)
  return {
    hero,
    team,
    lane,
    bot: true,
    name: heroes[hero].name[0],
    ...loadout,
    spell:
      lane === 'jungle' ? 'smite' : lane === 'roam' ? 'heal' : heroes[hero].range < 4 ? 'execute' : 'flash',
  }
}

export function rankPicks(seed: number, bans: readonly HeroId[], player: PickConfig): PickConfig[] {
  const picks = matchSeats(seed, bans, player.hero, player.lane)
  if (!picks) throw Error('Unavailable draft pick')
  return [{ ...player, team: 0, bot: false }, ...picks.slice(1).map(draftBot)]
}
