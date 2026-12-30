import { canShop, gatePosition, RECALL_SECONDS } from './rules.ts'
import { BUFFER_TICKS, bufferable } from './action-buffer.ts'
import { moveSpeed } from './motion.ts'
import { actionLocked, disabled, targetable } from './combat.ts'
import type { Game } from './game.ts'
import { heroes } from './heroes.ts'
import { buy, sell, swap, useItem, items } from './items.ts'
import { syncSurvivalGear } from './items/survival.ts'
import { visible, waypoint } from './maps.ts'
import { add, clamp, dir, dist, len, nearest, norm, pos, toward } from './math.ts'
import type { Action, Input, Unit, Vec } from './types.ts'
import { STEP, acquisitionRange, alive, attackReach, building, canSiege, champion, discount, refresh, waveUnit } from './units.ts'

type Pending = { action: Action; through: number; item?: string }
type Order = { stick?: Vec; go?: Vec; aim?: number; until?: number; next?: Vec; pathAt?: number; pending?: Pending }
const valid = (a: Vec | undefined) => a && Number.isFinite(a.x) && Number.isFinite(a.z)

export class Orders {
  private g: Game
  private control = new Map<number, Order>()
  constructor(g: Game) {
    this.g = g
  }
  clear(u: Unit) {
    this.control.delete(u.id)
    u.moving = false
    u.target = 0
    delete u.state.lock
    u.recallUntil = 0
  }
  order(u: Unit) {
    if (!this.control.has(u.id)) this.control.set(u.id, {})
    return this.control.get(u.id)!
  }
  queued(u: Unit): Action | undefined {
    return this.control.get(u.id)?.pending?.action
  }
  cancelQueued(u: Unit) {
    const o = this.control.get(u.id)
    if (o) o.pending = undefined
  }
  private waiting(u: Unit, a: Action) {
    const { combat, practice, world } = this.g
    return bufferable(u, a, world.time, combat.dashing(u), practice?.zeroCd && practice.hero === u)
  }
  // Pin an automatic lock once. An invalidated target must never fall back to
  // a different enemy or patient while waiting for the input window to open.
  private trackTarget(u: Unit, a: Action) {
    let target: Unit | undefined
    if (a.type === 'skill' && a.slot !== undefined && u.hero) {
      const skill = heroes[u.hero].skills[a.slot]
      if (!a.target && skill.aim !== 'lock') return true
      target = this.g.combat.skillTarget(u, a)
      if (target?.team === u.team && (target.kind !== 'hero' || dist(u, target) > skill.range)) return false
    } else if (a.type === 'spell' && u.spell === 'smite') target = this.smiteTarget(u, a)
    else return true
    if (!target || (a.target && a.target !== target.id)) return false
    if (!a.target) a.target = target.id
    return true
  }
  private release(u: Unit, o: Order, pending: Pending) {
    const { action, through, item } = pending
    const tick = this.g.world.tick
    if (tick > through || !alive(u) || u.bot || (item && !u.items.includes(item)) || !this.trackTarget(u, action)) {
      o.pending = undefined
    } else if (!this.waiting(u, action)) {
      o.pending = undefined
      this.execute(u, o, action)
    } else if (tick === through) o.pending = undefined
  }
  input(u: Unit, cmd: Input) {
    const g = this.g,
      o = this.order(u),
      a = cmd.action
    if (a?.type === 'buy' || a?.type === 'sell' || a?.type === 'swap') {
      if (cmd.move || cmd.go) this.input(u, { move: cmd.move, go: cmd.go })
      if (!canShop(g.arena, u)) return
      const sale = a.type === 'sell'
      const item = sale ? u.items[a.index ?? -1] : a.item
      const shake = a.type === 'buy' && item === 'cappa' && g.arena.mode === 'aram'
      if (!item || (!shake && !Object.hasOwn(items, item))) return
      const accepted = sale ? sell(u, a.index!) : a.type === 'swap'
        ? swap(u, a.index!, a.from!, item, discount(g.world, u.team))
        : buy(u, item, discount(g.world, u.team))
      if (accepted) {
        if (o.pending?.item && !u.items.includes(o.pending.item)) o.pending = undefined
        syncSurvivalGear(u)
        refresh(u)
        g.event('buy', u, u, { tag: item, amount: sale ? -1 : 1 })
      }
      return
    }
    if (!alive(u) || u.team === 2) return
    if (cmd.move && valid(cmd.move)) {
      o.go = undefined
      o.stick = len(cmd.move) > 0.02 ? norm(cmd.move) : undefined
      if (o.stick) {
        o.aim = undefined
        u.recallUntil = 0
      }
    } else if (cmd.go && valid(cmd.go)) {
      o.stick = undefined
      o.aim = undefined
      u.recallUntil = 0
      const goal = {
        x: clamp(cmd.go.x, u.r, g.arena.width - u.r),
        z: clamp(cmd.go.z, u.r, g.arena.height - u.r),
      }
      if (!o.go || dist(goal, o.go) > 1.4) o.next = undefined
      o.go = goal
    }
    if (!a || (a.aim && !valid(a.aim))) return
    if (a.type === 'stop') {
      this.clear(u)
      return
    }
    if (a.type === 'lock') {
      const v = g.get(a.target)
      u.state.lock = u.target =
        v && v.team !== u.team && targetable(v) && visible(g.arena, g.world, u.team, v) ? v.id : 0
      return
    }
    if (!u.bot && (a.type === 'skill' || a.type === 'spell' || a.type === 'active' || a.type === 'heal')) {
      o.pending = undefined
      if (this.waiting(u, a)) {
        const action = { ...a }
        if (a.aim) action.aim = Object.freeze(pos(a.aim))
        if (this.trackTarget(u, action)) {
          const item = a.type === 'active' ? u.items.find((id) => items[id]?.active) : undefined
          o.pending = { action: Object.freeze(action), through: g.world.tick + BUFFER_TICKS, item }
        }
        return
      }
    }
    this.execute(u, o, a)
  }
  private execute(u: Unit, o: Order, a: Action) {
    const g = this.g
    if (a.type === 'spell' && u.spell === 'cleanse' && !u.buffs.stasis) {
      this.summon(u, a)
      return
    }
    if (actionLocked(u, g.world.time) || u.buffs.taunt) return
    if (a.type === 'recall' && g.arena.mode !== 'aram' && !g.combat.dashing(u)) {
      this.clear(u)
      u.recallUntil = g.world.time + RECALL_SECONDS
      g.event('recall', u, u)
    } else if (a.type === 'heal' && !u.healCd) {
      u.recallUntil = 0
      g.combat.heal(u, u, u.stats.hp * 0.22)
      u.mp = Math.min(u.stats.mp, u.mp + u.stats.mp * 0.25)
      u.healCd = 35
      g.event('spell', u, u, { tag: 'restore' })
    } else if (a.type === 'active') {
      if (useItem(g.combat.context(u))) u.recallUntil = 0
    } else if (a.type === 'spell') this.summon(u, a)
    else if (a.type === 'skill') g.combat.cast(u, a)
    else if (a.type === 'attack' || a.type === 'last' || a.type === 'push') {
      const v = this.choose(u, a)
      if (!v) return
      u.recallUntil = 0
      o.aim = v.id
      o.until = g.world.time + (u.bot ? 0.29 : 4.5)
      if (!u.bot) o.go = undefined
      u.target = v.id
    }
  }
  private choose(u: Unit, a: Action) {
    const { world: w, arena } = this.g
    if (u.team === 2) return
    const team = u.team
    const valid = (v: Unit) =>
      v.team !== team && targetable(v) && canSiege(w, v) && visible(arena, w, team, v)
    const target = this.g.get(a.target ?? (a.type === 'attack' ? u.state.lock : 0))
    if (target && valid(target)) return target
    const range = acquisitionRange(u)
    const list = w.units.filter((v) => dist(u, v) <= range + v.r && valid(v))
    if (a.type === 'push') return nearest(u, list.filter(building))
    if (a.type === 'last')
      return list
        .filter((v) => waveUnit(v) || v.team === 2)
        .sort((x, y) => x.hp - y.hp || dist(u, x) - dist(u, y))[0]
    return nearest(u, list.filter(champion)) ?? nearest(u, list)
  }
  private smiteTarget(u: Unit, a: Action) {
    const g = this.g,
      c = g.combat.context(u)
    const mobs = c
      .enemies(u, 5)
      .filter((v) => v.team === 2 && visible(g.arena, g.world, u.team as 0 | 1, v))
    return mobs.find((v) => v.id === a.target) ??
      nearest(a.aim ?? u, mobs) ??
      nearest(
        u,
        c.enemies(u, 4).filter((v) => champion(v) && visible(g.arena, g.world, u.team as 0 | 1, v)),
      )
  }
  private summon(u: Unit, a: Action) {
    if (u.spellCd > 0 || u.team === 2) return
    const g = this.g,
      c = g.combat.context(u)
    let to: Vec | undefined
    switch (u.spell) {
      case 'flash':
        if (u.buffs.root) return
        to = gatePosition(g.arena, g.world.time, u, toward(u, a.aim ?? add(u, u.dir, 5), 5))
        g.event('spell', u, u, { tag: 'flash', to })
        c.move(u, to, true)
        u.spellCd = 45
        break
      case 'smite': {
        const target = this.smiteTarget(u, a)
        if (!target) return
        c.damage(target, target.team === 2 ? 620 + u.level * 55 : 80 + u.level * 5, {
          type: 'true',
          tag: 'smite',
        })
        c.buff(target, 'slow', 1.5, 0.35)
        u.spellCd = 20
        to = pos(target)
        break
      }
      case 'execute':
        for (const v of c.enemies(u, 4))
          c.damage(v, 75 + (v.stats.hp - v.hp) * 0.18, { type: 'true', tag: 'execute' })
        u.spellCd = 37
        break
      case 'heal':
        for (const v of c.allies(u, 6)) {
          c.heal(v, v.stats.hp * 0.22)
          c.buff(v, 'haste', 2, 0.2)
        }
        u.spellCd = 50
        break
      case 'cleanse':
        c.cleanse(u)
        c.buff(u, 'immune', 1.6)
        u.spellCd = 38
        break
      case 'weaken':
        for (const v of c.enemies(u, 4.6)) c.buff(v, 'weaken', 3.5, 0.4)
        c.buff(u, 'reduction', 3.5, 0.18)
        u.spellCd = 42
    }
    u.recallUntil = 0
    if (u.spell !== 'flash') g.event('spell', u, u, { tag: u.spell, to, radius: u.spell === 'heal' ? 6 : 4 })
  }
  walk(u: Unit, destination: Vec, navigate = true, pace = moveSpeed(u, this.g.world.time)) {
    if (u.buffs.root || disabled(u) || this.g.combat.dashing(u) || !alive(u)) return
    const o = this.order(u),
      g = this.g,
      t = g.world.time
    let goal = destination
    if (navigate) {
      if (!o.next || dist(u, o.next) < 0.23 || (o.pathAt ?? 0) <= t) {
        o.next = waypoint(g.arena, u, destination, u.r, g.world.walls)
        o.pathAt = t + 0.33
      }
      goal = o.next
    }
    const at = pos(u),
      stride = toward(u, goal, pace * STEP)
    // Project each stride in Combat.move. Keep the actual destination so
    // held sticks and go orders resume as soon as the gate opens.
    g.combat.move(u, stride)
    if (dist(at, u) > 0.001) {
      u.moving = true
      if (t - Math.max(u.lastCastAt, u.lastAttackAt) > 0.17) u.dir = dir(at, u)
    } else o.next = undefined
  }
  flee(u: Unit) {
    const g = this.g,
      center = g.combat.fearCenter(u)
    if (!center) return
    const at = pos(u)
    u.dir = dist(center, u) > 1e-7 ? dir(center, u) : { x: u.id % 2 ? 1 : -1, z: 0 }
    g.combat.move(u, add(u, u.dir, 0.65 * moveSpeed(u, g.world.time) * STEP))
    u.moving = dist(at, u) > 0.001
  }
  tick(u: Unit) {
    const current = this.control.get(u.id)
    if (current?.pending) this.release(u, current, current.pending)
    if (u.buffs.fear) return this.flee(u)
    if (!alive(u) || u.team === 2 || disabled(u) || this.g.combat.dashing(u)) return
    const g = this.g,
      w = g.world,
      o = current ?? this.order(u)
    if (u.recallUntil > 0) {
      if (u.recallUntil <= w.time) {
        this.clear(u)
        g.combat.move(u, u.spawn, true)
        g.event('respawn', u, u, { target: u.id, tag: 'return' })
      }
      return
    }
    const taunt = g.get(u.buffs.taunt?.source)
    if (taunt && alive(taunt)) {
      if (dist(u, taunt) > u.stats.range + taunt.r) this.walk(u, taunt, false)
      else g.combat.attack(u, taunt)
      return
    }
    if (o.stick) this.walk(u, add(u, o.stick), false)
    else if (o.go) {
      if (dist(u, o.go) < 0.16) o.go = undefined
      else this.walk(u, o.go)
    }
    if (u.state.maiShakeUntil > w.time + 1e-7) return
    const v = g.get(o.aim)
    if (
      !v ||
      !targetable(v) ||
      !visible(g.arena, w, u.team, v) ||
      !canSiege(w, v) ||
      (o.until ?? 0) < w.time
    ) {
      o.aim = undefined
      const lock = g.get(u.state.lock)
      if (!lock || !alive(lock) || !visible(g.arena, w, u.team, lock)) u.state.lock = 0
      if (w.time - u.lastAttackAt > 0.7) u.target = u.state.lock
      return
    }
    if (dist(u, v) <= attackReach(u, v)) g.combat.attack(u, v)
    else if (!o.stick && !o.go && !u.bot) this.walk(u, v)
  }
}
