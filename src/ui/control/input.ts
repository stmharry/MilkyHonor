import type { Aim } from '../../bridge.ts'
import { add, clamp, dir, dist, pos, toward } from '../../sim/math.ts'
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

// Manual aim is absolute. For a tap, prefer an existing lock, then the nearest hero.
export function project(me:Unit, frame:Frame, shape:Shape, manual?:Vec, key?:CastKey): Aim & {target?:number} {
  const { aim:kind, range, radius } = shape
  const result: Aim & {target?:number} = {kind, range, radius, center:pos(me)}
  if (kind === 'self') return result
  if (key === 'spell' && me.spell === 'flash' && !manual)
    return {...result,center:add(me,me.dir,range)}
  const rescue = (me.hero === 'egg' && key === 'r') || (me.hero === 'bottle' && key === 'q')
  if (rescue && !manual) {
    const allies = frame.units.filter(u => u.team === me.team && u.kind === 'hero' && u.hp > 0 && dist(me,u) <= range)
    const patient = allies.reduce((a,b) => a.hp/a.stats.hp <= b.hp/b.stats.hp ? a : b,me)
    return {...result,center:pos(patient),target:patient.id}
  }
  let best:Unit | undefined, score = Infinity
  if (!manual || kind === 'lock') {
    for (const u of frame.units) {
      if (u.kind === 'tower' || u.kind === 'crystal' || !canTarget(me,u,frame.time) || dist(me,u) > range + u.r) continue
      if (key === 'spell' && me.spell === 'smite' && u.team !== 2) continue
      const value = manual ? dist(u,manual) : dist(u,me) + (u.id === me.target ? -100 : u.kind === 'hero' ? -50 : 0)
      if (value < score) { best = u; score = value }
    }
  }
  if (kind === 'lock' && best) result.target = best.id
  const point = (kind === 'lock' && best) || manual || best || add(me,me.dir,range)
  result.center = kind === 'line' || kind === 'cone'
    ? add(me,dist(me,point) > .001 ? dir(me,point) : me.dir,range)
    : toward(me,point,range)
  return result
}
