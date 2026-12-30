import { withoutDirections, type Mood, type Speaker } from '../src/broadcast/voice-line.ts'
import type { Lang } from '../src/sim/types.ts'
import { fishBudgetSettings, fishVoice, loadFishConfig, voiceLabel, type FishConfig } from './env.ts'
import { FishBudget } from './fish-budget.ts'
import { validFishMp3 } from './fish-mp3.ts'
import { fishText } from './fish-text.ts'

const endpoint = 'https://api.fish.audio/v1/tts'
const maxBytes = 512 * 1024
const blockedMs = 5 * 60_000
const processBudget = new FishBudget(fishBudgetSettings())

// Keep the status for host diagnostics without retaining the response or its body.
export class FishResponseError extends Error {
  constructor(readonly status: number) {
    super('Speech unavailable')
  }
}

function fishIdentity(model: string, ref?: string) {
  return 'fish:' + model + ':' + (ref?.toLowerCase() ?? '')
}

const delivery = {
  hype: {
    s1: ['(excited)', '(cheering)'],
    tags: ['[excited][cheering]', '[cheering]', '[excited]'],
    temperature: 0.82,
    top_p: 0.88,
    speed: 1.12,
  },
  shock: {
    s1: ['(surprised)', '(excited)'],
    tags: ['[surprised][excited]', '[excited]', '[surprised][cheering]'],
    temperature: 0.82,
    top_p: 0.88,
    speed: 1.08,
  },
  tense: {
    s1: ['(focused)', '(suspenseful)'],
    tags: ['[focused][suspenseful]', '[focused][urgent]', '[focused]'],
    temperature: 0.78,
    top_p: 0.86,
    speed: 1.04,
  },
  playful: {
    s1: ['(amused)', '(playful)'],
    tags: ['[amused][warm]', '[playful][amused]', '[playful]'],
    temperature: 0.83,
    top_p: 0.88,
    speed: 1,
  },
  calm: {
    s1: ['(relaxed)', '(warm)'],
    tags: ['[warm][conversational]', '[warm][relaxed]', '[conversational]'],
    temperature: 0.74,
    top_p: 0.85,
    speed: 0.95,
  },
  analytic: {
    s1: ['(thoughtful)', '(measured)'],
    tags: ['[measured][thoughtful]', '[calm][thoughtful]', '[measured][conversational]'],
    temperature: 0.72,
    top_p: 0.85,
    speed: 0.96,
  },
  dry: {
    s1: ['(deadpan)', '(amused)'],
    tags: ['[deadpan][amused]', '[deadpan][relaxed]', '[dry][amused]'],
    temperature: 0.76,
    top_p: 0.86,
    speed: 0.96,
  },
  somber: {
    s1: ['(soft)', '(reflective)'],
    tags: ['[soft][reflective]', '[sighing][reflective]', '[soft][empathetic]'],
    temperature: 0.7,
    top_p: 0.84,
    speed: 0.92,
  },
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

// Keep credentials out of enumerable state, cache keys, errors and client headers.
// No network calls are made until a voice-enabled spectator requests a line.
export class FishAudio {
  readonly #config: FishConfig
  readonly #budget: FishBudget
  readonly #nextTag: Partial<Record<Mood, number>> = {}
  private failures = 0
  private retryAt = 0
  constructor(
    config: FishConfig,
    private send: typeof fetch = fetch,
    readonly timeout = 3800,
    budget = processBudget,
  ) {
    this.#config = config
    this.#budget = budget
  }

  static configured() {
    const config = loadFishConfig()
    return config && new FishAudio(config)
  }

  get ready() {
    return performance.now() >= this.retryAt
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

  // Timed-out requests and transport failures are handled by the caller.
  // Authentication and quota failures put the entire account on cooldown.
  async request(lang: Lang, text: string, signal: AbortSignal, mood: Mood = 'calm', speaker: Speaker = 'lead') {
    signal.throwIfAborted()
    const { apiKey, model, latency } = this.#config
    const ref = fishVoice(this.#config, lang, speaker, text)
    const { s1, tags, temperature, top_p, speed } = delivery[mood]
    const legacy = /^s1\b/i.test(model)
    const plain = withoutDirections(text)
    // Keep quiet setups distinct from a contested objective. Directions
    // come only from the host, never from markup in a player nickname.
    const sneak =
      mood === 'tense' &&
      !legacy &&
      /草叢|草丛|蹲草|埋伏|伏擊|伏击|偷襲|偷袭|隱身|隐身|暗處|暗处|\b(?:ambush\w*|brush|stealth\w*|sneak\w*|from cover)\b/i.test(
        plain,
      )
    const directions = legacy ? s1 : tags
    // Advance only when dispatching, so cache lookups never consume a direction.
    const index = this.#nextTag[mood] ?? 0
    const direction = sneak ? '[whispering][suspenseful]' : directions[index]
    const spoken = direction + ' ' + fishText(plain)
    const body = JSON.stringify({
      text: spoken,
      reference_id: ref,
      format: 'mp3',
      latency,
      temperature,
      top_p,
      prosody: { speed, volume: 0 },
    })
    this.#budget.charge(spoken)
    if (!sneak) this.#nextTag[mood] = (index + 1) % directions.length
    const response = await this.send(endpoint, {
      method: 'POST',
      signal,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', model },
      body,
    })
    signal.throwIfAborted()
    if ([401, 402, 403].includes(response.status)) this.retryAt = performance.now() + blockedMs
    const bytes = await readFishAudio(response, signal)
    if (!bytes) throw new FishResponseError(response.status)
    // A successful in-flight call must not clear another request's auth cooldown.
    this.failures = 0
    return { voice: voiceLabel(fishIdentity(model, ref)), bytes }
  }

  unavailable() {
    if (++this.failures >= 2) {
      const delay = Math.min(60_000, 10_000 * 2 ** Math.min(3, this.failures - 2))
      this.retryAt = Math.max(this.retryAt, performance.now() + delay)
    }
  }
}
