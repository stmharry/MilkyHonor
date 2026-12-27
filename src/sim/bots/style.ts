import { heroes } from '../heroes.ts'
import { clamp } from '../math.ts'
import type { ClassId, Lane, Mode, Unit } from '../types.ts'

const styles = ['brawler', 'guardian', 'splitter', 'skirmisher', 'tactician'] as const
type Archetype = (typeof styles)[number]

export interface BotStyle {
  readonly key: number
  readonly archetype: Archetype
  readonly aggression: number
  readonly caution: number
  readonly defenseDuty: number
  readonly roamBias: number
  readonly splitBias: number
  readonly objectiveBias: number
  readonly strafePreference: 1 | -1
  readonly cadenceJitter: number
}

// Stable samples by purpose. Adding a decision never advances another bot's
// sequence or the game's combat, draft or augment RNG.
function mix(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) >>> 0
}

export const roll = (key: number, salt: number, index = 0) =>
  mix(key ^ Math.imul(salt, 0x9e3779b1) ^ Math.imul(index, 0x85ebca6b)) / 0x100000000

// Interpolate neighboring windows. The offset keeps even regular patrols
// on different clocks. The value and its slope agree across each boundary.
export function pulse(style: BotStyle, time: number, seconds: number, salt: number) {
  const clock = time / seconds + roll(style.key, salt, -1)
  const i = Math.floor(clock)
  const t = clock - i
  const from = roll(style.key, salt, i)
  return 2 * (from + (roll(style.key, salt, i + 1) - from) * t * t * (3 - 2 * t)) - 1
}

const affinity: Record<ClassId, readonly Archetype[]> = {
  fighter: ['brawler', 'splitter'],
  tank: ['guardian', 'brawler'],
  assassin: ['skirmisher', 'brawler'],
  mage: ['tactician', 'guardian'],
  marksman: ['splitter', 'tactician'],
  support: ['guardian', 'skirmisher'],
}
const seat: Record<Lane, Archetype> = {
  clash: 'splitter',
  farm: 'brawler',
  jungle: 'skirmisher',
  mid: 'tactician',
  roam: 'guardian',
}

// Sample without replacement in a seeded order, independent of who is asked
// to think first. Every class can draw every style, including in a mirror.
export function draftStyles(seed: number, mode: Mode, allies: Unit[]) {
  const order = allies.map((u) => ({
    u,
    key: mix(seed ^ Math.imul(u.id, 0x9e3779b1) ^ Math.imul(u.team + 1, 0x27d4eb2d)),
  }))
  order.sort((a, b) => roll(a.key, 1) - roll(b.key, 1) || a.u.id - b.u.id)
  const remaining = [...styles]
  const result = new Map<number, BotStyle>()
  for (const { u, key } of order) {
    const role = heroes[u.hero!].role
    const weights = remaining.map(
      (style) =>
        1 + Number(affinity[role].includes(style)) + Number(mode === 'classic' && seat[u.lane] === style),
    )
    let draw = roll(key, 2) * weights.reduce((n, w) => n + w, 0)
    const index = weights.findIndex((w) => (draw -= w) < 0)
    const [archetype] = remaining.splice(index, 1)
    const trait = (salt: number, bias: number) => clamp(bias + (roll(key, salt) - 0.5) * 0.32, 0, 1)
    const brawl = archetype === 'brawler',
      guard = archetype === 'guardian'
    const split = archetype === 'splitter',
      roam = archetype === 'skirmisher'
    const group = archetype === 'tactician'
    result.set(u.id, {
      key,
      archetype,
      aggression: trait(3, brawl ? 0.88 : roam ? 0.72 : guard ? 0.24 : 0.48),
      caution: trait(4, guard ? 0.84 : brawl ? 0.2 : roam ? 0.36 : 0.6),
      defenseDuty: trait(5, guard ? 0.94 : split ? 0.16 : group ? 0.64 : 0.46),
      roamBias: trait(6, roam ? 0.94 : brawl ? 0.59 : split ? 0.21 : 0.42),
      splitBias: trait(7, split ? 0.94 : guard || group ? 0.15 : 0.45),
      objectiveBias: trait(8, group ? 0.94 : split ? 0.25 : roam ? 0.62 : 0.46),
      strafePreference: roll(key, 9) < 0.5 ? -1 : 1,
      cadenceJitter: roll(key, 10),
    })
  }
  return result
}
