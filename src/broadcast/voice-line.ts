import type { Lang } from '../sim/types.ts'

export const maxSpeechBytes = 2048
export const fightLimits = {
  clauses: 5,
  characters: 240,
  bytes: 768,
  windowMs: 850,
  idleMs: 1350,
  deadlineMs: 14_000,
} as const

export const moods = ['hype', 'shock', 'tense', 'playful', 'calm', 'analytic', 'dry', 'somber'] as const
export type Mood = (typeof moods)[number]

export type Speaker = 'lead' | 'cohost'

export function isSpeaker(value: unknown): value is Speaker {
  return value === 'lead' || value === 'cohost'
}

export function isMood(value: unknown): value is Mood {
  return typeof value === 'string' && moods.some((mood) => mood === value)
}

// Remove complete bracketed cues as well as unmatched delimiters. Keep the
// script's original punctuation unless a compatibility form hides markup.
export function withoutDirections(text: string) {
  const normalized = text.normalize('NFKC')
  return (/[<>\[\](){}]/u.test(normalized) ? normalized : text)
    .replace(/<[^<>]*>|\[[^\[\]]*\]|\([^()]*\)|\{[^{}]*\}/gu, '')
    .replace(/[<>\[\](){}]/gu, '')
}

// The browser sends plain copy only. The host alone chooses voice references,
// adds Fish direction tags or builds the Edge prosody options.
export function plainLine(text: string): string | undefined {
  if (text.length > 480 || [...text].length > 240 || /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(text)) return
  const line = text
    .normalize('NFC')
    .replace(/\p{Cf}/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
  const check = line.normalize('NFKC')
  if (/[<>\[\](){}]|[a-f\d]{32}/iu.test(check) || !/[\p{L}\p{N}]/u.test(line)) return
  return line
}

const deliveryCues = ['whisper', 'deadpan', 'amused', 'urgent', 'gasp', 'cheer', 'sigh', 'fast'] as const
export type DeliveryCue = (typeof deliveryCues)[number]
export interface VoiceClause {
  text: string
  mood: Mood
  cue?: DeliveryCue
}

export function isDeliveryCue(value: unknown): value is DeliveryCue {
  return deliveryCues.some((cue) => cue === value)
}

// Only read own data properties, just as they would arrive in JSON.
function field(value: object, key: PropertyKey): unknown {
  return Object.getOwnPropertyDescriptor(value, key)?.value
}

export function readClause(value: unknown): VoiceClause | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return
  if (Reflect.ownKeys(value).some((key) => key !== 'text' && key !== 'mood' && key !== 'cue')) return
  const raw = field(value, 'text')
  const mood = field(value, 'mood')
  const text = typeof raw === 'string' && plainLine(raw)
  if (!text || !isMood(mood)) return
  if (!Object.hasOwn(value, 'cue')) return { text, mood }
  const cue = field(value, 'cue')
  if (isDeliveryCue(cue)) return { text, mood, cue }
}

export function joinClauses(lang: Lang, clauses: readonly VoiceClause[]): string {
  let line = ''
  for (const { text } of clauses) {
    const boundary = /[\p{Script=Latin}0-9]\p{M}*$/u.test(line) && /^[\p{Script=Latin}0-9]/u.test(text)
    if (line && (lang === 'en' || boundary)) line += ' '
    line += text
  }
  return line
}

export function readClauses(lang: Lang, value: unknown, text?: unknown): VoiceClause[] | undefined {
  if (!Array.isArray(value) || value.length < 2 || value.length > 3) return
  // Dense indices and the built-in length are the only allowed array properties.
  if (Reflect.ownKeys(value).length !== value.length + 1) return
  const clauses: VoiceClause[] = []
  for (let i = 0; i < value.length; i++) {
    const clause = readClause(field(value, i))
    if (!clause) return
    clauses.push(clause)
  }
  const joined = joinClauses(lang, clauses)
  if (plainLine(joined) !== joined) return
  if (text !== undefined && (typeof text !== 'string' || plainLine(text) !== joined)) return
  return clauses
}
