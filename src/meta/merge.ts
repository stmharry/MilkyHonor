import { HERO_IDS, LOOK_SLOTS, type HeroId } from '../sim/types.ts'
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
  for (const slot of LOOK_SLOTS) {
    const item = cloud[slot]
    if (item && (!local[slot] || local[slot] === 'classic')) Object.assign(local, { [slot]: item })
  }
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
  merged.history = mergeHistory(merged.history, other.history)
  return merged
}

function mergeHistory(local: Match[], cloud: Match[]) {
  const history = new Map<string, Match>()
  for (const match of [...local, ...cloud]) {
    const key = [match.at, match.hero, match.mode].join('/')
    if (!history.has(key)) history.set(key, match)
  }
  return [...history.values()]
    .sort((a, b) => b.at - a.at || compare(a.hero, b.hero) || compare(a.mode, b.mode))
    .slice(0, maxHistory)
}

// Replay only changes since the shared save. Choosing a default preset, clearing
// an accessory and losing practice stars are all intentional edits.
export function rebaseSave(local: Save, base: Save, cloud: Save): Save {
  const merged = structuredClone(cloud)
  if (local.stars !== base.stars || local.protection !== base.protection) {
    merged.stars = local.stars
    merged.protection = local.protection
  }
  for (const hero of HERO_IDS) {
    const mine = local.heroes[hero]
    const before = base.heroes[hero]
    if (JSON.stringify(mine) === JSON.stringify(before)) continue
    if (!mine) {
      delete merged.heroes[hero]
      continue
    }
    const prior: SavedLoadout = before ?? defaults(hero)
    const next: SavedLoadout = (merged.heroes[hero] ??= defaults(hero))
    for (const key of ['build', 'runes', 'preset'] as const) {
      if (JSON.stringify(mine[key]) === JSON.stringify(prior[key])) continue
      if (mine[key] === undefined) delete next[key]
      else Object.assign(next, { [key]: structuredClone(mine[key]) })
    }
    for (const slot of LOOK_SLOTS) {
      const item = mine[slot]
      if (item === prior[slot]) continue
      // A v1 save may omit the default recall. Don't replay that as a reset.
      if (slot === 'recall' && (item ?? 'classic') === (prior.recall ?? 'classic')) continue
      if (!item) delete next[slot]
      else if (cloud.owned.includes(item)) Object.assign(next, { [slot]: item })
    }
  }
  if (JSON.stringify(local.history) !== JSON.stringify(base.history)) {
    const mine = structuredClone(local.history)
    merged.history =
      JSON.stringify(cloud.history) === JSON.stringify(base.history)
        ? mine
        : mergeHistory(mine, merged.history)
  }
  return merged
}
