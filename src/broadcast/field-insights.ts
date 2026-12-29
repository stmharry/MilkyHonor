import { tr } from '../i18n.ts'
import { augments, type Augment } from '../sim/augments.ts'
import { shutdownBounty } from '../sim/bounty.ts'
import { items } from '../sim/items/catalog.ts'
import { dist } from '../sim/math.ts'
import { openingGate } from '../sim/rules.ts'
import type { Frame, Lang, Unit } from '../sim/types.ts'
import { canSiege, enemy, heroNames, waveUnit } from '../sim/units.ts'
import { laneName, player, side } from './analysis.ts'
import { describe, type Insight, type Metric } from './copy/insights.ts'
import { Rotation } from './rotation.ts'
import type { BoothStyle, Callout } from './types.ts'

type Style = Exclude<BoothStyle, 'auto'>
type Snapshot = {
  bounty: number
  draws: number
  hats: number
  offense: boolean
  wounds: boolean
  peaks: Partial<Record<Augment, number>>
}
type Topic = Insight['topic']
type Candidate = { fact: Insight; actor: Unit; weight: number }
const spacing: Record<Topic, number> = {
  save: 7,
  bounty: 9,
  augment: 12,
  hats: 10,
  wounds: 24,
  gear: 32,
  quiet: 28,
  pressure: 35,
}
const milestones = [3, 5, 10, 15, 20, 23, 30, 40, 50]
const stackMarks = [10, 25, 50, 100, 200]
const earlyMarks = [5, 10, 20, 30]
const cardMarks: Partial<Record<Augment, number[]>> = {
  slap: earlyMarks,
  deft: [10],
  tankEngine: [10, 20, 40, 60],
  mindMatter: stackMarks,
  evil: stackMarks,
  windup: stackMarks,
  duality: stackMarks,
  siphon: earlyMarks,
  scoped: earlyMarks,
  vitality: earlyMarks,
  tapDancer: stackMarks,
  symphony: [12],
  curse: stackMarks,
  conduit: stackMarks,
  siege: [2],
}
// These permanent stacks always arrive under a kill or tower call.
const afterPlay: Partial<Record<Augment, 'kill' | 'tower'>> = {
  siphon: 'kill',
  scoped: 'kill',
  vitality: 'kill',
  siege: 'tower',
}
const variants = [false, true]
const metrics: Metric[] = ['lastHits', 'damage', 'earned']
const progress: Record<Metric, number> = { lastHits: 4, damage: 800, earned: 500 }
const offensive = (id: string) => items[id]?.group === 'physical' || items[id]?.group === 'magic'
const antiheal = (id: string) => id === 'punish' || id === 'venom'
const hatWeight = (n: number) => (n >= 23 ? 7 : n >= 10 ? 5 : 3)

// A kill can grant stacks, bounty and hats on the same tick.
// Keep one short follow-up and recheck the current roster before speaking.
type Follow = { id: number; weight: number; until: number } & (
  { topic: 'bounty' | 'hats' } | { topic: 'augment'; card: Augment }
)

export class FieldInsights {
  private readonly rotation: Rotation
  private readonly previous = new Map<number, Snapshot>()
  private readonly next = new Map<Topic, number>()
  private readonly leaders = new Map<Metric, { id: number; value: number }>()
  private readonly timers = new Map<string, number>()
  private follow?: Follow
  private at = -Infinity
  private cursor = 0
  private ready = 0
  private lull = 0
  private metric: number
  // Tape counts down from -1. LiveCommentary counts up from MIN_SAFE_INTEGER.
  private serial = -(2 ** 52)

  constructor(
    private readonly lang: Lang,
    seed: number,
  ) {
    this.rotation = new Rotation(seed)
    this.metric = (seed >>> 0) % metrics.length
  }

  update(f: Frame, style: Style, canSpeak: boolean, quietSeconds: number): Callout | undefined {
    const now = f.time
    const prior = this.at
    if (now === prior) return
    if (this.follow && now > this.follow.until) this.follow = undefined
    this.at = now
    const baseline = now < prior || now - prior > 2
    if (baseline) {
      this.follow = undefined
      this.lull = now + 6
      if (now < prior) {
        this.previous.clear()
        this.next.clear()
        this.leaders.clear()
        this.timers.clear()
        this.cursor = this.ready = 0
      }
    }
    const open = !baseline && canSpeak && f.winner === null && now >= this.ready
    let best: Candidate | undefined
    const offer = (actor: Unit, fact: Insight, weight: number) => {
      if (!open || weight <= (best?.weight ?? 0) || now < (this.next.get(fact.topic) ?? 0)) return
      best = { fact, actor, weight }
    }

    // Consume the overlapping event window even when another voice has the floor.
    const cursor = this.cursor
    this.cursor = f.events.at(-1)?.id ?? cursor
    for (let i = f.events.length - 1; open && i >= 0; --i) {
      const e = f.events[i]
      if (e.id <= cursor || e.time < prior || now - e.time >= 1) break
      if (e.type !== 'effect' || e.time > now) continue
      if (e.tag !== 'item-shell' && e.tag !== 'item-preserve' && e.tag !== 'item-stasis') continue
      const u = f.roster.find((v) => v.id === e.source)
      if (!u || u.hp <= 0 || u.team !== e.team) continue
      if (e.tag === 'item-stasis' && u.hp > u.stats.hp * 0.3) continue
      offer(u, { topic: 'save', effect: e.tag }, e.tag === 'item-stasis' ? 8 : 9)
    }

    for (const u of f.roster) {
      const old = this.previous.get(u.id)
      const bounty = u.hp > 0 ? shutdownBounty(u.state.streak) : 0
      const hats = f.mode === 'aram' ? (u.hats ?? 0) : 0
      const draws = f.mode === 'aram' ? (u.augments?.length ?? 0) : 0
      // Keep personal bests even during gaps and other calls. A timed buff
      // expiring and rebuilding must not replay the same milestone.
      const peaks = old?.peaks ?? {}
      if (draws && u.augmentStacks) {
        for (const card of u.augments!) {
          const count = u.augmentStacks[card] ?? 0
          const peak = peaks[card] ?? 0
          if (count <= peak || !Object.hasOwn(augments, card)) continue
          peaks[card] = count
          if (!old || baseline || f.winner !== null || u.hp <= 0) continue
          if (!cardMarks[card]?.some((n) => peak < n && count >= n)) continue
          if (open) offer(u, { topic: 'augment', card, stacks: count }, 4)
          else if (!this.follow && afterPlay[card]) {
            const play = f.events.some(
              (e) =>
                e.type === afterPlay[card] &&
                e.team === u.team &&
                e.id > cursor &&
                e.time >= prior &&
                e.time <= now,
            )
            if (play) this.follow = { id: u.id, topic: 'augment', card, weight: 2, until: now + 4.5 }
          }
        }
      }
      const gear = old?.offense ? undefined : u.items.find(offensive)
      const wounds = old?.wounds ? undefined : u.items.find(antiheal)
      if (old && !gear && !wounds && old.bounty === bounty && old.hats === hats && old.draws === draws)
        continue
      this.previous.set(u.id, {
        bounty,
        hats,
        draws,
        peaks,
        offense: !!gear || !!old?.offense,
        wounds: !!wounds || !!old?.wounds,
      })
      if (!old || baseline || f.winner !== null) continue
      const milestone = hats > old.hats && milestones.some((n) => old.hats < n && hats >= n)
      const raised = bounty > old.bounty
      if (raised || milestone) {
        const kill = f.events.some(
          (e) => e.type === 'kill' && e.team === u.team && e.id > cursor && e.time >= prior,
        )
        if (kill && (!open || quietSeconds < 2)) {
          const topic = milestone && (!raised || hats >= 23) ? 'hats' : 'bounty'
          const weight = topic === 'hats' ? hatWeight(hats) : 6
          if (weight >= (this.follow?.weight ?? 0))
            this.follow = { id: u.id, topic, weight, until: now + 4.5 }
        } else {
          if (raised) offer(u, { topic: 'bounty', bounty }, 6)
          if (milestone) offer(u, { topic: 'hats', hats }, hatWeight(hats))
        }
      }
      if (!open) continue
      if (wounds) offer(u, { topic: 'wounds', item: wounds }, 4)
      else if (gear) offer(u, { topic: 'gear', item: gear }, 2)
      for (let i = old.draws; i < draws; i++) {
        const card = u.augments![i]
        if (!Object.hasOwn(augments, card)) continue
        const special = card === 'hatter' || card === 'micro' || card === 'colossus'
        if (special || card === 'windup' || card === 'axiomSurge' || augments[card].rank === 'prismatic')
          offer(u, { topic: 'augment', card }, special ? 7 : 5)
      }
    }
    if (this.follow) {
      const follow = this.follow
      const { id, topic, weight } = follow
      const u = f.roster.find((v) => v.id === id)
      const current = this.previous.get(id)
      if (!u || u.hp <= 0 || !current) this.follow = undefined
      else if (topic === 'augment') {
        const card = follow.card
        const stacks = u.augmentStacks?.[card]
        if (!stacks || !u.augments?.includes(card)) this.follow = undefined
        else if (open && quietSeconds >= 2) offer(u, { topic, card, stacks }, weight)
      } else if (!current[topic]) this.follow = undefined
      else if (open && quietSeconds >= 2) {
        if (topic === 'bounty') offer(u, { topic, bounty: current.bounty }, weight)
        else offer(u, { topic, hats: current.hats }, weight)
      }
    }
    if (!open) return
    if (!best && now >= this.lull && now >= openingGate(f.mode) + 5 && quietSeconds >= 5)
      best = this.analysis(f)
    if (!best) return
    const { actor, fact, weight } = best
    const team = fact.topic === 'pressure' && actor.team !== 2 ? enemy(actor.team) : actor.team
    const l = this.lang
    const who = player(l, f, actor.id) ?? side(l, team)
    const { title, body, spoken, mood } = describe(l, style, this.rotation.pick(variants), who, fact)
    this.follow = undefined
    this.next.set(fact.topic, now + spacing[fact.topic])
    this.ready = now + (style === 'analyst' ? 5 : 7)
    if (!weight) this.lull = now + spacing.quiet
    return {
      id: this.serial--,
      time: now,
      team,
      // Share the pick cooldown, but skip the booth's fresh-hand replies.
      topic: 'stacks' in fact ? 'stacks' : fact.topic,
      priority: weight >= 5 ? 1 : 0,
      title: team === 2 ? title : side(l, team) + ' · ' + title,
      body,
      spoken,
      mood,
    }
  }

  private analysis(f: Frame): Candidate | undefined {
    // No useful change? Avoid scanning the whole map on every network tick.
    this.lull = f.time + 1
    if (f.mode === 'classic') {
      for (const u of f.units) {
        if ((u.kind !== 'tyrant' && u.kind !== 'overlord') || u.hp > 0) continue
        const seconds = Math.ceil(u.deadUntil - f.time)
        if (!(seconds >= 7 && seconds <= 20) || this.timers.get(u.kind) === u.deadUntil) continue
        this.timers.set(u.kind, u.deadUntil)
        const boss = tr(this.lang, heroNames[u.kind])
        return { actor: u, weight: 0, fact: { topic: 'quiet', boss, seconds } }
      }
    }
    if (f.time >= (this.next.get('pressure') ?? 0)) {
      for (const u of f.units) {
        if (u.kind !== 'tower' || u.team === 2 || u.hp <= 0 || !canSiege(f, u)) continue
        if (f.roster.some((v) => v.team === u.team && v.hp > 0 && dist(u, v) <= 10)) continue
        const count = f.units.filter(
          (v) => v.team !== u.team && v.hp > 0 && waveUnit(v) && dist(u, v) <= 9,
        ).length
        if (count < 3) continue
        const lane = f.mode === 'classic' ? laneName(this.lang, u.lane) : ''
        return { actor: u, weight: 0, fact: { topic: 'pressure', count, lane } }
      }
    }
    for (let i = 0; i < metrics.length; i++) {
      const metric = metrics[this.metric++ % metrics.length]
      const [a, b] = [...f.roster].sort((x, y) => y.score[metric] - x.score[metric])
      if (!b) return
      const value = Math.round(a.score[metric])
      const gap = value - Math.round(b.score[metric])
      const last = this.leaders.get(metric)
      if (
        gap <= 0 ||
        value < progress[metric] ||
        (last?.id === a.id && value - last.value < progress[metric])
      )
        continue
      this.leaders.set(metric, { id: a.id, value })
      return { actor: a, weight: 0, fact: { topic: 'quiet', metric, value, gap } }
    }
  }
}
