import type {Arena,Frame,GameEvent,Hero,HeroId,Slot,Status,Unit,Vec,Zone} from './types.ts'
export type DamageType='physical'|'magic'|'true'

// A recast temporarily displays its own short lockout. The original cast
// deadline already includes all haste and must survive losing the recast.
export function closeRecast(self: Unit, slot: Slot, now: number) {
  const due = self.state['readyAt' + slot]
  if (due === undefined) return
  self.cd[slot] = Math.max(0, due - now)
  delete self.state['readyAt' + slot]
  delete self.state['recastUntil' + slot]
}

export interface Hit { type?:DamageType; tag?:string; crit?:boolean; basic?:boolean; preSlowed?:boolean; secondary?:boolean; skill?:boolean }
export interface Context {
  world:Frame; arena:Arena; self:Unit; now:number; dt:number
  enemies(center:Vec,radius:number):Unit[] // enemies (incl monsters) in radius, alive targetable non-structures, respects stealth for lock-ons via select
  allies(center:Vec,radius:number):Unit[] // heroes incl self, clones
  select(center:Vec,radius:number):Unit|undefined // nearest visible enemy preferring heroes
  damage(target:Unit,amount:number,opts?:Hit):number // default physical, actual dmg
  heal(target:Unit,amount:number,overheal?:'drinker'):void
  shield(target:Unit,amount:number,duration:number):void
  buff(target:Unit,key:Status,duration:number,value?:number):void // fractional modifiers, CC subject to tenacity
  cleanse(target:Unit):void
  move(target:Unit,to:Vec,throughWalls?:boolean):void // teleport / displacement clamped
  dash(target:Unit,to:Vec,duration:number,throughWalls?:boolean,arrive?:()=>void):void
  after(delay:number,fn:()=>void):void // now is live, cancelled if self dies
  zone(tag:string,center:Vec,radius:number,duration:number,interval:number,tick:(zone:Zone)=>void,hidden?:boolean):Zone // first tick immediate, set until=now to end
  wall(a:Vec,b:Vec,duration:number):void // segment of circular blockers
  clone(at:Vec,duration:number):Unit
  fx(tag:string,at:Vec,radius?:number,to?:Vec):void
  projectile(tag:string,target:Unit,speed:number,land:()=>void):void
  roll(chance:number):boolean
  repeat(hero:HeroId,slot:Slot,aim:Vec,target?:Unit):void // no cooldown or cost, no recursion
  recent():{hero:HeroId;slot:Slot}|undefined // last eligible other hero cast within 8s
}
export interface Cast extends Context { slot:Slot; aim:Vec; direction:Vec; target?:Unit; echo:boolean }
export interface Kit {
  hero:Hero
  cast(c:Cast):void // engine handles range (aim clamped), cost, cooldown, direction and cast event
  tick?(c:Context):void
  basic?(c:Context,target:Unit,damage:number):number // pre-mitigation, return adjusted amount
  struck?(c:Context,by:Unit,damage:number):void // after receiving dmg
  kill?(c:Context,victim:Unit,assist:boolean):void
}
export type KitGroup = Partial<Record<HeroId,Kit>>
