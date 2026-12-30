import { HERO_IDS, type HeroId, type Mode } from './sim/types.ts'

export type MasteryLevel = 1 | 2 | 3 | 4
const floors = [0, 100, 350, 900]
const maxXp = 1_000_000_000
const maxDay = 100_000_000 // Last UTC day representable by a JavaScript timestamp.

export function masteryLevel(xp: number): MasteryLevel {
  return xp >= floors[3] ? 4 : xp >= floors[2] ? 3 : xp >= floors[1] ? 2 : 1
}

export function masteryProgress(xp: number) {
  const level = masteryLevel(xp)
  const floor = floors[level - 1]
  const next = level === 4 ? null : floors[level]
  const fraction = next === null ? 1 : (Math.max(0, xp) - floor) / (next - floor)
  return { level, floor, next, fraction }
}

export type MissionId = 'play' | 'win' | 'takedowns' | 'damage' | 'towers' | 'medal' | 'aram'

export interface Mission {
  id: MissionId
  target: number
  coins: number
}

export const FIRST_WIN_COINS = 80
const missions: Mission[] = [
  { id: 'play', target: 1, coins: 20 },
  { id: 'win', target: 1, coins: 40 },
  { id: 'damage', target: 10_000, coins: 30 },
  { id: 'takedowns', target: 10, coins: 30 },
  { id: 'towers', target: 2, coins: 30 },
  { id: 'aram', target: 1, coins: 30 },
  { id: 'medal', target: 1, coins: 40 },
]

export function isMissionId(raw: unknown): raw is MissionId {
  return missions.some(({ id }) => id === raw)
}

export function utcDay(now: number): number {
  return Math.floor(now / 86_400_000)
}

export function dailyMissions(day: number): Mission[] {
  // Each goal appears three times a week and shares a day with every other goal once.
  const start = ((day % 7) + 7) % 7
  return [0, 1, 3].map((offset) => ({ ...missions[(start + offset) % 7] }))
}

export interface Daily {
  day: number
  firstWin: boolean
  progress: Partial<Record<MissionId, number>>
  claimed: MissionId[]
}

export interface Career {
  daily: Daily
  mastery: Partial<Record<HeroId, number>>
}

export interface CareerResult {
  hero: HeroId
  mode: Mode
  won: boolean
  medal: '' | 'MVP' | 'SVP'
  takedowns: number
  damage: number
  towers: number
}

export interface MasteryGain {
  hero: HeroId
  before: number
  after: number
  firstWin: number
}

function freshDaily(day: number): Daily {
  return { day, firstWin: false, progress: {}, claimed: [] }
}

export function freshCareer(now: number): Career {
  return { daily: freshDaily(utcDay(now)), mastery: {} }
}

function record(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && Object.getPrototypeOf(raw) === Object.prototype
}

function exact(raw: Record<string, unknown>, keys: string[]) {
  return Object.keys(raw).length === keys.length && keys.every((key) => Object.hasOwn(raw, key))
}

function count(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
}

/** Validate persisted state against the schedule for its saved day, even after midnight. */
export function isCareer(raw: unknown): raw is Career {
  if (!record(raw) || !exact(raw, ['daily', 'mastery'])) return false
  const { daily, mastery } = raw
  if (!record(mastery) || !record(daily) || !exact(daily, ['day', 'firstWin', 'progress', 'claimed']))
    return false
  for (const [hero, xp] of Object.entries(mastery)) {
    if (!HERO_IDS.some((id) => id === hero) || !count(xp, maxXp)) return false
  }
  const { day, firstWin, progress, claimed } = daily
  if (!count(day, maxDay) || typeof firstWin !== 'boolean' || !record(progress) || !Array.isArray(claimed))
    return false
  const goals = dailyMissions(day)
  for (const [id, value] of Object.entries(progress)) {
    const goal = goals.find((g) => g.id === id)
    if (!goal || !count(value, goal.target)) return false
  }
  if (goals.some((g) => g.id === 'win') && firstWin !== (progress.win === 1)) return false
  if (claimed.length > goals.length || new Set(claimed).size !== claimed.length) return false
  for (const id of claimed) {
    const goal = goals.find((g) => g.id === id)
    if (!goal || progress[goal.id] !== goal.target) return false
  }
  return true
}

export function rollCareer(c: Career, now: number): boolean {
  const day = utcDay(now)
  if (!count(day, maxDay) || day <= c.daily.day) return false
  c.daily = freshDaily(day)
  return true
}

/** Call once per eligible result. A backwards clock can grant XP but cannot earn daily rewards. */
export function advanceCareer(c: Career, result: CareerResult, now: number): MasteryGain {
  rollCareer(c, now)
  const { hero, won, medal } = result
  const before = c.mastery[hero] ?? 0
  const after = Math.min(maxXp, before + 40 + (won ? 20 : 0) + (medal ? 20 : 0))
  c.mastery[hero] = after
  const daily = c.daily
  if (daily.day !== utcDay(now)) return { hero, before, after, firstWin: 0 }

  const firstWin = won && !daily.firstWin ? FIRST_WIN_COINS : 0
  daily.firstWin ||= won
  const increments: Record<MissionId, number> = {
    play: 1,
    win: Number(won),
    takedowns: result.takedowns,
    damage: result.damage,
    towers: result.towers,
    medal: medal ? 1 : 0,
    aram: Number(result.mode === 'aram'),
  }
  for (const { id, target } of dailyMissions(daily.day)) {
    const amount = Math.floor(increments[id])
    if (amount > 0 && Number.isFinite(amount)) {
      daily.progress[id] = Math.min(target, (daily.progress[id] ?? 0) + amount)
    }
  }
  return { hero, before, after, firstWin }
}

export function claimMission(c: Career, day: number, id: MissionId, now: number): number {
  rollCareer(c, now)
  const daily = c.daily
  if (day !== daily.day || day !== utcDay(now) || daily.claimed.includes(id)) return 0
  const goal = dailyMissions(day).find((g) => g.id === id)
  if (!goal || daily.progress[id] !== goal.target) return 0
  daily.claimed.push(id)
  return goal.coins
}

/** One private receipt, used only for the result screen of this exact match. */
export type MasteryReceipt = MasteryGain & { id: string }

export function isMasteryReceipt(value: unknown, career?: Career): value is MasteryReceipt {
  if (!career || !record(value) || !exact(value, ['id', 'hero', 'before', 'after', 'firstWin'])) return false
  const { id, hero, before, after, firstWin } = value
  return (
    typeof id === 'string' && /^[a-zA-Z0-9_-]{16,64}$/.test(id) &&
    HERO_IDS.some((h) => h === hero && career.mastery[h] === after) &&
    count(before, maxXp) && count(after, maxXp) &&
    [40, 60, 80].some((n) => Math.min(maxXp, before + n) === after) &&
    count(firstWin, FIRST_WIN_COINS)
  )
}
