import { Buffer } from 'node:buffer'
import { FishBudgetExceeded } from '../server/fish-budget.ts'
import { FishAudio, type SpeechBudget } from '../server/fish-core.ts'
import { SpeechCache } from '../server/speech-core.ts'
import { fishConfig } from '../server/voice-config.ts'
import { R2ClipStore } from './clips.ts'
import { edgeVoice } from './edge-tts.ts'
import { connectFish } from './fish-ws.ts'

export { BufferedSpeech, readLine, SpeechCache } from '../server/speech-core.ts'

type Lifetime = { waitUntil(p: Promise<unknown>): void }

// A missing or ambiguous response may already have debited the account.
// Only explicit decisions permit work. Never retry any of these requests.
export async function postBudget(
  lobby: Fetcher,
  path: '/budget' | '/budget/available' | '/budget/outcome' | '/budget/permit',
  body: object,
  signal?: AbortSignal,
): Promise<unknown> {
  try {
    const response = await lobby.fetch('https://internal' + path, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    if (response.status === 200) {
      const result = await response.json()
      signal?.throwIfAborted()
      return result
    }
    await response.body?.cancel()
  } catch {
    // Fail closed even if the binding rejects or returns malformed JSON.
  }
}

function budget(lobby: Fetcher, ctx: Lifetime, client?: string): SpeechBudget {
  const checks: SpeechBudget = {
    async charge(spoken, slots, signal) {
      const bytes = Buffer.byteLength(spoken, 'utf8')
      const result = await postBudget(lobby, '/budget', { bytes, slots, client }, signal)
      if (result === null) return
      if (result === 'budget-daily-calls' || result === 'budget-daily-chars')
        throw new FishBudgetExceeded(result)
      throw new FishBudgetExceeded('budget-burst')
    },
  }
  // The public route always supplies a digest. Older charge-only callers
  // have no client identity or shared cooldown endpoints.
  if (client !== undefined) {
    checks.available = async (signal) => (await postBudget(lobby, '/budget/available', {}, signal)) === true
    checks.outcome = (kind, startedAt) => {
      ctx.waitUntil(postBudget(lobby, '/budget/outcome', { kind, startedAt }))
    }
  }
  return checks
}

export function workerSpeech(
  env: { BUCKET: R2Bucket; FISH_AUDIO_API_KEY?: string; LOBBY: Fetcher },
  ctx: Lifetime,
  client?: string,
): SpeechCache {
  const config = fishConfig((key) => (key === 'FISH_AUDIO_API_KEY' ? env.FISH_AUDIO_API_KEY : undefined))
  const fish =
    config &&
    new FishAudio(
      config,
      // This compatibility date supports manual redirects. readFishAudio
      // rejects non-200 responses without forwarding the authorization header.
      (url, init) => fetch(url, { ...init, redirect: 'manual' }),
      3800,
      budget(env.LOBBY, ctx, client),
      connectFish,
    )
  return new SpeechCache(edgeVoice, {
    fish,
    disk: new R2ClipStore(env.BUCKET, ctx),
    waitUntil: (write) => ctx.waitUntil(write),
  })
}
