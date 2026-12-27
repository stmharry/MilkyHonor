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
