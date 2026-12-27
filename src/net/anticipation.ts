import type { Action, Frame, GameEvent, Unit } from '../sim/types.ts'
import { RECALL_SECONDS } from '../sim/rules.ts'
import type { ActionCue, Feedback } from './feedback.ts'
import { planAction } from './plan-action.ts'

export interface Attempt extends ActionCue {
  // Events and projectiles already on the wire when the finger went down
  // cannot confirm a subsequent input, even if their hero and tag match.
  after: number
  afterShot: number
  accepted?: GameEvent
}

function sameAction(a: GameEvent, b: GameEvent) {
  if (a.source !== b.source || a.type !== b.type) return false
  switch (a.type) {
    case 'cast':
      return a.slot === b.slot && a.tag === b.tag
    case 'buy':
      return a.tag === b.tag && a.amount === b.amount
    case 'spell':
    case 'effect':
      return a.tag === b.tag
    case 'attack':
      return true // targets can change just before the actual swing
    case 'recall':
      return true
    default:
      return false
  }
}

// Private to one player's render session. Commands remain edge-triggered.
// A cue can survive its acknowledgement without adding an event to the world.
export class Anticipation implements Feedback {
  readonly cues: Attempt[] = []
  readonly hiddenEvents = new Set<number>()
  readonly quietShots = new Set<number>()
  private attack?: Attempt
  private cast?: Attempt

  get attackAge() {
    return this.attack?.age
  }
  get castAge() {
    return this.cast?.age
  }

  start(frame: Frame, me: Unit, action: Action, seq: number) {
    if (me.hp <= 0 || this.cues.length >= 32) return
    const plan = planAction(frame, me, action, seq)
    if (!plan) return
    const e = plan.event
    // Never replay an auto repeat or an accidental double tap while its
    // readiness is unknown. Independent edges still reach the server.
    if (this.cues.some((c) => !c.accepted && sameAction(c.event, e))) return
    const cue: Attempt = {
      ...plan,
      seq,
      age: 0,
      after: frame.events.at(-1)?.id ?? 0,
      afterShot: plan.ranged ? frame.shots.reduce((n, s) => Math.max(n, s.id), 0) : 0,
    }
    this.cues.push(cue)
    if (e.type === 'attack') this.attack = cue
    if (e.type === 'cast') this.cast = cue
    this.apply(me, cue)
    return cue
  }

  private apply(me: Unit, c: Attempt) {
    const e = c.event
    if (e.type === 'attack') {
      me.lastAttackAt = e.time
      me.target = e.target
    } else if (e.type === 'cast') {
      me.lastCastAt = e.time
      me.lastSlot = e.slot!
    }
    if (e.type !== 'buy') me.recallUntil = e.type === 'recall' ? e.time + RECALL_SECONDS : 0
  }

  facing(afterSeq: number) {
    for (let i = this.cues.length - 1; i >= 0; i--) {
      const c = this.cues[i]
      if (c.seq < afterSeq) break
      if (c.facing && (c.age < 0.17 || !c.accepted)) return c.facing
    }
  }

  private drop(i: number) {
    const c = this.cues[i]
    if (this.attack === c) this.attack = undefined
    if (this.cast === c) this.cast = undefined
    this.cues.splice(i, 1)
  }

  advance(dt: number) {
    for (let i = this.cues.length - 1; i >= 0; i--) {
      const c = this.cues[i]
      c.age += dt
      if (c.age > 2.4) this.drop(i)
    }
  }

  // Match only newly observed events from this seat, exactly once. Events
  // stay visible to HUD, stats, damage, kill feed and spectator logic.
  reconcile(frame: Frame, me: Unit, ack: number) {
    for (const id of this.hiddenEvents)
      if (!frame.events.some((e) => e.id === id)) this.hiddenEvents.delete(id)
    for (const id of this.quietShots) if (!frame.shots.some((s) => s.id === id)) this.quietShots.delete(id)
    for (let i = 0; i < this.cues.length; i++) {
      const c = this.cues[i]
      if (c.accepted) continue
      if (c.seq > ack) {
        this.apply(me, c)
        continue
      }
      const event = frame.events.find(
        (e) => e.id > c.after && !this.hiddenEvents.has(e.id) && sameAction(e, c.event),
      )
      if (!event) {
        // The server consumed the edge without executing it (e.g. stun).
        this.drop(i--)
        continue
      }
      c.accepted = event
      this.hiddenEvents.add(event.id)
      if (c.ranged) {
        const shot = frame.shots.find(
          (s) =>
            s.id > c.afterShot &&
            s.source === me.id &&
            s.tag === event.tag &&
            (!s.target || s.target === event.target) &&
            !this.quietShots.has(s.id),
        )
        if (shot) this.quietShots.add(shot.id)
      }
      if (event.type === 'spell' && (event.tag === 'restore' || event.tag === 'heal')) {
        const selfHeal = frame.events.find(
          (e) => e.type === 'heal' && e.source === me.id && e.target === me.id && e.time === event.time,
        )
        if (selfHeal) this.hiddenEvents.add(selfHeal.id)
      }
    }
    // Auto-chasing can cause a fresh, unpredicted attack. Do not let an
    // earlier acknowledged pose mask it. Same rule for a later real cast.
    if (this.attack?.accepted && me.lastAttackAt > this.attack.accepted.time + 0.001) this.attack = undefined
    if (this.cast?.accepted && me.lastCastAt > this.cast.accepted.time + 0.001) this.cast = undefined
  }

  reset() {
    this.attack = this.cast = undefined
    this.cues.length = 0
    this.hiddenEvents.clear()
    this.quietShots.clear()
  }
}
