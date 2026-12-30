import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { makeActor } from '../src/art/index.ts'
import { ACCESSORIES, HERO_IDS, SKINS, SLOT_ITEMS, type HeroId, type Look } from '../src/sim/types.ts'

function triangles(root:T.Object3D) {
  let count=0
  root.traverse(node=>{
    if (!(node instanceof T.Mesh)) return
    const g=node.geometry
    count+=Math.min(g.drawRange.count,g.index?.count??g.attributes.position.count)/3
  })
  return count
}

function body(root:T.Group) {
  return root.getObjectByProperty('isSkinnedMesh',true) as T.SkinnedMesh
}

const expected:Record<HeroId,number>={
  frog:2.271,powder:2.268,bean:.754,sigma:2.309,dog:1.307,cat:1.224,
  mouse:1.303,rabbit:1.632,rooster:1.319,fish:1.175,soy:1.714,tea:1.233,
  little:1.241,egg:1.021,veil:3.221,bottle:1.491,trickster:.908,mai:1.429,
}

for (const id of HERO_IDS) test(id+' standing, movement and detail',()=>{
  const actor=makeActor(id)
  assert.equal(actor.accessories.length,0)
  const {root,height}=actor
  const bounds=new T.Box3().setFromObject(root,true)
  assert.ok(Math.abs(height-expected[id])<.01)
  assert.ok(Math.abs(bounds.min.y)<.001)
  assert.ok(Math.abs(bounds.max.y-height)<.001)
  const full=triangles(root)
  actor.detail(true)
  assert.ok(triangles(root)<full)
  root.position.set(5,0,3)
  root.rotation.y=1.2
  actor.animate(.1,{speed:4,punch:.4,look:.2})
  actor.animate(.05,{roll:.53,air:.2})
  actor.detail(false)
  assert.equal(triangles(root),full)
  root.updateMatrixWorld(true)
  root.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
  assert.deepEqual(root.position.toArray(),[5,0,3])
  assert.equal(root.rotation.y,1.2)
  actor.dispose()
})

test('all 18 accessories fit every hero in three-piece outfits and follow their animated bones',()=>{
  assert.equal(ACCESSORIES.length,18)
  for (const [i,id] of HERO_IDS.entries()) {
    const seen=new Set<string>()
    for(const [j,head] of SLOT_ITEMS.head.entries()) {
      const face=SLOT_ITEMS.face[j], back=SLOT_ITEMS.back[j]
      const actor=makeActor(id,{head,face,back,skin:SKINS[i%SKINS.length]},true)
      assert.deepEqual(actor.accessories.map(piece=>piece.name),[head,face,back])
      const draws=actor.root.getObjectsByProperty('isMesh',true)
      assert.equal(draws.length,id==='frog'||id==='powder'?6:4)
      let height=expected[id]
      for(const piece of actor.accessories){
        seen.add(piece.name)
        assert.ok(piece.parent instanceof T.Bone)
        assert.ok(piece.castShadow && piece.receiveShadow)
        assert.equal(piece.geometry.groups.length,0)
        assert.ok(triangles(piece)>0,id+' '+piece.name)
        const box=new T.Box3().setFromObject(piece,true)
        height=Math.max(height,box.max.y)
        assert.ok(box.min.y>=-.001,id+' '+piece.name+' '+box.min.y)
      }
      assert.ok(Math.abs(height-actor.height)<.01,id+' '+head)
      actor.animate(.2,{speed:5,stance:'proud',swing:.6})
      actor.root.updateMatrixWorld(true)
      for(const piece of actor.accessories) assert.ok(piece.matrixWorld.elements.every(Number.isFinite))
      actor.dispose()
    }
    assert.deepEqual(seen,new Set(ACCESSORIES))
  }
})

test('invalid skin and wrong-slot IDs never reach the renderer caches',()=>{
  const plain=makeActor('tea')
  const look={skin:'__proto__',head:'frame',face:'shades',back:'unknown'} as unknown as Look
  const actor=makeActor('tea',look)
  assert.deepEqual(actor.accessories.map(piece=>piece.name),['shades'])
  assert.equal(body(actor.root).geometry,body(plain.root).geometry)
  actor.dispose()
  plain.dispose()
})

test('skins and both frog resolutions are independently owned and released once',()=>{
  const plain=makeActor('frog')
  const other=makeActor('frog',{skin:'sky',head:'exam',face:'shades',back:'chain'})
  const mesh=body(other.root)
  const color=mesh.geometry.attributes.color
  const reference=body(plain.root).geometry.attributes.color
  assert.notDeepEqual(color.array,reference.array)
  const full=mesh.geometry
  other.detail(true)
  const compact=mesh.geometry
  plain.detail(true)
  assert.notDeepEqual(compact.attributes.color.array,body(plain.root).geometry.attributes.color.array)
  other.detail(false)
  assert.equal(mesh.geometry,full)
  const released:T.BufferGeometry[]=[]
  for(const g of [full,compact,body(plain.root).geometry])g.addEventListener('dispose',()=>released.push(g))
  const materials=new Set<T.Material>()
  other.root.traverse(node=>{
    if (node instanceof T.Mesh) for(const material of [node.material].flat()) materials.add(material)
  })
  let disposed=0
  for(const m of materials)m.addEventListener('dispose',()=>disposed++)
  mesh.skeleton.computeBoneTexture()
  const parent=new T.Group()
  parent.add(other.root)
  other.dispose()
  other.dispose()
  assert.equal(other.root.parent,null)
  assert.deepEqual(released,[full,compact])
  assert.equal(mesh.skeleton.boneTexture,null)
  assert.equal(disposed,materials.size)
  plain.detail(false)
  assert.equal(body(plain.root).geometry.attributes.color,reference)
  plain.dispose()
})

test('Little keeps a front-only cream belly below the smile in all dyes and both detail levels',()=>{
  for(const skin of SKINS) {
    const actor=makeActor('little',{skin})
    const mesh=body(actor.root)
    for(const compact of [false,true]){
      actor.detail(compact)
      actor.animate(.1,{speed:5,air:.24,punch:.6,battle:compact})
      const {position,mark}=mesh.geometry.attributes
      assert.ok(mark && mark.count===position.count)
      const bounds=new T.Box3()
      for(let i=0;i<mark.count;i++) if(mark.getX(i)<0)
        bounds.expandByPoint(new T.Vector3().fromBufferAttribute(position,i))
      assert.ok(bounds.min.z>=.2 && bounds.max.y<1 && bounds.min.y>.4)
      assert.ok(bounds.min.x<-.27 && bounds.max.x>.27 && bounds.min.y<.49 && bounds.max.y>.85)
      const shader={...T.ShaderLib.standard,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0]
      const material=mesh.material as T.Material
      material.onBeforeCompile(shader,{} as T.WebGLRenderer)
      assert.match(shader.fragmentShader,/fwidth\(markDistance\)/)
      const cream:T.Color=shader.uniforms.inkColor.value
      assert.ok(cream.r>1 && cream.b>.88)
      assert.equal(cream.clone().multiplyScalar(1/cream.r).getHex(),0xfff4d6)
    }
    actor.dispose()
  }
})

test('surface, marking and face hooks match the installed Three shader chunks',()=>{
  type Shader=Parameters<T.Material['onBeforeCompile']>[0]
  for(const id of ['frog','powder','soy','dog'] as const){
    const actor=makeActor(id)
    actor.root.traverse(node=>{
      if(!(node instanceof T.Mesh))return
      const material:T.Material=node.material
      const shader={...T.ShaderLib.standard,uniforms:{}} as Shader
      material.onBeforeCompile(shader,{} as T.WebGLRenderer)
      if(id==='frog'||id==='powder'){
        if(node instanceof T.SkinnedMesh){
          assert.match(shader.vertexShader,/restPoint=position/)
          assert.match(shader.fragmentShader,/float lipY=/)
          assert.ok(shader.uniforms.contact && shader.uniforms.gape)
        }else{
          assert.match(shader.fragmentShader,/float pupil=/)
          assert.ok(shader.uniforms.gaze)
        }
      }else{
        assert.match(shader.vertexShader,/vFinish=finish;/)
        assert.match(shader.fragmentShader,/vec3 surface=vFinish;[\s\S]+applyCoat\(diffuseColor\.rgb, surface\);[\s\S]+roughnessFactor=surface\.x/)
        if(id==='soy')assert.doesNotMatch(shader.fragmentShader,/mix\(inkColor/)
      }
    })
    actor.dispose()
  }
})
