import { ACCESSORIES, HERO_IDS, RUNES, SKINS } from '../sim/types.ts'
import type { Accessory, Frame, HeroId, Look, Mode, Rune, Skin, Words } from '../sim/types.ts'
import { heroes } from '../sim/heroes.ts'
import { items, recommended } from '../sim/items.ts'
import { report, type Report, type Standing } from './report.ts'

export type Loadout = Look & { build: string[]; runes: Rune[] }
export const ranks: Words[] = [
  ['青銅', 'Bronze', '青铜'],
  ['白銀', 'Silver', '白银'],
  ['黃金', 'Gold', '黄金'],
  ['鉑金', 'Platinum', '铂金'],
  ['鑽石', 'Diamond', '钻石'],
  ['星耀', 'Starlight', '星耀'],
  ['最強王者', 'Supreme King', '最强王者'],
]
export const tier = (stars: number) => Math.min(ranks.length - 1, Math.floor(stars / 5))
export const progress = (stars: number) => stars - tier(stars) * 5
export const prices: Record<Accessory | Skin, number> = {
  classic: 0,
  mint: 200,
  peach: 240,
  sky: 280,
  lilac: 320,
  frame: 100,
  exam: 120,
  shades: 140,
  boba: 160,
  chain: 180,
  sticker: 100,
  pacifier: 200,
}

export const presets: Rune[][] = [
  ['force', 'force', 'speed'],
  ['magic', 'magic', 'haste'],
  ['health', 'guard', 'guard'],
  ['speed', 'haste', 'health'],
]

export function defaults(hero: HeroId): Loadout {
  const { role, magic } = heroes[hero]
  const preset = role === 'tank' ? 2 : role === 'support' ? 3 : role === 'mage' || magic ? 1 : 0
  return { build: [...recommended(hero)], runes: [...presets[preset]], skin: 'classic' }
}

export interface Match {
  at: number
  hero: HeroId
  mode: Mode
  ranked: boolean
  won: boolean
  seconds: number
  kills: number
  deaths: number
  assists: number
  medal: Standing['medal']
  delta: number
  protected: boolean
  reward: number
}
export type Receipt = Report & { match: Match }
interface Save {
  version: 1
  coins: number
  stars: number
  protection: number
  owned: (Accessory | Skin)[]
  heroes: Partial<Record<HeroId, Loadout>>
  history: Match[]
}
export const SAVE_KEY = 'honor-of-milky.profile.v1'
export const MAX_BYTES = 65536
const maxHistory = 20
const limit = 1_000_000_000
const initial = (): Save => ({
  version: 1,
  coins: 180,
  stars: 0,
  protection: 50,
  owned: ['classic'],
  heroes: {},
  history: [],
})
const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
const exact = (obj: Record<string, unknown>, keys: string[]) =>
  Object.keys(obj).length === keys.length && keys.every((k) => Object.hasOwn(obj, k))
const uint = (n: unknown, max = limit) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max
// A completed build must fit the shop's unique equipment and active-item limits.
export function validBuild(v: unknown): v is string[] {
  if (!Array.isArray(v) || v.length !== 6) return false
  const used = new Set<string>()
  for (const id of v) {
    if (typeof id !== 'string' || !Object.hasOwn(items, id) || id === 'empty') return false
    const { group, active } = items[id]
    const keys: string[] = []
    if (active) keys.push('active')
    if (['boots', 'jungle', 'support'].includes(group)) keys.push(group)
    if (id === 'shell') keys.push(id)
    for (const key of keys) {
      if (used.has(key)) return false
      used.add(key)
    }
  }
  return true
}
const validRunes = (v: unknown): v is Rune[] =>
  Array.isArray(v) && v.length === 3 && [...v].every((id) => RUNES.includes(id))
const contains = (set: readonly string[], value: unknown) => typeof value === 'string' && set.includes(value)
function validMatch(m: unknown) {
  return (
    object(m) &&
    exact(m, [
      'at',
      'hero',
      'mode',
      'ranked',
      'won',
      'seconds',
      'kills',
      'deaths',
      'assists',
      'medal',
      'delta',
      'protected',
      'reward',
    ]) &&
    uint(m.at, 8.64e15) &&
    contains(HERO_IDS, m.hero) &&
    contains(['duel', 'classic', 'aram'], m.mode) &&
    typeof m.ranked === 'boolean' &&
    (m.mode !== 'aram' || !m.ranked) &&
    typeof m.won === 'boolean' &&
    uint(m.seconds) &&
    uint(m.kills) &&
    uint(m.deaths) &&
    uint(m.assists) &&
    (m.medal === '' || m.medal === (m.won ? 'MVP' : 'SVP')) &&
    typeof m.protected === 'boolean' &&
    (!m.protected || (m.ranked && !m.won && m.delta === 0)) &&
    (m.ranked ? (m.won ? m.delta === 1 : m.delta === 0 || m.delta === -1) : m.delta === 0) &&
    m.reward === (m.won ? 100 : 50)
  )
}

// Keep JSON as unknown until every field, including hero keys and equipped unlocks, is checked.
function valid(v: unknown): v is Save {
  if (
    !object(v) ||
    !exact(v, ['version', 'coins', 'stars', 'protection', 'owned', 'heroes', 'history']) ||
    v.version !== 1 ||
    !uint(v.coins) ||
    !uint(v.stars) ||
    !uint(v.protection, 100) ||
    !Array.isArray(v.history) ||
    v.history.length > maxHistory ||
    !v.history.every(validMatch) ||
    !object(v.heroes) ||
    !Array.isArray(v.owned)
  )
    return false
  const owned = v.owned
  if (
    !owned.includes('classic') ||
    new Set(owned).size !== owned.length ||
    !owned.every((id) => contains(SKINS, id) || contains(ACCESSORIES, id))
  )
    return false
  for (const [hero, g] of Object.entries(v.heroes)) {
    if (
      !contains(HERO_IDS, hero) ||
      !object(g) ||
      !exact(
        g,
        Object.hasOwn(g, 'accessory') ? ['build', 'runes', 'skin', 'accessory'] : ['build', 'runes', 'skin'],
      ) ||
      !validBuild(g.build) ||
      !validRunes(g.runes) ||
      !contains(SKINS, g.skin) ||
      !owned.includes(g.skin) ||
      ('accessory' in g && (!contains(ACCESSORIES, g.accessory) || !owned.includes(g.accessory)))
    )
      return false
  }
  return true
}

export function decode(raw: string): Save | undefined {
  if (raw.length > MAX_BYTES) return
  try {
    const data: unknown = JSON.parse(raw)
    if (valid(data)) return data
  } catch {
    /* Invalid JSON never touches live state. */
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
export class Profile {
  private data = initial()
  private store?: Store
  private receipts = new WeakMap<Frame, Receipt>()
  status: 'saved' | 'memory' | 'corrupt' = 'saved'

  constructor(storage?: Store) {
    try {
      this.store = storage ?? window.localStorage
      const raw = this.store.getItem(SAVE_KEY)
      if (raw !== null) {
        const loaded = decode(raw)
        if (loaded) this.data = loaded
        else this.status = 'corrupt'
      }
    } catch {
      this.status = 'memory'
    }
  }
  get save(): Readonly<Save> {
    return this.data
  }
  encode() {
    return JSON.stringify(this.data)
  }
  private write() {
    if (!this.store || this.status === 'corrupt') return
    try {
      this.store.setItem(SAVE_KEY, this.encode())
      this.status = 'saved'
    } catch {
      this.status = 'memory'
    }
  }
  restore(raw: string) {
    const next = decode(raw)
    if (!next) return false
    this.data = next
    this.status = 'memory'
    this.write()
    return true
  }
  loadout(hero: HeroId, mode: Mode = 'classic'): Loadout {
    const g = this.data.heroes[hero] ?? defaults(hero)
    // An untouched build follows the current arena even after an accessory
    // or Arcana edit has created the hero's save entry.
    const base = recommended(hero)
    const build = g.build.every((id, i) => id === base[i]) ? recommended(hero, mode) : [...g.build]
    return { ...g, build, runes: [...g.runes] }
  }
  prepare(hero: HeroId, build: string[], runes: Rune[]) {
    if (!validBuild(build) || !validRunes(runes)) return false
    this.data.heroes[hero] = { ...this.loadout(hero), build: [...build], runes: [...runes] }
    this.write()
    return true
  }
  cost(look: Look) {
    return [look.skin, look.accessory].reduce<number>(
      (sum, key) => sum + (key && !this.data.owned.includes(key) ? prices[key] : 0),
      0,
    )
  }
  equip(hero: HeroId, look: Look) {
    const { skin = 'classic', accessory } = look
    if (!SKINS.includes(skin) || (accessory !== undefined && !ACCESSORIES.includes(accessory))) return false
    const cost = this.cost(look)
    if (cost > this.data.coins) return false
    this.data.coins -= cost
    for (const id of [skin, accessory]) if (id && !this.data.owned.includes(id)) this.data.owned.push(id)
    const { build, runes } = this.loadout(hero)
    this.data.heroes[hero] = { build, runes, skin, ...(accessory ? { accessory } : {}) }
    this.write()
    return true
  }

  finish(frame: Frame, id: number, ranked: boolean): Receipt | undefined {
    const recorded = this.receipts.get(frame)
    if (recorded) return recorded
    const result = report(frame, id)
    if (!result) return
    const { mode, me, won, seconds } = result
    if (mode === 'aram') ranked = false
    const { kills, deaths, assists } = me.score
    const s = this.data
    const shield = ranked && !won && s.stars > 0 && s.protection === 100
    const delta = !ranked ? 0 : won ? 1 : shield || !s.stars ? 0 : -1
    if (ranked) {
      s.stars = Math.min(limit, s.stars + delta)
      s.protection = shield ? 0 : Math.min(100, s.protection + (won ? 25 : 10))
    }
    const reward = won ? 100 : 50
    s.coins = Math.min(limit, s.coins + reward)
    const match: Match = {
      at: Date.now(),
      hero: me.hero,
      mode,
      ranked,
      won,
      seconds,
      kills,
      deaths,
      assists,
      medal: me.medal,
      delta,
      protected: shield,
      reward,
    }
    s.history.unshift(match)
    if (s.history.length > maxHistory) s.history.pop()
    const receipt = { ...result, match }
    this.receipts.set(frame, receipt)
    this.write()
    return receipt
  }
}
