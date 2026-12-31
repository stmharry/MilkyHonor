import {
  fightLimits,
  isSpeaker,
  readClause,
  type Speaker,
  type VoiceClause,
} from '../src/broadcast/voice-line.ts'
import type { Lang } from '../src/sim/types.ts'
import { FishFeed } from './fish-stream.ts'

type Opening = VoiceClause & { lang: Lang; speaker: Speaker }
const { characters: maxCharacters, bytes: maxBytes, clauses: maxClauses } = fightLimits

export function readOpening({ lang, speaker, ...copy }: Record<string, unknown>): Opening | undefined {
  if ((lang !== 'tw' && lang !== 'en' && lang !== 'cn') || !isSpeaker(speaker)) return
  const clause = readClause(copy)
  if (clause && Buffer.byteLength(clause.text) <= maxBytes) return { ...clause, lang, speaker }
}

// Input can close while the provider is still connecting or emitting audio.
// Neither upstream packets nor ignored late commands extend the input window.
export class FightInput {
  readonly feed = new FishFeed()
  private count = 1
  private characters: number
  private bytes: number
  private timer?: ReturnType<typeof setTimeout>

  constructor(readonly first: Opening) {
    this.characters = [...first.text].length
    this.bytes = Buffer.byteLength(first.text)
    this.arm()
  }

  private arm() {
    if (this.count >= maxClauses || this.characters >= maxCharacters || this.bytes >= maxBytes)
      return this.close()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.close(), fightLimits.idleMs)
  }

  // A delayed opener spent part of its idle allowance behind the video
  // gate. Restore the normal append window only while input is still open.
  adopt() {
    if (this.timer) this.arm()
  }

  append(clause: VoiceClause, allowed: () => boolean) {
    if (!this.timer) return
    const characters = this.characters + [...clause.text].length
    const bytes = this.bytes + Buffer.byteLength(clause.text)
    if (characters > maxCharacters || bytes > maxBytes || !allowed() || !this.feed.append(clause))
      return this.close()
    this.count++
    this.characters = characters
    this.bytes = bytes
    this.arm()
  }

  close() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.feed.close()
  }
}
