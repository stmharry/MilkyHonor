import * as T from 'three'

// Find extreme points attached to each part of the rig in its bind pose.
// During a tumble, use these sparse samples for support instead of assuming
// a fixed radius shared by every actor. Ignore unskinned add-ons and effects.
type Support={tips:number[];sole:number[]}
const supports=new WeakMap<T.BufferGeometry,Support>()
function samples(geo:T.BufferGeometry){
  const known=supports.get(geo)
  if(known)return known
  const p=geo.getAttribute('position'),joint=geo.getAttribute('skinIndex'),weight=geo.getAttribute('skinWeight')
  const scores:number[]=[],indices:number[]=[]
  const angles=16
  const dy=Array.from({length:angles},(_,i)=>Math.sin(Math.PI*2*i/angles))
  const dz=Array.from({length:angles},(_,i)=>Math.cos(Math.PI*2*i/angles))
  const n=angles+4
  for(let i=0;i<p.count;i++){
    let j=0
    for(let k=1;k<4;k++)if(weight.getComponent(i,k)>weight.getComponent(i,j))j=k
    const base=joint.getComponent(i,j)*n
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    for(let q=0;q<n;q++){
      const score=q<angles?y*dy[q]+z*dz[q]:q===angles?x:q===angles+1?-x:(q===angles+2?x:-x)-y
      if(scores[base+q]===undefined||score>scores[base+q]){
        scores[base+q]=score
        indices[base+q]=i
      }
    }
  }
  const tips=[...new Set(indices.filter(Number.isFinite))]
  const result={tips,sole:tips.filter(i=>p.getY(i)<.213)}
  supports.set(geo,result)
  return result
}

/** Lift the model so its lowest sample rests at the requested height. Inline
 * SkinnedMesh.getVertexPosition for the packed attributes of our builders.
 * Its steps and their order set the rounding of the pose. */
export function contact(root:T.Group,model:T.Group,body:T.SkinnedMesh) {
  const local=new T.Matrix4()
  const {tips,sole}=samples(body.geometry)
  return (lift:number,tumbling=true)=>{
    root.updateWorldMatrix(true,false)
    model.updateMatrixWorld(true)
    local.copy(root.matrixWorld).invert().multiply(body.matrixWorld)
    const floor=lowest(body,tumbling?tips:sole,local.elements)
    if(Number.isFinite(floor))model.position.y+=lift-floor
  }
}

function lowest(body:T.SkinnedMesh,points:number[],m:number[]) {
  const {attributes,morphAttributes,morphTargetsRelative}=body.geometry
  const position=attributes.position.array,joints=attributes.skinIndex.array,weights=attributes.skinWeight.array
  const morphs=morphAttributes.position,amounts=body.morphTargetInfluences
  const {bones,boneInverses}=body.skeleton
  const bind=body.bindMatrix.elements,unbind=body.bindMatrixInverse.elements
  let floor=Infinity
  for(let n=0;n<points.length;n++){
    const i=points[n],p=3*i
    let x=position[p],y=position[p+1],z=position[p+2]
    if(morphs&&amounts){
      let dx=0,dy=0,dz=0
      for(let k=0;k<morphs.length;k++){
        const amount=amounts[k]
        if(amount===0)continue
        const shape=morphs[k].array
        dx+=(morphTargetsRelative?shape[p]:shape[p]-x)*amount
        dy+=(morphTargetsRelative?shape[p+1]:shape[p+1]-y)*amount
        dz+=(morphTargetsRelative?shape[p+2]:shape[p+2]-z)*amount
      }
      x+=dx; y+=dy; z+=dz
    }
    const bx=bind[0]*x+bind[4]*y+bind[8]*z+bind[12]
    const by=bind[1]*x+bind[5]*y+bind[9]*z+bind[13]
    const bz=bind[2]*x+bind[6]*y+bind[10]*z+bind[14]
    const bw=bind[3]*x+bind[7]*y+bind[11]*z+bind[15]
    x=0; y=0; z=0
    for(let k=4*i;k<4*i+4;k++){
      const weight=weights[k]
      if(weight===0)continue
      const a=boneInverses[joints[k]].elements,b=bones[joints[k]].matrixWorld.elements
      const ax=a[0]*bx+a[4]*by+a[8]*bz+a[12]*bw
      const ay=a[1]*bx+a[5]*by+a[9]*bz+a[13]*bw
      const az=a[2]*bx+a[6]*by+a[10]*bz+a[14]*bw
      const aw=a[3]*bx+a[7]*by+a[11]*bz+a[15]*bw
      x+=(b[0]*ax+b[4]*ay+b[8]*az+b[12]*aw)*weight
      y+=(b[1]*ax+b[5]*ay+b[9]*az+b[13]*aw)*weight
      z+=(b[2]*ax+b[6]*ay+b[10]*az+b[14]*aw)*weight
    }
    const u=1/(unbind[3]*x+unbind[7]*y+unbind[11]*z+unbind[15])
    const ux=(unbind[0]*x+unbind[4]*y+unbind[8]*z+unbind[12])*u
    const uy=(unbind[1]*x+unbind[5]*y+unbind[9]*z+unbind[13])*u
    const uz=(unbind[2]*x+unbind[6]*y+unbind[10]*z+unbind[14])*u
    const w=1/(m[3]*ux+m[7]*uy+m[11]*uz+m[15])
    floor=Math.min(floor,(m[1]*ux+m[5]*uy+m[9]*uz+m[13])*w)
  }
  return floor
}
