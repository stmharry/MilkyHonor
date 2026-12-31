import { Buffer } from 'node:buffer'
import { FishBudgetExceeded } from '../server/fish-budget.ts'
import { FishAudio, type SpeechBudget } from '../server/fish-core.ts'
import { SpeechCache } from '../server/speech-core.ts'
import { fishConfig } from '../server/voice-config.ts'
import { R2ClipStore } from './clips.ts'
import { edgeVoice } from './edge-tts.ts'
import { connectFish } from './fish-ws.ts'

export { BufferedSpeech, readLine, SpeechCache } from '../server/speech-core.ts'

function budget(lobby: Fetcher): SpeechBudget {
  return {
    async charge(spoken, slots, signal) {
      const bytes = Buffer.byteLength(spoken, 'utf8')
      // A missing or ambiguous decision may already have debited the account.
      // Refuse this dispatch without retrying or abandoning any paid prefix.
      let result: unknown
      try {
        const response = await lobby.fetch('https://internal/budget', {
          method: 'POST',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bytes, slots }),
          signal,
        })
        if (response.status === 200) result = await response.json()
        else await response.body?.cancel()
      } catch {
        // Fail closed even if the binding rejects or returns malformed JSON.
      }
      if (result === null) return
      if (result === 'budget-daily-calls' || result === 'budget-daily-chars')
        throw new FishBudgetExceeded(result)
      throw new FishBudgetExceeded('budget-burst')
    },
  }
}

export function workerSpeech(
  env: { BUCKET: R2Bucket; FISH_AUDIO_API_KEY?: string; LOBBY: Fetcher },
  ctx: { waitUntil(p: Promise<unknown>): void },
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
      budget(env.LOBBY),
      connectFish,
    )
  return new SpeechCache(edgeVoice, {
    fish,
    disk: new R2ClipStore(env.BUCKET),
    waitUntil: (write) => ctx.waitUntil(write),
  })
}
