import { createHash } from 'node:crypto'
import type { Mood, Speaker } from '../src/broadcast/voice-line.ts'
import type { Lang } from '../src/sim/types.ts'

export const defaultFishModel = 's3-pro'
export const defaultFishVoice = '93b2e60807e346c0ab19ead0cdec28f5'
export const defaultFishCohost = '959b9a533d984b9a92af0c101a92118f'

export interface FishConfig {
  apiKey: string
  model: string
  latency: 'normal' | 'balanced'
  voice?: string
  // A null override requests the model's own voice instead of the automatic lead.
  voices?: Partial<Record<Lang, string | null>>
  cohosts?: Partial<Record<Lang | 'shared', readonly string[]>>
}

// Both adapters use the same defaults, masks and credential checks. The
// caller decides which settings are visible in the current runtime.
export function fishConfig(read: (name: string) => string | undefined): FishConfig | undefined {
  const setting = (name: string) => read(name)?.trim()
  const get = (name: string) => setting(name) ?? ''
  const apiKey = get('FISH_AUDIO_API_KEY')
  if (!/^[\x20-\x7e]+$/.test(apiKey)) return

  const model = get('FISH_AUDIO_MODEL')
  const key = apiKey.toLowerCase()
  const safeSetting = (value: string) => !value.toLowerCase().includes(key)
  const config: FishConfig = {
    apiKey,
    // Keep misplaced credentials out of model headers and cache keys.
    model: /^[\w.-]{1,64}$/.test(model) && safeSetting(model) ? model : defaultFishModel,
    latency: get('FISH_AUDIO_LATENCY') === 'normal' ? 'normal' : 'balanced',
  }
  if (config.model === key) return // Even the default model must not echo the credential.

  const ids = (value: string) =>
    value
      .split(',')
      .map((id) => id.trim())
      .filter((id) => /^[\da-f]{32}$/i.test(id) && safeSetting(id))

  const disabled = (value?: string) => value === '' || value?.toLowerCase() === 'off'
  const sharedVoice = setting('FISH_AUDIO_VOICE')
  const masks: NonNullable<FishConfig['cohosts']> = {}
  for (const lang of ['shared', 'tw', 'cn', 'en'] as const) {
    const suffix = lang === 'shared' ? '' : `_${lang.toUpperCase()}`
    const voice = lang === 'shared' ? (sharedVoice ?? defaultFishVoice) : setting('FISH_AUDIO_VOICE' + suffix)
    const [lead, ...extras] = ids(voice ?? '')
    if (lang === 'shared') {
      if (lead) config.voice = lead
    } else if (lead || (sharedVoice === undefined && disabled(voice))) {
      config.voices ??= {}
      config.voices[lang] = lead ?? null
    }
    const cohost = setting('FISH_AUDIO_COHOST' + suffix)
    const explicit = ids(cohost ?? '')
    if (explicit.length || extras.length) {
      config.cohosts ??= {}
      config.cohosts[lang] = explicit.length ? explicit : extras
    } else if (disabled(cohost) || lead?.toLowerCase() === defaultFishCohost) {
      // Mask only the automatic choice. Explicit voices retain their usual fallback order.
      masks[lang] = []
    }
  }
  if (!config.cohosts && masks.shared === undefined && safeSetting(defaultFishCohost)) {
    config.cohosts = { shared: [defaultFishCohost], ...masks }
  }
  return config
}

export function fishVoice(
  config: FishConfig,
  lang: Lang,
  speaker: Speaker | Mood = 'lead',
  text = '',
): string | undefined {
  const override = config.voices?.[lang]
  const lead = override === null ? undefined : (override ?? config.voice)
  // Legacy callers passing only a mood get the default speaker.
  if (speaker !== 'cohost') return lead
  const cohosts = config.cohosts?.[lang] ?? config.cohosts?.shared
  if (!cohosts?.length) return lead
  if (cohosts.length === 1) return cohosts[0]

  // Cache lookup and synthesis must choose the same cohost regardless of request order.
  let hash = 0
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  return cohosts[hash % cohosts.length]
}

// Keep the provider prefix for the TV's source indicator. Only the resolved
// voice determines the token, even when two roles share one voice.
export function voiceLabel(identity: string) {
  const provider = identity.startsWith('fish:') ? 'fish:' : 'edge:'
  return provider + createHash('sha256').update(identity).digest('hex').slice(0, 24)
}
