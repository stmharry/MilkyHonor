import { Combat } from '../sim/combat.ts'
import type { Game } from '../sim/game.ts'
import type { Context } from '../sim/kit.ts'
import { arenas, constrain } from '../sim/maps.ts'
import { dir, dist, pos } from '../sim/math.ts'
import { Orders } from '../sim/orders.ts'
import { gatePosition } from '../sim/rules.ts'
import { HERO_IDS, type Action, type Frame, type GameEvent, type Unit } from '../sim/types.ts'
import { STEP, attackReach, rangedAttack } from '../sim/units.ts'
import type { ActionPlan } from './feedback.ts'

const ignore = () => {}

// No damage, area ticks or follow-up callbacks. An effect like a clone or
// zone only needs a temporary return value for the rest of the cast.
const effects = {
  damage: () => 0,
  heal: ignore,
  shield: ignore,
  buff: ignore,
  cleanse: ignore,
  wall: ignore,
  after: ignore,
  projectile: ignore,
  roll: () => false,
  clone(this: Context, at) {
    return { ...this.self, ...pos(at) }
  },
  zone(this: Context, tag, at, r, t) {
    return {
      ...pos(at),
      tag,
      r,
      id: 0,
      team: this.self.team,
      source: this.self.id,
      start: this.now,
      until: this.now + t,
    }
  },
} satisfies Partial<Context>

export function planAction(frame: Frame, me: Unit, action: Action, seq: number): ActionPlan | undefined {
  const plan = planOrder(frame, me, action, seq)
  return plan && 'event' in plan ? plan : undefined
}

/** Run one order against the displayed seat. No Game, ticks, damage or delayed callbacks. */
export function planOrder(
  frame: Frame,
  me: Unit,
  action: Action,
  seq: number,
  dashing = false,
): ActionPlan | { queued: Action } | undefined {
  if (
    frame.winner !== null ||
    me.kind !== 'hero' ||
    !me.hero ||
    me.bot ||
    me.team === 2 ||
    !Number.isSafeInteger(seq) ||
    seq <= 0 ||
    !action ||
    action.type === 'augment' ||
    action.type === 'reroll' ||
    action.type === 'stop' ||
    action.type === 'lock'
  )
    return
  const { aim, target, slot } = action
  if (
    aim !== undefined &&
    (!aim ||
      !Number.isFinite(aim.x) ||
      !Number.isFinite(aim.z) ||
      Math.abs(aim.x) > 256 ||
      Math.abs(aim.z) > 256)
  )
    return
  if (target !== undefined && (!Number.isInteger(target) || target < 0 || target > 0x7fffffff)) return
  if (action.type === 'skill' && slot !== 0 && slot !== 1 && slot !== 2) return

  // Orders and kits write cooldowns, inventory and mechanic counters on the caster.
  // Omit zones altogether so a trap placement cannot expire an existing mine.
  const self: Unit = {
    ...me,
    cd: [...me.cd],
    state: { ...me.state },
    buffs: { ...me.buffs },
    items: [...me.items],
  }
  const arena = arenas[frame.mode]
  const world = { ...frame, units: frame.units.map((u) => (u.id === me.id ? self : u)), zones: [] }
  let event: GameEvent | undefined
  let motion: ActionPlan['motion']
  const host: Pick<Game, 'world' | 'arena' | 'get' | 'event' | 'combat'> = {
    arena,
    world,
    get: (id) => (id ? world.units.find((u) => u.id === id) : undefined),
    event(type, by, at, fields) {
      // A kit can emit many effects and even copy another cast. Keep the initiating event.
      if (event || (type === 'effect' && action.type !== 'active')) return
      event = {
        ...pos(at),
        type,
        id: -seq,
        time: frame.time,
        source: by.id,
        team: by.team,
        target: 0,
        ...fields,
      }
    },
    get combat() {
      return combat
    },
  }
  // Both constructors take a full Game. Only the above read and event ports are
  // needed once gameplay effects are disconnected from the caster's context.
  const game = host as Game
  const combat: Combat = new Combat(game)
  if (dashing) combat.dashing = (u) => u === self
  const orders = new Orders(game)
  combat.heal = ignore // Restore calls Combat directly.
  combat.damage = effects.damage // A cast can tag deferred damage with its source slot.
  const c = Object.assign(combat.context(self), effects)
  // Spring restores mana directly as well as calling heal(). Planning its
  // animation must never write to a teammate's authoritative snapshot.
  if (action.type === 'active') {
    const allies = c.allies
    c.allies = (at, radius) => allies(at, radius).map((u) => (u === self ? self : { ...u }))
  }
  c.recent = () => {
    for (let i = frame.events.length - 1; i >= 0; --i) {
      const e = frame.events[i]
      if (e.time < frame.time - 8) break
      if (e.type !== 'cast' || e.source === me.id || e.tag === 'little' || e.slot === undefined) continue
      if (frame.roster.some((u) => u.id === e.source && u.hero === 'little')) continue
      const hero = HERO_IDS.find((id) => id === e.tag)
      if (hero) return { hero, slot: e.slot }
    }
  }
  c.move = (u, to, through = false) => {
    if (u === self)
      motion ??= { to: constrain(arena, me, to, me.r, frame.walls, through), duration: 0, through }
  }
  c.dash = (u, to, duration, through = false) => {
    if (u === self) motion ??= { to: pos(to), duration: Math.max(duration, STEP), through }
  }

  orders.input(self, { action })
  const queued = orders.queued(self)
  if (queued) return { queued }
  // Attack orders can instead initiate a chase. Apply the tick's stricter
  // reach check before giving feedback, without resolving an actual hit.
  const victim = host.get(orders.order(self).aim)
  if (victim) {
    if (dashing || me.attackCd > 0 || me.stats.ad <= 0 || dist(me, victim) > attackReach(me, victim)) return
    host.event('attack', self, self, { tag: me.hero, target: victim.id, to: pos(victim) })
  }
  if (!event) return
  const plan: ActionPlan = { event }
  if (motion) {
    // Keep the original cast-time limit even if a dash finishes after release.
    motion.to = gatePosition(arena, frame.time, me, motion.to)
    if (event.to) event.to = gatePosition(arena, frame.time, me, event.to)
    plan.motion = motion
  }
  if (victim) {
    plan.facing = dir(me, victim)
    plan.ranged = rangedAttack(me)
  } else if (event.type === 'cast') plan.facing = pos(self.dir)
  else if (event.type === 'spell' && event.to && dist(me, event.to) > 0.001) plan.facing = dir(me, event.to)
  return plan
}
