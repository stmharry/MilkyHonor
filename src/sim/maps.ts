import { clamp, dir, dist, dot } from './math.ts'
import type { Arena, Circle, Frame, Mode, Road, Team, Unit, Vec, Wall } from './types.ts'

const point = (x:number,z:number):Vec => ({x,z})
const circle = (x:number,z:number,r:number):Circle => ({x,z,r})
const opposite = ({x,z}:Vec) => point(112-x,112-z)
const reflect = ({x,z}:Vec) => point(z,x)

// A road is always ordered from blue to red. Anchor towers to the actual
// path vertices so wave progression and structure targeting agree.
function fortify(a:Arena,lane:Road,indices:number[]) {
  const road = a.roads[lane]!
  for (const team of [0,1] as const) {
    const at = (i:number) => road[team ? road.length-1-i : i]
    if (lane === 'mid') a.structures.push({...at(0),kind:'crystal',team,lane,tier:4})
    indices.forEach((i,n) => a.structures.push({...at(i),kind:'tower',team,lane,tier:indices.length-n}))
  }
}

function duel():Arena {
  const turn = ({x,z}:Vec) => point(64-x,30-z)
  const half = [point(7,15),point(12,14.4),point(18,13.7),point(25,14)]
  const rocks = [
    circle(8,6,2.6),circle(11,5,2.1),circle(18.5,5.5,2.25),
    circle(26,5,2.2),circle(28,6.5,1.7),circle(34.4,5,1.8),
    circle(12,23,2.3),circle(15,24.5,2.2),circle(22.5,24.5,2.4),
  ]
  const brush = [
    circle(22,9,1.9),circle(24.8,9.7,1.7),
    circle(29,20.2,2),circle(32,20,2.1),circle(35,20.6,1.9),
  ]
  const a:Arena = {
    mode:'duel',width:64,height:30,bases:[point(3,15),point(61,15)],
    roads:{mid:[...half,point(32,15),...half.map(turn).reverse()]},structures:[],
    camps:[],runes:[point(32,15)],river:[],riverWidth:0,
    rocks:[...rocks,...rocks.map(c=>({...turn(c),r:c.r}))],
    brush:[...brush,...brush.map(c=>({...turn(c),r:c.r}))],
  }
  fortify(a,'mid',[2])
  return a
}

function classic():Arena {
  const crystal = point(10,102)
  const ridge = [crystal,point(10,84),point(9,62),point(11,40),point(13,27)]
  const clash = [...ridge,point(18,18),...ridge.map(reflect).reverse()]
  const mid = [crystal,point(22,90),point(31,79),point(41,70),point(49,63)]
  const stream = [point(0,0),point(8,10),point(18,18),point(26,24),point(34,34),point(40,42),point(46,46)]

  // West garden, reflected across the stream and then rotated to the
  // opposite objective. Leave two entrances to each clearing.
  const rocks = [
    circle(2.4,30,3),circle(2,55,2.6),circle(2.2,76,2.8),
    circle(20,83,2.8),circle(18,80,2.4),
    circle(17,64,2.3),circle(21,63,2.8),circle(25,64,2),
    circle(30,70,2.3),circle(33,67,2.5),circle(36,64,2.1),
    circle(20,49,2.7),circle(19,53,2.4),circle(21,46,2),
    circle(28,47.5,2.3),circle(32,49,2.7),circle(34,52,2),
    circle(41,57,2.6),circle(45,56,2.1),
    // Broken crescent around the pool, open towards both river crossings.
    circle(22,31,2.4),circle(25,34,2.8),circle(28,38,2.6),
    circle(32,40,2.4),circle(35.4,41.6,1.8),
  ]
  const brush = [
    circle(6,38,2),circle(5.5,41,2),
    circle(16,32,2.1),circle(17,29,1.8),
    circle(17,58,1.8),circle(19,59,1.6),
    circle(24,77,1.9),circle(26.5,75.5,1.7),
    circle(34,59,2),circle(37,58,1.6),
    circle(26,42,1.9),circle(24,40,1.7),
    circle(40,39,1.8),circle(42,41,1.6),
    circle(48,52,1.8),circle(50,54,1.8),
  ]
  const gardens = (quarter:Circle[]) => {
    const half = [...quarter,...quarter.map(c=>({...reflect(c),r:c.r}))]
    return [...half,...half.map(c=>({...opposite(c),r:c.r}))]
  }
  const camps:Arena['camps'] = [
    {kind:'blue',x:27,z:56},{kind:'red',x:56,z:85},
    {kind:'wisp',x:23,z:71},{kind:'wisp',x:41,z:89},
    {kind:'boar',x:40,z:49},{kind:'boar',x:63,z:72},
    {kind:'sprite',x:46,z:46},
  ]
  const runes = [point(14,46),point(66,98),point(40,75)]
  const a:Arena = {
    mode:'classic',width:112,height:112,bases:[point(5,107),point(107,5)],
    roads:{
      clash,mid:[...mid,point(56,56),...mid.map(opposite).reverse()],
      farm:clash.map(opposite).reverse(),
    },
    structures:[],rocks:gardens(rocks),brush:gardens(brush),
    river:[...stream,point(56,56),...stream.map(opposite).reverse()],riverWidth:8,
    camps:[...camps,...camps.map(c=>({...opposite(c),kind:c.kind})),
      {kind:'overlord',x:34,z:34},{kind:'tyrant',x:78,z:78}],
    runes:[...runes,...runes.map(opposite)],
  }
  fortify(a,'mid',[1,2,3])
  fortify(a,'clash',[1,2,3])
  fortify(a,'farm',[1,2,3])
  return a
}

// The Sunweave viaduct crosses a terraced hillside. Four alcoves widen the
// path around the paired shrines. Red has the same routes rotated by 180°.
function aram():Arena {
  const turn=({x,z}:Vec)=>point(96-x,32-z)
  const mirror=(items:Circle[])=>[...items,...items.map(c=>({...turn(c),r:c.r}))]
  const half=[point(10,16),point(19,16),point(31,16),point(40,16)]
  const a:Arena={
    mode:'aram',width:96,height:32,bases:[point(5,16),point(91,16)],
    roads:{mid:[...half,point(48,16),...half.map(turn).reverse()]},structures:[],
    runes:[point(27,20),point(41,11.5),point(55,20.5),point(69,12)],
    brush:mirror([
      circle(22,10.2,1.9),circle(24.6,10.2,1.85),
      circle(34.8,22.9,2.1),circle(37.6,23,2.1),circle(40.2,22.9,2),
      circle(45.5,8.1,2),circle(48.5,8.1,2),
    ]),
    rocks:mirror([
      circle(7,6.25,3.1),circle(10.7,6.5,2.6),circle(9.2,25.7,2.85),
      circle(18.4,26,2.6),circle(28.7,6.5,2.3),circle(31.1,7.8,2.35),
      circle(29.2,26,2.15),circle(40,5.6,2.5),circle(44.5,25,2.2),
    ]),
    river:[],riverWidth:0,camps:[],
  }
  fortify(a,'mid',[1,2])
  return a
}

export const arenas:Record<Mode,Arena> = {duel:duel(),classic:classic(),aram:aram()}

function distance2(a:Vec,b:Vec) {
  const x=a.x-b.x, z=a.z-b.z
  return x*x+z*z
}

function segmentDistance2(from:Vec,to:Vec,p:Vec) {
  const dx=to.x-from.x, dz=to.z-from.z
  const x=p.x-from.x, z=p.z-from.z
  const t=clamp((x*dx+z*dz)/(dx*dx+dz*dz || 1),0,1)
  return (x-t*dx)**2+(z-t*dz)**2
}

export function inRiver(a:Arena,p:Vec):boolean {
  for (let i=1;i<a.river.length;i++)
    if (segmentDistance2(a.river[i-1],a.river[i],p) <= (a.riverWidth/2)**2) return true
  return false
}

// Connected components, including chains of overlapping tufts. Arena
// geometry is immutable, so this cache is independent of match state.
const patches = new WeakMap<Arena,number[]>()
export function inBrush(a:Arena,p:Vec):number {
  const grass=a.brush, x=p.x, z=p.z
  for (let i=0;i<grass.length;i++) {
    const g=grass[i], dx=g.x-x, dz=g.z-z
    if (dx*dx+dz*dz > g.r*g.r) continue
    let ids=patches.get(a)
    if (!ids) {
      ids=grass.map((_,j)=>j)
      for (let j=0;j<grass.length;j++) for (let k=0;k<j;k++) {
        if (distance2(grass[j],grass[k]) > (grass[j].r+grass[k].r)**2) continue
        const id=ids[j]
        for (let n=0;n<ids.length;n++) if (ids[n]===id) ids[n]=ids[k]
      }
      patches.set(a,ids)
    }
    return ids[i]
  }
  return -1
}

const EPS=1e-7
function inside(a:Arena,p:Vec,r:number) {
  return p.x>=r && p.z>=r && p.x<=a.width-r && p.z<=a.height-r
}

function blocked(circles:Circle[],from:Vec,to:Vec,r:number) {
  if (!circles.length) return false
  // The same segment is checked against every rock. Read polymorphic
  // endpoints (units, shots, events, points) just once for the whole pass.
  const x=from.x, z=from.z, tx=to.x, tz=to.z
  const left=Math.min(x,tx), right=Math.max(x,tx)
  const top=Math.min(z,tz), bottom=Math.max(z,tz)
  for (const c of circles) {
    const d=c.r+r
    if (c.x+d<left || c.x-d>right || c.z+d<top || c.z-d>bottom) continue
    if (segmentDistance2(from,to,c)<d*d-EPS) return true
  }
  return false
}

export function clear(a:Arena,from:Vec,to:Vec,radius:number,walls:Wall[]=[]):boolean {
  return inside(a,from,radius) && inside(a,to,radius) &&
    !blocked(a.rocks,from,to,radius) && !blocked(walls,from,to,radius)
}

function bounded(a:Arena,p:Vec,r:number) {
  return point(clamp(p.x,r,a.width-r),clamp(p.z,r,a.height-r))
}

// A wall can be cast on a unit, and clicks or blinks can land inside
// rocks. Project out of overlaps, including corners against arena edges.
function landing(a:Arena,p:Vec,r:number,walls:Wall[]):Vec {
  const target=bounded(a,p,r)
  let q=target
  if (clear(a,q,q,r,walls)) return q
  const circles=walls.length ? [...a.rocks,...walls] : a.rocks
  for (let i=0;i<8;i++) {
    let moved=false
    for (const c of circles) {
      if (distance2(q,c)>=(r+c.r)**2-EPS) continue
      const d=dist(q,c), k=(r+c.r+EPS)/(d||1)
      q=bounded(a,point(c.x+(d ? q.x-c.x : 1)*k,c.z+(q.z-c.z)*k),r)
      moved=true
    }
    if (!moved) return q
  }
  // Opposing projections can cancel in the seam between two circles.
  for (let d=.5;d<=a.width+a.height;d+=.5) for (let i=0;i<16;i++) {
    const t=i*Math.PI/8
    const candidate=point(target.x+d*Math.cos(t),target.z+d*Math.sin(t))
    if (clear(a,candidate,candidate,r,walls)) return candidate
  }
  return q
}

// Treat connected rock faces as one ridge for steering only. Keep the
// actual disks for movement sweeps, pathfinding, visibility and blinks.
type Face = { a:Circle; t:Vec; n:Vec; length:number }
const silhouettes = new WeakMap<Arena,Map<Circle,Face[]>>()
function rockFaces(a:Arena) {
  const known=silhouettes.get(a)
  if (known) return known
  const groups=new Map<Circle,Face[]>()
  for (const root of a.rocks) {
    if (groups.has(root)) continue
    const faces:Face[]=[]
    const group=[root]
    groups.set(root,faces)
    for (const c of group) for (const b of a.rocks) {
      if (groups.has(b) || distance2(c,b)>=(c.r+b.r)**2) continue
      groups.set(b,faces)
      group.push(b)
    }
    // Keep only external common tangents. A third rock inside a bend
    // must not turn the player's stick back and forth between two seams.
    for (let i=0;i<group.length;i++) for (let j=0;j<i;j++) {
      const c=group[j], b=group[i], d=dist(c,b)
      if (d<=Math.abs(c.r-b.r)) continue
      const u=dir(c,b), k=(c.r-b.r)/d, h=Math.sqrt(1-k*k)
      for (const sign of [-1,1]) {
        const n=point(u.x*k-sign*u.z*h,u.z*k+sign*u.x*h)
        if (group.some(r=>(r.x-c.x)*n.x+(r.z-c.z)*n.z+r.r>c.r+EPS)) continue
        faces.push({a:c,n,t:point(sign*n.z,-sign*n.x),length:d*h})
      }
    }
  }
  silhouettes.set(a,groups)
  return groups
}

function ridgeSlide(a:Arena,c:Circle,p:Vec,n:Vec,wish:Vec):Vec|undefined {
  const faces=rockFaces(a).get(c)
  if (!faces) return // Temporary walls still use ordinary swept collision.
  // Follow the inside of a rock attached to a map edge. At its leading
  // shoulder a naive tangent would run into the edge and clamp to zero.
  const xEdge=c.x<c.r?1:c.x>a.width-c.r?-1:0
  const zEdge=c.z<c.r?1:c.z>a.height-c.r?-1:0
  const edge=xEdge && wish.z*n.z<0 ? xEdge*wish.z
    : zEdge && wish.x*n.x<0 ? -zEdge*wish.x : 0
  if (edge) return point(-n.z*edge,n.x*edge)

  let best=0,face:Face|undefined
  for (const f of faces) {
    const along=(p.x-f.a.x)*f.t.x+(p.z-f.a.z)*f.t.z
    if (along<=EPS || along>=f.length-EPS) continue
    const alignment=dot(f.n,n)
    if (alignment>best) {best=alignment;face=f}
  }
  if (!face || dot(face.n,wish)>=0) return
  const t=face.t, slope=dot(n,t), along=dot(wish,t)
  // Cross the hollow on the ridge tangent, then take the tangent of
  // the rising flank. Ease a square-on press out of the hollow.
  const speed=Math.max(Math.abs(along),Math.min(.42,.9*Math.abs(slope)))
  const sign=Math.abs(along)>EPS ? Math.sign(along) : -Math.sign(slope)
  if (sign*slope>=0) return point(t.x*speed*sign,t.z*speed*sign)
  const turn=sign*Math.sign(n.z*t.x-n.x*t.z)*speed
  return point(n.z*turn,-n.x*turn)
}

export function constrain(a:Arena,from:Vec,to:Vec,radius:number,walls:Wall[]=[],through=false):Vec {
  if (through) return landing(a,to,radius,walls)
  const limit=radius*.75
  if (limit<=0 || distance2(from,to)<=limit*limit) return sweep(a,from,to,radius,walls)
  // Only an unclipped segment represents every substep. Clamping first
  // can hide an obstacle on the approach to the arena edge.
  if (clear(a,from,to,radius,walls)) return point(to.x,to.z)
  const steps=Math.ceil(dist(from,to)/limit)
  const dx=(to.x-from.x)/steps, dz=(to.z-from.z)/steps
  let p=from
  for (let i=0;i<steps;i++) {
    // Resume the original heading from each contact without making up
    // distance lost to a slide or a head-on stop.
    const next=sweep(a,p,point(p.x+dx,p.z+dz),radius,walls)
    if (next.x===p.x && next.z===p.z) return next
    p=next
  }
  return p
}

function sweep(a:Arena,from:Vec,to:Vec,radius:number,walls:Wall[]):Vec {
  let end=bounded(a,to,radius)
  if (clear(a,from,end,radius,walls)) return end
  let start=landing(a,from,radius,walls)
  const wish=dir(start,to)
  let left=dist(start,end)
  const circles=walls.length ? [...a.rocks,...walls] : a.rocks
  for (let pass=0;pass<3;pass++) {
    const dx=end.x-start.x, dz=end.z-start.z, length2=dx*dx+dz*dz
    if (length2<EPS*EPS) return start
    let t=1, obstacle:Circle|undefined
    // Earliest intersection of the swept centre with an inflated disk.
    for (const c of circles) {
      const x=c.x-start.x,z=c.z-start.z
      const dot=x*dx+z*dz
      if (dot<=1e-10) continue
      const disc=dot*dot-length2*(x*x+z*z-(c.r+radius)**2)
      if (disc<=0) continue
      const hit=(dot-Math.sqrt(disc))/length2
      if (hit<t) {t=Math.max(0,hit);obstacle=c}
    }
    if (!obstacle) return end
    left=Math.max(0,left-t*Math.sqrt(length2))
    start=point(start.x+t*dx,start.z+t*dz)
    const nx=start.x-obstacle.x, nz=start.z-obstacle.z
    const normal=dir(obstacle,start)
    const glide=ridgeSlide(a,obstacle,start,normal,wish)
    if (glide) {
      end=bounded(a,point(start.x+left*glide.x,start.z+left*glide.z),radius)
      continue
    }
    const inward=(nx*dx+nz*dz)/(nx*nx+nz*nz)
    end=bounded(a,point(start.x+(1-t)*(dx-nx*inward),start.z+(1-t)*(dz-nz*inward)),radius)
  }
  return start
}

type View = Pick<Frame, 'time' | 'walls' | 'units'>

// An observation queries the same team for every unit, shot and event.
// Keep this list local to one synchronous observation. Even within a tick,
// a skill may change a source's team, health or position before the next one.
export function observers(frame: Frame, team: Team): View {
  return { time: frame.time, walls: frame.walls, units: frame.units.filter(u => u.team===team && u.hp>0) }
}

function sight(a:Arena,f:View,team:Team,p:Vec,stealth:boolean,exposed=false) {
  const grass=exposed?-1:inBrush(a,p)
  const x=p.x, z=p.z
  for (const source of f.units) {
    if (source.team!==team || source.hp<=0) continue
    const structure=source.kind==='tower' || source.kind==='crystal'
    const range=structure ? 13 : source.kind==='hero' || source.kind==='clone' ? 15 : 10
    const dx=source.x-x
    if (dx>range || dx < -range) continue
    const dz=source.z-z, d=dx*dx+dz*dz
    if (d>range*range) continue
    if (d>2.5**2 && (stealth || (grass!==-1 && grass!==inBrush(a,source)))) continue
    if (clear(a,source,p,0,f.walls)) return true
  }
  return false
}

export function lit(a:Arena,frame:View,team:Team,p:Vec):boolean {
  return sight(a,frame,team,p,false)
}

export function visible(a:Arena,frame:View,team:Team,u:Unit):boolean {
  if (u.team===team || u.dummy || u.kind==='tower' || u.kind==='crystal') return true
  // Scouts mark an enemy through fog. A basic attack only breaks cover
  // inside local allied vision and still respects intervening rock walls.
  if ((u.buffs.reveal?.until??0)>frame.time) return true
  const exposed=frame.time-u.lastAttackAt<1 && (u.kind==='hero'||u.kind==='clone')
  return sight(a,frame,team,u,(u.buffs.stealth?.until??0)>frame.time,exposed)
}

// The lattice is only used for detours. Cache static edge clearance once
// per arena, for all unit sizes. Temporary walls are checked at query time.
type Edge = {index:number; length:number; clearance:number}
type Grid = {nodes:Vec[]; edges:Edge[][]; columns:number}
const grids=new WeakMap<Arena,Grid>()
const pitch=2

function navigation(a:Arena):Grid {
  const existing=grids.get(a)
  if (existing) return existing
  const columns=Math.floor(a.width/pitch), rows=Math.floor(a.height/pitch)
  const nodes:Vec[]=[], edges:Edge[][]=[]
  for (let z=0;z<rows;z++) for (let x=0;x<columns;x++) {
    const p=point((x+.5)*pitch,(z+.5)*pitch)
    const i=nodes.length
    nodes.push(p)
    edges.push([])
    const nearby=a.rocks.filter(c=>distance2(c,p)<(c.r+pitch*2.5)**2)
    for (const [dx,dz] of [[-1,0],[-1,-1],[0,-1],[1,-1]]) {
      if (x+dx<0 || x+dx>=columns || z+dz<0) continue
      const j=i+dx+dz*columns, q=nodes[j]
      let clearance=Math.min(pitch,p.x,q.x,p.z,q.z,a.width-p.x,a.width-q.x,a.height-p.z,a.height-q.z)
      for (const c of nearby) clearance=Math.min(clearance,Math.sqrt(segmentDistance2(p,q,c))-c.r)
      if (clearance<0) continue
      const length=dist(p,q)
      edges[i].push({index:j,length,clearance})
      edges[j].push({index:i,length,clearance})
    }
  }
  const grid={nodes,edges,columns}
  grids.set(a,grid)
  return grid
}

export function waypoint(a:Arena,from:Vec,goal:Vec,radius:number,walls:Wall[]=[]):Vec {
  if (clear(a,from,goal,radius,walls)) return point(goal.x,goal.z)
  if (!clear(a,from,from,radius,walls)) return landing(a,from,radius,walls)
  const end=landing(a,goal,radius,walls)
  if (clear(a,from,end,radius,walls)) return end
  const {nodes,edges,columns}=navigation(a)
  // Reverse A*: the first node with a clear segment back to the mover
  // gives a straight, reachable waypoint without tracing the whole route.
  const cost=new Float64Array(nodes.length).fill(Infinity)
  const open:{index:number;g:number;f:number}[]=[]
  function visit(index:number,g:number) {
    if (g>=cost[index]) return
    cost[index]=g
    const f=g+dist(nodes[index],from)
    let lo=0, hi=open.length
    while (lo<hi) {
      const mid=(lo+hi)>>1
      if (open[mid].f>f) lo=mid+1
      else hi=mid
    }
    open.splice(lo,0,{index,g,f})
  }
  const x=Math.floor(end.x/pitch), z=Math.floor(end.z/pitch)
  for (let j=z-2;j<=z+2;j++) for (let i=x-2;i<=x+2;i++) {
    if (i<0 || i>=columns) continue
    const k=j*columns+i
    if (nodes[k] && clear(a,end,nodes[k],radius,walls)) visit(k,dist(end,nodes[k]))
  }
  while (open.length) {
    const {index,g}=open.pop()!
    if (g>cost[index]) continue
    const p=nodes[index]
    if (clear(a,from,p,radius,walls)) return point(p.x,p.z)
    for (const edge of edges[index]) {
      if (edge.clearance<radius || cost[edge.index]<=g+edge.length) continue
      if (walls.length && blocked(walls,p,nodes[edge.index],radius)) continue
      visit(edge.index,g+edge.length)
    }
  }
  return point(from.x,from.z)
}
