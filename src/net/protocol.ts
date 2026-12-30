import type { Frame, HeroId, Input, Mode, PickConfig } from '../sim/types.ts'
import type { Delta } from './delta.ts'
import type { Room, PartyRules } from './api.ts'
import type { Delay, Timeline } from '../broadcast/types.ts'
import type { QueueCommand, QueueReply } from './queue-types.ts'
import type { TeamUpdate, HonorsUpdate } from './team-play.ts'

// Protocol v19 requires 2.19.0 on both ends. Only low-rate control traffic is JSON.
export const VERSION = 19
export type Command =
  | QueueCommand
  | { type: 'spectate'; code?: string; delay?: Delay }
  | { type: 'create'; mode: Mode; pick: PickConfig; difficulty?: PartyRules['difficulty'] }
  | { type: 'battlefield'; mode: Mode }
  | { type: 'join'; code: string; pick: PickConfig }
  | { type: 'resume'; code: string; token: string }
  | { type: 'pick'; pick: PickConfig }
  | { type: 'aram'; current:HeroId; hero?:HeroId }
  | { type: 'ban'; hero: HeroId }
  | { type: 'rules'; rules: PartyRules }
  | { type: 'draft'; turn:number; hero:HeroId; pick?: PickConfig }
  | { type: 'rematch' | 'swap' | 'leave' }
  | { type: 'kick' | 'transfer'; key: string }
  | { type: 'shuffle' }
  | { type: 'nudge' }
  | { type: 'surrender'; round: number; yes: boolean; vote?: number }
  | { type: 'like'; round: number; target: number }
  | { type: 'boost'; enabled: boolean }
  | { type: 'ping'; nonce:number }
  // Only opt in after an advertised offer.
  | { type: 'ready'; ready: boolean; warmup?: true }
  | { type: 'start'; warmup?: true }
  | { type: 'loaded'; round: number }
  // Standalone signals, stickers and auto-emote preferences use the same acknowledgement.
  | { type: 'input'; seq: number; input: Input }

export type Failure =
  | 'invalid'
  | 'version'
  | 'not-found'
  | 'full'
  | 'started'
  | 'taken'
  | 'banned'
  | 'host'
  | 'not-ready'
  | 'rate'
  | 'expired'
  | 'offline'
export type BroadcastReply =
  | { type: 'watch'; delay: Delay; auto: boolean; room?: Room; booth?: string }
  | { type: 'broadcast'; code: string; frame: Frame; timeline: Timeline }
  | { type: 'broadcast-delta'; code: string; delta: Delta; add?: Timeline }
export type Reply =
  | QueueReply
  | BroadcastReply
  | TeamUpdate
  | HonorsUpdate
  | { type: 'nudge' | 'kicked' }
  | { type: 'hello'; ttsToken?: string }
  | { type: 'room'; room: Room; key: string; token?: string; warmup?: true }
  | { type: 'error'; code: Failure }
  | { type: 'frame'; ack: number; frame: Frame; id: number }
  | { type: 'delta'; ack: number; delta: Delta }
  | { type: 'alive' }
  | { type: 'pong'; nonce:number }

export { expand, type Delta, type UnitPatch } from './delta.ts'
export { Opcode, decodeCommand, decodeReply, encodeCommand, encodeReply, type Packet } from './binary.ts'
