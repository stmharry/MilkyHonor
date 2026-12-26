import assert from 'node:assert/strict'
import test from 'node:test'
import type { Cast } from '../src/sim/kit.ts'
import { mages } from '../src/sim/mages.ts'
import { arenas } from '../src/sim/maps.ts'
import { dir, dist, pos } from '../src/sim/math.ts'
import type { Frame, Slot, Unit, Vec, Zone } from '../src/sim/types.ts'

const point=(x:number,z=15)=>({x,z})
function unit(id:number,x:number,team=0) {
  return {
    ...point(x), id, team, dir:{x:1,z:0}, r:.6, kind:'hero', level:2, hp:1000, shield:0, buffs:{},
    state:{}, cd:[0,0,0], stats:{hp:1000,ad:80,ap:50}
  } as Unit
}

// Exercise the public kit hooks independently of bot, lane and item logic.
function field(hero:'egg'|'veil'|'bottle'|'trickster') {
  const kit=mages[hero]!
  const self=unit(1,30), friend=unit(2,34), foe=unit(3,32,1)
  self.hero=hero
  const units=[self,friend,foe]
  const zones:Zone[]=[], walls:{a:Vec,b:Vec,duration:number}[]=[], effects:string[]=[]
  const pending:{time:number,run:()=>void}[]=[]
  let now=0
  function advance(to:number) {
    pending.sort((a,b)=>a.time-b.time)
    while (pending.length && pending[0].time<=to) {
      const task=pending.shift()!
      now=task.time
      task.run()
      pending.sort((a,b)=>a.time-b.time)
    }
    now=to
  }
  const ctx:Partial<Cast>={
    self, world:{units,zones} as Frame, arena:arenas.duel,
    allies:(p,r)=>units.filter(u=>u.team===self.team && u.hp>0 && dist(u,p)<=r),
    enemies:(p,r)=>units.filter(u=>u.team!==self.team && u.hp>0 && dist(u,p)<=r),
    heal:(u,n)=>{u.hp=Math.min(u.stats.hp,u.hp+n)},
    damage:(u,n)=>{u.hp-=n; return n},
    shield:(u,n,d)=>{u.shield+=n; u.shieldUntil=now+d},
    buff:(u,key,d,value=0)=>{u.buffs[key]={source:self.id,until:now+d,value}},
    cleanse:u=>{u.buffs={}},
    move:(u,p)=>Object.assign(u,pos(p)),
    dash:(u,p)=>Object.assign(u,pos(p)),
    wall:(a,b,duration)=>walls.push({a,b,duration}),
    fx:tag=>effects.push(tag),
    after:(delay,run)=>pending.push({time:Math.round((now+delay)*100)/100,run}),
    zone:(tag,p,r,duration,interval,tick,hidden)=>{
      const z:Zone={...pos(p),id:zones.length+1,tag,r,start:now,until:now+duration,source:self.id,team:self.team,hidden}
      zones.push(z)
      function pulse() {
        if (now>=z.until) return
        tick(z)
        ctx.after!(interval,pulse)
      }
      pulse()
      return z
    }
  }
  function context(slot:Slot=0,aim:Vec=self,target?:Unit) {
    return {...ctx,get now(){return now},slot,aim:pos(aim),target,direction:dir(self,aim),echo:false} as Cast
  }
  function cast(slot:Slot,aim?:Vec,target?:Unit) {
    kit.cast(context(slot,aim,target))
  }
  return {kit,self,friend,foe,units,zones,walls,effects,advance,cast,context}
}

test('egg shields the team, holds aggro and gates its emergency shell',()=>{
  const {kit,self,friend,foe,cast,context,advance}=field('egg')
  cast(0)
  assert.ok(self.shield>0 && friend.shield===self.shield && foe.shield===0)
  cast(1)
  assert.equal(self.buffs.root?.until,1.5)
  assert.equal(self.buffs.reduction?.value,.45)
  assert.equal(foe.buffs.taunt?.source,self.id)
  assert.ok(foe.hp<1000)
  self.hp=350
  kit.struck!(context(),foe,50)
  const shield=self.shield
  assert.equal(shield,friend.shield+160)
  kit.struck!(context(),foe,20)
  assert.equal(self.shield,shield)
  advance(16)
  kit.struck!(context(),foe,10)
  assert.equal(self.shield,shield+160)
})

test('egg marks a chosen ally, ignores remote targets and saves itself solo',()=>{
  const {self,friend,foe,units,cast}=field('egg')
  self.hp=100
  cast(2,friend,friend)
  assert.deepEqual(friend.buffs.revive,{source:self.id,until:5,value:.4})
  assert.ok(!self.buffs.revive)
  friend.x=42
  delete friend.buffs.revive
  cast(2,friend,friend)
  assert.ok(!friend.buffs.revive)
  delete self.buffs.revive
  units.splice(1,1)
  cast(2,foe,foe)
  assert.deepEqual(self.buffs.revive,{source:self.id,until:5,value:.4})
  assert.ok(!foe.buffs.revive)
})

test('veil bounces foes off either side only once, then divides a much wider front',()=>{
  const {foe,units,walls,cast,advance}=field('veil')
  const farSide=unit(4,34,1), outside=unit(5,33,1)
  outside.z+=5
  units.push(farSide,outside)
  cast(0,point(33))
  advance(.25)
  assert.equal(walls.length,0)
  advance(.3)
  assert.equal(dist(walls[0].a,walls[0].b),6)
  assert.ok(foe.x<32 && farSide.x>34)
  assert.equal(outside.hp,1000)
  const hp=foe.hp
  foe.x=32
  advance(1)
  assert.equal(foe.hp,hp)
  cast(2,point(33))
  advance(1.65)
  assert.equal(dist(walls[1].a,walls[1].b),16)
  assert.equal(walls[1].duration,4)
  assert.ok(outside.buffs.airborne)
  cast(0)
  advance(2)
  assert.equal(dist(walls[2].a,walls[2].b),6)
})

test('veil borrows speed and sweeps foes away without displacing immune units',()=>{
  const {kit,context,foe,self,units,cast,advance}=field('veil')
  const immune=unit(4,28,1)
  immune.buffs.immune={source:4,value:1,until:2}
  units.push(immune)
  kit.basic!(context(),foe,80)
  advance(1)
  kit.basic!(context(),foe,80)
  assert.equal(foe.buffs.slow?.until,1.5)
  assert.equal(self.buffs.haste?.value,.3)
  cast(1)
  assert.equal(foe.x,34.8)
  assert.equal(immune.x,28)
  assert.ok(immune.hp<1000)
})

test('bottle heals the weakest every third hit, but prioritizes CC on quick cleanse',()=>{
  const {kit,context,foe,self,friend,cast}=field('bottle')
  self.hp=300
  friend.hp=500
  friend.buffs.stun={source:foe.id,until:2,value:1}
  for (let i=0;i<2;i++) kit.basic!(context(),foe,80)
  assert.equal(self.hp,300)
  kit.basic!(context(),foe,80)
  assert.ok(self.hp>300)
  cast(0,point(37),foe)
  assert.ok(!friend.buffs.stun && friend.hp>500)
  assert.equal(friend.buffs.immune?.until,.8)
})

test('warmth checks occupants every pulse and lanterns protect the whole team',()=>{
  const {foe,self,friend,cast,advance}=field('bottle')
  self.hp=friend.hp=300
  cast(1,foe)
  assert.ok(foe.hp<1000 && self.hp>300)
  const first=friend.hp
  friend.x=38
  advance(1)
  assert.equal(friend.hp,first)
  assert.ok(self.hp>first)
  cast(2)
  assert.ok(friend.hp>first && self.shield>0 && friend.shield>0)
  assert.equal(friend.buffs.reduction?.value,.25)
  assert.equal(foe.shield,0)
})

test('concealed mines arm before proximity triggers, poison once and refund cooldown on hit',()=>{
  const {kit,foe,self,zones,cast,context,advance}=field('trickster')
  cast(0,foe)
  assert.equal(zones[0].hidden,true)
  assert.equal(zones[0].until,20)
  advance(.5)
  assert.equal(foe.hp,1000)
  advance(.6)
  assert.ok(foe.buffs.stun && foe.buffs.poison && foe.hp<1000)
  assert.equal(zones[0].until,.6)
  self.cd[0]=.4
  assert.ok(kit.basic!(context(),foe,80)>80)
  assert.equal(self.cd[0],0)
  cast(0,arenas.duel.brush[0])
  assert.equal(zones[1].until,35.6)
  advance(4)
  assert.equal(kit.basic!(context(),foe,80),80)
})

test('bloom chains only live owned mines, skipping mines already triggered during its tell',()=>{
  const {foe,zones,cast,effects,advance}=field('trickster')
  for (let i=0;i<5;i++) cast(0,point(25+i))
  assert.equal(zones[0].until,0)
  zones.push({...zones[1],id:6,source:99})
  advance(.7)
  cast(2,foe)
  foe.x=26
  advance(.8)
  assert.equal(effects.filter(tag=>tag==='trickster-pop').length,2)
  foe.x=32
  advance(1.2)
  assert.ok(foe.buffs.slow && foe.buffs.poison)
  advance(2.1)
  assert.equal(effects.filter(tag=>tag==='trickster-pop').length,4)
  assert.equal(zones[5].until,20)
})

test('trickster leaves a stationary cloud behind while slipping out of sight',()=>{
  const {foe,self,zones,cast}=field('trickster')
  cast(1,point(26))
  assert.equal(self.x,26)
  assert.equal(zones[0].x,30)
  assert.equal(self.buffs.stealth?.until,1.8)
  assert.ok(foe.buffs.poison && foe.buffs.slow)
})

test('poison lingers after leaving the mist and cleansing cancels later ticks',()=>{
  const {foe,cast,advance,context}=field('trickster')
  cast(1,point(26))
  advance(.5)
  foe.x=40
  const hp=foe.hp
  advance(1)
  assert.equal(foe.hp,hp)
  advance(1.25)
  assert.ok(foe.hp<hp)
  const poisoned=foe.hp
  context().cleanse(foe)
  advance(4)
  assert.equal(foe.hp,poisoned)
})
