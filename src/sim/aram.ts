import { heroes } from './heroes.ts'
import { HERO_IDS, LANES, type HeroId, type PickConfig, type Team } from './types.ts'

/** One independent shuffled bag per side. No replacement, no duplicate
 * teammates. Reserve all five hands before revealing a single die roll. */
export interface AramDeck {
  hands: HeroId[]
  bench: HeroId[]
  dice: number[]
  reserve: HeroId[]
}

export function dealAram(random: () => number): AramDeck {
  const bag = [...HERO_IDS]
  for (let i = bag.length - 1; i > 0; --i) {
    const j = Math.floor(random() * (i + 1))
    ;[bag[i], bag[j]] = [bag[j], bag[i]]
  }
  return { hands: bag.splice(0, 5), bench: [], dice: LANES.map(() => 2), reserve: bag }
}

/** Optimistic concurrency uses the current hand, not an index into a bench
 * that a teammate might have just changed. A rejected move spends nothing. */
export function changeAram(deck: AramDeck, slot: number, current: HeroId, hero?: HeroId): HeroId | undefined {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 5 || deck.hands[slot] !== current) return
  if (hero === undefined) {
    if (!deck.dice[slot] || !deck.reserve.length) return
    deck.dice[slot]--
    deck.bench.push(current)
    deck.hands[slot] = deck.reserve.pop()!
  } else {
    const index = deck.bench.indexOf(hero)
    if (index < 0) return
    deck.bench[index] = current
    deck.hands[slot] = hero
  }
  return deck.hands[slot]
}

/** Keep connected seats first in input order. Lane identifiers label slots
 * here, while all ten champions fight along the single middle road. */
export function aramRoster(
  decks: readonly [AramDeck, AramDeck],
  players: readonly PickConfig[],
): PickConfig[] {
  const picks = players.map((p) => {
    if (p.hero !== decks[p.team].hands[LANES.indexOf(p.lane)]) throw Error('Stale ARAM hand')
    return { ...p }
  })
  for (const team of [0, 1] as const satisfies readonly Team[]) {
    for (const [index, lane] of LANES.entries()) {
      if (picks.some((p) => p.team === team && p.lane === lane)) continue
      const hero = decks[team].hands[index]
      const info = heroes[hero]
      picks.push({
        team,
        lane,
        hero,
        bot: true,
        name: info.name[0],
        spell: info.lanes.includes('roam') ? 'heal' : info.range < 4 ? 'execute' : 'flash',
      })
    }
  }
  if (picks.length !== 10) throw Error('Duplicate ARAM seat')
  return picks
}
