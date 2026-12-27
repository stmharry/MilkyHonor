import type { Buff, Status, Unit } from './types.ts'

const epsilon = 1e-7
type Shield = { value: number; until: number }

// The wire needs only the current strength, duration and shield total. Shorter
// effects and their eventual replacements stay with this match's simulation.
export class TimedEffects {
  private readonly weaker = new WeakMap<Buff, Buff>()
  private readonly shields = new WeakMap<Unit['state'], Shield[]>()

  // Keep only effects that can become relevant. Strength decreases and expiry
  // increases down the chain. A cleanse drops the head and all its tails.
  private combine(current: Buff, added: Buff): Buff {
    if (added.value < current.value) {
      if (added.until > current.until) {
        const next = this.weaker.get(current)
        this.weaker.set(current, next ? this.combine(next, added) : added)
      }
      return current
    }
    if (added.value === current.value && added.until <= current.until) return current
    let behind: Buff | undefined = current
    while (behind && behind.until <= added.until) behind = this.weaker.get(behind)
    if (behind) this.weaker.set(added, behind)
    return added
  }

  remaining(effect: Buff, now: number) {
    let next = this.weaker.get(effect)
    while (next && next.until <= now + epsilon) next = this.weaker.get(next)
    return next
  }

  merge(key: Status, prior: Buff | undefined, added: Buff, now: number): Buff {
    if (prior && prior.until <= now + epsilon) prior = this.remaining(prior, now)
    if (!prior) return added
    switch (key) {
      case 'slow':
      case 'haste':
      case 'frenzy':
      case 'weaken':
      case 'shred':
      case 'armorShred':
      case 'reduction':
      case 'empower':
        return this.combine(prior, added)
      default:
        // Leave counters, taunt ownership and periodic damage with their
        // original refresh rules. They are not competing stat modifiers.
        if (prior.value > added.value && prior.until > added.until) return prior
        if (prior.value === added.value) added.until = Math.max(prior.until, added.until)
        return added
    }
  }

  // Selling HP can immediately cap the public pool. Before the next change,
  // trim any excess from its earliest deadlines, preserving the overheal layer.
  private ordinary(u: Unit) {
    const layers = this.shields.get(u.state)
    if (!layers?.length) return layers
    let excess = (u.buffs.drinker?.value ?? 0) - u.shield
    for (const part of layers) excess += part.value
    while (layers.length && excess > epsilon) {
      const first = layers[0]
      const used = Math.min(first.value, excess)
      first.value -= used
      excess -= used
      if (first.value <= epsilon) layers.shift()
    }
    return layers
  }

  // Each ordinary shield keeps its own expiry. Drinker and the ARAM Barrier
  // share one separately capped pool that can refresh on another overheal.
  grant(u: Unit, amount: number, until: number) {
    const ordinary = u.shield - (u.buffs.drinker?.value ?? 0)
    let layers = this.ordinary(u)
    if (!layers || ordinary <= epsilon) {
      layers = ordinary > epsilon ? [{ value: ordinary, until: u.shieldUntil }] : []
      this.shields.set(u.state, layers)
    }
    let at = layers.length
    while (at && layers[at - 1].until > until) at--
    if (at && layers[at - 1].until === until) layers[at - 1].value += amount
    else layers.splice(at, 0, { value: amount, until })
    u.shieldUntil = layers[layers.length - 1].until
  }

  // Absorb with the nearest expiry first, including when the overheal pool
  // expires between two ordinary shields.
  absorb(u: Unit, amount: number) {
    const layers = this.ordinary(u)
    u.shield = Math.max(0, u.shield - amount)
    while (amount > 0) {
      const drain = u.buffs.drinker
      const ordinary = layers?.[0]
      const first = drain && (!ordinary || drain.until <= ordinary.until) ? drain : ordinary
      if (!first) break
      const used = Math.min(first.value, amount)
      first.value -= used
      amount -= used
      if (first.value > 0) break
      if (first === drain) delete u.buffs.drinker
      else {
        layers!.shift()
        if (!layers!.length) u.shieldUntil = 0
      }
    }
  }

  expire(u: Unit, now: number) {
    const drain = u.buffs.drinker
    if (drain && drain.until <= now + epsilon) {
      u.shield = Math.max(0, u.shield - drain.value)
      delete u.buffs.drinker
    }
    const layers = this.shields.get(u.state)
    if (layers?.length && layers[0].until <= now + epsilon) this.ordinary(u)
    while (layers?.length && layers[0].until <= now + epsilon) {
      u.shield = Math.max(0, u.shield - layers.shift()!.value)
    }
    if (u.shieldUntil <= now + epsilon) {
      u.shieldUntil = 0
      u.shield = u.buffs.drinker?.value ?? 0
    }
  }
}
