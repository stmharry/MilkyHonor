import assert from 'node:assert/strict'
import test from 'node:test'
import type { Frame, Unit } from '../src/sim/types.ts'
import { canTarget, project, stick, throwVector } from '../src/ui/control/input.ts'

function unit(id:number, x:number, z:number, fields:Partial<Unit> = {}):Unit {
  return { id,x,z,kind:'hero',r:.6,hp:100,stats:{hp:100},team:1,dir:{x:1,z:0},buffs:{},state:{},...fields } as Unit
}
const me = unit(1,30,41,{team:0})
const frame = (...units:Unit[]) => ({time:3,units:[me,...units]} as Frame)
const area = {aim:'area',range:8,radius:2} as const

test('drag dead zone, graded reach, edge compensation and diagonal saturation', () => {
  const start = {x:450,y:290}
  assert.equal(throwVector(start,{x:452,y:293},80,568,320),null)
  assert.deepEqual(throwVector(start,{x:407,y:290},80,568,320),{x:-.5,y:0})
  assert.deepEqual(throwVector(start,{x:450,y:315},80,568,320),{x:0,y:1})
  const full = throwVector(start,{x:300,y:140},80,568,320)!
  assert.ok(Math.abs(Math.hypot(full.x,full.y) - 1) < 1e-10)
  assert.equal(full.x,full.y)
})

test('gamepad filters drift and keeps analog aim inside a unit circle', () => {
  assert.equal(stick(.12,.06),null)
  assert.ok(Math.abs(stick(.59,0)!.x - .5) < 1e-10)
  assert.ok(Math.abs(stick(-1,-1)!.y + Math.SQRT1_2) < 1e-10)
})

test('world targets use absolute coordinates and stay inside range', () => {
  const p = {x:30,z:45}
  for (const aim of ['area','dash'] as const) {
    assert.deepEqual(project(me,frame(),{...area,aim},p).center,p)
    assert.deepEqual(project(me,frame(),{...area,aim},{x:30,z:79}).center,{x:30,z:49})
  }
  for (const aim of ['line','cone'] as const) {
    assert.deepEqual(project(me,frame(),{...area,aim},p).center,{x:30,z:49})
  }
  assert.deepEqual(project(me,frame(),{...area,aim:'self'},p).center,{x:30,z:41})
  assert.deepEqual(project(me,frame(),area).center,{x:38,z:41})
})

test('taps respect locks and enemy priority, while manual aim wins over locks', () => {
  const near = unit(2,30,43), far = unit(3,36,41)
  const f = frame(unit(4,30,42,{kind:'melee'}),near,far)
  const lock = {...area,aim:'lock'} as const
  assert.equal(project(me,f,lock).target,near.id)
  assert.equal(project({...me,target:far.id},f,lock).target,near.id)
  const locked = {...me,state:{lock:far.id},target:near.id}
  const tap = project(locked,f,lock)
  assert.equal(tap.target,far.id)
  assert.equal(tap.focus,far.id)
  const drag = project(locked,f,lock,{x:30,z:43})
  assert.equal(drag.target,near.id)
  assert.equal(drag.focus,near.id)
  const manual = project(locked,f,area,{x:29,z:41})
  assert.deepEqual(manual.center,{x:29,z:41})
  assert.equal(manual.focus,undefined)
  assert.equal(manual.target,undefined)
  assert.equal(canTarget(me,unit(5,-1,-1),3),false)
  assert.equal(canTarget(me,unit(6,30,42,{hp:0}),3),false)
  assert.equal(canTarget(me,unit(7,30,42,{buffs:{untargetable:{until:4,value:1,source:7}}}),3),false)
})

test('rescue taps and summoner spells bypass the enemy lock', () => {
  const ally = unit(5,28,41,{team:0,hp:15})
  const f = frame(unit(2,30,40),ally,unit(3,30,45,{kind:'boar',team:2}))
  const locked = {...me,state:{lock:2}}
  for (const [hero,key] of [['egg','r'],['bottle','q']] as const) {
    const rescue = project({...locked,hero},f,area,undefined,key)
    assert.equal(rescue.target,ally.id)
    assert.equal(rescue.focus,undefined)
  }
  const smite = project({...locked,spell:'smite'},f,{...area,aim:'lock'},undefined,'spell')
  assert.equal(smite.target,3)
  assert.equal(smite.focus,undefined)
  const flash = project({...locked,spell:'flash'},f,{...area,aim:'dash'},undefined,'spell')
  assert.deepEqual(flash.center,{x:38,z:41})
  assert.equal(flash.focus,undefined)
})

test('cooldown and control states follow simulation time, including cleanse during stuns', async () => {
  const { activeItem, cooldown, unavailable } = await import('../src/ui/control/deck.ts')
  const u = unit(7,30,42,{
    spell:'cleanse',items:['sky'],recallUntil:7,cd:[0,5,2],
    buffs:{stun:{until:4,value:1,source:1}}
  })
  assert.equal(activeItem(u),'sky')
  assert.equal(cooldown('e',u,3),5)
  assert.equal(cooldown('recall',u,3),4)
  assert.equal(cooldown('recall',u,8),0)
  assert.equal(unavailable('q',u,3),true)
  assert.equal(unavailable('spell',u,3),false)
  assert.equal(unavailable('q',u,4),false)
  u.buffs.fear = { until: 5, value: 1, source: 1 }
  assert.equal(unavailable('q',u,4),true)
  assert.equal(unavailable('spell',u,4),false)
  assert.equal(unavailable('q',u,5),false)
  u.state.maiShakeUntil = 6.6
  assert.equal(unavailable('q',u,5),true)
  assert.equal(unavailable('q',u,6.6),false)
})
