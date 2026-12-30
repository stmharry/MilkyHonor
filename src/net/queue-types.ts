import type { Lane, PickConfig } from '../sim/types.ts'

export type QueueMode = 'ranked' | 'aram'
export type Preference = Lane | 'fill'
export interface QueueEntry {
  mode: QueueMode
  pick: PickConfig
  primary: Preference
  secondary: Preference
  allowBots: boolean
  /** Anonymous tab continuity for ARAM refusals and party regrouping. Never a sign-in credential. */
  guestKey?: string
}

export type QueueCommand =
  | ({ type: 'queue:join' } & QueueEntry)
  | ({ type: 'queue:party'; code?: string; regroup?: string } & QueueEntry)
  | { type: 'queue:start' }
  | { type: 'queue:cancel' }
  | { type: 'queue:ready'; matchId: string; accept: boolean }
  | { type: 'queue:resume' }

export type QueueIssue =
  'login' | 'cooldown' | 'active' | 'party' | 'full' | 'busy' | 'declined' | 'expired' | 'offline'
export interface QueueParty {
  type: 'queue:party'
  code: string
  mode: QueueMode
  leader: boolean
  members: string[]
}

export interface QueueStatus {
  type: 'queue:status'
  mode: QueueMode
  count: number
  elapsedMs: number
  priority?: true
}

export interface QueueFound {
  type: 'queue:found'
  matchId: string
  mode: QueueMode
  deadline: number
  remainingMs: number
  total: number
  accepted: number
  ready: boolean
}

export type QueueReply =
  | QueueParty
  | QueueStatus
  | QueueFound
  | { type: 'queue:error'; reason: QueueIssue; retryMs?: number }
  | { type: 'queue:cancelled' }

export function isQueueCommand(c: { type: string }): c is QueueCommand {
  return c.type.startsWith('queue:')
}
