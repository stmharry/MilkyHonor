import { buildPresets, items, quickBuy, swapQuote } from '../items.ts'
import { heroes } from '../heroes.ts'
import { dist } from '../math.ts'
import { FOUNTAIN_RADIUS } from '../rules.ts'
import type { Action, Arena, Mode, PickConfig, Unit } from '../types.ts'
import type { Fight } from './abilities.ts'
import { health } from './strategy.ts'

const needsRestore = (v: Unit) => health(v) < 0.7 || v.mp < 0.3 * v.stats.mp

// Choose once at spawn from public hero/seat choices. Never consult opponents'
// Arcana, planned items or positions. A disconnected human keeps their plan.
export function botBuild(p: PickConfig, mode: Mode, roster: PickConfig[]) {
  const plans = buildPresets(p.hero, mode)
  const other = roster.filter(q => q.team !== p.team)
  const healing = other.some(q => q.hero === 'soy' || q.hero === 'bottle')
  const stealth = other.some(q => q.hero === 'tea' || q.hero === 'trickster')
  const sustain = p.hero === 'bottle' &&
    (mode === 'aram' || other.filter(q => heroes[q.hero].range > 4).length >= 3)
  const reveal = p.hero === 'trickster' && stealth
  const hunter = mode === 'classic' && p.lane === 'jungle'
  const roam = mode === 'classic' && p.lane === 'roam'
  const counters = healing && (mode === 'duel' || (mode === 'aram'
    ? heroes[p.hero].role === 'mage'
    : p.lane === 'mid' || p.lane === 'farm' && other.some(q => q.hero === 'bottle')))
  const choice = counters ? 2 : mode !== 'duel' && (sustain || reveal) ? 1 : 0
  // The bridge has no fountain healing. In a prolonged front-to-back fight
  // with no team healer, carry the vamp plan into the gold card choices.
  if (mode === 'aram' && !choice && ['fighter', 'mage', 'marksman'].includes(heroes[p.hero].role) &&
      !roster.some(q => q.team === p.team && (q.hero === 'soy' || q.hero === 'bottle')) &&
      other.filter(q => ['tank', 'fighter'].includes(heroes[q.hero].role)).length >= 2)
    return plans[3].build
  if (mode !== 'classic') return plans[choice].build

  const economy = (build: string[]) => build.map(id => items[id].group)
    .find(group => group === 'jungle' || group === 'support')
  const desired = hunter ? 'jungle' : roam ? 'support' : undefined
  const options = [plans[choice], ...plans].map(plan => plan.build)
  const match = options.find(build => economy(build) === desired)
  if (match) return match
  // A small hero pool or bans can force off-role seats. Start from the
  // economy-free duel plan, retaining boots and a single shared active.
  const lane = buildPresets(p.hero, 'duel')[choice].build
  if (!desired) return lane
  const opener = hunter ? (heroes[p.hero].magic ? 'runeblade' : 'juicer') : 'banner'
  const remove = items[lane[5]].group === 'boots' ? 4 : 5
  return [opener, ...lane.filter((_, i) => i !== remove)]
}

// A depleted shell occupies a real slot. At six items the usual recipe
// search cannot start the Preserver that replaces it in the build.
export function botPurchase(u: Unit, sale: boolean): Action | undefined {
  const index = u.items.indexOf('empty')
  if (index !== -1) {
    if (u.build.includes('shell') && !u.items.includes('preserve') && swapQuote(u, index, 'preserve', sale).ok)
      return { type: 'swap', index, from: 'empty', item: 'preserve' }
    return { type: 'sell', index }
  }
  const item = quickBuy(u, sale)[0]
  if (item) return { type: 'buy', item }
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
      return !retreat && health(u) >= 0.3 && target?.kind === 'hero' &&
        dist(u, target) <= u.stats.range + target.r &&
        a.bases.every((base) => dist(u, base) > FOUNTAIN_RADIUS)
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
