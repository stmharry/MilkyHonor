import { tr, tx } from '../i18n.ts'
import { arenas } from '../sim/maps.ts'
import { dist } from '../sim/math.ts'
import type { Frame, Lang, Mode, Unit, Vec } from '../sim/types.ts'
import { modes } from '../ui/words.ts'

export function broadcastMode(lang: Lang, mode: Mode) {
  return mode === 'aram' ? tr(lang, modes.aram) : mode === 'duel' ? '1v1' : '5v5'
}

export const shrineName = (l: Lang) => tx(l, '治療神壇', 'Healing shrine', '治疗神坛')

// Never consult the unfiltered world. A fogged shrine has an infinite deadline.
export function shrineContest(frame: Frame, heroes: Unit[]) {
  let best: { shrine: Vec; group: Unit[] } | undefined
  for (const [i, shrine] of arenas.aram.runes.entries()) {
    if (!(frame.runes[i] <= frame.time)) continue
    const group = heroes.filter((u) => u.hp > 0 && dist(u, shrine) <= 5)
    if (!group.some((u) => u.team === 0) || !group.some((u) => u.team === 1)) continue
    if (!best || group.length > best.group.length) best = { shrine, group }
  }
  return best
}
