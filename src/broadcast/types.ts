import type { Frame, GameEvent, HeroId, Mode, Team } from '../sim/types.ts'
import type { Mood } from './voice-line.ts'

export type { Mood } from './voice-line.ts'

export type Delay = 0 | 10
export type Vision = 'full' | Team
export type CameraMode = 'auto' | 'free' | number // number = hero unit ID
export type Portrait = (id: HeroId) => string
export interface GoldPoint {
  time: number
  blue: number
  red: number
}
export interface Highlight extends GameEvent {
  solo?: boolean
  ambush?: boolean
  steal?: boolean
  swing?: number // signed blue minus red at lead changes
  comeback?: boolean
}
export interface Timeline {
  /** Shared only by spectators of this round. Independent of the gameplay seed. */
  seed?: number
  gold: GoldPoint[]
  events: Highlight[]
}
export interface Callout {
  topic?: string // local selection diagnostics, never a player-supplied label
  id: number
  time: number
  team: Team | 2
  title: string
  body: string
  // Spoken copy is separate from the searchable match ticker.
  spoken?: string
  mood?: Mood
  priority: number // 0-3, highest is most important
}
export interface Channel {
  code: string
  mode: Mode
  phase: 'lobby' | 'match' | 'finished'
  players: number
  locked?: boolean
}
export interface BroadcastState {
  code: string
  delay: Delay
  autoFollow: boolean
  vision: Vision
  camera: CameraMode
  voice: boolean
  voiceMode?: import('./speech.ts').SpeechMode
  speechAvailable: boolean
  connected: boolean
  calls: readonly Callout[] // oldest to newest
}
export interface BroadcastActions {
  exit(): void
  delay(value: Delay): void
  vision(value: Vision): void
  camera(value: CameraMode): void
  voice(value: boolean): void
  autoFollow(value: boolean): void
}
export interface BroadcastResult {
  code: string
  frame: Frame
  timeline: Timeline
  calls: readonly Callout[]
}

export function initialBroadcastState(): BroadcastState {
  return {
    camera: 'auto',
    vision: 'full',
    code: '',
    delay: 0,
    autoFollow: true,
    connected: false,
    voice: true,
    speechAvailable: false,
    calls: [],
  }
}
