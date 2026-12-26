import type { Mood } from '../src/broadcast/types.ts'
import { withoutDirections } from '../src/broadcast/voice-line.ts'
import type { Lang } from '../src/sim/types.ts'
import { fishVoice, loadFishConfig, type FishConfig } from './env.ts'
import { validFishMp3 } from './fish-mp3.ts'
import { fishText } from './fish-text.ts'

const endpoint = 'https://api.fish.audio/v1/tts'
const maxBytes = 512 * 1024
const blockedMs = 5 * 60_000

const delivery = {
  hype: {
    s1: ['(excited)', '(shouting)'],
    tags: ['[excited][shouting]', '[excited][cheering]', '[shouting]'],
    temperature: 0.82,
    top_p: 0.88,
    speed: 1.16,
  },
  shock: {
    s1: ['(surprised)', '(excited)'],
    tags: ['[surprised][gasping]', '[gasping]', '[surprised][excited]'],
    temperature: 0.82,
    top_p: 0.88,
    speed: 1.12,
  },
  tense: {
    s1: ['(whispering)', '(shouting)'],
    tags: ['[intense][urgent]', '[urgent][fast]', '[intense]'],
    temperature: 0.78,
    top_p: 0.86,
    speed: 1.08,
  },
  playful: {
    s1: ['(laughing)', '(excited)'],
    tags: ['[laughing][amused]', '[playful][laughing]', '[amused]'],
    temperature: 0.83,
    top_p: 0.88,
    speed: 1.04,
  },
  calm: {
    s1: ['(relaxed)', '(whispering)'],
    tags: ['[warm][conversational]', '[warm][relaxed]', '[conversational]'],
    temperature: 0.74,
    top_p: 0.85,
    speed: 0.95,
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
  readonly #nextTag: Partial<Record<Mood, number>> = {}
  private failures = 0
  private retryAt = 0
  constructor(
    config: FishConfig,
    private send: typeof fetch = fetch,
    readonly timeout = 3800,
  ) {
    this.#config = config
  }

  static configured() {
    const config = loadFishConfig()
    return config && new FishAudio(config)
  }

  get ready() {
    return performance.now() >= this.retryAt
  }

  identity(lang: Lang, mood: Mood = 'calm', text = '') {
    const ref = fishVoice(this.#config, lang, mood, text)
    return 'fish:' + this.#config.model + ':' + (ref ?? '')
  }

  label(lang: Lang, mood: Mood = 'calm', text = '') {
    const ref = fishVoice(this.#config, lang, mood, text)
    return 'fish:' + this.#config.model + (ref ? ':' + ref.slice(0, 8) : '')
  }

  // Timed-out requests and transport failures are handled by the caller.
  // Authentication and quota failures put the entire account on cooldown.
  async request(lang: Lang, text: string, signal: AbortSignal, mood: Mood = 'calm') {
    signal.throwIfAborted()
    const { apiKey, model, latency } = this.#config
    const ref = fishVoice(this.#config, lang, mood, text)
    const { s1, tags, temperature, top_p, speed } = delivery[mood]
    const legacy = /^s1\b/i.test(model)
    const plain = withoutDirections(text)
    // Keep quiet setups distinct from a contested objective. Directions
    // come only from the host, never from markup in a player nickname.
    const sneak =
      !legacy &&
      /草叢|草丛|蹲草|埋伏|伏擊|伏击|偷襲|偷袭|隱身|隐身|暗處|暗处|\b(?:ambush\w*|brush|stealth\w*|sneak\w*|from cover)\b/i.test(
        plain,
      )
    const directions = legacy ? s1 : tags
    // Advance only when dispatching, so cache lookups never consume a direction.
    const index = this.#nextTag[mood] ?? 0
    const direction = sneak ? '[whispering][suspenseful]' : directions[index]
    if (!sneak) this.#nextTag[mood] = (index + 1) % directions.length
    const response = await this.send(endpoint, {
      method: 'POST',
      signal,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', model },
      body: JSON.stringify({
        text: direction + ' ' + fishText(plain),
        reference_id: ref,
        format: 'mp3',
        latency,
        temperature,
        top_p,
        prosody: { speed: sneak ? 0.97 : speed, volume: 0 },
      }),
    })
    signal.throwIfAborted()
    if ([401, 402, 403].includes(response.status)) this.retryAt = performance.now() + blockedMs
    const bytes = await readFishAudio(response, signal)
    if (!bytes) throw Error('Speech unavailable')
    // A successful in-flight call must not clear another request's auth cooldown.
    this.failures = 0
    return { voice: this.label(lang, mood, text), bytes }
  }

  unavailable() {
    if (++this.failures >= 2) {
      const delay = Math.min(60_000, 10_000 * 2 ** Math.min(3, this.failures - 2))
      this.retryAt = Math.max(this.retryAt, performance.now() + delay)
    }
  }
}
