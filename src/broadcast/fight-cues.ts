import { tx } from '../i18n.ts'
import { dir, dist, dot } from '../sim/math.ts'
import type { Frame, GameEvent, Lang, Unit } from '../sim/types.ts'
import { boss } from '../sim/units.ts'
import { player, side } from './analysis.ts'
import { baseCue, contactCue } from './copy/fight.ts'
import type { Callout, FightCue } from './types.ts'

function pursuit(f: Frame, attacker: Unit, target: Unit) {
  // Mirror the simulation's tower aggro and LiveCommentary's chase checks.
  if (
    f.units.some(
      (u) =>
        u.kind === 'tower' &&
        u.team === target.team &&
        u.hp > 0 &&
        dist(u, attacker) < u.stats.range + 0.6 &&
        dist(u, target) < u.stats.range + 0.6,
    )
  )
    return 'dive'
  if (!attacker.moving || !target.moving || target.hp >= 0.3 * target.stats.hp || dist(attacker, target) > 9)
    return
  const away = dir(attacker, target)
  if (dot(away, attacker.dir) > 0 && dot(away, target.dir) > 0) return 'chase'
}

// Tape carries the outcomes. Read the overlapping hit window separately so
// the second side entering the pit can be heard even during 'epic' cooldown.
export class FightHits {
  private cursor = 0
  private lastBossHit = new Map<number, GameEvent>()
  private next = new Map<FightCue['kind'], number>()

  constructor(private lang: Lang) {}

  read(f: Frame, previous: number) {
    const calls: Callout[] = []
    for (const e of f.events) {
      if (e.id <= this.cursor || e.time > f.time) continue
      this.cursor = e.id
      if (e.type !== 'hit' || e.time < previous || f.time - e.time >= 1 || e.team === 2) continue
      const target = f.units.find((u) => u.id === e.target)
      if (!target || target.hp <= 0 || target.team === e.team) continue
      const kind = this.classify(f, e, target)
      if (!kind || e.time < (this.next.get(kind) ?? 0)) continue
      this.next.set(kind, e.time + 12) // Same category spacing as LiveCommentary.
      const l = this.lang
      const actor = player(l, f, e.source) ?? side(l, e.team)
      const name =
        kind === 'contest'
          ? target.kind === 'tyrant'
            ? tx(l, '暴君', 'Tyrant')
            : tx(l, '主宰', 'Overlord')
          : (player(l, f, target.id) ?? side(l, target.team))
      const fight = kind === 'base' ? baseCue(l, e, actor) : contactCue(l, kind, e, actor, name)
      const title =
        kind === 'contest'
          ? tx(l, name + '爭奪', name + ' contest', name + '争夺')
          : kind === 'dive'
            ? tx(l, '越塔', 'Tower dive')
            : kind === 'chase'
              ? tx(l, '追擊', 'Chase', '追击')
              : tx(l, '水晶告急', 'Crystal under attack')
      const line = fight.open ?? fight.next
      calls.push({
        id: e.id,
        time: e.time,
        team: e.team,
        priority: kind === 'base' ? 3 : 1,
        topic: kind,
        title: side(l, e.team) + ' · ' + title,
        body: line.text,
        spoken: line.text,
        mood: 'tense',
        fight,
      })
    }
    return calls
  }

  private classify(f: Frame, e: GameEvent, target: Unit) {
    if (target.kind === 'crystal') return 'base'
    if (target.kind === 'hero') {
      const attacker = f.roster.find((u) => u.id === e.source && u.team === e.team && u.hp > 0)
      if (attacker) return pursuit(f, attacker, target)
    }
    if (f.mode === 'classic' && boss(target)) {
      const prior = this.lastBossHit.get(target.id)
      this.lastBossHit.set(target.id, e)
      if (prior && prior.team !== e.team && prior.time <= e.time && e.time - prior.time <= 1.8)
        return 'contest'
    }
  }
}
