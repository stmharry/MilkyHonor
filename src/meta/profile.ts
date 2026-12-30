import { HERO_IDS, LOOK_SLOTS, RUNES } from '../sim/types.ts'
import type { Accessory, Frame, HeroId, Lane, Look, Mode, Rune, Words } from '../sim/types.ts'
import { copyLook, lookItems, sameLook, slotOf, validLook } from '../sim/looks.ts'
import { heroes } from '../sim/heroes.ts'
import { lanePresets } from '../sim/items/lane.ts'
import { buildPresets, items, recommended } from '../sim/items.ts'
import { isPremium, isReward, owns, prices, type Cosmetic } from './cosmetics.ts'
import { entitled } from './entitlements.ts'
import { report, type Report, type Standing } from './report.ts'
import type { GoldPoint } from '../broadcast/types.ts'
import type { MasteryGain } from '../career.ts'
import type { RankedChange } from '../progression.ts'

export { prices }
export type Loadout = Look & { build: string[]; runes: Rune[] }
export type SavedLoadout = Loadout & { preset?: number }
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
export type Receipt = Report & {
  match: Match
  gold?: readonly GoldPoint[]
  onlineId?: string
  resultKey?: string
  gain?: MasteryGain
  onlineChange?: RankedChange
}
export interface Save {
  version: 1
  coins: number
  stars: number
  protection: number
  owned: Cosmetic[]
  // An optional selection points to an arena-aware preset. The v1 build
  // remains the player's personal six slots and survives switching presets.
  heroes: Partial<Record<HeroId, SavedLoadout>>
  history: Match[]
}
export const SAVE_KEY = 'honor-of-milky.profile.v1'
export const MAX_BYTES = 65536
export const maxHistory = 20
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
const contains = <T extends string>(set: readonly T[], value: unknown): value is T =>
  set.some((item) => item === value)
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

// Only these seven items ever occupied the single accessory field in v1.
const legacyAccessories: readonly Accessory[] = ['frame', 'exam', 'shades', 'boba', 'chain', 'sticker', 'pacifier']
const optionalSlots = LOOK_SLOTS.filter((slot) => slot !== 'skin')
const optionalFields = [...optionalSlots, 'preset']

// Migrate only the freshly parsed JSON. No live data changes until the entire save passes.
function validateAndMigrate(v: unknown): v is Save {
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
    !owned.every((id) => typeof id === 'string' && Object.hasOwn(prices, id))
  )
    return false
  for (const [hero, g] of Object.entries(v.heroes)) {
    if (!contains(HERO_IDS, hero) || !object(g)) return false
    if (Object.hasOwn(g, 'accessory')) {
      if (!contains(legacyAccessories, g.accessory) || optionalSlots.some((slot) => Object.hasOwn(g, slot)))
        return false
      g[slotOf(g.accessory)] = g.accessory
      delete g.accessory
    }
    if (
      !exact(g, ['build', 'runes', 'skin', ...optionalFields.filter((k) => Object.hasOwn(g, k))]) ||
      (Object.hasOwn(g, 'preset') && !uint(g.preset, buildPresets(hero).length - 1)) ||
      !validBuild(g.build) ||
      !validRunes(g.runes) ||
      !validLook(g, hero) ||
      !owns(owned, g)
    )
      return false
  }
  return true
}

export function decode(raw: string): Save | undefined {
  if (typeof raw !== 'string' || raw.length > MAX_BYTES || new TextEncoder().encode(raw).byteLength > MAX_BYTES)
    return
  try {
    const data: unknown = JSON.parse(raw)
    if (validateAndMigrate(data)) return data
  } catch {
    /* Invalid JSON never touches live state. */
  }
}

function copySave(save: Save) {
  try {
    return decode(JSON.stringify(save))
  } catch {
    return undefined
  }
}

// Only per-account caches can carry previously granted items into offline play.
function readCache(key: string, raw: string) {
  const save = decode(raw)
  if (key !== SAVE_KEY || !save?.owned.some(isPremium)) return save
  return entitled(save, { coins: save.coins, owned: save.owned.filter((id) => !isPremium(id)) })
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
export class Profile {
  private data = initial()
  private guest?: Save
  private store?: Store
  private listeners = new Set<() => void>()
  private receipts = new WeakMap<Frame, Receipt>()
  managed = false
  status: 'saved' | 'memory' | 'corrupt' = 'saved'

  constructor(
    storage?: Store,
    private key: string = SAVE_KEY,
  ) {
    try {
      const store = storage ?? window.localStorage
      const raw = store.getItem(key)
      this.store = store
      if (raw !== null) {
        const loaded = readCache(key, raw)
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
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private write(notify = true) {
    if (this.store && this.status !== 'corrupt') {
      try {
        this.store.setItem(this.key, this.encode())
        this.status = 'saved'
      } catch {
        this.status = 'memory'
      }
    }
    if (notify) for (const listener of this.listeners) listener()
  }
  // A local import can carry preparations and practice progress. Only a cloud
  // response can change the active account's balance or unlocks.
  private canImport(next: Save) {
    const owned = this.managed ? this.data.owned : this.data.owned.filter(isPremium)
    const incoming = this.managed ? next.owned : next.owned.filter(isPremium)
    return (
      (!this.managed || next.coins === this.data.coins) &&
      incoming.length === owned.length &&
      incoming.every((id) => owned.includes(id))
    )
  }
  // Bind only after the destination is readable and any new cache has been seeded.
  switchCache(key: string, fallback?: Save): boolean {
    if (!this.store) return false
    try {
      const raw = this.store.getItem(key)
      const next = raw !== null ? readCache(key, raw) : fallback === undefined ? initial() : copySave(fallback)
      if (!next) return false
      if (raw === null && fallback && (next.owned.some(isPremium) || !this.canImport(next))) return false
      if (raw === null) this.store.setItem(key, JSON.stringify(next))
      if (key === SAVE_KEY) this.guest = undefined
      else if (this.key === SAVE_KEY) this.guest = this.data
      this.key = key
      this.data = next
      this.status = 'saved'
      return true
    } catch {
      return false
    }
  }
  resumeGuest() {
    if (this.switchCache(SAVE_KEY)) return true
    // Even if the guest key became unreadable mid-session, signing out
    // must detach all subsequent guest edits from the former account.
    this.key = SAVE_KEY
    this.data = this.guest ?? initial()
    this.guest = undefined
    this.status = 'corrupt'
    return false
  }
  acceptCloud(save: Save): boolean {
    if (this.status === 'corrupt') return false
    const next = copySave(save)
    if (!next) return false
    // The cache may have changed while the request was in flight.
    try {
      const raw = this.store?.getItem(this.key)
      if (raw != null && !decode(raw)) {
        this.status = 'corrupt'
        return false
      }
    } catch {
      return false
    }
    this.data = next
    this.write(false)
    return true
  }
  restore(raw: string) {
    const next = decode(raw)
    if (!next || !this.canImport(next)) return false
    const changed = this.encode() !== JSON.stringify(next)
    this.data = next
    this.status = 'memory'
    this.write(changed)
    return true
  }
  hasCustom(hero: HeroId) {
    const personal = this.data.heroes[hero]?.build
    if (!personal) return false
    const base = recommended(hero)
    return personal.some((id, i) => id !== base[i])
  }
  presetIndex(hero: HeroId) {
    return this.data.heroes[hero]?.preset ?? (this.hasCustom(hero) ? -1 : 0)
  }
  choosePreset(hero: HeroId, index: number) {
    if (index === -1 ? !this.hasCustom(hero) : !uint(index, buildPresets(hero).length - 1)) return false
    const entry: SavedLoadout = (this.data.heroes[hero] ??= defaults(hero))
    if ((entry.preset ?? -1) === index) return true
    if (index === -1) delete entry.preset
    else entry.preset = index
    this.write()
    return true
  }
  prepareRunes(hero: HeroId, runes: Rune[]) {
    if (!validRunes(runes)) return false
    const previous = this.data.heroes[hero]?.runes
    if (previous && runes.every((id, i) => id === previous[i])) return true
    const entry = (this.data.heroes[hero] ??= defaults(hero))
    entry.runes = [...runes]
    this.write()
    return true
  }
  loadout(hero: HeroId, mode: Mode = 'classic', lane?: Lane): Loadout {
    const g = this.data.heroes[hero] ?? defaults(hero)
    const index = this.presetIndex(hero)
    const build = index === -1 ? [...g.build] : lanePresets(hero, mode, lane)[index].build
    // Only the chosen items travel to the host. The preset selection is local.
    return { ...copyLook(g), build, runes: [...g.runes] }
  }
  prepare(hero: HeroId, build: string[], runes: Rune[]) {
    if (!validBuild(build) || !validRunes(runes)) return false
    const entry = this.data.heroes[hero]
    if (
      entry &&
      entry.preset === undefined &&
      build.every((id, i) => id === entry.build[i]) &&
      runes.every((id, i) => id === entry.runes[i])
    )
      return true
    this.data.heroes[hero] = { ...this.loadout(hero), build: [...build], runes: [...runes] }
    this.write()
    return true
  }
  private quote(look: Look, hero?: HeroId) {
    if (!validLook(look, hero)) return
    const outfit = copyLook(look)
    outfit.skin ??= 'classic'
    const missing = lookItems(outfit).filter((id) => !this.data.owned.includes(id))
    const cost = missing.some(isReward) ? Infinity : missing.reduce((sum, id) => sum + prices[id], 0)
    return { outfit, missing, cost }
  }
  cost(look: Look) {
    return this.quote(look)?.cost ?? Infinity
  }
  equip(hero: HeroId, look: Look) {
    const quote = this.quote(look, hero)
    if (!HERO_IDS.includes(hero) || !quote || quote.cost > this.data.coins) return false
    if (quote.missing.length && (this.managed || quote.missing.some(isPremium))) return false
    const previous = this.data.heroes[hero]
    if (previous && sameLook(previous, quote.outfit)) return true
    const entry = (this.data.heroes[hero] ??= defaults(hero))
    this.data.coins -= quote.cost
    this.data.owned.push(...quote.missing)
    for (const slot of optionalSlots) delete entry[slot]
    Object.assign(entry, quote.outfit)
    this.write()
    return true
  }

  /** Device-only daily awards never enter a managed player's cache. */
  creditGuest(amount: number) {
    if (this.key !== SAVE_KEY || !Number.isSafeInteger(amount) || amount <= 0) return 0
    const before = this.data.coins
    this.data.coins = Math.min(limit, before + amount)
    this.write()
    return this.data.coins - before
  }

  finish(frame: Frame, id: number, ranked: boolean, onlineId?: string): Receipt | undefined {
    const recorded = this.receipts.get(frame)
    if (recorded) return recorded
    const result = report(frame, id)
    if (!result) return
    const { mode, me, won, seconds } = result
    // The v1 history records only practice deltas. Online settlement is receipt-only.
    if (mode === 'aram' || onlineId !== undefined) ranked = false
    const { kills, deaths, assists } = me.score
    const s = this.data
    const shield = ranked && !won && s.stars > 0 && s.protection === 100
    const delta = !ranked ? 0 : won ? 1 : shield || !s.stars ? 0 : -1
    if (ranked) {
      s.stars = Math.min(limit, s.stars + delta)
      s.protection = shield ? 0 : Math.min(100, s.protection + (won ? 25 : 10))
    }
    const reward = won ? 100 : 50
    if (!this.managed) s.coins = Math.min(limit, s.coins + reward)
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
    const receipt: Receipt = { ...result, match }
    if (onlineId !== undefined) receipt.onlineId = onlineId
    this.receipts.set(frame, receipt)
    this.write()
    return receipt
  }
}
