import { heroes } from '../heroes.ts'
import type { HeroId, Lane, Mode } from '../types.ts'
import { items } from './catalog.ts'
import { buildPresets } from './presets.ts'

function economy(id: string) {
  const group = items[id].group
  return group === 'jungle' || group === 'support' ? group : undefined
}

// Passive upgrades leave the active button free for the hero's own kit.
function fallback(hero: HeroId, group: 'jungle' | 'support') {
  const { magic, role } = heroes[hero]
  if (group === 'support') return role === 'marksman' ? 'polar' : 'banner'
  if (role === 'tank') return 'churn'
  return magic ? 'runeblade' : 'juicer'
}

// When adding a seventh item, give up the first listed secondary piece
// present in this route. Keep the finisher, percentage penetration and active intact.
const flexible: Partial<Record<HeroId, string[]>> = {
  frog: ['wardblade', 'frostgrip', 'chin'],
  powder: ['foam', 'heart', 'axe'],
  bean: ['foam', 'spill', 'oven'],
  sigma: ['axe'],
  mouse: ['refill', 'shadow', 'volt'],
  rabbit: ['shadow', 'chin'],
  rooster: ['shadow', 'refill'],
  fish: ['boba', 'cap'],
  soy: ['ice', 'prophecy'],
  tea: ['fiery', 'prophecy', 'echo'],
  little: ['ice', 'echo'],
}

function insertOpener(hero: HeroId, build: string[], index: number, opener: string) {
  const middle = build.slice(1, -1)
  const spare = flexible[hero]?.find((id) => middle.includes(id))
  if (!spare) throw Error(`Missing lane substitution for ${hero} preset ${index}`)
  build.splice(build.indexOf(spare), 1)
  build.unshift(opener)

  // Boots follow the opener. Do not let it push the counter or first
  // recovery purchase past slot three.
  if (index === 2 || index === 3) {
    const core = build.findIndex((id) => {
      if (index === 2) return id === 'punish' || id === 'venom'
      const { lifesteal, spellVamp } = items[id].bonus
      return lifesteal || spellVamp
    })
    if (core > 2) build.splice(2, 0, ...build.splice(core, 1))
  }
}

// Order is saved in profiles. Adjust only stock plans, never a personal build.
export function lanePresets(hero: HeroId, mode: Mode, lane?: Lane): ReturnType<typeof buildPresets> {
  const plans = buildPresets(hero, mode)
  if (mode !== 'classic' || !lane) return plans

  const group = lane === 'jungle' ? 'jungle' : lane === 'roam' ? 'support' : undefined
  const native = plans.find(({ build }) => economy(build[0]) === group)
  const opener = group && (native?.build[0] ?? fallback(hero, group))
  let duel: ReturnType<typeof buildPresets> | undefined
  for (const [index, plan] of plans.entries()) {
    const current = economy(plan.build[0])
    if (current === group) continue
    if (!opener) {
      // Duel has the same four identities without economy items.
      duel ??= buildPresets(hero, 'duel')
      plan.build = duel[index].build
    } else if (current) {
      // Dog, Cat and Veil lose one of their two recovery items when
      // leaving the jungle. Trade their Axe for Drinker on the roam route.
      if (plan.build[0] === 'vampblade') plan.build = plan.build.map((id) => (id === 'axe' ? 'drinker' : id))
      plan.build[0] = opener
    } else {
      insertOpener(hero, plan.build, index, opener)
    }
  }
  return plans
}
