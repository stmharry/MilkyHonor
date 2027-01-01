import type { Assignment, FoundMatch } from '../server/matched.ts'
import type { QueueRanked, QueueState } from '../server/queue.ts'
import type { QueueCommand, QueueMode } from '../src/net/queue-types.ts'

export interface QueuePeer {
  id: string
  accountId?: string
  handle?: string
}

export type QueueAction =
  | {
      type: 'command'
      peer: string
      command: Exclude<QueueCommand, { type: 'queue:resume' }>
      ranked?: QueueRanked
      strike?: { expires: number; until: number }
    }
  | { type: 'tick' }
  | { type: 'disconnect'; peer: string }
  | { type: 'complete'; matchId: string }
  | { type: 'rename'; accountId: string; handle: string }
  | { type: 'adopt'; state: QueueState }

export interface QueueRequest {
  id: string
  action: QueueAction
  peers: QueuePeer[]
  blockedCodes?: string[]
}

export interface QueueLink {
  peer: string
  identity?: string
  party?: string
  invite?: { key: string; destination: { kind: 'party'; code: string; mode: QueueMode } }
}

export interface QueueView {
  links: QueueLink[]
  counts: { ranked: number; aram: number }
  next: number | null
  previous: string[]
  strikes: { identity: string; expires: number; until: number }[]
}

export interface QueueMatch extends Pick<FoundMatch, 'mode' | 'difficulty' | 'matchId'> {
  players: (Omit<Assignment, 'peer'> & { peer: string })[]
  parties: string[][]
}

export interface QueueResult {
  view: QueueView
  replies: { peer: string; message: string }[]
  matches: QueueMatch[]
  penalties: { accountId: string; until: number }[]
}
