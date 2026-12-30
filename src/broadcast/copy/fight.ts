import { tx } from '../../i18n.ts'
import type { GameEvent, Lang } from '../../sim/types.ts'
import type { FightCue, VoiceClause } from '../types.ts'

// These are complete takes even when the fight ends here. Keep names intact
// and leave the choice between a follow-up and a reversal to the live desk.
function turn(l: Lang, text: string): VoiceClause {
  return { text: tx(l, '等等，', 'Wait! ') + text, mood: 'shock', cue: 'gasp' }
}

export function killCue(
  l: Lang,
  e: GameEvent,
  attacker: string,
  victim: string,
  multi: string,
  shutdown: boolean,
): FightCue {
  const { source, target, ace } = e
  const kind = ace ? 'ace' : multi ? 'multi' : 'kill'
  const finish = shutdown
    ? tx(l, `${attacker}終結${victim}！`, `${attacker} shuts down ${victim}!`, `${attacker}终结${victim}！`)
    : tx(l, `${attacker}擊倒${victim}！`, `${attacker} drops ${victim}!`, `${attacker}击倒${victim}！`)
  const medal = multi || (e.first ? tx(l, '一血', 'First blood') : '')
  const wipe = ace ? tx(l, '團滅！', ' Ace!', '团灭！') : ''
  const reversal = finish + (medal ? tx(l, medal + '！', ' ' + medal + '!') : '') + wipe
  const text =
    medal && !shutdown ? tx(l, `${attacker}拿下${medal}！`, `${medal} for ${attacker}!`) + wipe : reversal
  const cue: FightCue = {
    kind,
    source,
    target,
    next: { text, mood: 'hype', cue: ace || (e.multi ?? 0) >= 3 ? 'cheer' : 'fast' },
    reversal: turn(l, reversal),
  }
  // A standalone shutdown has its own authored setup and payoff.
  if (kind === 'kill' && !shutdown) cue.open = { text, mood: e.first ? 'shock' : 'tense', cue: 'urgent' }
  return cue
}

export function bossCue(l: Lang, e: GameEvent, actor: string, boss: string): FightCue {
  const text = e.steal
    ? tx(l, `${actor}搶下${boss}！`, `${actor} steals ${boss}!`, `${actor}抢下${boss}！`)
    : tx(l, `${actor}拿下${boss}！`, `${actor} secures ${boss}!`)
  return {
    kind: e.steal ? 'steal' : 'secure',
    source: e.source,
    target: e.target,
    next: { text, mood: e.steal ? 'shock' : 'hype', cue: 'cheer' },
    reversal: turn(l, text),
  }
}

export function baseCue(l: Lang, e: GameEvent, actor: string): FightCue {
  const text =
    e.type === 'tower'
      ? tx(l, `${actor}破塔，水晶暴露！`, `${actor} exposes the crystal!`)
      : tx(l, `${actor}在打水晶！`, `${actor} hits the crystal!`)
  return {
    kind: 'base',
    source: e.source,
    target: e.target,
    next: { text, mood: 'shock', cue: 'fast' },
    reversal: turn(l, text),
  }
}

export function comebackCue(l: Lang, team: string): FightCue {
  const text = tx(l, `${team}經濟反超！`, `${team} pulls ahead on gold!`, `${team}经济反超！`)
  return { kind: 'comeback', next: { text, mood: 'shock', cue: 'cheer' }, reversal: turn(l, text) }
}

export function contactCue(
  l: Lang,
  kind: 'contest' | 'dive' | 'chase',
  e: GameEvent,
  actor: string,
  target: string,
): FightCue {
  const text =
    kind === 'contest'
      ? tx(l, `${actor}也來搶${target}！`, `${actor} contests ${target}!`, `${actor}也来抢${target}！`)
      : kind === 'dive'
        ? tx(l, `${actor}越塔了！`, `${actor} dives the tower!`)
        : tx(l, `${actor}緊追${target}！`, `${actor} chases ${target}!`, `${actor}紧追${target}！`)
  return {
    kind,
    source: e.source,
    target: e.target,
    open: { text, mood: 'tense', cue: kind === 'contest' ? 'whisper' : 'urgent' },
    next: { text, mood: 'hype', cue: 'fast' },
  }
}
