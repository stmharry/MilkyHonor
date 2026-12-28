import { has, type Augment } from './augments.ts'
import type { Context, Hit } from './kit.ts'
import type { Unit } from './types.ts'
import { refresh, STEP } from './units.ts'

const epsilon = 1e-7
const temporary = ['deft', 'duality', 'tapDancer', 'symphony'] as const

// Snapshots may still refer to the previous map. Never change a published
// count in place. Zero means removing a badge, including its Duality split.
function setCount(u: Unit, id: Augment, count: number) {
  if (count > 0) u.augmentStacks = { ...u.augmentStacks, [id]: count }
  else {
    const next = { ...u.augmentStacks }
    delete next[id]
    if (Object.keys(next).length) u.augmentStacks = next
    else delete u.augmentStacks
    if (id === 'duality') delete u.dualityAttacks
  }
}

function add(u: Unit, id: Augment, n = 1) {
  const prior = u.augmentStacks?.[id] ?? 0
  if ((id === 'deft' && prior >= 10) || (id === 'symphony' && prior >= 12)) return false
  setCount(u, id, prior + n)
  return true
}

export function ready(u: Unit, key: string, now: number, duration: number) {
  if (u.state[key] > now + epsilon) return false
  u.state[key] = now + duration
  return true
}

// A recast button can temporarily show a shorter lockout than the real
// cooldown. Apply each refund once to both clocks.
export function refund(c: Context, factor: number, flat = 0, ultimate = false) {
  const u = c.self
  for (const i of [0, 1, 2] as const) {
    if (i === 2 && !ultimate) return
    u.cd[i] = Math.max(0, u.cd[i] * factor - flat)
    const key = 'readyAt' + i
    const remaining = u.state[key] - c.now
    if (remaining > 0) u.state[key] = c.now + Math.max(0, remaining * factor - flat)
  }
}

export function growthTick(u: Unit, now: number) {
  let changed = false
  if (u.state.engineUntil >= now - epsilon) {
    const ticks = (u.state.engineTicks ?? 0) + 1
    u.state.engineTicks = ticks % (12 / STEP)
    if (!u.state.engineTicks && has(u, 'tankEngine')) changed = add(u, 'tankEngine')
  }
  if (u.augmentStacks) {
    for (const id of temporary) {
      if (!u.augmentStacks?.[id] || u.state[id + 'Until'] > now + epsilon) continue
      setCount(u, id, 0)
      delete u.state[id + 'Until']
      changed = true
    }
  }
  if (changed) refresh(u)
}

export function endCombatStacks(u: Unit) {
  for (const id of temporary) if (u.augmentStacks?.[id]) setCount(u, id, 0)
}

export function turretGrowth(u: Unit) {
  if (has(u, 'siege')) {
    add(u, 'siege')
    refresh(u)
  }
}

export function takedownGrowth(c: Context) {
  const u = c.self
  let changed = false
  for (const id of ['tankEngine', 'siphon', 'scoped', 'vitality', 'curse'] as const) {
    if (!has(u, id)) continue
    add(u, id, id === 'curse' ? 3 : 1)
    changed = true
  }
  if (changed) refresh(u)
  if (has(u, 'vitality')) c.heal(u, u.stats.hp * 0.12)
  if (has(u, 'exec')) refund(c, 0.65)
}

export function immobilize(by: Unit, target: Unit, now: number) {
  if (target.kind !== 'hero' || !has(by, 'slap') || !ready(by, 'slap' + target.id, now, 3)) return
  add(by, 'slap')
  refresh(by)
}

export function castGrowth(c: Context) {
  const u = c.self
  if (!has(u, 'duality')) return
  u.state.dualityUntil = c.now + 6
  add(u, 'duality')
  refresh(u)
}

// One object per cast, captured by projectiles and delayed zone ticks. A
// second cast never steals the first one's cooldown or resets it early.
export type CastWindow = { evilAt?: number }

export function hitGrowth(c: Context, target: Unit, hit: Hit, cast?: CastWindow) {
  const { self: u, now } = c
  const hero = target.kind === 'hero'
  let changed = false
  if (hero) {
    if (has(u, 'curse') && ready(u, 'curseAt', now, 2)) changed = add(u, 'curse')
    if (!hit.secondary && (hit.basic || hit.skill) && has(u, 'symphony')) {
      u.state.symphonyUntil = now + 6
      changed = add(u, 'symphony') || changed
    }
    if (!hit.secondary && hit.skill) {
      if (has(u, 'mindMatter') && ready(u, 'matterAt', now, 2)) changed = add(u, 'mindMatter')
      if (has(u, 'evil')) {
        const window = cast ?? u.state
        if ((window.evilAt ?? 0) <= now + epsilon) {
          window.evilAt = now + 1.5
          changed = add(u, 'evil')
        }
      }
    }
  }
  if (!hit.secondary && hit.basic) {
    if (hero && has(u, 'deft')) {
      u.state.deftUntil = now + 5
      changed = add(u, 'deft') || changed
    }
    if (has(u, 'duality')) {
      u.state.dualityUntil = now + 6
      u.dualityAttacks = (u.dualityAttacks ?? 0) + 1
      changed = add(u, 'duality')
    }
    if (has(u, 'tapDancer')) {
      u.state.tapDancerUntil = now + 5
      changed = add(u, 'tapDancer')
    }
  }
  if (changed) refresh(u)
}

type Ember = { c: Context; target: Unit; next: number; ticks: number }

// Each burn keeps its own four pulses and source. Only the active layer
// count is public. A kill on a pulse can remove several layers at once.
export class Conduits {
  private active = new Set<Ember>()

  ignite(c: Context, target: Unit) {
    if (target.hp <= 0) return
    this.active.add({ c, target, next: c.now + 1, ticks: 4 })
    add(c.self, 'conduit')
  }

  private remove(layer: Ember) {
    if (!this.active.delete(layer)) return
    const u = layer.c.self
    setCount(u, 'conduit', (u.augmentStacks?.conduit ?? 1) - 1)
  }

  clear(u: Unit) {
    for (const layer of this.active) if (layer.target === u || layer.c.self === u) this.remove(layer)
  }

  step(now: number) {
    for (const layer of this.active) {
      const { c, target } = layer
      const u = c.self
      if (target.hp <= 0 || u.hp <= 0 || (target.expires && target.expires <= now)) {
        this.remove(layer)
        continue
      }
      if (layer.next > now + epsilon) continue
      layer.next += 1
      const dealt = c.damage(target, 12 + 2 * u.level + 0.07 * u.stats.ap, {
        type: 'magic',
        tag: 'augment-conduit',
        secondary: true,
      })
      if (dealt) {
        refund(c, 1, 0.12)
        c.fx('augment-conduit', target, target.r)
      }
      if (!--layer.ticks) this.remove(layer)
    }
  }
}
