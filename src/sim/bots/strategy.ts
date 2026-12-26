import { add, clamp, dist, dot, nearest, sub, toward } from '../math.ts'
import { boss, building, champion as hero, waveUnit as wave } from '../units.ts'
import type { Arena, Frame, Road, Team, Unit, Vec } from '../types.ts'

export const health = (u:Unit) => u.hp/u.stats.hp
export interface Plan {
  goal:Vec
  fort?:Unit
  hunt?:Unit
  travel?:boolean
  defend?:boolean
}

export class Route {
  visited = new Map<Vec,number>()
  camp?:Arena['camps'][number]
  cleared = 0
  scoutAt = 55
  pool:'tyrant'|'overlord' = 'tyrant'
  gankUntil = 0
  gankLane:Road = 'mid'
}

// Project onto the road before looking ahead. Going straight to the next
// tower would take side laners through the jungle around the river bend.
function advance(path:Vec[], from:Vec, end:Vec, team:Team) {
  // When rotating from another lane we can arrive behind the front tower.
  // Only project onto the part of the road our side is allowed to push.
  const last=path.findIndex(p=>dist(p,end)<.1)
  if(last>=0) path=team ? path.slice(last) : path.slice(0,last+1)
  let distance=Infinity, next=0, point=from
  for(let i=1;i<path.length;i++){
    const a=path[i-1], v=sub(path[i],a)
    const p=add(a,v,clamp(dot(sub(from,a),v)/(dot(v,v)||1),0,1))
    if(dist(p,from)<distance){
      distance=dist(p,from)
      point=p
      next=team ? i-1 : i
    }
  }
  if(dist(from,end)<18) return end
  if(distance>12) return point
  let left=10
  while(path[next]){
    const to=path[next]
    if(dist(to,point)>=left) return toward(point,to,left)
    left-=dist(to,point)
    point=to
    next+=team ? -1 : 1
  }
  return end
}

function jungle(f:Frame,a:Arena,u:Unit,route:Route,alive:Unit[],team:Team):Plan|undefined {
  if(f.time<route.gankUntil) return
  // Visit the known pool location even if it is dark. Finding an empty
  // pool or arriving without reinforcements must not strand the jungler.
  if(f.time>=route.scoutAt && !route.camp){
    const pool=a.camps.find(c=>c.kind===route.pool)
    if(pool && dist(u,pool)>5) return {goal:pool,travel:true}
    route.scoutAt=f.time+42
    route.pool=route.pool==='tyrant'?'overlord':'tyrant'
  }
  if(!route.camp){
    const camps=a.camps.filter(c=>c.kind!=='tyrant' && c.kind!=='overlord' &&
      dist(c,a.bases[team])<=dist(c,a.bases[1-team]) && (route.visited.get(c)??0)<=f.time)
    const buffs=camps.filter(c=>c.kind==='red'||c.kind==='blue')
    route.camp=route.cleared%2===0 && buffs.length ? nearest(u,buffs) : nearest(u,camps)
  }
  const camp=route.camp
  if(!camp) return
  const hunt=alive.find(v=>v.team===2 && v.kind===camp.kind && dist(v.spawn,camp)<2)
  if(hunt || dist(u,camp)>3) return {goal:camp,hunt,travel:true}
  route.visited.set(camp,f.time+48)
  route.camp=undefined
  if(++route.cleared%2===0){
    const victim=nearest(u,alive.filter(v=>v.team===1-team && hero(v) && dist(u,v)<35))
    const roads=['clash','farm','mid'] as const
    const distance=(road:Road)=>dist(victim??u,nearest(victim??u,a.roads[road]!)!)
    route.gankLane=roads.reduce((best,r)=>distance(r)<distance(best)?r:best)
    route.gankUntil=f.time+15
  }
}

// One instance per side. Calls persist as the group travels and expire if
// nobody can finish the objective. Only visible monsters can start a call.
export class Strategy {
  private call?: {id:number; until:number}
  private nextCall=0
  private push?: {lane:Road; until:number}

  plan(f:Frame,a:Arena,u:Unit,route:Route,alive:Unit[],team:Team):Plan {
    const foes=alive.filter(v=>v.team===1-team)
    const towers=foes.filter(v=>v.kind==='tower')
    const core=foes.find(v=>v.kind==='crystal')
    const front=(r:Road)=>towers.filter(v=>v.lane===r).sort((a,b)=>a.tier-b.tier)[0]
    let lane:Road='mid'
    if(a.mode==='classic'){
      const friends=alive.filter(v=>v.team===team)
      const home=friends.find(v=>v.kind==='crystal') ?? a.bases[team]
      const threat=nearest(home,foes.filter(v=>!building(v)))
      if(threat && dist(home,threat)<17) return {goal:threat,defend:true,travel:dist(u,threat)>14}

      lane=u.lane==='roam'?'farm':u.lane==='jungle'?route.gankLane:u.lane
      const roads:Road[]=['mid','clash','farm']
      const open=roads.find(r=>!front(r))
      const siege=core && open && friends.some(v=>wave(v) && dist(v,core)<15)
      if(siege) return {goal:core,fort:core}

      const group=friends.filter(v=>v.kind==='hero' && health(v)>.45)
      if(this.call && (f.time>=this.call.until || !alive.some(v=>v.id===this.call!.id))){
        this.call=undefined
        this.nextCall=f.time+35
      }
      if(!this.call && f.time>=this.nextCall){
        const target=alive.find(v=>boss(v) && group.filter(w=>dist(v,w)<35).length>=2)
        if(target) this.call={id:target.id,until:f.time+22}
      }
      const hunt=alive.find(v=>v.id===this.call?.id)
      if(hunt && health(u)>.4 && (u.lane==='jungle'||dist(u,hunt)<39)){
        route.scoutAt=f.time+42
        route.pool=hunt.kind==='tyrant'?'overlord':'tyrant'
        return {goal:hunt,hunt,travel:true}
      }

      const gather=open || f.time>=145 || f.vanguard[team]>f.time
      if(gather){
        if(!this.push || this.push.until<=f.time || open){
          const priority=(r:Road)=>{
            const tower=front(r)
            if(!tower) return 100
            const escorts=friends.filter(v=>wave(v) && v.lane===r && dist(v,tower)<26)
            return tower.tier*4-health(tower)+Math.min(4,escorts.length)
          }
          const best=open ?? roads.reduce((b,r)=>priority(r)>priority(b)?r:b)
          this.push={lane:best,until:f.time+32}
        }
        lane=this.push.lane
      } else if(u.lane==='jungle'){
        const patrol=jungle(f,a,u,route,alive,team)
        if(patrol) return patrol
        lane=route.gankLane
        const prey=nearest(u,foes.filter(v=>hero(v) && dist(u,v)<26))
        if(prey) return {goal:prey,travel:true}
      } else if(u.lane==='roam'){
        const carry=nearest(u,group.filter(v=>v.lane==='farm' && dist(home,v)>10))
        if(carry && dist(u,carry)>6) return {goal:carry}
      }
    }
    const fort=front(lane) ?? core
    const end=fort ?? a.bases[1-team]
    return {goal:advance(a.roads[lane]!,u,end,team),fort}
  }
}
