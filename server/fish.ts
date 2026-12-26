import type { Lang } from '../src/sim/types.ts'
import { fishVoice, loadFishConfig, type FishConfig } from './env.ts'
import { validFishMp3 } from './fish-mp3.ts'

const endpoint = 'https://api.fish.audio/v1/tts'
const maxBytes = 512 * 1024
const blockedMs = 5 * 60_000

// Read in chunks even when Content-Length is absent or refers to a compressed
// transfer. Stop reading as soon as a clip could no longer fit in the cache.
async function audio(response: Response, signal: AbortSignal) {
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

  identity(lang: Lang) {
    return 'fish:' + this.#config.model + ':' + (fishVoice(this.#config, lang) ?? '')
  }

  // Timed-out requests and transport failures are handled by the caller.
  // Authentication and quota failures put the entire account on cooldown.
  async request(lang: Lang, text: string, signal: AbortSignal) {
    const { apiKey, model, latency } = this.#config
    const ref = fishVoice(this.#config, lang)
    const response = await this.send(endpoint, {
      method: 'POST',
      signal,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', model },
      body: JSON.stringify({ text, reference_id: ref, format: 'mp3', latency }),
    })
    signal.throwIfAborted()
    if ([401, 402, 403].includes(response.status)) this.retryAt = performance.now() + blockedMs
    const bytes = await audio(response, signal)
    if (!bytes) throw Error('Speech unavailable')
    // A successful in-flight call must not clear another request's auth cooldown.
    this.failures = 0
    const voice = 'fish:' + model + (ref ? ':' + ref.slice(0, 8) : '')
    return { voice, bytes }
  }

  unavailable() {
    if (++this.failures >= 2) {
      const delay = Math.min(60_000, 10_000 * 2 ** Math.min(3, this.failures - 2))
      this.retryAt = Math.max(this.retryAt, performance.now() + delay)
    }
  }
}
