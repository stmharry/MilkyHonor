import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { hatSocket } from '../src/art/cosmetics.ts'
import { makeActor, type Pose } from '../src/art/index.ts'
import { clearRegalia, regalia } from '../src/art/signatures.ts'
import { SLOT_ITEMS, type HeroId, type Look, type Signature } from '../src/sim/types.ts'
import { Wardrobe } from '../src/view/wardrobe.ts'

// Rest-space eye centres and the moving sockets expected for each design.
const fixtures:Record<Signature,[HeroId,string[],[number,number,number]]> = {
  pondSovereign:['frog',['head'],[.155,2.131,.409]],
  starCourier:['dog',['body'],[.212,1.76,.821]],
  gildedTitan:['sigma',['arm.-1','arm.1'],[.154,1.962,.397]],
  frostByte:['mai',['head'],[.22,1.802,1.099]],
  moonPhantom:['cat',['head','plume'],[.34,1.364,.773]],
  celestialOracle:['veil',['head'],[.155,3.059,.201]],
}
const ids = Object.keys(fixtures) as Signature[]

function fit(id:Signature,look:Look={}) {
  const [hero] = fixtures[id]
  const actor = makeActor(hero,look)
  const mesh = actor.root.getObjectByProperty('isSkinnedMesh',true) as T.SkinnedMesh
  const pieces = regalia(mesh,hero,id,look)
  actor.root.updateMatrixWorld(true)
  return {actor,mesh,pieces,dispose(){
    for (const piece of pieces) piece.material.dispose()
    actor.dispose()
  }}
}

test('signature fittings have unique field keys, indexed painted solids and per-wearer poses',()=>{
  const names = new Set<string>()
  clearRegalia()
  for (const id of ids) {
    const [hero,anchors] = fixtures[id]
    const a = fit(id)
    const b = fit(id,{skin:'sky',head:'exam',back:'frame',face:'pixel'})
    assert.deepEqual(a.pieces.map(p=>p.parent?.name),anchors)
    assert.equal(b.pieces.length,anchors.length)
    assert.deepEqual(regalia(a.mesh,hero,hero==='dog'?'pondSovereign':'starCourier',{}),[])
    let triangles=0
    for (const [i,p] of a.pieces.entries()) {
      const other=b.pieces[i]
      assert.ok(p.parent instanceof T.Bone && a.mesh.skeleton.bones.includes(p.parent))
      assert.ok(p.name && !names.has(p.name))
      names.add(p.name)
      assert.equal(other.name,p.name)
      assert.equal(other.geometry,p.geometry)
      assert.notEqual(other.material,p.material)
      assert.notEqual(other.parent,p.parent)
      assert.ok(p.material.vertexColors && p.castShadow && p.receiveShadow)
      assert.ok(p.material.roughness>0 && p.material.metalness>0)
      const g=p.geometry, count=g.attributes.position.count
      assert.equal(g.groups.length,0)
      for (const key of ['position','normal','color']) {
        const attr=g.attributes[key]
        assert.equal(attr.itemSize,3)
        assert.equal(attr.count,count)
        assert.ok(attr.array.every(Number.isFinite))
      }
      assert.ok(g.index && g.index.array.every(n=>n<count))
      assert.equal(g.index.count%3,0)
      triangles+=g.index.count/3
      assert.ok(new Set(g.attributes.color.array).size>8)
    }
    assert.ok(triangles>0 && triangles<3000,id+' '+triangles)
    clearRegalia()
    const c=fit(id)
    for (const [i,p] of c.pieces.entries()) {
      assert.notEqual(p.geometry,a.pieces[i].geometry)
      assert.deepEqual(p.geometry.attributes.position.array,a.pieces[i].geometry.attributes.position.array)
    }
    a.dispose()
    b.dispose()
    c.dispose()
  }
})

test('full turns, salutes and casts leave the eyes and hat socket clear',()=>{
  const point=new T.Vector3()
  const poses:Pose[]=[{}, {battle:true,speed:5,punch:1}, {battle:true,punch:-1,look:.34},
    {stance:'ponder'}, {stance:'glide',air:1}, {charge:1}, {slam:1}, {stance:'stun'}, {climb:1.3}]
  for (const slot of [0,1,2] as const) poses.push({battle:true,slot,castAge:.25,swing:.91})
  for (let i=0;i<12;i++) poses.push({turntable:true,punch:i%4===0 ? 1 : 0,look:i%2 ? .09 : -.09})
  for (const id of ids) {
    const [hero,,[x,y,z]]=fixtures[id]
    const {actor,mesh,pieces,dispose}=fit(id)
    const {bones,boneInverses}=mesh.skeleton
    const head=bones.find(b=>b.name==='head')!
    const socket=hatSocket(actor.root,hero)
    const rest=boneInverses[bones.indexOf(head)].clone().invert()
    const seat=socket.position.clone().applyMatrix4(rest)
    const ears=bones.filter(b=>b.name.startsWith('ear.')||b.name.startsWith('point.'))
    let eye=Infinity, ear=Infinity, crown=Infinity, floor=Infinity, radius=0
    for (const [k,pose] of poses.entries()) {
      actor.detail(k%2===0)
      actor.root.rotation.y=k*Math.PI/6
      actor.animate(.13,pose)
      actor.root.updateMatrixWorld(true)
      const toRest=rest.clone().multiply(head.matrixWorld.clone().invert())
      const hinges=ears.map(b=>new T.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(toRest))
      for (const p of pieces) {
        const position=p.geometry.attributes.position
        for (let i=0;i<position.count;i++) {
          point.fromBufferAttribute(position,i).applyMatrix4(p.matrixWorld)
          if (pose.turntable) {
            radius=Math.max(radius,Math.hypot(point.x,point.z)/actor.height)
            floor=Math.min(floor,point.y)
          }
          point.applyMatrix4(toRest)
          for (const hinge of hinges) ear=Math.min(ear,point.distanceTo(hinge))
          // Distance to each forward eye ray and the upright crown ray.
          eye=Math.min(eye,Math.hypot(Math.abs(point.x)-x,point.y-y,Math.min(0,point.z-z)))
          crown=Math.min(crown,Math.hypot(point.x,Math.min(0,point.y-seat.y),point.z-seat.z))
        }
      }
    }
    assert.ok(ear>.15,id+' ear '+ear)
    assert.ok(eye>.2 && crown>.23,id+' eye '+eye+' crown '+crown)
    assert.ok(floor>0 && radius<.8,id+' floor '+floor+' radius '+radius)
    dispose()
  }
})

test('Frog and Mai clear the floor through their respective forward and sideways rolls',()=>{
  const box=new T.Box3()
  for (const id of ['pondSovereign','frostByte'] as const) {
    const {actor,pieces,dispose}=fit(id)
    for (let i=0;i<=50;i++) {
      const t=i/50
      actor.animate(.01,{battle:true,slot:1,castAge:.48*t,roll:id==='pondSovereign'?t:0})
      actor.root.updateMatrixWorld(true)
      for (const p of pieces) {
        box.setFromObject(p,true)
        assert.ok(box.min.y>=0,id+' '+t+' '+box.min.y)
      }
    }
    dispose()
  }
})

test('all accessory groups share one field batch across fits and visibility changes',()=>{
  const wardrobe=new Wardrobe(), scene=new T.Scene()
  for (const [i,back] of SLOT_ITEMS.back.entries()) {
    wardrobe.begin()
    const disposals:(()=>void)[]=[]
    let indices=0
    for (const id of ids) {
      const [hero]=fixtures[id]
      const {actor,pieces,dispose}=fit(id,{back,head:SLOT_ITEMS.head[i],face:SLOT_ITEMS.face[i]})
      const all=[...actor.accessories,...pieces]
      assert.equal(new Set(all.map(p=>p.name)).size,all.length)
      for (const p of all) {
        wardrobe.add(hero,p)
        indices+=p.geometry.index!.count
      }
      disposals.push(dispose)
    }
    assert.equal(wardrobe.end(scene),1)
    const batch=scene.getObjectByName('field-accessories') as T.Mesh
    assert.equal(batch.geometry.drawRange.count,indices)
    wardrobe.begin()
    assert.equal(wardrobe.end(scene),0)
    assert.equal(scene.children.length,0)
    for (const dispose of disposals) dispose()
  }
  wardrobe.dispose()
})
