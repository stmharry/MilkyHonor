import assert from 'node:assert/strict'
import test from 'node:test'
import type { Frame, Unit } from '../src/sim/types.ts'
import { attackHero, priorityHero, project } from '../src/ui/control/input.ts'

function hero(id:number, x:number, hp:number, max=100, fields:Partial<Unit> = {}):Unit {
  return {id,x,z:1,kind:'hero',team:1,r:.5,hp,stats:{hp:max},dir:{x:1,z:0},buffs:{},state:{},...fields} as Unit
}
const me = hero(1,1,100,100,{team:0})
const frame = (...units:Unit[]) => ({time:3,units:[me,...units]} as Frame)
const area = {aim:'area',range:8,radius:2} as const
const lock = {...area,aim:'lock'} as const

test('quick casts and hero selection share priority, with lowest HP percentage by default', () => {
  const near = hero(2,2,90), low = hero(3,4,20), wounded = hero(4,7,50,500)
  const f = frame(near,low,wounded)
  assert.equal(project(me,f,area).focus,wounded.id)
  for (const [priority,expected] of [['lowestPct',wounded],['lowestHp',low],['nearest',near]] as const) {
    assert.equal(priorityHero(me,f,area.range,priority),expected)
    const tap = project(me,f,area,undefined,'q',priority)
    assert.deepEqual(tap.center,{x:expected.x,z:expected.z})
    assert.equal(tap.focus,expected.id)
    assert.equal(tap.target,undefined)
    assert.equal(project(me,f,lock,undefined,'q',priority).target,expected.id)
  }
})

test('ties prefer distance then stable ID regardless of frame order', () => {
  const far = hero(2,7,25), first = hero(3,4,25), second = hero(4,1,25,100,{z:4})
  for (const f of [frame(far,second,first),frame(first,second,far)]) {
    for (const priority of ['lowestPct','lowestHp','nearest'] as const)
      assert.equal(priorityHero(me,f,8,priority),first)
  }
})

test('basic attacks prefer an immediate hit, chase when needed and respect distant portrait locks', () => {
  const attacker = {...me, stats:{...me.stats,range:3}}
  const close = hero(2,4.5,60), weak = hero(3,7,20), far = hero(4,12,5)
  for (const f of [frame(weak,close,far),frame(close,far,weak)]) {
    assert.equal(attackHero(attacker,f,'lowestHp'),close)
    assert.equal(attackHero({...attacker,state:{lock:far.id}},f,'nearest'),far)
  }
  assert.equal(attackHero(attacker,frame(far,weak),'lowestHp'),weak)
  assert.equal(attackHero(attacker,frame(far),'nearest'),undefined)
})

test('even locked heroes must be visible, targetable and within range including their radius', () => {
  const edge = hero(2,9.5,70)
  const buff = {until:4,value:1,source:3}
  for (const fields of [
    {x:-1,z:-1}, {hp:0}, {x:9.51}, {team:0}, {kind:'clone'},
    {buffs:{stasis:buff}}, {buffs:{untargetable:buff}}
  ] as const) {
    const invalid = hero(3,2,1,100,fields)
    const locked = {...me,state:{lock:invalid.id}}
    assert.equal(priorityHero(locked,frame(invalid,edge),8,'lowestPct'),edge)
    assert.equal(priorityHero(locked,frame(invalid),8,'nearest'),undefined)
  }
  const restored = hero(3,2,1,100,{buffs:{stasis:{...buff,until:3}}})
  assert.equal(priorityHero(me,frame(restored,edge),8,'lowestHp'),restored)
  const unseen = {...frame(edge),roster:[me,restored,edge]}
  assert.equal(priorityHero({...me,state:{lock:restored.id}},unseen,8,'lowestHp'),edge)
})

test('a portrait lock beats priority and a previous attack, while manual skills stay directional', () => {
  const weak = hero(2,2,1), chosen = hero(3,1,80,100,{z:5})
  const f = frame(weak,chosen)
  const locked = {...me,target:weak.id,state:{lock:chosen.id}}
  assert.equal(priorityHero(locked,f,8,'lowestHp'),chosen)
  for (const aim of ['line','cone','dash','area'] as const) {
    const shape = {...area,aim}
    const tap = project(locked,f,shape)
    assert.equal(tap.focus,chosen.id)
    assert.equal(tap.target,undefined)
    assert.deepEqual(tap.center,{x:1,z:aim === 'line' || aim === 'cone' ? 9 : 5})
    const manual = project(locked,f,shape,{x:9,z:1})
    assert.deepEqual(manual.center,{x:9,z:1})
    assert.equal(manual.focus,undefined)
    assert.equal(manual.target,undefined)
  }
})

test('without heroes, skills still pick nearby minions or neutrals and ignore buildings', () => {
  const tower = hero(2,2,1,100,{kind:'tower'})
  const minion = hero(3,4,80,100,{kind:'melee'})
  const camp = hero(4,6,5,100,{kind:'boar',team:2})
  const f = frame(tower,minion,camp)
  assert.equal(priorityHero(me,f,8,'lowestHp'),undefined)
  const tap = project(me,f,lock)
  assert.equal(tap.target,minion.id)
  assert.equal(tap.focus,undefined)
  assert.equal(project(me,frame(tower,camp),lock).target,camp.id)
  assert.equal(project(me,frame(tower),lock).target,undefined)
})
