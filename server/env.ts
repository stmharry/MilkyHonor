import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import type { Lang } from '../src/sim/types.ts'

export interface FishConfig {
  apiKey: string
  model: string
  latency: 'normal' | 'balanced'
  voice?: string
  voices?: Partial<Record<Lang, string>>
}

function readEnv(dir: string): NodeJS.ProcessEnv {
  try {
    return parseEnv(readFileSync(join(dir, '.env'), 'utf8'))
  } catch {
    return {}
  }
}

export function loadFishConfig(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
  cwd: string = process.cwd(),
): FishConfig | undefined {
  const local = readEnv(cwd)
  const user = readEnv(home)
  // An explicit empty value masks all lower-priority sources.
  const get = (name: string) => (env[name] ?? local[name] ?? user[name] ?? '').trim()
  const apiKey = get('FISH_AUDIO_API_KEY')
  if (!/^[\x20-\x7e]+$/.test(apiKey)) return

  const model = get('FISH_AUDIO_MODEL')
  const config: FishConfig = {
    apiKey,
    // A misplaced key must not become part of the public X-Voice label.
    model: /^[\w.-]{1,64}$/.test(model) && !model.includes(apiKey) ? model : 's1',
    latency: get('FISH_AUDIO_LATENCY') === 'normal' ? 'normal' : 'balanced',
  }
  const voiceId = /^[\da-f]{32}$/i
  const shared = get('FISH_AUDIO_VOICE')
  if (voiceId.test(shared) && !shared.includes(apiKey)) config.voice = shared
  for (const lang of ['tw', 'cn', 'en'] as const) {
    const voice = get(`FISH_AUDIO_VOICE_${lang.toUpperCase()}`)
    if (voiceId.test(voice) && !voice.includes(apiKey)) {
      config.voices ??= {}
      config.voices[lang] = voice
    }
  }
  return config
}

export function fishVoice(config: FishConfig, lang: Lang): string | undefined {
  return config.voices?.[lang] ?? config.voice
}
