import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'
import { FishAudio, FishResponseError } from './fish.ts'
import { FishBudgetExceeded } from './fish-budget.ts'
import { ClipStore } from './clip-store.ts'
import { speechDirectory } from './env.ts'
import { SpeechCache as SharedSpeechCache, SpeechTimeout, maxClip, type Engine } from './speech-core.ts'

export { BufferedSpeech, cohosts, readLine, validMp3, voices } from './speech-core.ts'

const edge: Engine = async (voice, text, signal, options) => {
  const engine = new MsEdgeTTS({ connectionTimeoutMs: 3000, synthesisTimeoutMs: 3200 })
  const cancel = () => engine.close()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await engine.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
    signal.throwIfAborted()
    // msedge-tts permits SSML input, so encode even a literal ampersand.
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const { audioStream } = engine.toStream(escaped, options)
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of audioStream) {
      signal.throwIfAborted()
      size += chunk.length
      if (size > maxClip) throw Error('Clip too long')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  } finally {
    signal.removeEventListener('abort', cancel)
    engine.close()
  }
}

type FishFallback = FishBudgetExceeded['reason'] | 'auth' | 'quota' | 'timeout' | 'upstream' | 'invalid-mp3'
const nextWarning = new Map<FishFallback, number>()

// Share the throttle across TVs and speakers. Never log a raw exception,
// request, response body, voice identity or line of commentary.
function warnFishFallback(error: unknown) {
  let category: FishFallback = 'upstream'
  let code = ''
  if (error instanceof FishBudgetExceeded) category = error.reason
  else if (error instanceof SpeechTimeout) category = 'timeout'
  else if (error instanceof FishResponseError) {
    const { status } = error
    if (status === 200) category = 'invalid-mp3'
    else if (Number.isInteger(status) && status >= 100 && status <= 599) {
      if (status === 401 || status === 403) category = 'auth'
      if (status === 402) category = 'quota'
      code = ' HTTP ' + status
    }
  }
  const now = performance.now()
  if (now < (nextWarning.get(category) ?? 0)) return
  nextWarning.set(category, now + 30_000)
  console.warn('[tts] Fish -> Edge: ' + category + code)
}

export class SpeechCache extends SharedSpeechCache {
  constructor(
    engine: Engine = edge,
    deadline?: number,
    limit?: number,
    capacity?: number,
    // Injecting a test engine is hermetic, even on a host with credentials.
    fish: FishAudio | undefined = engine === edge ? FishAudio.configured() : undefined,
    storage?: ClipStore | string | false,
  ) {
    if (
      storage === undefined &&
      engine === edge &&
      !process.env.NODE_TEST_CONTEXT &&
      process.env.NODE_ENV !== 'test'
    )
      storage = speechDirectory()
    const disk = storage ? (typeof storage === 'string' ? new ClipStore(storage) : storage) : undefined
    super(engine, { fish, disk, deadline, limit, capacity, warn: warnFishFallback })
  }
}
