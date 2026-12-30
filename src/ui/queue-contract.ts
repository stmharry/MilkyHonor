import type { HeroId, Lane, Lang } from '../sim/types.ts'
import type { Preference, QueueMode, QueueParty, QueueReply } from '../net/queue-types.ts'
import type { Ladder, RankedStatus } from '../progression.ts'

export interface QueueChoices {
  primary: Preference
  secondary: Preference
  allowBots: boolean
}

export interface HubOptions {
  inviteCode?: string
  choices?: QueueChoices
  mode: QueueMode
  lang: Lang
  lane: Lane
  signedIn: boolean
  authEnabled: boolean
  portrait: (hero: HeroId) => string
  status: () => Promise<RankedStatus>
  leaderboard: () => Promise<Ladder>
  signIn: () => void
  practice: () => void
  resume: () => void
  find: (choices: QueueChoices) => void
  party: (choices: QueueChoices, code?: string) => void
  start: () => void
  cancel: () => void
  close: () => void
}

export interface HubView {
  dispose(): void
  party(info: QueueParty): void
  busy(active: boolean): void
  error(message: string): void
}

export interface PillOptions {
  lang: Lang
  cancel: () => void
  ready: (matchId: string, accept: boolean) => void
  chime: () => void
}

export interface PillView {
  update(message: Extract<QueueReply, { type: 'queue:status' | 'queue:found' }>): void
  dispose(): void
}

export interface LadderOptions {
  lang: Lang
  portrait: (hero: HeroId) => string
  load: () => Promise<Ladder>
}
