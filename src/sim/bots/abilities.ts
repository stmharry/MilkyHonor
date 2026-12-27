import { heroes } from '../heroes.ts'
import { arenas, clear } from '../maps.ts'
import { add, clamp, dir, dist, dot, pos, rotate, sub, toward } from '../math.ts'
import type { Action, Difficulty, Frame, Slot, Status, Unit, Vec } from '../types.ts'
import { boss, building, champion as hero, waveUnit as wave } from '../units.ts'
import { health } from './strategy.ts'

export type { Difficulty } from '../types.ts'
export interface Fight {
  f:Frame
  u:Unit
  friends:Unit[]
  foe?:Unit
  target?:Unit
  danger:boolean
  side?:number
  escape:Vec
  retreat:boolean
  difficulty:Difficulty
  safe:(at:Vec)=>boolean
}

const controlled=(u:Unit,time:number)=> (['stun','root','taunt','fear','airborne','silence'] as Status[])
  .some(key=>(u.buffs[key]?.until??0)>time)

const brushFearRadius=3.8

// Fear sends enemies away from the landing. Get between a diver and our
// teammate, or split a group at its midpoint. Prefer brush on equal catches.
function maiLanding({f,u,target,safe,side=1,difficulty}:Fight, aim:Vec, rivals:Unit[], ally?:Unit) {
  const arena=arenas[f.mode], skill=heroes.mai.skills[1]
  const recent=f.time-u.state.maiBrush<=2
  const grass=recent?[]:arena.brush.filter(g=>dist(u,g)<=skill.range+g.r)
  const direct=toward(u,aim,skill.range)
  let best:Vec|undefined, score=-Infinity
  function consider(point:Vec) {
    const at=toward(u,point,skill.range)
    if(!safe(at) || !clear(arena,u,at,u.r,f.walls)) return
    const direction=dir(u,at), length=dist(u,at)
    const brush=recent || grass.some(g=>{
      const along=clamp(dot(sub(g,u),direction),0,length)
      return dist(g,add(u,direction,along))<=g.r
    })
    const radius=brush?brushFearRadius:skill.radius
    if(dist(at,aim)>radius) return
    // A landing on the far side would drive the attacker into the ally.
    if(ally && dot(sub(at,aim),sub(ally,aim))<=0) return
    // Prefer a central landing to clipping the second opponent at the edge.
    let value=brush?2:0
    for(const w of rivals){
      const gap=dist(at,w.id===target?.id?aim:w)
      if(gap<=radius) value+=10-(gap/radius)**2
    }
    if(value>score){best=at;score=value}
  }
  if(ally) consider(toward(aim,ally,1.2))
  consider(direct)
  if(difficulty==='novice' || difficulty==='easy') return best
  for(const w of rivals) if(w.id!==target?.id && dist(w,aim)<=2*brushFearRadius) consider(add(aim,sub(w,aim),.5))
  const flank=rotate(dir(u,aim),side*Math.PI/2)
  for(const offset of [2,-2]) consider(add(direct,flank,offset))
  for(const g of grass) consider(toward(g,direct,g.r-.1))
  return best
}

export function utility({f,u,friends,foe,target,danger,escape,retreat,difficulty}:Fight):Action|undefined {
  if(difficulty==='novice') return
  const close=foe && dist(u,foe)<7
  if(u.spellCd<=0){
    if(u.spell==='cleanse' && controlled(u,f.time)) return {type:'spell'}
    if(u.spell==='flash' && retreat && (close || danger)) return {type:'spell',aim:pos(escape)}
    if(u.spell==='heal' && friends.some(v=>dist(u,v)<6 && health(v)<.4)) return {type:'spell'}
    if(u.spell==='weaken' && foe && dist(u,foe)<4) return {type:'spell',target:foe.id,aim:pos(foe)}
    if(u.spell==='execute' && foe && dist(u,foe)<4 && health(foe)<.22) return {type:'spell',target:foe.id}
    if(u.spell==='smite' && target?.team===2 && dist(u,target)<5 && (!boss(target) || target.hp<600+u.level*50))
      return {type:'spell',target:target.id,aim:pos(target)}
  }
  if(u.healCd<=0 && health(u)<.62) return {type:'heal'}
}

export function ability(ctx:Fight):Action|undefined {
  const {f,u,friends,foe,target:v,danger,escape,retreat,difficulty,safe,side=1}=ctx
  const kit=heroes[u.hero!]
  const novice=difficulty==='novice'
  const ready=(slot:Slot)=>u.cd[slot]<=0 && u.mp>=kit.skills[slot].cost
  const cast=(slot:Slot,aim:Vec=u,lock?:Unit):Action=>{
    // Only scatter shots aimed at the enemy. Leave rescues and movement exact.
    if(novice && aim===v && !lock && u.hero!=='bottle' && ['line','cone','area'].includes(kit.skills[slot].aim)){
      const angle=(Math.floor(f.time)+u.id)%2 ? .15 : -.15
      aim=add(u,rotate(sub(aim,u),angle))
    }
    return {type:'skill',slot,aim:pos(aim),target:lock?.id}
  }
  const patient=(range:number)=>friends.filter(w=>dist(u,w)<=range).sort((a,b)=>health(a)-health(b))[0]
  const threatened=foe && dist(u,foe)<5

  if(u.hero==='bottle'){
    const allies=friends.filter(w=>dist(u,w)<=9 && health(w)<.6)
    const friend=friends.find(w=>dist(u,w)<=8 && controlled(w,f.time)) ?? patient(8)
    if(ready(2) && (allies.length>=2 || allies.some(w=>health(w)<.32))) return cast(2)
    if(ready(0) && friend && (health(friend)<.8 || controlled(friend,f.time))) return cast(0,friend,friend)
    if(ready(1) && friend && health(friend)<.72) return cast(1,friend)
    if(ready(1) && v && !building(v) && dist(u,v)<7) return cast(1,v)
    return
  }
  if(u.hero==='egg'){
    const friend=patient(8)
    if(ready(2) && friend && health(friend)<.32 && !friend.buffs.revive && (foe || f.time-friend.lastHitAt<1.5))
      return cast(2,friend,friend)
    if(ready(0) && (danger || threatened || friends.some(w=>dist(u,w)<=5 && health(w)<.75 && f.time-w.lastHitAt<1.2)))
      return cast(0)
    if(ready(1) && foe && dist(u,foe)<3.5) return cast(1)
    return
  }
  if(danger || (retreat && threatened)){
    if(u.hero==='mai' && ready(1) && !u.buffs.root){
      const at=toward(u,escape,kit.skills[1].range)
      if(safe(at) && clear(arenas[f.mode],u,at,u.r,f.walls)) return cast(1,at)
    }
    if(u.hero==='veil' && ready(0) && (retreat || health(u)<.28)) return cast(0,escape)
    if(u.hero==='rabbit' && ready(0)) return cast(0,escape)
    if(u.hero==='bean' && ready(0)) return cast(0,escape)
    if(u.hero==='dog' && ready(0)) return cast(0)
    if(u.hero==='fish' && ready(1)) return cast(1)
    if(ready(1) && ['cat','frog','mouse','rooster','trickster','soy'].includes(u.hero!)) return cast(1,escape)
  }
  if(!v || building(v)){
    // Shared vision can expose a distant finisher without pulling the bot
    // off its assigned road to chase at ordinary attack range.
    if(!novice && foe && health(foe)<.4 && ready(2) && dist(u,foe)<=kit.skills[2].range){
      if(u.hero==='rooster') return cast(2,foe.moving?add(foe,foe.dir,foe.stats.speed*.65):foe)
      if(u.hero==='dog' && !retreat && safe(foe)) return cast(2,foe,foe)
    }
    return
  }
  const d=dist(u,v), major=hero(v) || boss(v)
  if(wave(v) && (u.mp<.32*u.stats.mp || v.hp<u.stats.ad)) return
  const prediction=difficulty==='easy'?0:difficulty==='hard'?1:.65
  const lead=(seconds:number)=>novice ? v : v.moving ? add(v,v.dir,seconds*v.stats.speed*prediction) : pos(v)
  const can=(slot:Slot)=>{
    const s=kit.skills[slot]
    return ready(slot) && d<=(s.aim==='self'?s.radius:s.range)
  }

  switch(u.hero){
    case 'mai': {
      if(retreat) break
      const rip=lead(.15)
      const lunge=can(0) && !u.buffs.root && safe(rip) && clear(arenas[f.mode],u,rip,u.r,f.walls)
      if(lunge && major && health(v)<.3) return cast(0,rip)
      const dash=hero(v) && ready(1) && !u.buffs.root && d<=kit.skills[1].range+brushFearRadius
      const rivals=dash || ready(2) ? f.units.filter(w=>w.kind==='hero' && w.team===1-u.team && w.hp>0 &&
        !w.buffs.invulnerable && !w.buffs.untargetable && !w.buffs.stasis && (!novice || dist(u,w)<6.5)) : []
      if(ready(2)){
        const caught=rivals.filter(w=>dist(u,w)<=kit.skills[2].radius).length
        if(caught>=2 || (caught && health(u)<.5 && f.time-u.lastHitAt<1)) return cast(2)
      }
      if(dash){
        const ally=friends.find(w=>w.id!==u.id && (w.stats.range>4 || health(w)<.5) && dist(w,v)<3.5)
        if(ally || d>u.stats.range+v.r || !lunge || rivals.some(w=>w.id!==v.id && dist(v,w)<6)){
          const at=maiLanding(ctx,lead(.25),rivals,ally)
          if(at) return cast(1,at)
        }
      }
      if(lunge) return cast(0,rip)
      break
    }
    case 'frog':
      if(major && !retreat && can(2) && safe(lead(.4))) return cast(2,lead(.4))
      if(can(0)) return cast(0,lead(.12))
      if(major && !retreat && can(1) && safe(v) && (d>3 || u.lastHitAt>f.time-.8)) return cast(1,v)
      break
    case 'cat':
      if(retreat || !safe(v)) break
      if(u.state.catMarked===v.id && u.state.catWindow>f.time && u.attackCd<=0 && d<=u.stats.range+v.r) break
      if(major && can(2) && health(v)<.62) return cast(2,v,v)
      if(can(0) && (major || !foe || dist(u,foe)>11)) return cast(0,v,v)
      if(can(1) && (d>3 || v.team===2 || health(v)<.35)) return cast(1,lead(.24))
      break
    case 'powder':
      if(major && can(1)) return cast(1,v,v)
      if(major && can(2)) return cast(2)
      if(!retreat && d>3 && can(0) && safe(v)) return cast(0,v)
      break
    case 'bean':
      if(can(1)) return cast(1)
      if(!retreat && safe(lead(.35))){
        if(major && can(2)) return cast(2,lead(.35))
        if(can(0)) return cast(0,lead(.2))
      }
      break
    case 'sigma':
      if(major && can(2)) return cast(2,lead(.45))
      if(!retreat && safe(add(v,dir(u,v),1.5)) && !(f.time-u.state.sigmaAt<.4)){
        if(can(0)) return cast(0,v,v)
        if(can(1)) return cast(1,v,v)
      }
      break
    case 'dog':
      if(!retreat && safe(v)){
        if(hero(v) && can(2) && (d>6 || health(v)<.4)) return cast(2,v,v)
        if(can(1)) return cast(1,lead(.2))
      }
      if(major && can(0) && d>3) return cast(0)
      break
    case 'rabbit': {
      if(can(1)) return cast(1,v,v)
      if(!novice && u.attackCd>.2 && d<8 && !(u.state.rabbitReady>f.time)){
        const to=add(u,rotate(dir(v,u),side*(d<4?.45:1.8)),3)
        if(safe(to)){
          if(major && ready(2)) return cast(2,to)
          if(ready(0)) return cast(0,to)
        }
      }
      break
    }
    case 'rooster':
      if(!novice && threatened && ready(1) && foe && dist(u,foe)<3.1) return cast(1,escape)
      if(can(0)) return cast(0,v)
      if(major && can(2)) return cast(2,lead(.75))
      break
    case 'mouse':
      if(major && can(2)) return cast(2,lead(.4))
      if(can(0)) return cast(0,v)
      if(!novice && major && ready(1) && u.attackCd>.25 && d<7){
        const to=add(u,rotate(dir(v,u),side*(d<4?.35:1.6)),3.4)
        if(safe(to)) return cast(1,to)
      }
      break
    case 'fish':
      if(major && can(2)) return cast(2,lead(.35))
      if(can(0)) return cast(0,v)
      if(ready(1) && threatened && d<3) return cast(1)
      break
    case 'veil': {
      if(retreat||health(u)<.25){
        if(ready(0))return cast(0,escape)
        if(can(1))return cast(1,lead(.1))
        break
      }
      // Force the primed basic between the dash and the whip. Save the
      // second crossing for an execute or to avoid an incoming hit.
      if((u.state.veilReady>f.time||u.state.veilAmbush) && u.attackCd<=.14 && d<=u.stats.range+v.r) break
      if(major && can(2) && (health(v)<.43 || (danger&&health(v)<.7)) && safe(v))return cast(2,v,v)
      const entry=add(lead(.17),dir(u,v),1.1)
      if(can(0) && safe(entry) && (major || v.team===2 || !foe) && (d>2 || u.attackCd>.2))return cast(0,entry)
      if(can(1))return cast(1,lead(.22))
      if(major && can(2) && health(v)<.64 && safe(v))return cast(2,v,v)
      break
    }
    case 'trickster':
      if(!novice && major && d<3 && ready(1)) return cast(1,escape)
      if(can(0)) return cast(0,lead(.6))
      if(major && can(2)) return cast(2,lead(.5))
      break
    case 'soy':
      if(can(0)) return cast(0,lead(.35))
      if(major && can(2)){
        const ally=patient(7) ?? u
        return cast(2,toward(v,ally,Math.min(3,dist(v,ally)/2)))
      }
      if(!novice && major && d<3 && ready(1)) return cast(1,escape)
      break
    case 'tea': {
      const clone=f.units.find(w=>w.id===u.state.teaDecoy && w.hp>0)
      if(major && ready(0) && !clone) return cast(0,toward(u,escape,3))
      if(major && can(2)) return cast(2,lead(.6))
      if(can(1)) return cast(1,v)
      if(!novice && ready(0) && clone && safe(clone) && dist(clone,v)>d+2 && d<4) return cast(0,clone)
      break
    }
    case 'little':
      if(can(0)) return cast(0,lead(.55))
      if(major && can(1) && safe(v)) return cast(1,lead(.35),v)
      if(major && d<8 && ready(2) && u.mp>=115 && u.cd[0]>0 && u.cd[1]>0) return cast(2)
      break
  }
}
