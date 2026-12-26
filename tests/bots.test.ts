import assert from 'node:assert/strict'
import test from 'node:test'
import { Bots } from '../src/sim/bots.ts'
import { arenas } from '../src/sim/maps.ts'
import { dist, pos, toward } from '../src/sim/math.ts'
import { HERO_IDS, type Arena, type Frame, type HeroId, type Lane, type Team, type Unit } from '../src/sim/types.ts'
import { addPlayer, settle, unit } from '../src/sim/units.ts'

const {classic,duel}=arenas
function player(hero:HeroId,id=1,team:Team=0,x=30,z=15,lane:Lane='mid'){
  const u=addPlayer(id,{hero,team,lane,name:hero,spell:'flash',bot:true},duel)
  return Object.assign(u,{x,z,gold:0})
}

function frame(arena:Arena,...units:Unit[]):Frame{
  const f:Frame={mode:arena.mode,time:30,tick:600,winner:null,units,walls:[],zones:[],shots:[],events:[],
    kills:[0,0],runes:[],vanguard:[0,0],tyrant:[0,0],roster:units.filter(u=>u.kind==='hero')}
  for(const [i,s] of arena.structures.entries()){
    const v=unit(100+i,s.kind,s.team,s,s.lane)
    v.tier=s.tier
    settle(v,f)
    units.push(v)
  }
  return f
}

test('all kits act deterministically without changing the frame or aiming in relative coordinates',()=>{
  for(const hero of HERO_IDS){
    const u=player(hero), v=player('frog',2,1,33)
    const f=frame(duel,u,v), snapshot=structuredClone(f)
    const cmd=new Bots().think(f,duel,u,'hard')
    assert.deepEqual(cmd,new Bots().think(f,duel,u,'hard'))
    assert.deepEqual(f,snapshot)
    assert.equal(cmd.action?.type,'skill',hero)
    assert.ok(cmd.action.aim && cmd.action.aim.x>20,hero)
  }
})

test('a hidden opponent disappears from decisions even if still listed on the scoreboard',()=>{
  const u=player('cat'), v=player('mouse',2,1,33)
  const f=frame(duel,u,v), bots=new Bots()
  assert.equal(bots.think(f,duel,u,'hard').action?.target,v.id)
  f.units=f.units.filter(w=>w.id!==v.id)
  f.time+=.2
  const next=bots.think(f,duel,u,'hard')
  assert.deepEqual(next,new Bots().think(frame(duel,u),duel,u,'hard'))
  assert.ok(next.go && next.go.x>u.x)
})

test('kite while last hitting, evade hostile tells and keep easy opponents less evasive',()=>{
  const u=player('fish'), v=player('cat',2,1,34)
  const minion=unit(3,'melee',1,{x:33,z:15})
  minion.hp=20
  const f=frame(duel,u,v,minion)
  const kite=new Bots().think(f,duel,u,'hard')
  assert.deepEqual(kite.action,{type:'attack',target:minion.id})
  assert.ok(kite.go && kite.go.x<u.x)
  const solo=frame(duel,u)
  solo.zones.push({id:5,source:v.id,team:1,tag:'fish-tide',start:30,until:31,x:31,z:15,r:3})
  assert.ok(new Bots().think(solo,duel,u,'normal').go!.x<u.x)
  assert.ok(new Bots().think(solo,duel,u,'easy').go!.x>u.x)
})

test('wait outside towers without cover and focus the exposed structure with a wave',()=>{
  const u=player('mouse',1,0,35)
  const f=frame(duel,u), bots=new Bots()
  assert.deepEqual(bots.think(f,duel,u,'hard').move,{x:0,z:0})
  const tower=f.units.find(v=>v.team===1 && v.kind==='tower')!
  f.units.push(unit(5,'melee',0,{x:43,z:15}))
  u.x=39
  assert.deepEqual(bots.think(f,duel,u,'hard').action,{type:'attack',target:tower.id})
  tower.target=u.id
  assert.ok(bots.think(f,duel,u,'hard').go!.x<u.x)
  tower.hp=0
  u.x=50
  f.units.push(unit(6,'siege',0,{x:53,z:15}))
  const crystal=f.units.find(v=>v.team===1 && v.kind==='crystal')!
  assert.equal(bots.think(f,duel,u,'hard').action?.target,crystal.id)
})

test('roamers rescue nearby teammates even with no attack target',()=>{
  for(const hero of ['egg','bottle'] as const){
    const u=player(hero), ally=player('fish',2,0,34)
    ally.hp=hero==='egg'?150:590
    ally.lastHitAt=29.9
    const cmd=new Bots().think(frame(duel,u,ally),duel,u,'normal')
    assert.deepEqual(cmd.action,{type:'skill',target:ally.id,aim:pos(ally),slot:hero==='egg'?2:0})
  }
})

test('quick buy on the way out, recall when safe, preserve the channel',()=>{
  const u=player('frog'), bots=new Bots(), f=frame(duel,u)
  u.gold=400
  const first=bots.think(f,duel,u,'normal')
  assert.equal(first.action?.type,'buy')
  assert.ok(first.go && first.go.x>u.x)
  u.hp=140
  u.healCd=10
  f.time+=.2
  assert.equal(bots.think(f,duel,u,'normal').action?.type,'recall')
  u.recallUntil=f.time+3
  assert.deepEqual(bots.think(f,duel,u,'normal'),{})
})

test('jungler routes to a camp, uses smite, then moves on when it is gone',()=>{
  const u=player('cat',1,0,6,106,'jungle'), f=frame(classic,u), bots=new Bots()
  u.spell='smite'
  const goal=bots.think(f,classic,u,'hard').go!
  const camp=classic.camps.find(c=>dist(goal,c)<.1)!
  assert.ok(camp && ['blue','red'].includes(camp.kind))
  Object.assign(u,goal)
  const monster=unit(3,camp.kind,2,camp)
  f.units.push(monster)
  const action=bots.think(f,classic,u,'hard').action
  assert.equal(action?.type,'spell')
  assert.equal(action?.target,monster.id)
  monster.hp=0
  assert.ok(dist(goal,bots.think(f,classic,u,'hard').go!)>2)
})

test('two healthy allies converge on a visible boss and abandon the call on loss of vision',()=>{
  const u=player('cat',1,0,25,44,'jungle'), ally=player('fish',2,0,42,48)
  const boss=unit(5,'overlord',2,{x:34,z:34})
  const f=frame(classic,u,ally,boss), bots=new Bots()
  for(const bot of [u,ally]) assert.deepEqual(bots.think(f,classic,bot,'normal').go,pos(boss))
  f.units=f.units.filter(w=>w!==boss)
  assert.notDeepEqual(bots.think(f,classic,ally,'normal').go,pos(boss))
})

test('both sides follow their own lane bends to the first enemy tower',()=>{
  for(const team of [0,1] as const) for(const lane of ['clash','mid','farm'] as const){
    const base=classic.bases[team]
    const u=player('frog',1,team,base.x,base.z,lane)
    const f=frame(classic,u), bots=new Bots()
    const first=f.units.find(v=>v.kind==='tower' && v.team!==team && v.lane===lane && v.tier===1)!
    // Follow high-level goals on the empty map until the bot holds for its wave.
    for(let i=0;i<150;i++){
      const {go}=bots.think(f,classic,u,'normal')
      if(!go) break
      Object.assign(u,toward(u,go,1))
      f.time+=.2
    }
    assert.ok(dist(u,first)>9.4 && dist(u,first)<12,team+' '+lane)
    f.units.push(unit(42,'melee',team,toward(first,u,4),lane))
    assert.deepEqual(bots.think(f,classic,u,'normal').go,pos(first))
  }
})

test('laners rally on a broken lane and recall to defend a threatened crystal',()=>{
  const u=player('egg',1,0,10,102,'roam'), v=player('frog',2,0,10,102,'clash')
  const f=frame(classic,u,v), bots=new Bots()
  for(const w of f.units) if(w.kind==='tower' && w.team===1 && w.lane==='mid') w.hp=0
  const rally=bots.think(f,classic,u,'normal').go!
  assert.deepEqual(bots.think(f,classic,v,'normal').go,rally)
  assert.ok(rally.x>15 && rally.z<97)
  Object.assign(u,{x:72,z:41})
  f.units.push(unit(12,'super',1,{x:12,z:97}))
  assert.equal(bots.think(f,classic,u,'normal').action?.type,'recall')
})

test('after two camps, the jungler rotates to a visible lane opponent',()=>{
  const u=player('dog',1,0,5,107,'jungle'), f=frame(classic,u), bots=new Bots()
  for(let i=0;i<2;i++){
    const camp=bots.think(f,classic,u,'normal').go!
    const monster=unit(40+i,classic.camps.find(c=>dist(c,camp)<.1)!.kind,2,camp)
    Object.assign(u,camp)
    f.units.push(monster)
    bots.think(f,classic,u,'normal')
    monster.hp=0
    if(i===0) bots.think(f,classic,u,'normal')
  }
  const prey=player('fish',9,1,u.x+14,u.z)
  f.units.push(prey)
  assert.deepEqual(bots.think(f,classic,u,'normal').go,pos(prey))
})
