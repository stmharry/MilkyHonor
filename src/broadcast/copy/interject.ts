import { tr, tx } from '../../i18n.ts'
import type { Lang, Words } from '../../sim/types.ts'
import type { Callout, VoiceClause, VoiceTurn } from '../types.ts'
import { joinClauses } from '../voice-line.ts'

const openings: Words[] = [
  ['打斷一下，', 'Hold that thought,', '打断一下，'],
  ['等等，', 'Wait,', '等等，'],
  ['看這邊！', 'Look here!', '看这边！'],
]

function payoff(call: Callout, reversal: boolean): Words | undefined {
  if (reversal) return ['反打了！', 'They turned it!', '反打了！']
  switch (call.fight?.kind) {
    case 'multi':
      if (call.fight.next.cue === 'cheer') return ['又一個！', 'Another one!', '又一个！']
      return
    case 'ace':
      return ['全倒了！', 'All down!', '全倒了！']
    case 'steal':
      return ['搶到了！', 'Stolen!', '抢到了！']
    case 'comeback':
      return ['翻回來了！', 'Back in it!', '翻回来了！']
  }
  if (call.topic === 'hats' && call.priority >= 1) return ['還能戴？', 'More hats?', '还能戴？']
}

export class Interjections {
  private readonly lang: Lang
  private nextPrefix = 0
  private nextReaction = 0
  private index = 0

  constructor(lang: Lang) {
    this.lang = lang
  }

  reset() {
    this.nextPrefix = this.nextReaction = this.index = 0
  }

  // The desk calls this only when a peak actually interrupts the analyst.
  prefix(elapsedMs: number, nowMs: number): VoiceClause | undefined {
    if (elapsedMs < 650 || nowMs < this.nextPrefix) return
    this.nextPrefix = nowMs + 15_000
    const text = tr(this.lang, openings[this.index]!)
    this.index = (this.index + 1) % openings.length
    return { text, mood: 'tense', cue: 'urgent' }
  }

  reaction(call: Callout, reversal: boolean, nowMs: number): VoiceTurn | undefined {
    if (nowMs < this.nextReaction) return
    const words = payoff(call, reversal)
    if (!words) return
    this.nextReaction = nowMs + 14_000
    const hats = !reversal && call.topic === 'hats'
    const mood = hats ? 'playful' : 'hype'
    const clauses: VoiceClause[] = [
      {
        text: hats ? tx(this.lang, '等等？', 'Wait!', '等等？') : tx(this.lang, '哇！', 'Whoa!', '哇！'),
        mood: 'shock',
        cue: 'gasp',
      },
      { text: tr(this.lang, words), mood, cue: hats ? 'amused' : 'cheer' },
    ]
    return { speaker: 'cohost', text: joinClauses(this.lang, clauses), mood, clauses }
  }
}
