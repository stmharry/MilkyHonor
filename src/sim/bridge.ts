import { CHOICE_SECONDS, augmentIds, augments, deal, has, stages, type Augment } from './augments.ts'
import { roll, type BotStyle } from './bots/style.ts'
import { items } from './items/catalog.ts'
import { heroes } from './heroes.ts'
import type { Game } from './game.ts'
import type { Context } from './kit.ts'
import type { Action, ClassId, Slot, Unit } from './types.ts'
import { award, refresh } from './units.ts'

// Choices are actions against a specific hand. A stale double tap must never
// select another card if two level thresholds are crossed in one fight.
export function choose(g: Game, u: Unit, action: Action) {
  const hand = u.offer
  const slot = action.slot
  if (
    g.world.mode !== 'aram' ||
    !u.augments ||
    !hand ||
    action.level !== hand.level ||
    (slot !== 0 && slot !== 1 && slot !== 2)
  )
    return
  const id = hand.choices[slot]
  delete u.offer
  u.augments = [...u.augments, id]
  if (id === 'goose') award(u, 500)
  refresh(u)
  g.event('effect', u, u, { tag: 'augment-' + id, radius: 2 })
}

const favorites: Readonly<Record<BotStyle['archetype'], readonly Augment[]>> = {
  brawler: ['shredder', 'colossus', 'last', 'blood', 'phantom'],
  guardian: ['frost', 'cheer', 'thorn', 'barrier', 'bunker'],
  splitter: ['goose', 'chain', 'tempo', 'hatter'],
  skirmisher: ['drift', 'micro', 'bomber', 'surge', 'refill'],
  tactician: ['fountain', 'overdrive', 'reload', 'comet'],
}

export function preferred(u: Unit, role: ClassId, style?: BotStyle): Slot {
  const cards = u.offer!.choices
  const fit = (id: Augment) => {
    const natural = augments[id].likes.includes(role) ? 4 : 0
    if (id === 'hatter' && u.hats) return 5 + u.hats
    // Gold hands often arrive while a bot is saving for its second item.
    // Only count the owner's current stats and near-term shopping plan.
    if (id === 'barrier') {
      if (u.stats.lifesteal || u.stats.spellVamp) return natural + 2
      const sustain = u.build
        .filter((item) => !u.items.includes(item))
        .slice(0, 2)
        .some((item) => {
          const bonus = items[item]?.bonus
          return bonus?.lifesteal || bonus?.spellVamp
        })
      return sustain ? natural : -1
    }
    if (id === 'fountain' && u.mp < u.stats.mp * 0.25) return 5
    if (id === 'surge' && u.stats.crit > 0.75) return 2
    return natural
  }
  const weight = (id: Augment) => {
    const base = fit(id)
    if (!style || base < 0) return base
    // Break ties by card, independent of both slot order and the deck RNG.
    // A growth specialist can invest in Hatter even before buying a hat.
    const bonus = favorites[style.archetype].includes(id) ? (id === 'hatter' ? 5 : 3) : 0
    return base + bonus + roll(style.key, 64, augmentIds.indexOf(id))
  }
  let best: Slot = 0
  for (const i of [1, 2] as const) if (weight(cards[i]) > weight(cards[best])) best = i
  return best
}

export function bridgeTurn(g: Game, u: Unit, seed: number, ai: boolean, style?: BotStyle) {
  const now = g.world.time
  const round = u.augments!.length
  const stage = stages[round]
  if (!stage || u.level < stage.level) return
  const hand = (u.offer ??= deal(seed, u.id, round, now))
  // An abandoned human seat keeps its hand until the original deadline.
  if (now < hand.until - (ai ? CHOICE_SECONDS - 1 : 0)) return
  const slot = preferred(u, heroes[u.hero!].role, ai ? style : undefined)
  choose(g, u, { type: 'augment', level: hand.level, slot })
}

export const bounty = (u: Unit, coins: number) => (has(u, 'goose') ? coins * 1.45 : coins)

export function reward(c: Context) {
  const u = c.self
  if (has(u, 'hatter')) {
    u.hats!++
    refresh(u)
    c.fx('cappa', u, 1.5)
  }
  if (has(u, 'refill') && u.hp > 0) {
    c.heal(u, 0.15 * u.stats.hp)
    for (const slot of [0, 1, 2] as Slot[]) {
      u.cd[slot] *= 0.5
      const key = 'readyAt' + slot
      if (u.state[key] > c.now) u.state[key] = c.now + 0.5 * (u.state[key] - c.now)
    }
  }
}

export function detonate(c: Context, victim: Unit) {
  if (!has(c.self, 'bomber')) return
  c.fx('augment-burst', victim, 4)
  for (const target of c.enemies(victim, 4))
    c.damage(target, victim.stats.hp * 0.18, { type: 'true', secondary: true, tag: 'augment-burst' })
}
