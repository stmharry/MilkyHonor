import type { QueueEntry, QueueMode } from '../src/net/queue-types.ts'
import type { Difficulty, Lane, Team } from '../src/sim/types.ts'
import type { Peer } from './rooms.ts'

export interface Entrant extends QueueEntry {
  peer: Peer
  accountId?: string
  mmr: number
  stars: number
}
export interface Ticket {
  members: Entrant[]
  since: number
  priority?: boolean
  party?: true
}
export interface Assignment extends Entrant {
  team: Team
  lane: Lane
}
export interface Pop {
  mode: QueueMode
  tickets: Ticket[]
  players: Assignment[]
  difficulty: Difficulty
}
export interface FoundMatch extends Pop {
  matchId: string
}
export interface Completion {
  id: string
  code: string
  queue?: QueueMode
  afk: ReadonlySet<number>
  ratings: ReadonlyMap<number, { stars: number; mmr: number }>
}
