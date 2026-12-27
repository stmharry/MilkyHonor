import { buildPresets, items, quickBuy, quote, swapQuote } from '../items.ts'
import { heroes } from '../heroes.ts'
import { dist } from '../math.ts'
import { FOUNTAIN_RADIUS } from '../rules.ts'
import type { Action, Arena, Mode, PickConfig, Unit } from '../types.ts'
import type { Fight } from './abilities.ts'
import { health } from './strategy.ts'
import { roll, type BotStyle } from './style.ts'

const needsRestore = (v: Unit) => health(v) < 0.7 || v.mp < 0.3 * v.stats.mp

// Preset indices mean standard, alternate, heal cut and high vamp in every mode.
function seatPlans(p: PickConfig, mode: Mode, vary: boolean) {
  const plans = buildPresets(p.hero, mode).map(({ build }, index) => ({ build, index }))
  if (mode !== 'classic') return plans
  const desired = p.lane === 'jungle' ? 'jungle' : p.lane === 'roam' ? 'support' : undefined
  const matching = plans.filter(({ build }) => {
    const group = items[build[0]].group
    return (group === 'jungle' || group === 'support' ? group : undefined) === desired
  })
  if (matching.length >= 2 || (!vary && matching.length)) return matching

  // A forced seat may have no native plan. Some junglers have just one.
  // Duel has no economy gear. Keep the native opener or add a passive one
  // so the hero can still use their own boots and shared active button.
  const fallback = desired === 'support' ? 'banner' : heroes[p.hero].magic ? 'runeblade' : 'juicer'
  const opener = matching[0]?.build[0] ?? fallback
  return buildPresets(p.hero, 'duel').map(({ build }, index) => {
    if (matching[0]?.index === index) return matching[0]
    if (desired) {
      build.splice(items[build[5]].group === 'boots' ? 4 : 5, 1)
      build.unshift(opener)
    }
    return { build, index }
  })
}

// Choose once at spawn from public hero/seat choices. Never consult opponents'
// Arcana, planned items or positions. A disconnected human keeps their plan.
export function botBuild(p: PickConfig, mode: Mode, roster: PickConfig[], style?: BotStyle) {
  if (p.build?.length) return [...p.build]
  const plans = seatPlans(p, mode, !!style)
  const other = roster.filter((q) => q.team !== p.team)
  const healing = other.some((q) => q.hero === 'soy' || q.hero === 'bottle')
  const stealth = other.some((q) => q.hero === 'tea' || q.hero === 'trickster')
  const sustain =
    p.hero === 'bottle' && (mode === 'aram' || other.filter((q) => heroes[q.hero].range > 4).length >= 3)
  const reveal = p.hero === 'trickster' && stealth
  const counters =
    healing &&
    (mode === 'duel' ||
      (mode === 'aram'
        ? heroes[p.hero].role === 'mage'
        : p.lane === 'mid' || (p.lane === 'farm' && other.some((q) => q.hero === 'bottle'))))
  let choice = counters ? 2 : mode !== 'duel' && (sustain || reveal) ? 1 : 0
  // The bridge has no fountain healing. In a prolonged front-to-back fight
  // with no team healer, carry the vamp plan into the gold card choices.
  if (
    mode === 'aram' &&
    !choice &&
    ['fighter', 'mage', 'marksman'].includes(heroes[p.hero].role) &&
    !roster.some((q) => q.team === p.team && (q.hero === 'soy' || q.hero === 'bottle')) &&
    other.filter((q) => ['tank', 'fighter'].includes(heroes[q.hero].role)).length >= 2
  )
    choice = 3

  const preferred = plans.find((plan) => plan.index === choice) ?? plans[0]
  if (!style) return preferred.build

  // Favor a split pusher's sustain and a skirmisher's alternate kit.
  // Avoid paying for heal cut in a draft without a healer.
  const weights = [4, 1 + 4 * style.roamBias, healing ? 2 : 0, 1 + 4 * style.splitBias]
  if (choice) weights[choice] += 7
  let draw = roll(style.key, 80) * plans.reduce((sum, plan) => sum + weights[plan.index], 0)
  const selected = plans.find((plan) => (draw -= weights[plan.index]) < 0) ?? preferred
  if (!choice || selected === preferred) return selected.build

  // Keep the counter online by slot three even when the bot prefers a
  // different finish. Fall back to the counter preset on a slot conflict.
  const build = [...preferred.build.slice(0, 3), ...selected.build.slice(3)]
  if (
    new Set(build).size !== 6 ||
    build.filter((id) => items[id].active).length > 1 ||
    build.filter((id) => items[id].group === 'boots').length !== 1
  )
    return preferred.build
  return build
}

// A depleted shell occupies a real slot. At six items the usual recipe
// search cannot start the Preserver that replaces it in the build.
export function botPurchase(u: Unit, sale: boolean, style?: BotStyle): Action | undefined {
  const index = u.items.indexOf('empty')
  if (index !== -1) {
    if (
      u.build.includes('shell') &&
      !u.items.includes('preserve') &&
      swapQuote(u, index, 'preserve', sale).ok
    )
      return { type: 'swap', index, from: 'empty', item: 'preserve' }
    return { type: 'sell', index }
  }
  const item = quickBuy(u, sale)[0]
  if (item) return { type: 'buy', item }
  // With no affordable component or combine, split pushers are more
  // likely to spend spare bridge gold on a first hat after four items.
  if (
    style &&
    u.hats === 0 &&
    u.build.length === 6 &&
    quote(u, 'cappa').ok &&
    u.build.slice(0, 4).every((id) => u.items.includes(id)) &&
    roll(style.key, 81) < style.splitBias * 0.5
  )
    return { type: 'buy', item: 'cappa' }
}

export function shouldActivate({ u, friends, foe, target, difficulty, retreat }: Fight, a: Arena): boolean {
  if (difficulty === 'novice' || u.activeCd > 0 || u.team === 2) return false
  const b = u.buffs
  if (b.stun || b.airborne || b.stasis || b.taunt || b.silence || b.root) return false

  const active = u.items.find((id) => items[id]?.active)
  if (!active) return false
  const near = !!foe && dist(u, foe) <= 10
  switch (active) {
    case 'sunbow': {
      // Open only on our chosen opponent. On retreat the speed helps
      // even when a team order has cleared the attack target.
      const rival = retreat ? foe : target
      return rival?.kind === 'hero' && dist(u, rival) <= u.stats.range + rival.r + 1.8
    }
    case 'bloodrage':
      // Spend HP only when we can trade immediately for the shield's short lifetime.
      return (
        !retreat &&
        health(u) >= 0.3 &&
        target?.kind === 'hero' &&
        dist(u, target) <= u.stats.range + target.r &&
        a.bases.every((base) => dist(u, base) > FOUNTAIN_RADIUS)
      )
    case 'spring': {
      if (a.mode !== 'aram' && dist(u, a.bases[u.team]) <= FOUNTAIN_RADIUS) return false
      if (needsRestore(u)) return true
      // Only the lowest health percentage gets the second pulse. A different
      // ally's empty mana bar shouldn't trigger it. The frame can hold a copy of u.
      let lowest: Unit | undefined
      for (const v of friends) {
        if (v.id === u.id || dist(u, v) > 8) continue
        if (!lowest || health(v) < health(lowest)) lowest = v
      }
      return !!lowest && needsRestore(lowest)
    }
    case 'mirror_eye':
      return (near && foe?.kind === 'hero') || (target?.kind === 'hero' && dist(u, target) <= 10)
    case 'horn':
      return near
    case 'bucket':
      return near && friends.some((v) => dist(u, v) <= 8 && health(v) < 0.65)
    case 'sky':
    case 'stasis':
      return near && health(u) < 0.5
    default:
      return false
  }
}
