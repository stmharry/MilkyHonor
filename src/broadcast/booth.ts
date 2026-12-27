import type { Lang } from '../sim/types.ts'
import { reaction, reply, type Beat } from './copy/booth.ts'
import { Rotation } from './rotation.ts'
import type { BoothStyle, Callout, Mood, Speaker } from './types.ts'

type Style = Exclude<BoothStyle, 'auto'>
const styles: Style[] = ['balanced', 'analyst', 'deadpan', 'storyteller']
const delivery: Record<Style, Mood[]> = {
  balanced: ['calm', 'analytic', 'calm', 'dry', 'playful'],
  analyst: ['analytic', 'analytic', 'calm', 'analytic', 'dry'],
  deadpan: ['dry', 'calm', 'dry', 'playful', 'dry'],
  storyteller: ['calm', 'analytic', 'tense', 'playful', 'calm'],
}
const field: Partial<Record<string, Beat>> = {
  push: 'pressure',
  wave: 'pressure',
  pressure: 'pressure',
  shrine: 'rune',
  rune: 'rune',
  quiet: 'quiet',
  kda: 'quiet',
  gold: 'quiet',
  lane: 'quiet',
  tempo: 'quiet',
  bridge: 'quiet',
  bounty: 'bounty',
  augment: 'augment',
  hats: 'hats',
  gear: 'gear',
  wounds: 'wounds',
  save: 'save',
}
const peaks = new Set<Beat>(['ace', 'base', 'steal', 'comeback', 'end'])
const other = (role: Speaker) => (role === 'lead' ? 'cohost' : 'lead')

// Only shorten a take at an authored boundary. A name can contain punctuation.
function separate(text: string, aside: string) {
  if (aside && text.length > aside.length) {
    if (text.endsWith(aside)) return text.slice(0, -aside.length).trimEnd()
    if (text.startsWith(aside)) return text.slice(aside.length).trimStart()
  }
}

export class Booth {
  private readonly rotation: Rotation
  private readonly auto: Style
  private readonly counters = new Map<Beat, number>()
  private peakAt = -Infinity
  private cooling = false
  private reactionAt = -Infinity
  private killAt = -Infinity
  private solo: Speaker
  private host: Speaker = 'lead'
  private balance = 0

  constructor(
    private lang: Lang,
    private seed: number,
    public selection: BoothStyle,
  ) {
    this.rotation = new Rotation(seed)
    this.auto = this.rotation.pick(styles, 209)
    this.solo = seed & 1 ? 'lead' : 'cohost'
  }

  get style() {
    return this.selection === 'auto' ? this.auto : this.selection
  }

  // Only new calls go through here. A style change never rewrites a recording
  // or restarts an exchange for which we have already requested both takes.
  arrange(call: Callout, beat = field[call.topic ?? ''], aside = '', kill = false) {
    const { time } = call
    const rapid = kill && time - this.killAt < 3.5
    if (kill) this.killAt = time
    const style = this.style
    const peak = call.peak || (beat && peaks.has(beat))
    const cooling = this.cooling
    const lift = !cooling && time - this.peakAt >= 12
    let mood = call.mood ?? 'calm'
    if (lift && (peak || beat === 'first')) {
      mood = beat === 'first' || beat === 'steal' ? 'shock' : 'hype'
      this.peakAt = time
      this.cooling = true
    } else {
      if (cooling) mood = style === 'deadpan' ? 'dry' : style === 'analyst' ? 'analytic' : 'calm'
      else if (peak) mood = beat === 'end' ? 'calm' : 'tense'
      else if (mood === 'calm' && (kill || beat === 'tower' || beat === 'boss'))
        mood = this.rotation.pick(delivery[style], 172)
      else if (
        mood === 'tense' &&
        ['ultimate', 'fight', 'heal', 'recall', 'flash', 'formation'].includes(call.topic ?? '')
      )
        mood = this.rotation.pick(delivery[style], 172)
      else if (mood === 'playful' && style === 'deadpan') mood = 'dry'
      else if (mood === 'playful' && style === 'analyst') mood = 'analytic'
      this.cooling = false
    }
    const excited = mood === 'hype' || mood === 'shock'
    const measured = (text: string) => text.replace(/[!！]+/g, this.lang === 'en' ? '.' : '。')
    const full = call.spoken ?? call.body
    const plain = measured(full)
    const tail = measured(aside)
    const fact = separate(plain, tail)
    call.mood = mood
    call.spoken = excited ? full : plain
    if (peak) call.peak = true

    // A fast kill sequence always stays solo. Give the next spacious topic
    // first refusal on a partner, without making the banter alternate by rote.
    const feature = beat && !['kill', 'rune', 'pressure', 'quiet'].includes(beat)
    const pair =
      !rapid &&
      (beat === 'open' ||
        beat === 'end' ||
        ((beat || fact) && (this.balance > 0 || (this.balance === 0 && feature))))
    const speaker = pair ? this.host : this.solo
    const partner = other(speaker)
    if (pair) this.host = partner
    else this.solo = partner
    this.balance = Math.min(6, this.balance + (pair ? -1 : 1))
    call.turns = [{ speaker, mood, text: (pair || rapid) && fact ? fact : call.spoken }]
    if (!pair) return
    const index = beat ? (this.counters.get(beat) ?? (this.seed ^ call.id) >>> 0) : 0
    if (beat) this.counters.set(beat, index + 1)
    const next = beat
      ? reply(this.lang, style, beat, index)
      : { text: tail, mood: this.rotation.pick(delivery[style]) }
    call.turns.push({ speaker: partner, ...next })
    if (beat && !cooling && time - this.reactionAt >= 16 && (excited || beat === 'hats')) {
      const quip = reaction(this.lang, beat, index)
      if (quip) {
        call.reaction = { speaker: partner, ...quip }
        this.reactionAt = time
      }
    }
  }
}
