import assert from 'node:assert/strict'
import test from 'node:test'
import { arenas, clear, constrain, inBrush, inRiver, lit, visible, waypoint } from '../src/sim/maps.ts'
import { dist, toward } from '../src/sim/math.ts'
import type { Arena, Frame, Kind, Side, Unit, Vec, Wall } from '../src/sim/types.ts'

const {duel,classic}=arenas
const p=(x:number,z:number)=>({x,z})
const wall:Wall={x:32,z:15,r:2,id:1,until:10,side:0}

for (const a of [duel,classic]) {
  test(a.mode+' has symmetric terrain, safe spawns and two-way tower roads',()=>{
    const small=a===duel
    assert.deepEqual([a.width,a.height],small?[64,30]:[112,112])
    assert.deepEqual(Object.keys(a.roads).sort(),small?['mid']:['clash','farm','mid'])
    const rotate=(v:Vec)=>p(a.width-v.x,a.height-v.z)
    for (const group of [a.rocks,a.brush]) for (const c of group)
      assert.ok(group.some(d=>d.r===c.r && dist(rotate(c),d)<1e-5))
    for (const v of [...a.bases,...a.structures,...a.camps,...a.runes])
      assert.ok(clear(a,v,v,1.5),JSON.stringify(v))
    for (const c of a.brush) assert.ok(clear(a,c,c,.7),JSON.stringify(c))
    for (const team of [0,1]) {
      const friendly=a.structures.filter(s=>s.team===team)
      const crystals=friendly.filter(s=>s.kind==='crystal')
      assert.equal(crystals.length,1)
      assert.equal(friendly.length,small?2:10)
      for (const [lane,road] of Object.entries(a.roads)) {
        const path=team?[...road].reverse():road
        assert.equal(dist(path[0],crystals[0]),0)
        const towers=friendly.filter(s=>s.kind==='tower' && s.lane===lane)
        const ordered=path.flatMap(v=>towers.filter(t=>dist(t,v)===0))
        assert.deepEqual(ordered.map(t=>t.tier),small?[1]:[3,2,1])
        ordered.forEach((t,i)=>assert.ok(dist(t,i?ordered[i-1]:crystals[0])>=10))
        for (let i=1;i<path.length;i++) assert.ok(clear(a,path[i-1],path[i],2.5),lane+' '+i)
      }
    }
  })
}

test('river crosses all three roads and both objective pools',()=>{
  assert.equal(duel.runes.length,1)
  assert.equal(inRiver(duel,duel.runes[0]),false)
  for (const road of Object.values(classic.roads)) assert.ok(road.some(v=>inRiver(classic,v)))
  classic.river.slice(2,-1).forEach((v,i)=>assert.ok(clear(classic,classic.river[i+1],v,1.5),JSON.stringify(v)))
  assert.equal(inRiver(classic,p(57,55)),true)
  assert.equal(inRiver(classic,p(60,52)),false)
  for (const kind of ['overlord','tyrant','sprite','red','blue','boar','wisp']) {
    const camps=classic.camps.filter(c=>c.kind===kind)
    if (['red','blue','boar','wisp'].includes(kind)) {
      for (const side of [-1,1]) assert.ok(camps.some(c=>Math.sign(c.x-c.z)===side))
    } else {
      assert.equal(camps.length,kind==='sprite'?2:1)
      for (const camp of camps) assert.ok(inRiver(classic,camp))
    }
  }
})

function walk(a:Arena,from:Vec,goal:Vec,walls:Wall[]=[],step=1.5) {
  let v=from
  const description=JSON.stringify({from,goal})
  for (let i=0;i<300/step;i++) {
    if (dist(v,goal)<.001) return
    const next=waypoint(a,v,goal,.7,walls)
    assert.ok(clear(a,v,next,.7,walls),description)
    v=constrain(a,v,toward(v,next,step),.7,walls)
  }
  assert.fail(description+' stopped at '+JSON.stringify(v))
}

test('both fountains have walkable paths to every camp and back',()=>{
  for (const base of classic.bases) for (const c of classic.camps) {
    walk(classic,base,c)
    walk(classic,c,base)
  }
})

test('movement sweeps, slides, clamps and recovers from walls cast on units',()=>{
  const a=p(24,15), b=p(40,15)
  assert.equal(clear(duel,a,b,.7,[wall]),false)
  const hit=constrain(duel,a,b,.7,[wall])
  assert.ok(Math.abs(hit.x-29.3)<1e-5)
  assert.ok(clear(duel,hit,hit,.7,[wall]))
  const slide=constrain(duel,hit,p(30,16),.7,[wall])
  assert.ok(slide.z>15.9 && clear(duel,slide,slide,.7,[wall]))
  assert.deepEqual(constrain(duel,a,b,.7,[wall],true),b)
  for (const through of [true,false]) {
    const escaped=constrain(duel,wall,wall,.7,[wall],through)
    assert.ok(clear(duel,escaped,escaped,.7,[wall]))
  }
  assert.deepEqual(constrain(duel,p(3,15),p(-4,15),.7),p(.7,15))
  assert.equal(clear(duel,p(8,2),p(8,11),.7),false)
  const rock=duel.rocks[0]
  const blink=constrain(duel,p(8,2),rock,.7,[],true)
  assert.ok(clear(duel,blink,blink,.7))
  const walls=[wall,{...wall,id:2,z:18},{...wall,id:3,z:12}]
  const detour=waypoint(duel,a,b,.7,walls)
  walk(duel,a,b,walls,.25)
  walk(duel,b,a,walls,.25)
  assert.deepEqual(waypoint(duel,a,b,.7),b)
  assert.deepEqual(waypoint(duel,a,b,.7,walls),detour)
})

const unit=(team:Side,kind:Kind,x:number,z:number)=>({team,kind,x,z,hp:10,buffs:{}} as Unit)
const frame=(...units:Unit[])=>({units,walls:[],time:5} as unknown as Frame)

test('broad phase preserves range edges, tangents and rays in either direction',()=>{
  const a={...duel,rocks:[],brush:[]}
  for (const [kind,range] of [['hero',15],['tower',13],['ranged',10]] as const) {
    const f=frame(unit(0,kind,32,15))
    for (const sign of [-1,1]) {
      assert.ok(lit(a,f,0,p(32+sign*range,15)))
      assert.ok(!lit(a,f,0,p(32+sign*(range+.00001),15)))
      assert.ok(lit(a,f,0,p(32,15+sign*range)))
      assert.ok(!lit(a,f,0,p(32.01,15+sign*range)))
      for (const radius of [0,.75]) {
        const z=wall.z+sign*(wall.r+radius)
        for (const end of [p(26,z),p(38,z)]) {
          const start=p(64-end.x,z)
          assert.ok(clear(a,start,end,radius,[wall]))
          assert.ok(!clear(a,start,p(end.x,z-sign*.001),radius,[wall]))
        }
        assert.ok(clear(a,p(32,z),p(32,z),radius,[wall]))
        assert.ok(!clear(a,wall,wall,radius,[wall]))
      }
    }
  }
})

test('vision is shared by living allied units and blocked by terrain and walls',()=>{
  const enemy=unit(1,'hero',36,15)
  for (const kind of ['hero','clone','melee','ranged','siege','super','vanguard','tower','crystal'] as const) {
    const ally=unit(0,kind,28,15)
    const f=frame(enemy,ally)
    assert.ok(lit(duel,f,0,enemy))
    assert.ok(visible(duel,f,0,enemy))
    f.walls=[wall]
    assert.ok(!visible(duel,f,0,enemy))
    ally.hp=0
    f.walls=[]
    assert.ok(!lit(duel,f,0,enemy))
    assert.ok(visible(duel,f,0,ally))
  }
  assert.ok(!lit(duel,frame(unit(0,'hero',8,2)),0,p(8,11)))
  assert.ok(!lit(duel,frame(unit(0,'hero',3,15)),0,enemy))
  assert.ok(visible(duel,frame(),0,unit(1,'crystal',57,15)))
  assert.ok(visible(duel,frame(),0,unit(1,'tower',46,16.3)))
})

test('connected brush, proximity, stealth and timed reveal apply to fog',()=>{
  const ally=unit(0,'hero',29,15)
  const enemy=unit(1,'hero',35,20.6)
  const f=frame(ally,enemy)
  assert.equal(inBrush(duel,ally),-1)
  assert.ok(!lit(duel,f,0,enemy))
  ally.z=9.4
  assert.notEqual(inBrush(duel,ally),inBrush(duel,enemy))
  assert.ok(!visible(duel,f,0,enemy))
  ally.z=20.2
  assert.equal(inBrush(duel,ally),inBrush(duel,enemy))
  assert.ok(visible(duel,f,0,enemy))
  enemy.buffs.stealth={until:9,value:1,source:2}
  assert.ok(!visible(duel,f,0,enemy))
  Object.assign(ally,p(35,18.3))
  assert.equal(inBrush(duel,ally),-1)
  assert.ok(visible(duel,f,0,enemy))
  ally.x=3
  enemy.buffs.reveal={until:6,value:1,source:1}
  assert.ok(visible(duel,f,0,enemy))
  f.time=6
  assert.ok(!visible(duel,f,0,enemy))
})
