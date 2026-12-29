// Private authoring for the three primary cues. The curated bank includes
// their separately mastered alternates and excludes unapproved heroes.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'
import { VOICE_CUES, voiceLines, type VoiceCue } from '../src/art/voices.ts'
import { defaultFishModel } from '../server/env.ts'
import { fishText } from '../server/fish-text.ts'

type CueMap<T> = Record<VoiceCue, T>
type File = { path: string; sha256: string }
export type Role = {
  speaker: { reference_id: string }
  pitch: number
  pace: number
  lines: CueMap<string>
  tags: CueMap<string>
  mastered?: Partial<CueMap<File>>
  local?: Partial<CueMap<File>>
  optionalTail?: Partial<CueMap<string>>
}
type Blueprint = {
  model: string
  heroes: Record<HeroId, Role>
  direct?: (File & { license: string })[]
}
export const engine = defaultFishModel
export const digest = (input: Buffer | string) => createHash('sha256').update(input).digest('hex')

function verified(base: string, file: File, label: string) {
  try {
    const name = resolve(base, file.path)
    const stat = statSync(name)
    if (stat.isFile() && stat.size <= 4 * 1024 * 1024) {
      const bytes = readFileSync(name)
      if (digest(bytes) === file.sha256) return bytes
    }
  } catch {
    /* Neither the path nor the provider response belongs in CI logs. */
  }
  throw Error('Missing or changed private audio for ' + label)
}

// Plan and check the entire cast before making even one billable request.
export function readCast(path: string) {
  let plan: Blueprint
  try {
    plan = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw Error('Cannot read private cast JSON')
  }
  if (plan?.model !== engine) throw Error('The cast must use ' + engine)
  const base = dirname(path)
  const seen = new Set<string>()
  const takes = new Map<
    string,
    {
      pitch: number
      mastered?: Buffer
      local?: Buffer
      tail?: Buffer
      body: string
      key: string
    }
  >()
  for (const hero of HERO_IDS) {
    const role = plan.heroes?.[hero]
    const ref = role?.speaker?.reference_id
    if (typeof ref !== 'string' || !/^[a-f\d]{32}$/i.test(ref) || seen.has(ref.toLowerCase()))
      throw Error('Missing, invalid or duplicate voice for ' + hero)
    seen.add(ref.toLowerCase())
    if (![role.pitch, role.pace].every((n) => Number.isFinite(n) && n >= 0.65 && n <= 1.5))
      throw Error('Invalid pitch or pace for ' + hero)
    for (const cue of VOICE_CUES) {
      const label = hero + '/' + cue
      const line = voiceLines[hero][cue]
      const direction = role.tags?.[cue]
      if (
        role.lines?.[cue] !== line ||
        typeof direction !== 'string' ||
        !/^[a-z][a-z -]{0,38}$/i.test(direction)
      )
        throw Error('Check the transcript and acting direction for ' + label)
      const master = role.mastered?.[cue]
      const source = role.local?.[cue]
      const tag = role.optionalTail?.[cue]
      if (master && (source || tag)) throw Error('Mastered clips cannot be edited for ' + label)
      const tail = tag && plan.direct?.find((f) => f.path === tag && f.license === 'CC0')
      if (tag && !tail) throw Error('Unverified tail for ' + label)
      const body = JSON.stringify({
        text: '[' + direction + '] ' + fishText(line),
        format: 'mp3',
        reference_id: ref,
        latency: 'normal',
        temperature: hero === 'soy' ? 0.74 : cue === 'ultimate' ? 0.82 : 0.78,
        top_p: hero === 'soy' ? 0.85 : cue === 'ultimate' ? 0.88 : 0.86,
        prosody: { speed: role.pace, volume: 0 },
      })
      takes.set(label, {
        pitch: role.pitch,
        mastered: master && verified(base, master, label),
        local: source && verified(base, source, label),
        tail: tail ? verified(base, tail, label) : undefined,
        body,
        key: digest(engine + '\n' + body),
      })
    }
  }
  return takes
}
