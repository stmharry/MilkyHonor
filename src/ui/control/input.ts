import type { Aim } from '../../bridge.ts'
import type { TargetPriority } from '../../prefs.ts'
import { add, clamp, dir, dist, pos, toward } from '../../sim/math.ts'
import { acquisitionRange } from '../../sim/units.ts'
import type { AimType, Frame, Mode, Slot, Unit, Vec } from '../../sim/types.ts'

export const slots = { q: 0, e: 1, r: 2 } as const satisfies Record<string, Slot>
export type CastKey = keyof typeof slots | 'spell'
export type AttackKey = 'attack' | 'last' | 'push'
export type Key = CastKey | AttackKey | 'active' | 'recall' | 'heal'
export const keys: Record<Key, string> = {
  attack:'Space', last:'KeyX', push:'KeyV', q:'KeyQ', e:'KeyE', r:'KeyR',
  recall:'KeyB', heal:'KeyF', spell:'KeyD', active:'KeyG'
}
export function commands(mode:Mode) {
  return (Object.keys(keys) as Key[]).filter(key => mode !== 'aram' || key !== 'recall')
}

export type CooldownSignal = 'ultimate'|'summoner'

// Send short cooldowns through to the simulation, which owns the buffer window.
// Only a tap on the player's own button can become a team signal.
export function castIntent(key:Key, cd:number, onlineTap:boolean, modified=false):'cast'|CooldownSignal|undefined {
  const longCooldown = cd > 1.5
  if (onlineTap && (longCooldown || (modified && cd <= 0))) {
    if (key === 'r') return 'ultimate'
    if (key === 'spell') return 'summoner'
  }
  if (!longCooldown) return 'cast'
}

export const padButtons: Partial<Record<number, Key | 'cancel'>> = {
  0:'attack', 1:'cancel', 2:'last', 3:'push', 4:'e', 5:'q', 6:'r', 7:'attack',
  12:'spell', 13:'heal', 14:'recall', 15:'active'
}

export type Point = { x:number; y:number }
export type Shape = { aim:AimType; range:number; radius:number }
const deadZone = .18
export function stick(x:number, y:number): Point | null {
  const length = Math.hypot(x,y)
  if (length <= deadZone) return null
  const scale = Math.min(1, (length - deadZone) / (1 - deadZone)) / length
  return { x:x*scale, y:y*scale }
}

// Normalize relative to the press, allowing a full throw even towards a nearby screen edge.
export function throwVector(start:Point, end:Point, distance:number, width:number, height:number): Point | null {
  const x = end.x - start.x, y = end.y - start.y, length = Math.hypot(x,y)
  if (length <= 6) return null
  const edgeX = x ? ((x > 0 ? width : 0) - start.x) * length / x : Infinity
  const edgeY = y ? ((y > 0 ? height : 0) - start.y) * length / y : Infinity
  const reach = Math.max(10, Math.min(distance, edgeX - 5, edgeY - 5))
  const scale = clamp((length - 6) / (reach - 6), 0, 1) / length
  return { x:x*scale, y:y*scale }
}

export function canTarget(me:Unit, u:Unit, time:number) {
  return u.team !== me.team && u.hp > 0 && u.x >= 0 && u.z >= 0 &&
    (u.buffs.untargetable?.until ?? 0) <= time && (u.buffs.stasis?.until ?? 0) <= time
}

export function priorityHero(me:Unit, frame:Frame, range:number, priority:TargetPriority, chase=false): Unit | undefined {
  let best:Unit | undefined, score = Infinity, distance = Infinity, reachable = false
  const limit = chase ? acquisitionRange(me) : range
  for (const u of frame.units) {
    if (u.kind !== 'hero' || u.team === 2 || !canTarget(me,u,frame.time)) continue
    const d = dist(me,u)
    // A basic attack also writes me.target. Only the portrait lock overrides priority.
    const inRange = d <= range + u.r
    if (u.id === me.state.lock && (chase || inRange)) return u
    if (d > limit + u.r || (reachable && !inRange)) continue
    const value = priority === 'nearest' ? d : priority === 'lowestHp' ? u.hp : u.hp / u.stats.hp
    if (!best || (inRange && !reachable) || value < score ||
        (value === score && (d < distance || (d === distance && u.id < best.id)))) {
      best = u
      reachable = inRange
      score = value
      distance = d
    }
  }
  return best
}

// Prefer an immediate hit over chasing a lower-HP target. An explicit
// portrait keeps its normal chase behavior even beyond acquisition range.
export function attackHero(me:Unit, frame:Frame, priority:TargetPriority) {
  return priorityHero(me,frame,me.stats.range,priority,true)
}

type Projection = Aim & {target?:number}
export function project(me:Unit, frame:Frame, shape:Shape, manual?:Vec, key?:CastKey, priority:TargetPriority='lowestPct'): Projection {
  const { aim:kind, range, radius } = shape
  const result: Projection = {kind, range, radius, center:pos(me)}
  if (kind === 'self') return result
  if (key === 'spell' && me.spell === 'flash' && !manual)
    return {...result,center:add(me,me.dir,range)}
  const rescue = (me.hero === 'egg' && key === 'r') || (me.hero === 'bottle' && key === 'q')
  if (rescue && !manual) {
    const allies = frame.units.filter(u => u.team === me.team && u.kind === 'hero' && u.hp > 0 && dist(me,u) <= range)
    const patient = allies.reduce((a,b) => a.hp/a.stats.hp <= b.hp/b.stats.hp ? a : b,me)
    return {...result,center:pos(patient),target:patient.id}
  }
  const smite = key === 'spell' && me.spell === 'smite'
  let best = manual || smite ? undefined : priorityHero(me,frame,range,priority)
  if (!best && (!manual || kind === 'lock')) {
    let score = Infinity
    for (const u of frame.units) {
      if (smite && u.team !== 2) continue
      if (u.kind === 'tower' || u.kind === 'crystal' || !canTarget(me,u,frame.time)) continue
      const d = dist(me,u)
      if (d > range + u.r) continue
      const value = manual ? dist(u,manual) : d
      if (value < score) { best = u; score = value }
    }
  }
  if (best?.kind === 'hero' && best.team !== 2) result.focus = best.id
  if (kind === 'lock' && best) result.target = best.id
  const point = (kind === 'lock' && best) || manual || best || add(me,me.dir,range)
  result.center = kind === 'line' || kind === 'cone'
    ? add(me,dist(me,point) > .001 ? dir(me,point) : me.dir,range)
    : toward(me,point,range)
  return result
}
