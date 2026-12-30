import { tr, tx } from '../i18n.ts'
import { ratings } from '../meta/performance.ts'
import { shutdownBounty } from '../sim/bounty.ts'
import type { Frame, Lang, Words } from '../sim/types.ts'
import { laneName, player, side } from './analysis.ts'
import { bossCue, killCue } from './copy/fight.ts'
import { castName } from './names.ts'
import type { Highlight, Timeline, VoiceClause } from './types.ts'
import { plainLine } from './voice-line.ts'

const combos: Words[] = [
  ['雙殺', 'Double kill', '双杀'],
  ['三殺', 'Triple kill', '三杀'],
  ['四殺', 'Quadra kill', '四杀'],
  ['五殺', 'Penta kill', '五杀'],
]

// Both clocks come from the same snapshot. The frame's rolling event window
// can still contain several earlier plays, even on a newly captured odd tick.
function priority(frame: Frame, e: Highlight) {
  if (e.time !== frame.time || e.team === 2) return 0
  if (e.type === 'end') return frame.winner === e.team ? 5 : 0
  if (frame.winner !== null) return 0
  if (e.type === 'kill') {
    if (e.ace) return 4
    return e.first || (e.multi ?? 0) >= 2 || shutdownBounty(e.shutdown) || (e.streak ?? 0) >= 4 ? 3 : 2
  }
  if (e.type === 'tower' && e.tag !== 'crystal') {
    const tower = frame.units.find((u) => u.id === e.target)
    if (tower?.kind === 'crystal') return 0
    const inner = frame.mode === 'aram' ? 2 : 3
    return tower?.kind === 'tower' && (tower.tier === inner || frame.mode === 'duel') ? 3 : 2
  }
  if (frame.mode !== 'aram' && e.type === 'objective' && (e.tag === 'tyrant' || e.tag === 'overlord'))
    return e.steal ? 3 : 2
  if (e.type === 'effect' && e.tag === 'lead') return e.comeback ? 3 : 2
  return 0
}

export function delayedEvent(frame: Frame, add: Timeline): Highlight | undefined {
  const seen = new Set<number>()
  let best: Highlight | undefined
  let rank = 0
  for (const e of add.events) {
    const weight = priority(frame, e)
    if (!weight || seen.has(e.id)) continue
    seen.add(e.id)
    if (weight >= rank) {
      best = e
      rank = weight
    }
  }
  // Reporter breaks ties in timeline order. Leave a winning gold sample to
  // the desk instead of preparing a different play on the same tick.
  return best?.type === 'effect' ? undefined : best
}

function victory(l: Lang, f: Frame, team: Highlight['team']) {
  const who = side(l, team)
  if (f.mode === 'duel') {
    const winner = f.roster.find((u) => u.team === team)
    const name = winner && castName(l, winner)
    if (name)
      return tx(
        l,
        `${who}的${name}贏得這場單挑！`,
        `${who}’s ${name} wins the Duel!`,
        `${who}的${name}赢得这场单挑！`,
      )
  }
  const win = tx(l, `${who}獲勝！`, `${who} wins!`, `${who}获胜！`)
  const awards = ratings(f)
  const mvp = f.roster.find((u) => u.team === team && awards.get(u.id)?.medal === 'MVP')
  const name = mvp && player(l, f, mvp.id)
  return name ? win + tx(l, `本場 MVP 是${name}！`, ` MVP goes to ${name}!`, `本场 MVP 是${name}！`) : win
}

// Only an open request accepts a delivery cue. An ordinary speak request
// must match the host's prepared text and mood without any extra fields.
function line({ text, mood, cue }: VoiceClause, open = false) {
  const clean = plainLine(text)
  if (clean) return { open, clause: open ? { text: clean, mood, cue } : { text: clean, mood } }
}

export function delayedLead(
  lang: Lang,
  frame: Frame,
  event: Highlight,
): { open: boolean; clause: VoiceClause } | undefined {
  const rank = priority(frame, event)
  if (!rank || event.type === 'effect') return
  if (event.type === 'end') return line({ text: victory(lang, frame, event.team), mood: 'hype' })
  const actor = player(lang, frame, event.source) ?? side(lang, event.team)
  if (event.type === 'kill') {
    const victim = player(lang, frame, event.target) ?? tx(lang, '對手', 'a rival', '对手')
    const count = event.multi ?? 0
    const multi = Number.isInteger(count) && count >= 2 ? tr(lang, combos[Math.min(count, 5) - 2]) : ''
    const bonus = shutdownBounty(event.shutdown)
    const { open, next } = killCue(lang, event, actor, victim, multi, !!bonus)
    if (open) return line(open, true)
    // A continuation can rely on an earlier call. A standalone multi needs
    // the victim too, unless the shutdown already named both players.
    let text = next.text
    if (multi && !bonus) text = tx(lang, `${victim}倒了！`, `${victim} goes down! `) + text
    if (bonus) text += tx(lang, `懸賞 ${bonus} 金！`, ` ${bonus} bounty gold!`, `悬赏 ${bonus} 金！`)
    const run = event.streak ?? 0
    if (run >= 6) text += tx(lang, '天下無雙！', ' Godlike!', '天下无双！')
    else if (run >= 4) text += tx(lang, '勢不可擋！', ' Unstoppable!', '势不可挡！')
    return line({ text, mood: next.mood })
  }
  if (event.type === 'objective') {
    const boss = event.tag === 'tyrant' ? tx(lang, '暴君', 'Tyrant') : tx(lang, '主宰', 'Overlord')
    return line(bossCue(lang, event, actor, boss).next)
  }
  if (event.type === 'tower') {
    const tower = frame.units.find((u) => u.id === event.target && u.kind === 'tower')
    const road = laneName(lang, tower?.lane)
    const fact = road
      ? tx(lang, `${actor}拆掉了${road}塔。`, `${actor} takes down the ${road} tower.`)
      : tx(lang, `${actor}拆掉一座塔。`, `${actor} takes a tower.`)
    if (rank === 3)
      return line({ text: fact + tx(lang, '水晶暴露！', ' The crystal is exposed!'), mood: 'shock' })
    return line({ text: fact, mood: 'calm' })
  }
}
