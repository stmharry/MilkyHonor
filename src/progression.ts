import type { HeroId, Mode } from './sim/types.ts'

/** Private cumulative results credited by the host, including unranked rooms. */
export interface OnlineProgress {
  matches: number
  wins: number
}

/** Online Season 1 has a separate ledger from the local practice rank in Save. */
export interface Ranked {
  season: 1
  stars: number
  protection: number
  mmr: number
  wins: number
  losses: number
  peakStars: number
  streak: number
  mvps: number
  activeMatchCode?: string
  cooldownUntil: number
}

export interface LadderRow {
  position: number
  name: string
  avatar: HeroId
  stars: number
  wins: number
  losses: number
  mvps: number
}

export interface Ladder {
  season: 1
  top: LadderRow[]
  me?: LadderRow
}

export interface RankedStatus {
  queues: { ranked: number; aram: number }
  ranked?: Ranked
  activeMatchCode?: string
}

export interface Claim {
  id: string
  at: number
  seconds: number
  mode: Mode
  hero: HeroId
  won: boolean
}

/** Internal host result. No route accepts these fields from a player. */
export interface Outcome {
  mode?: Mode
  takedowns?: number
  damage?: number
  towers?: number
  id: string
  won: boolean
  hero: HeroId
  name: string
  medal: '' | 'MVP' | 'SVP'
  ranked: boolean
  afk: boolean
  underdog: boolean
  opponentMmr: number
}

export interface RankedChange {
  id: string
  delta: number
  protected: boolean
  afk: boolean
  bonus: number
}
