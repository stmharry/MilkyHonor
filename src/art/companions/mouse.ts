import { CatmullRomCurve3, Vector3 } from 'three'
import { mix, smooth } from '../math.ts'
import type { Actor } from '../contracts.ts'
import type { Point } from '../mesh.ts'
import { ink, Rig, sides, wash } from './rig.ts'

const { sin, cos, max, PI } = Math
const butter = 0xffda38

/** The same gold from the round soles up over the cheeks. */
export function mouseArt():Actor {
  const r=new Rig('mouse',.423,.963)
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  r.bind=y=>[body,head,smooth(.77,1.08,y)]
  const coat=wash(0xffcf2f,0xffdf41,.24,1.17)
  r.lathe([[.408,.552,.485,.021],[.502,.592,.515,.028],[.636,.605,.524,.035],
    [.807,.568,.498,.041],[.998,.499,.45,.045],[1.127,.474,.433,.047],
    [1.29,.453,.391,.045],[1.452,.392,.328,.034],[1.58,.259,.211,.02],
    [1.638,.126,.102,.014],[1.655,.001,.001,.012]],coat,32)
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head)
  r.motion(({t,step,run,action,charge})=>{
    r.body.position.x=.056*run*sin(step)
    r.body.position.y=max(.364,r.body.position.y)
    bodyTurn.z-=.095*run*sin(step)
    headTurn.x-=.085+.095*run+.17*charge
    headTurn.z+=.05*action+.043*sin(3*t)
  })
  const seams=Array.from({length:32},(_,i)=>[i])
  for(const s of sides) {
    // Each leg opens into half the bottom ring of the pear. The inside
    // edges meet along a low arch and stay together through the stride.
    const x=s*.261
    const foot=r.joint('boot.'+s,[x,.095,0],r.body.parent!)
    const paw:number=r.bind!(0,0)[0]
    r.bind=(_,v)=>[paw,body,smooth(.375,1,v)]
    const sole=[[0,.001,.001,.068],[.006,.12,.149,.068],[.03,.167,.204,.068],
      [.081,.204,.253,.066],[.146,.22,.264,.051],[.199,.225,.26,.03],
      [.255,.231,.251,.014],[.309,.239,.251,.009],[.363,.249,.267,.008],[.408,.27,.283,.012]]
    r.rings(sole.length-1,24,(v,u)=>{
      const [y,w,d,z]=sole[Math.round(v*(sole.length-1))]
      const i=Math.round(s>0 ? u*24 : 24-u*24)
      const angle=(i-8)*PI/12
      const arc=PI*Math.min(1,i/16)
      const join=max(0,(y-.146)/.262)
      const inner=max(0,(i-16)/8)
      const arch=.117*sin(PI*inner)**.57
      return [s*mix(.261+w*cos(angle),.552*sin(arc),join**1.35),
        y-arch*join,
        mix(z-d*sin(angle),.021+.485*cos(arc)*cos(PI*inner),join**1.64)]
    },coat)
    const top=r.positions.length/3-24
    for(let i=0;i<=16;i++)seams[(32+s*i)%32].push(top+(24+s*i)%24)
    if(s>0)for(let i=17;i<24;i++)seams.push([top+i,top-24*sole.length+24-i])
    const footTurn=r.turn(foot)
    r.motion(({step,run,air,charge})=>{
      const lift=run*max(0,s*sin(step))
      foot.position.set(x+s*(.05*air+.038*charge),.095+.127*lift+.094*air,
        -s*(.176*run*cos(step)+.116*air))
      footTurn.x=.29*lift+.224*air
    })
  }
  fist(r)
  hip(r)
  tail(r)
  for(const s of sides)ear(r,s)
  r.coat(0,'fur')
  for(const s of sides)eye(r,s)

  const jaw=r.joint('mouth',[0,1.127,.483])
  const line=r.positions.length
  const mouth=r.bind!(0,0)[0],rest=jaw.position.y
  r.bind=(_,v)=>[mouth,head,(2*v-1)**2]
  r.rings(14,8,(v,_,a)=>{
    const x=2*v-1,d=.013*Math.sqrt(1-x**10)
    return [.113*x,1.127+.015*x*x+d*cos(a),.483-.015*x*x+d*sin(a)]
  },ink)
  r.coat(line,'ink')
  r.motion(({talk})=>{
    jaw.position.y=rest-.018*talk
    jaw.scale.y=1+1.66*talk
  })
  // Both detail levels use these boundary vertices. Share the normals too,
  // so the lighting continues from the thighs across the belly.
  return r.finish(.68,true,mesh=>{
    const normal=mesh.geometry.attributes.normal
    const n=new Vector3(),other=new Vector3()
    for(const group of seams){
      n.setScalar(0)
      for(const i of group)n.add(other.fromBufferAttribute(normal,i))
      n.normalize()
      for(const i of group)normal.setXYZ(i,n.x,n.y,n.z)
    }
  })
}

/** A rounded sweep from shoulder through elbow to the knuckles. */
function arm(r:Rig,s:number,path:Point[],radii:number[]) {
  const shoulder=r.joint('arm.'+s,path[1],r.body)
  const upper=r.bind!(0,0)[0]
  const elbow=r.joint('elbow.'+s,path[4],shoulder)
  const lower=r.bind!(0,0)[0]
  const hand=r.joint('hand.'+s,path[7],elbow)
  const grip=r.bind!(0,0)[0]
  r.at(r.body)
  const trunk=r.bind!(0,0)[0]
  r.bind=(_,v)=>v<.25 ? [trunk,upper,smooth(0,.245,v)] :
    v<.55 ? [upper,lower,smooth(.26,.55,v)] : [lower,grip,smooth(.55,.73,v)]
  const curve=new CatmullRomCurve3(path.map(p=>new Vector3(...p)))
  const rows=2*(path.length-1)
  const centers=curve.getPoints(rows)
  const p=new Vector3(),axis=new Vector3(),side=new Vector3()
  r.rings(rows,16,(v,u,a)=>{
    const i=Math.round(v*rows)
    if(u===0){
      const tangent=curve.getTangent(v)
      // Carry the local axes through the bend without a twist at the elbow.
      if(!i)axis.set(0,1,0)
      side.crossVectors(tangent,axis).normalize()
      axis.crossVectors(side,tangent).normalize()
    }
    const j=Math.floor(i/2)
    const width=i%2 ? (radii[j]+radii[j+1])*.5 : radii[j]
    p.copy(centers[i]).addScaledVector(axis,width*cos(a)).addScaledVector(side,width*sin(a))
    return [p.x,p.y,p.z]
  },butter)
  r.at(hand)
  return {shoulder,elbow,hand}
}

function fist(r:Rig) {
  const {shoulder,elbow,hand}=arm(r,-1,[
    [-.322,.901,.082],[-.427,.89,.112],[-.545,.866,.14],[-.652,.864,.18],
    [-.732,.912,.242],[-.765,.996,.292],[-.763,1.096,.325],[-.746,1.18,.344],
    [-.729,1.25,.355],[-.718,1.297,.36],[-.711,1.316,.362]],
    [.082,.151,.152,.142,.137,.131,.134,.161,.145,.09,.001])
  r.oval([-.629,1.173,.413],[.072,.087,.074],butter,[.37,0,.4],12)
  const shoulderTurn=r.turn(shoulder), elbowTurn=r.turn(elbow), handTurn=r.turn(hand), headTurn=r.turn(r.head)
  r.motion(({t,step,run,air,action,charge,talk})=>{
    const still=(1-run)*(1-air)*(1-action)*(1-charge)
    const beat=t%3.72
    // Two little sweeps of the raised paw, then a beat of stillness.
    const hello=still*smooth(.08,.47,beat)*(1-smooth(1.37,1.8,beat))
    const wave=hello*sin(4*PI*smooth(.42,1.32,beat))
    shoulderTurn.set(.19*run*cos(step)+.23*action,.72*action-.3*charge,
      -.18*hello+.28*charge-.15*air-.07*talk)
    elbowTurn.set(.98*action-.29*charge-.28*run*cos(step),.13*hello,.35*wave-.1*charge)
    handTurn.z=-.14*wave
    hand.scale.setScalar(1+.19*action)
    headTurn.x+=.077*still*smooth(1.41,1.65,beat)*(1-smooth(1.7,2.02,beat))
  })
}

function hip(r:Rig) {
  const {shoulder,elbow,hand}=arm(r,1,[
    [.32,.927,.012],[.429,.917,.044],[.552,.878,.069],[.662,.819,.111],
    [.713,.74,.175],[.693,.675,.265],[.612,.644,.351],[.515,.635,.409],
    [.456,.632,.441],[.409,.633,.462],[.38,.635,.474]],
    [.085,.144,.139,.132,.124,.119,.12,.134,.119,.083,.001])
  r.oval([.508,.716,.478],[.068,.061,.059],butter,[0,.4,.32],12)
  const shoulderTurn=r.turn(shoulder), elbowTurn=r.turn(elbow), handTurn=r.turn(hand)
  r.motion(({run,step,action,charge,air})=>{
    shoulderTurn.set(-.36*run*cos(step)-.22*action,.21*charge,.08*run+.27*air)
    elbowTurn.y=.31*run+.13*air+.21*action
    handTurn.x=-shoulderTurn.x*.65
  })
}

/** The outer shell narrows only near the hinge, behind the rolled lip. */
function ear(r:Rig,s:number) {
  const fan=r.joint('fan.'+s,[s*.335,1.46,.01])
  const bowl=[[0,-.051,0xffa15e],[.121,-.037,0xffab65],[.214,.001,0xffb56c],
    [.27,.048,0xffbc70],[.3,.093,0xffcb79],[.313,.106,0xffdf41],
    [.331,.104,0xffdf41],[.346,.086,butter],[.354,.048,butter],[.35,.004,butter],
    [.313,-.064,0xffd335],[.221,-.116,0xffd335],[.113,-.14,0xffd335],[0,-.146,0xffd335]]
  r.rings(bowl.length-1,32,(v,_,a)=>{
    const [radius,z]=bowl[Math.round(v*(bowl.length-1))]
    const dx=sin(a)*radius,dy=cos(a)*radius
    const root=smooth(.113,.292,-s*.805*dx-.593*dy)*smooth(.48,.78,v)
    return [s*(.599-.153*root)+dx,1.729+dy-.148*root,.014+z+.055*root]
  },(_,__,___,v)=>bowl[Math.round(v*(bowl.length-1))][2])
  const fanTurn=r.turn(fan)
  r.motion(({t,step,run,air,charge,action})=>{
    fanTurn.set(-.18-.27*run-.33*air-.18*action,
      s*(.21+.17*run+.21*charge),
      s*(-.16*action-.13*air+.103*s*sin(step)*run+.052*sin(3*t+s)))
  })
}

function eye(r:Rig,s:number) {
  const x=s*.216,y=1.29,z=.386
  const lid=r.joint('blink.'+s,[x,y,z])
  const rim=r.bind!(0,0)[0]
  const gaze=r.joint('gaze.'+s,[x,y,z],lid)
  const pupil=r.bind!(0,0)[0]
  const eye=r.positions.length
  const bands=[[0,.056],[.06,.05],[.091,.039],[.094,.038],[.121,.02],[.137,.002],[.14,-.009],[.14,-.056]]
  r.bind=(_,v)=>[pupil,rim,smooth(.33,.68,v)]
  r.rings(bands.length-1,28,(v,_,a)=>{
    const [w,d]=bands[Math.round(v*(bands.length-1))]
    return [x+w*sin(a),y+1.035*w*cos(a),z+d]
  },(_,py,__,v)=>v<.41 ? 0x090910 : v>.84 ? 0x69aa40 : py>y ? 0x91e768 : 0xb8f77c)
  r.coat(eye,'enamel')
  const lidTurn=r.turn(lid,'YXZ')
  r.motion(({t,run,air,climb,action})=>{
    const blink=1-smooth(.025,.113,Math.abs(t%3.72-2.68))
    lidTurn.set(-.32,s*.455,0)
    lid.scale.y=1-.93*blink
    gaze.position.set(-s*.005,climb!==undefined ? .012 : -.007*run+.009*air,-.016*blink)
    gaze.scale.setScalar(1+.046*action)
  })
}

function tail(r:Rig) {
  const curl=r.joint('curl',[0,.382,-.324],r.body)
  const root=r.bind!(0,0)[0]
  const flick=r.joint('flick',[-.794,.309,-.804],curl)
  const tip=r.bind!(0,0)[0]
  r.bind=(_,v)=>[root,tip,smooth(.38,.78,v)]
  const curve=new CatmullRomCurve3([
    new Vector3(0,.382,-.324),new Vector3(-.115,.321,-.639),new Vector3(-.448,.266,-.819),
    new Vector3(-.794,.309,-.804),new Vector3(-1.012,.472,-.68),
    new Vector3(-1.023,.675,-.539),new Vector3(-.904,.77,-.452),new Vector3(-.792,.725,-.43)])
  const rows=32
  const centers=curve.getSpacedPoints(rows)
  const {normals,binormals}=curve.computeFrenetFrames(rows,false)
  const p=new Vector3()
  r.rings(rows,16,(v,_,a)=>{
    const i=Math.round(v*rows)
    const radius=(.112-.086*v)*Math.sqrt(1-v**28)
    p.copy(centers[i]).addScaledVector(normals[i],radius*cos(a))
      .addScaledVector(binormals[i],radius*sin(a))
    return [p.x,p.y,p.z]
  },wash(0xffcf2f,0xffdf41,.28,.48))
  const curlTurn=r.turn(curl), flickTurn=r.turn(flick)
  r.motion(({t,step,run,air,action})=>{
    curlTurn.set(.086+.21*air,.14*sin(3*t)+run*.12*cos(step),-.2*action)
    flickTurn.set(.12*sin(3*t-.77),.21*cos(3*t-.62),-.24*run-.42*action)
  })
}
