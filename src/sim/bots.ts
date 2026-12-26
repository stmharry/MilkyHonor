import {canShop,openingGate,rallyRune} from './rules.ts'
import { aramPlan } from './bots/aram.ts'
import { ability, utility } from './bots/abilities.ts'
import type { Fight } from './bots/abilities.ts'
import { health, Route, Strategy } from './bots/strategy.ts'
import { building, champion as hero, waveUnit as wave } from './units.ts'
import { items, quickBuy } from './items.ts'
import { clear } from './maps.ts'
import { add, dir, dist, dot, nearest, pos, rotate, sub, toward } from './math.ts'
import type { Arena, Difficulty, Frame, Input, SignalOrder, Unit, Vec } from './types.ts'

class Memory {
  route=new Route()
  focus=0
  recover=false
  shopAt=0
  nextSkill=0
  nextAttack=0
  withdrawUntil=0
}

const reach=(u:Unit,v:Unit)=>u.stats.range+v.r
const hit=(u:Unit,v:Unit)=>u.stats.ad*100/(100+v.stats.armor)

// A retreat concerns the local fight. Pit calls also reach adjoining lanes.
const callRadius={retreat:22,gather:32,tyrant:38,overlord:38}

function dodge(f:Frame,a:Arena,u:Unit,safe:(p:Vec)=>boolean):Vec|undefined {
  const zone=nearest(u,f.zones.filter(z=>z.team!==u.team && z.until>f.time && dist(u,z)<z.r+u.r))
  // Homing shots need a defensive skill. Only sidestep free projectiles.
  const shot=f.shots.find(s=>{
    if(s.team===u.team || s.target || dist(u,s)>.55*s.speed) return false
    const v=dir(s,s.end), along=dot(sub(u,s),v)
    return along>=0 && along<dist(s,s.end) && dist(u,add(s,v,along))<1.3
  })
  if(!zone && !shot) return
  const out=zone ? (dist(zone,u)<.01 ? dir(u,a.bases[u.team===1?1:0]) : dir(zone,u)) : rotate(dir(shot!,shot!.end),Math.PI/2)
  for(const angle of [0,.8,-.8,Math.PI]){
    const to=add(u,rotate(out,angle),2.4)
    if(safe(to) && clear(a,u,to,u.r,f.walls) && (!zone || dist(to,zone)>dist(u,zone))) return to
  }
}

function act(fight:Fight,mem:Memory,cmd:Input,near:boolean,last?:Unit,recall=false){
  const {f,u,friends,target,difficulty,retreat}=fight
  const novice=difficulty==='novice', simple=novice || difficulty==='easy', hard=difficulty==='hard'
  if(novice && target && hero(target) && mem.focus!==target.id){
    mem.nextSkill=Math.max(mem.nextSkill,f.time+.4)
    mem.nextAttack=Math.max(mem.nextAttack,f.time+.4)
  }
  mem.focus=target?.id ?? 0
  if(!cmd.action && f.time>=mem.nextSkill){
    let action=utility(fight)
    if(!novice && !action && u.activeCd<=0 && near){
      const active=u.items.find(id=>items[id]?.active)
      if(active && (health(u)<.5 || active==='horn' ||
        (active==='bucket' && friends.some(v=>dist(v,u)<8 && health(v)<.65)))) action={type:'active'}
    }
    if(!action && (!last || last!==target)) action=ability(fight)
    // Leave time for basics between casts, even if the engine rejects a
    // utility action (for instance while controlled).
    if(action){
      cmd.action=action
      mem.nextSkill=f.time+(novice?2.4:simple?.85:hard?.25:.45)
    }
  }
  if(recall && !cmd.action) cmd.action={type:'recall'}
  if(target && dist(u,target)<=reach(u,target) && !cmd.action &&
      (!novice || (!retreat && u.attackCd<=0 && f.time>=mem.nextAttack))){
    cmd.action={type:'attack',target:target.id}
    if(novice) mem.nextAttack=f.time+1.4
  }
}

/** One controller per match. Memory holds decisions and public map anchors,
 * never references to opponents from a previous vision frame. */
export class Bots {
  private memories=new Map<number,Memory>()
  private teams=[new Strategy(),new Strategy()]

  think(f:Frame,a:Arena,u:Unit,difficulty:Difficulty,order?:SignalOrder):Input {
    if(u.team===2 || !u.hero || u.hp<=0 || f.winner!==null || u.recallUntil>f.time) return {}
    const team=u.team, base=a.bases[team], hard=difficulty==='hard'
    const novice=difficulty==='novice', simple=novice || difficulty==='easy'
    const mem=this.memories.get(u.id) ?? new Memory()
    this.memories.set(u.id,mem)
    const cmd:Input={}
    const aram=a.mode==='aram'
    if(aram ? canShop(a,u) : f.time>=mem.shopAt){
      if(!aram) mem.shopAt=f.time+(novice?12:1)
      const item=quickBuy(u,f.units.some(v=>v.team===team && v.hero==='mouse'))[0]
      if(item) cmd.action={type:'buy',item}
      // Spend at bot input cadence and hold the departure line until the
      // final combine, even on a late respawn with several thousand gold.
      if(aram && item) return {...cmd,move:{x:0,z:0}}
    }
    // Shopping stays open before the first path, blink or skill is chosen.
    if(f.time<openingGate(f.mode)) return cmd
    // Limit both personal targeting and team calls, including jungle ganks.
    const alive=f.units.filter(v=>v.hp>0 && (!novice || v.team!==1-team || !hero(v) || dist(u,v)<6.5))
    const friends=alive.filter(v=>v.team===team && v.kind==='hero')
    const enemies=alive.filter(v=>v.team===1-team && !building(v) &&
      !v.buffs.untargetable && !v.buffs.stasis && !v.buffs.invulnerable)
    const champions=enemies.filter(hero)
    const foe=nearest(u,champions)
    const near=foe && dist(u,foe)<10
    const shot=f.shots.some(s=>s.target===u.id && s.team!==team && dist(u,s)<s.speed*.35)
    if(aram){
      const plan=aramPlan({f,a,u,team,friends,enemies,foes:champions,mem,difficulty,order})
      const {safe,retreat,target,underFire}=plan
      const evade=simple || underFire ? undefined : dodge(f,a,u,safe)
      const goal=evade ?? plan.goal
      const fight:Fight={f,u,friends,foe,target,difficulty,safe,retreat,
        escape:evade ?? toward(u,plan.escape,7),danger:!!evade || underFire || (hard && shot && !!near)}
      act(fight,mem,cmd,!!near)
      if(dist(u,goal)<.2) cmd.move={x:0,z:0}
      else cmd.go=pos(goal)
      return cmd
    }
    const plan=this.teams[team].plan(f,a,u,mem.route,alive,team)
    const cover=alive.filter(v=>v.team===team && wave(v))
    const exposed=alive.filter(v=>v.team===1-team && building(v) &&
      (v.target===u.id || !cover.some(w=>dist(w,v)<9.4)))
    const safe=(p:Vec)=>exposed.every(t=>dist(t,p)>10)
    const tower=nearest(u,exposed)
    const underFire=tower && dist(u,tower)<=10
    const home=dist(base,u)
    if(health(u)>.88 && u.mp>.55*u.stats.mp) mem.recover=false
    if(health(u)<(simple?.16:.245) || (!near && u.mp<30 && health(u)<.65)) mem.recover=true
    const outnumbered=champions.filter(v=>dist(v,u)<9).length>friends.filter(v=>dist(v,u)<11).length
    if(!simple && near && outnumbered && health(u)<.62 && !plan.defend) mem.withdrawUntil=f.time+1.4
    const call=order && a.mode==='classic' && !plan.defend && order.until>f.time &&
      dist(u,order.at)<=callRadius[order.id] ? order : undefined
    const retreat=mem.recover || mem.withdrawUntil>f.time || !!underFire ||
      !!call && (call.id==='retreat' || outnumbered || health(u)<.4)

    // Prefer a wounded hero over a clone or a fresh tank. A modest
    // focus bonus prevents switching every tick as two targets cross.
    const score=(v:Unit)=>dist(u,v)+(simple?0:health(v)*5+(v.kind==='clone'?3:0)-(mem.focus===v.id?1.8:0))
    const rival=champions.filter(v=>dist(u,v)<(plan.travel?7:12) &&
      (safe(toward(u,v,Math.max(0,dist(u,v)-u.stats.range))) || dist(u,v)<=reach(u,v)))
      .sort((a,b)=>score(a)-score(b))[0]
    const minions=plan.travel?[]:enemies.filter(v=>wave(v) && dist(u,v)<11)
    const last=simple || u.attackCd>.2 ? undefined : minions
      .filter(v=>dist(u,v)<=reach(u,v) && v.hp<=hit(u,v)).sort((a,b)=>a.hp-b.hp)[0]
    const fort=plan.fort && dist(u,plan.fort)<13 && !exposed.includes(plan.fort) ? plan.fort : undefined
    let target:Unit|undefined
    let goal=plan.goal
    if(!call){
      target=rival ?? plan.hunt ?? fort ?? nearest(u,minions)
      if(fort && (!foe || dist(u,foe)>6)) target=fort
      if(last) target=last
      if(!novice && rival && health(rival)<.3) target=rival
      if(fort && (fort.kind==='crystal' || health(fort)<.25)) target=fort
    } else if(!retreat){
      // Count the arriving bot once. Even the automatic plan might be
      // pointing at this same pit, so hold outside if it is overrun.
      const {id,at}=call
      const contested=champions.filter(v=>dist(v,at)<9).length >
        1+friends.filter(v=>v.id!==u.id && dist(v,at)<11).length
      if(!safe(at) || contested){
        if(dist(goal,at)<10) goal=u
      } else {
        goal=at
        if(id==='gather'){
          if(dist(u,at)<8 && rival && dist(rival,at)<6 && safe(rival)) target=rival
        } else {
          // The ping is the public pit. Only the current view can supply a target.
          target=alive.find(v=>v.team===2 && v.kind===id && dist(v,at)<10 && safe(v) &&
            !v.buffs.untargetable && !v.buffs.stasis && !v.buffs.invulnerable)
        }
      }
    }
    const evade=simple?undefined:dodge(f,a,u,safe)
    const escape=underFire ? add(tower,dir(tower,dist(tower,u)<.1?base:u),12) : base
    // Don't use a long-range finisher to leave the route for a side duel.
    const fight:Fight={f,u,friends,foe:call && !retreat && !target ? undefined : foe,
      target,difficulty,safe,retreat,escape:evade??toward(u,escape,7),
      danger:!!evade || !!underFire || (hard && shot && !!near)}
    if(home<4 && (mem.recover || health(u)<.82)) return {...cmd,move:{x:0,z:0}}

    const recall=(mem.recover && home>16) || (plan.defend && home>44)
    act(fight,mem,cmd,!!near,last,!!recall && !near && !underFire && !evade && !shot && f.time-u.lastHitAt>2)
    if(cmd.action?.type==='recall') return {...cmd,move:{x:0,z:0}}

    if(target){
      const d=dist(u,target), range=reach(u,target)
      goal=d>range ? target : u
      if(!simple && u.stats.range>4 && near && dist(u,foe)<u.stats.range*(hard?.88:.7) && health(foe)>.12){
        // Kite between shots, sidestepping a wall if backing straight up is blocked.
        const out=dir(foe,u)
        for(const angle of [0,1,-1]){
          const to=add(u,rotate(out,angle),2)
          if(safe(to) && clear(a,u,to,u.r,f.walls)){goal=to; break}
        }
      }
    }
    // Break a late duel stalemate by contesting the rally rune. Keep basic
    // attacks queued while moving and finish an exposed crystal first.
    if(!simple && rallyRune(f) && f.time>=f.runes[0] && !fort && dist(u,a.runes[0])<13 &&
       (!foe || health(foe)>.18)) goal=a.runes[0]
    if(retreat) goal=escape
    if(evade && !underFire) goal=evade
    if(!underFire && !safe(toward(u,goal,1.3))) goal=u
    // A zero stick leaves the prior attack queued. A destination clears it,
    // even when standing still and a skill just reset the attack cooldown.
    if(!novice && dist(u,goal)<.2) cmd.move={x:0,z:0}
    else cmd.go=pos(goal)
    return cmd
  }
}
