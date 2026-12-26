export const moods = ['hype', 'shock', 'tense', 'playful', 'calm'] as const
export type Mood = (typeof moods)[number]

export function isMood(value: unknown): value is Mood {
  return typeof value === 'string' && moods.some((mood) => mood === value)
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
  if (/[<>\[\]()]|[a-f\d]{32}/iu.test(check) || !/[\p{L}\p{N}]/u.test(line)) return
  return line
}
