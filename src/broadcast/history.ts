import type { HeroId, Mode, Team } from '../sim/types.ts'
import type { ReportLog } from './report-data.ts'

// A final scoreboard and its public timeline. Never store a room code, seat
// identifier, live frame, chat, token, loadout plan, or speech provider data.
export type SavedPlayer = ReportLog['players'][number] & { human: boolean }
export type Moment = {
  id: number
  time: number
  team: Team
  kind: 'kill' | 'tower' | 'tyrant' | 'overlord' | 'shrine' | 'end'
  // Offsets into this report's players. A tower or minion has no player.
  actor: number | null
  victim: number | null
  first: boolean
  ace: boolean
  steal: boolean
  multi: number
}

export interface SavedMatch extends Omit<ReportLog, 'calls' | 'players'> {
  id: string
  endedAt: number // Unix milliseconds
  players: SavedPlayer[]
  moments: Moment[]
}

export interface HistoryRow {
  id: string
  endedAt: number
  mode: Mode
  seconds: number
  winner: Team
  kills: { blue: number; red: number }
  mvp: { name: string; hero: HeroId; human: boolean } | null
}
export type HistoryList = { matches: HistoryRow[] }

export interface PartyPlayer {
  name: string
  hero: HeroId // last played
  games: number
  wins: number
  mvps: number
  svps: number
  kills: number
  deaths: number
  assists: number
  damage: number
  bestKills: number
  bestDamage: number
  bestMulti: number
  pentas: number
  lastMatch: string
  killsMatch: string
  damageMatch: string
}
export interface Feat {
  matchId: string
  at: number // game seconds
  endedAt: number
  name: string
  hero: HeroId
  multi: number
}
export interface PartyBoard {
  since: number // start of the party day in Unix milliseconds on the host
  until: number
  games: number
  players: PartyPlayer[]
  feats: Feat[]
}
