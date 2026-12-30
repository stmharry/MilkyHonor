import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { contact } from '../src/art/contact.ts'
import { applyTurns, Turn } from '../src/art/companions/turns.ts'

test('deferred joint angles match direct rotations, including order',()=>{
  const orders=['XYZ','YXZ'] as const
  for(const order of orders){
    const joint=new T.Bone(),direct=new T.Bone()
    joint.rotation.set(.1,-.2,.3);direct.rotation.set(.1,-.2,.3)
    const turn=new Turn(joint,order),turns=[turn]
    assert.deepEqual([turn.x,turn.y,turn.z],[.1,-.2,.3],'starts at the bind angles')
    for(let i=0;i<40;i++){
      const a=Math.sin(i*1.7),b=Math.cos(i*.9),c=Math.sin(i*2.3)
      const before=joint.quaternion.toArray()
      turn.set(a,b,c);turn.x-=.31*b;turn.z*=.55
      assert.deepEqual(joint.quaternion.toArray(),before,'angles wait for the commit')
      applyTurns(turns)
      direct.rotation.set(a,b,c,order);direct.rotation.x-=.31*b;direct.rotation.z*=.55
      assert.deepEqual(joint.rotation.toArray(),direct.rotation.toArray())
      assert.deepEqual(joint.quaternion.toArray(),direct.quaternion.toArray())
    }
  }
})

test('ground contact matches the skinned vertices of Three.js exactly',()=>{
  for(const relative of [true,false]){
    // Contact samples the extremes of each joint. Give every vertex its
    // own leading joint so none of them can be left out.
    const count=8,points=new Float32Array(count*3)
    const joints=new Uint16Array(count*4),weights=new Float32Array(count*4),shape=new Float32Array(count*3)
    for(let i=0;i<count;i++){
      points.set([.4*Math.cos(i*2),.13*i,.3*Math.sin(i*3)],3*i)
      joints.set([i,(i+3)%count,0,0],4*i);weights.set([.73,.27,0,0],4*i)
      shape.set([.09*Math.sin(i),-.14*Math.cos(i),.05*i/count],3*i)
    }
    const geo=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(points,3))
    geo.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
    geo.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
    geo.morphAttributes.position=[new T.BufferAttribute(shape,3)]
    geo.morphTargetsRelative=relative
    const root=new T.Group(),model=new T.Group(),bones=Array.from({length:count},()=>new T.Bone())
    const mesh=new T.SkinnedMesh(geo,new T.MeshBasicMaterial())
    root.add(model);model.add(bones[0],mesh)
    for(let i=1;i<count;i++){bones[i-1].add(bones[i]);bones[i].position.y=.15}
    mesh.position.set(.03,.02,-.01)
    root.updateMatrixWorld(true);mesh.bind(new T.Skeleton(bones))
    const settle=contact(root,model,mesh),point=new T.Vector3(),toRoot=new T.Matrix4()
    root.position.set(3,.2,-7);root.rotation.y=.8;root.scale.setScalar(1.19)
    for(let step=0;step<24;step++){
      bones.forEach((bone,i)=>bone.rotation.set(.4*Math.sin(step+i),.2*Math.cos(i),.3*Math.cos(step-i)))
      model.rotation.x=step*.41;mesh.morphTargetInfluences![0]=step%3?.17*(step%5):0
      root.updateMatrixWorld(true)
      toRoot.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld)
      let floor=Infinity
      for(let i=0;i<count;i++)floor=Math.min(floor,mesh.getVertexPosition(i,point).applyMatrix4(toRoot).y)
      const expected=model.position.y+(.06-floor)
      settle(.06)
      assert.equal(model.position.y,expected)
    }
  }
})
