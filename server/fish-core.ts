import {
  joinClauses,
  readClause,
  readClauses,
  withoutDirections,
  type DeliveryCue,
  type Mood,
  type Speaker,
  type VoiceClause,
} from '../src/broadcast/voice-line.ts'
import type { Lang } from '../src/sim/types.ts'
import { fishVoice, voiceLabel, type FishConfig } from './voice-config.ts'
import { FishBudgetExceeded } from './fish-budget.ts'
import {
  FishResponseError,
  streamFish,
  type ConnectFish,
  type FishFeed,
  type FishPool,
} from './fish-stream.ts'
import { validFishMp3 } from './fish-mp3.ts'
import { fishText } from './fish-text.ts'

const endpoint = 'https://api.fish.audio/v1/tts'
const maxBytes = 512 * 1024
const blockedMs = 5 * 60_000
const blocked = (status: number) => status === 401 || status === 402 || status === 403

export { FishResponseError }
export class SpeechTimeout extends Error {}

function fishIdentity(model: string, ref?: string) {
  return 'fish:' + model + ':' + (ref?.toLowerCase() ?? '')
}

const delivery = {
  hype: {
    inline: '[excited]',
    s1: ['(excited)', '(cheering)'],
    tags: ['[excited][cheering]', '[cheering]', '[excited]'],
    temperature: 0.82,
    top_p: 0.88,
    speed: 1.12,
  },
  shock: {
    inline: '[surprised]',
    s1: ['(surprised)', '(excited)'],
    tags: ['[surprised][excited]', '[excited]', '[surprised][cheering]'],
    temperature: 0.82,
    top_p: 0.88,
    speed: 1.08,
  },
  tense: {
    inline: '[focused]',
    s1: ['(focused)', '(suspenseful)'],
    tags: ['[focused][suspenseful]', '[focused][urgent]', '[focused]'],
    temperature: 0.78,
    top_p: 0.86,
    speed: 1.04,
  },
  playful: {
    inline: '[playful]',
    s1: ['(amused)', '(playful)'],
    tags: ['[amused][warm]', '[playful][amused]', '[playful]'],
    temperature: 0.83,
    top_p: 0.88,
    speed: 1,
  },
  calm: {
    inline: '[warm]',
    s1: ['(relaxed)', '(warm)'],
    tags: ['[warm][conversational]', '[warm][relaxed]', '[conversational]'],
    temperature: 0.74,
    top_p: 0.85,
    speed: 0.95,
  },
  analytic: {
    inline: '[measured]',
    s1: ['(thoughtful)', '(measured)'],
    tags: ['[measured][thoughtful]', '[calm][thoughtful]', '[measured][conversational]'],
    temperature: 0.72,
    top_p: 0.85,
    speed: 0.96,
  },
  dry: {
    inline: '[deadpan]',
    s1: ['(deadpan)', '(amused)'],
    tags: ['[deadpan][amused]', '[deadpan][relaxed]', '[dry][amused]'],
    temperature: 0.76,
    top_p: 0.86,
    speed: 0.96,
  },
  somber: {
    inline: '[soft]',
    s1: ['(soft)', '(reflective)'],
    tags: ['[soft][reflective]', '[sighing][reflective]', '[soft][empathetic]'],
    temperature: 0.7,
    top_p: 0.84,
    speed: 0.92,
  },
}

const cues = {
  whisper: '[whispering]',
  deadpan: '[deadpan]',
  amused: '[amused]',
  urgent: '[urgent]',
  gasp: '[gasp]',
  cheer: '[cheering]',
  sigh: '[sighing]',
  fast: '[fast]',
} satisfies Record<DeliveryCue, string>

// Keep authored beats stable across HTTP, live and replay. Normalize the copy
// separately so the converter never processes a direction or crosses a beat.
function directedClause({ mood, cue, text }: VoiceClause) {
  const { inline } = delivery[mood]
  const accent = cue && cues[cue]
  return inline + (accent && accent !== inline ? accent : '') + ' ' + fishText(text)
}

// Read in chunks even when Content-Length is absent or refers to a compressed
// transfer. Stop reading as soon as a clip could no longer fit in the cache.
export async function readFishAudio(response: Response, signal: AbortSignal) {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  const length = Number(response.headers.get('content-length'))
  if (
    response.status !== 200 ||
    !response.body ||
    length > maxBytes ||
    (type && !['audio/mpeg', 'audio/mp3', 'application/octet-stream'].includes(type))
  ) {
    void response.body?.cancel().catch(() => {})
    return
  }
  const reader = response.body.getReader()
  const cancel = () => void reader.cancel().catch(() => {})
  signal.addEventListener('abort', cancel, { once: true })
  const parts: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) return
      if (value.byteLength) parts.push(value)
    }
    if (length && !response.headers.has('content-encoding') && total !== length) return
    const bytes = Buffer.concat(parts, total)
    if (validFishMp3(bytes)) return bytes
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}

export interface SpeechBudget {
  charge(spoken: string, slots: number, signal: AbortSignal): void | Promise<void>
  available?(signal: AbortSignal): Promise<boolean>
  outcome?(kind: 'blocked' | 'transient' | 'success', startedAt: number): void
}

// Keep credentials out of enumerable state, cache keys, errors and client headers.
// No network calls are made until a voice-enabled spectator requests a line.
export class FishAudio {
  readonly #config: FishConfig
  readonly #budget: SpeechBudget
  readonly #connect?: ConnectFish
  readonly #sessions?: FishPool
  readonly #nextTag: Partial<Record<Mood, number>> = {}
  readonly #rotating: Partial<Record<Mood, Promise<void>>> = {}
  private failures = 0
  private retryAt = 0
  constructor(
    config: FishConfig,
    private send: typeof fetch,
    readonly timeout: number,
    budget: SpeechBudget,
    connect?: ConnectFish,
    sessions?: FishPool,
  ) {
    this.#config = config
    this.#budget = budget
    this.#connect = connect
    this.#sessions = sessions
  }

  get ready() {
    return performance.now() >= this.retryAt
  }

  get supportsLive() {
    return this.#config.model === 's3-pro' && !!this.#connect
  }

  closeIdle() {
    this.#sessions?.close()
  }

  hasCohost(lang: Lang) {
    const { cohosts } = this.#config
    return !!(cohosts?.[lang] ?? cohosts?.shared)?.length
  }

  identity(lang: Lang, _mood: Mood = 'calm', text = '', speaker: Speaker = 'lead') {
    const ref = fishVoice(this.#config, lang, speaker, text)
    return fishIdentity(this.#config.model, ref)
  }

  label(lang: Lang, mood: Mood = 'calm', text = '', speaker: Speaker = 'lead') {
    return voiceLabel(this.identity(lang, mood, text, speaker))
  }

  #settings(lang: Lang, text: string, mood: Mood, speaker: Speaker) {
    const { temperature, top_p, speed } = delivery[mood]
    return {
      reference_id: fishVoice(this.#config, lang, speaker, text),
      temperature,
      top_p,
      prosody: { speed, volume: 0 },
    }
  }

  // The local budget can reject synchronously during append. A remote budget
  // gates the same final text, including all host directions and separators.
  #charge(signal: AbortSignal, spoken: string, slots = 1, advance?: () => void) {
    signal.throwIfAborted()
    const accepted = () => {
      signal.throwIfAborted()
      advance?.()
      return spoken
    }
    const pending = this.#budget.charge(spoken, slots, signal)
    return pending ? pending.then(accepted) : accepted()
  }

  #dispatchClause(signal: AbortSignal, clause: VoiceClause) {
    const checked = readClause(clause)
    if (!checked) throw Error('Invalid speech clause')
    return this.#charge(signal, directedClause(checked))
  }

  #dispatch(
    signal: AbortSignal,
    lang: Lang,
    text: string,
    mood: Mood,
    clauses?: readonly VoiceClause[],
  ): string | Promise<string> {
    if (clauses !== undefined) {
      const checked = readClauses(lang, clauses, text)
      if (!checked) throw Error('Invalid speech clauses')
      // On older models use the validated plain join, without any directions.
      const spoken =
        this.#config.model === 's3-pro'
          ? checked.map(directedClause).join(' ')
          : fishText(joinClauses(lang, checked))
      return this.#charge(signal, spoken, checked.length)
    }
    const { s1, tags } = delivery[mood]
    const legacy = /^s1\b/i.test(this.#config.model)
    const plain = withoutDirections(text)
    // Keep quiet setups distinct from a contested objective. Directions
    // come only from the host, never from markup in a player nickname.
    const sneak =
      mood === 'tense' &&
      !legacy &&
      /草叢|草丛|蹲草|埋伏|伏擊|伏击|偷襲|偷袭|隱身|隐身|暗處|暗处|\b(?:ambush\w*|brush|stealth\w*|sneak\w*|from cover)\b/i.test(
        plain,
      )
    if (sneak) return this.#charge(signal, '[whispering][suspenseful] ' + fishText(plain))
    // Two simultaneous speakers can share a mood. Wait for the previous
    // decision before choosing a tag so refusals never consume a direction.
    const previous = this.#rotating[mood]
    if (previous) return previous.then(() => this.#dispatch(signal, lang, text, mood))
    const directions = legacy ? s1 : tags
    const index = this.#nextTag[mood] ?? 0
    const spoken = directions[index] + ' ' + fishText(plain)
    const result = this.#charge(signal, spoken, 1, () => {
      this.#nextTag[mood] = (index + 1) % directions.length
    })
    if (typeof result !== 'string') {
      const release = () => {
        delete this.#rotating[mood]
      }
      this.#rotating[mood] = result.then(release, release)
    }
    return result
  }

  // One outcome per provider attempt, including a refused live handshake.
  // Cancellations and local denials say nothing about provider health.
  #attempt(signal: AbortSignal, waitingForBudget?: () => boolean) {
    const startedAt = Date.now()
    const timeout = () => {
      if (signal.reason instanceof SpeechTimeout && !waitingForBudget?.())
        this.#budget.outcome?.('transient', startedAt)
    }
    if (this.#budget.outcome) signal.addEventListener('abort', timeout, { once: true })
    return (result: 'success' | 'failure', error?: unknown) => {
      signal.removeEventListener('abort', timeout)
      if (signal.aborted || error instanceof FishBudgetExceeded) return
      if (result === 'success') {
        // An older in-flight success must not clear an auth cooldown.
        this.failures = 0
        this.#budget.outcome?.('success', startedAt)
      } else if (error instanceof FishResponseError && blocked(error.status)) {
        this.retryAt = performance.now() + blockedMs
        this.closeIdle()
        this.#budget.outcome?.('blocked', startedAt)
      } else this.#budget.outcome?.('transient', startedAt)
    }
  }

  async request(
    lang: Lang,
    text: string,
    signal: AbortSignal,
    mood: Mood = 'calm',
    speaker: Speaker = 'lead',
    clauses?: readonly VoiceClause[],
  ) {
    signal.throwIfAborted()
    const { apiKey, model, latency } = this.#config
    const settings = this.#settings(lang, text, mood, speaker)
    const pending = this.#dispatch(signal, lang, text, mood, clauses)
    const spoken = typeof pending === 'string' ? pending : await pending
    signal.throwIfAborted()
    const body = JSON.stringify({
      ...settings,
      text: spoken,
      format: 'mp3',
      latency,
    })
    const finish = this.#attempt(signal)
    let bytes
    try {
      const response = await this.send(endpoint, {
        method: 'POST',
        signal,
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', model },
        body,
      })
      signal.throwIfAborted()
      bytes = await readFishAudio(response, signal)
      if (!bytes) throw new FishResponseError(response.status)
    } catch (error) {
      finish('failure', error)
      throw error
    }
    finish('success')
    return { voice: voiceLabel(fishIdentity(model, settings.reference_id)), bytes }
  }

  async stream(
    lang: Lang,
    text: string,
    signal: AbortSignal,
    mood: Mood,
    speaker: Speaker,
    emit: (packet: Buffer, preSkip: number) => void,
    clauses?: readonly VoiceClause[],
    steering?: { feed: FishFeed; cue?: DeliveryCue },
  ): Promise<void> {
    let finish
    try {
      signal.throwIfAborted()
      if (!this.supportsLive || !this.#connect) throw Error()
      if (steering && clauses !== undefined) throw Error()
      // A handshake can fail before the first paid clause. Check shared
      // cooldown here as well as in the atomic charge before each send.
      if (this.#budget.available && !(await this.#budget.available(signal)))
        throw new FishBudgetExceeded('budget-burst')
      signal.throwIfAborted()
      const { apiKey, model } = this.#config
      const opening: VoiceClause = { text, mood }
      if (steering?.cue !== undefined) opening.cue = steering.cue
      // After the handshake a timeout can also mean that the private
      // budget service stalled. Only count time spent waiting for Fish.
      let charging = false
      const authorize = (text: string | Promise<string>) => {
        if (typeof text === 'string') return text
        charging = true
        return text.finally(() => {
          charging = false
        })
      }
      finish = this.#attempt(signal, () => charging)
      await streamFish(
        this.#connect,
        { Authorization: 'Bearer ' + apiKey, model },
        this.#settings(lang, text, mood, speaker),
        (active) =>
          authorize(
            steering
              ? this.#dispatchClause(active, opening)
              : this.#dispatch(active, lang, text, mood, clauses),
          ),
        signal,
        emit,
        this.#sessions,
        steering && {
          feed: steering.feed,
          dispatch: (clause, active) => authorize(this.#dispatchClause(active, clause)),
        },
      )
    } catch (error) {
      finish?.('failure', error)
      if (signal.aborted) throw new DOMException('Speech cancelled', 'AbortError')
      if (error instanceof FishResponseError || error instanceof FishBudgetExceeded) throw error
      throw Error('Speech unavailable')
    }
    finish('success')
  }

  unavailable() {
    if (++this.failures >= 2) {
      const delay = Math.min(60_000, 10_000 * 2 ** Math.min(3, this.failures - 2))
      this.retryAt = Math.max(this.retryAt, performance.now() + delay)
    }
  }
}
