import { HERO_IDS, type HeroId } from '../sim/types.ts'
import { defaults, maxHistory, type Match, type Save, type SavedLoadout } from './profile.ts'

function mergeLoadout(hero: HeroId, local: SavedLoadout, cloud: SavedLoadout) {
  const base = defaults(hero)
  const personal = local.build.some((id, i) => id !== base.build[i])
  if (!personal) local.build = cloud.build
  if (local.runes.every((id, i) => id === base.runes[i])) local.runes = cloud.runes

  // A saved personal build and the active arena preset are independent. A
  // default preset from the other device must not hide an active personal build.
  if (!local.preset && cloud.preset) local.preset = cloud.preset
  else if (!local.preset && !personal) {
    if (cloud.preset !== undefined) local.preset = cloud.preset
    else if (cloud.build.some((id, i) => id !== base.build[i])) delete local.preset
  }
  if (local.skin === 'classic') local.skin = cloud.skin
  if (cloud.head) local.head ??= cloud.head
  if (cloud.face) local.face ??= cloud.face
  if (cloud.back) local.back ??= cloud.back
}

function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function mergeSaves(local: Save, cloud: Save | null): Save {
  const merged = structuredClone(local)
  if (!cloud) return merged
  const other = structuredClone(cloud)
  merged.coins = Math.max(local.coins, cloud.coins)
  if (cloud.stars > local.stars || (cloud.stars === local.stars && cloud.protection > local.protection)) {
    merged.stars = cloud.stars
    merged.protection = cloud.protection
  }
  merged.owned = [...new Set([...local.owned, ...cloud.owned])]
  for (const hero of HERO_IDS) {
    const mine = merged.heroes[hero]
    const theirs = other.heroes[hero]
    if (!theirs) continue
    if (mine) mergeLoadout(hero, mine, theirs)
    else merged.heroes[hero] = theirs
  }
  const history = new Map<string, Match>()
  for (const match of [...merged.history, ...other.history]) {
    const key = [match.at, match.hero, match.mode].join('/')
    if (!history.has(key)) history.set(key, match)
  }
  merged.history = [...history.values()]
    .sort((a, b) => b.at - a.at || compare(a.hero, b.hero) || compare(a.mode, b.mode))
    .slice(0, maxHistory)
  return merged
}
