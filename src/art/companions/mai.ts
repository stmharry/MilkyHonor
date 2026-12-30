import { CatmullRomCurve3, Color, Quaternion, Vector3 } from 'three'
import type { Actor } from '../contracts.ts'
import { mix, smooth, TAU } from '../math.ts'
import { Rig, sides, wash } from './rig.ts'
import { applyTurns, Turn } from './turns.ts'

const {sin,cos,abs,max,sqrt,PI}=Math
const soot=0x1a1d24, coal=0x282c34, snow=0xf3efe6, ink=0x0b0e16
const hip=1.01, neck=1.453, pivot=.657

// The eyes lead the ears on a glance. On a shake the wave travels in
// the opposite direction, from the muzzle down the spine to the brush.
function movement(r:Rig) {
  const beat={glance:0,perk:0,bite:0,tuck:0,shake:0,wave:0,smug:0,bound:0}
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head), spine=[bodyTurn]
  r.motion(m=>{
    const {t,step,action,run,air,castAge:age=1,slot,climb}=m
    const phase=t%5.4
    const glance=(smooth(1.72,1.9,phase)-smooth(2.85,3.19,phase))*(1-run)*(1-action)*(1-air)
    const bite=slot===0?smooth(0,.11,age)*smooth(.574,.292,age):0
    const turn=slot===1?smooth(.036,.408,age):0
    const tuck=slot===1?smooth(0,.104,age)*smooth(.476,.339,age):0
    const smug=slot===1?smooth(.396,.517,age)*smooth(.889,.636,age):0
    const shake=slot===2?smooth(.047,.2,age)*smooth(1.6,1.42,age):0
    const wave=age*39
    const perk=action*(slot===undefined?1:smooth(.4,.66,age))
    const bound=run*(1-tuck)
    beat.glance=glance
    beat.bite=bite
    beat.tuck=tuck
    beat.perk=perk
    beat.smug=smug
    beat.shake=shake
    beat.wave=wave
    beat.bound=bound
    const breath=sin(t*2.68)
    r.body.position.set(.036*shake*sin(wave-1),hip+.014*breath+.086*bound*cos(step)
      -.121*bite-.224*tuck-.063*shake+.056*perk,.265*bite+.118*perk)
    bodyTurn.y=.071*bound*sin(step)+.122*bite*sin(wave-1)+.242*shake*sin(wave-1.31)
    bodyTurn.x=climb===undefined?.24*bodyTurn.x-.111*bound*sin(step)+.119*bite-.093*perk:-.56
    bodyTurn.z=.014*sin(t*1.7)+.209*shake*cos(wave-1.44)+TAU*turn
    // Keep the paws tucked under the chest through the lateral roll.
    // Sparse contact samples miss the outer toes when the wrist is on its side.
    m.groundLift=tuck>0?.056*tuck*smooth(0,.38,abs(sin(TAU*turn))):undefined
    r.head.position.set(0,neck-hip-.188*tuck+.044*smug,pivot+.123*bite+.034*perk)
    // Sit tall on Home. The planted paws below solve against this tilt.
    if(m.turntable){
      bodyTurn.x-=.63
      r.body.position.y+=.019
      headTurn.x+=.48
    }
    headTurn.x+=.06*bound-.063*perk+.061*bite-.17*smug+.147*tuck
    headTurn.y+=-.316*glance+.449*bite*sin(wave)+.476*shake*sin(wave)+.28*smug*sin(27*age)
    headTurn.z+=.138*glance+.198*smug+.177*bite*cos(wave)+.304*shake*cos(wave)
    // The legs solve against the finished tilt of the body.
    applyTurns(spine)
  })
  return beat
}
type Beat=ReturnType<typeof movement>

function coat(r:Rig) {
  if(r.cached)return
  const start=r.positions.length
  r.at(r.body)
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  const black=wash(soot,coal,.58,.84),white=new Color(snow)
  // Turn the sections up into the throat. Follow the underside and
  // spine separately to keep the bib continuous over the brisket.
  // Each row holds half width, belly y/z and back y/z.
  const bodyLine=[
    [.001,1.01,-1.068,1.012,-1.068],[.157,.846,-1.044,1.182,-1.044],
    [.27,.734,-.984,1.282,-.984],[.344,.666,-.861,1.376,-.861],
    [.37,.643,-.703,1.409,-.703],[.36,.706,-.53,1.401,-.53],
    [.352,.747,-.36,1.395,-.36],[.362,.71,-.21,1.394,-.23],
    [.394,.606,-.031,1.4,-.12],[.422,.518,.173,1.418,-.022],
    [.431,.492,.39,1.446,.061],[.408,.536,.586,1.483,.129],
    [.392,.64,.753,1.544,.195],[.384,.779,.872,1.609,.246],
    [.376,.947,.941,1.669,.304],[.361,1.144,.956,1.716,.352],
    [.341,1.316,.95,1.764,.398],[.324,1.514,.978,1.788,.456],
    [.252,1.648,.928,1.807,.529],
  ]
  const sections=bodyLine.flatMap((row,i)=>i===0?[row]:[row.map((d,j)=>(d+bodyLine[i-1][j])*.5),row])
  const rows=sections.length-1
  r.bind=y=>[body,head,smooth(1.286,1.688,y)]
  r.rings(rows,64,(v,_,a)=>{
    const [w,y,z,back,spine]=sections[Math.round(v*rows)]
    const h=.5-.5*cos(a)
    return [w*sin(a),mix(y,back,h),mix(z,spine,h)]
  },(x,y,z,v,u)=>{
    const noise=sin(783*u+431*v)*sin(419*u-333*v)
    const bib=smooth(.561,.695,z-.622*abs(x)+.025*sin(36*y))
    const belly=smooth(.156,.026,y-.69+.209*z-.025*noise)*smooth(-.797,-.43,z)
    const roan=smooth(1.166,.702,y)*smooth(-.681,-.39,z)*smooth(.416,.063,z)
    return black(x,y).lerp(white,max(bib,belly,roan*(.11+.61*max(0,noise))))
  },{rows:18,sides:16})
  r.coat(start,'hair')
}

function skull(r:Rig) {
  r.at(r.head)
  const start=r.positions.length
  const black=wash(soot,coal,1.52,.635),frost=new Color(0xa5aeb7)
  r.lathe([[1.361,.01,.01,.789],[1.406,.245,.247,.798],[1.488,.374,.355,.783],
    [1.606,.466,.413,.765],[1.731,.485,.433,.746],[1.843,.469,.427,.743],
    [1.972,.422,.383,.734],[2.067,.344,.318,.73],[2.137,.223,.21,.733],
    [2.17,.107,.108,.736],[2.18,.002,.002,.736]],(x,y,z)=>{
    const down=smooth(1.66,1.46,y)*smooth(.8,1.14,z)
    return black(x,y).lerp(frost,down*(.23+.14*sin(173*x+76*y+32*z)))
  },72,4,{rows:12,sides:24})
  // Recess the sockets into the skull so a side glance keeps the inner rim.
  for(let i=start;i<r.positions.length;i+=3){
    const x=abs(r.positions[i]),y=r.positions[i+1],z=r.positions[i+2]
    const eye=((x-.211)/.17)**2+((y-1.802)/.14)**2
    if(z>.99)r.positions[i+2]-=.027*smooth(1.23,.21,eye)
  }
  r.coat(start,'hair')
  // The blaze forks into the sides of the bridge. Its edge is evaluated
  // after interpolation so the stripe survives the compact index list.
  r.motif(start,snow,(x,y,z)=>{
    const flare=smooth(1.835,1.602,y)
    const width=(.05+.012*smooth(1.895,1.98,y))*smooth(2.113,1.976,y)**.61+.197*flare**2
    return max(abs(x+.006*sin(23*y)+.0025*sin(85*y))-width,.976-z,y-2.097+4.7*x*x)*29
  })
  for(const s of sides){
    const cheek=r.positions.length
    for(const [x,y,z,dx,dy,dz,w] of [
      [.323,1.652,.851,.172,-.086,-.092,.091],[.312,1.58,.843,.143,-.094,-.08,.064],
      [.3,1.583,1.063,.157,-.076,-.101,.005],[.294,1.555,1.052,.138,-.086,-.078,.004],
    ]){
      r.rings(10,12,(v,_,a)=>{
        const h=w*(1-v**1.6)*1.16
        return [s*(x+dx*v)+h*sin(a),y+dy*v+h*cos(a),z+dz*v+s*.42*h*sin(a)]
      },w>.04?black:0xa5bfd2,{rows:2,sides:4})
    }
    r.coat(cheek,'hair')
  }
}

function ear(r:Rig,s:number,b:Beat){
  const joint=r.joint('ear.'+s,[s*.307,1.997,.691])
  const start=r.positions.length
  // Scoop the inner shell and roll the dark rim back over it.
  const folds=[[0,.749,0x453644],[.46,.783,0x705862],[.65,.829,0x493e4c],
    [.728,.86,soot],[.84,.87,coal],[1,.814,soot],[.95,.712,coal],[.67,.633,soot],[0,.604,soot]]
  r.rings(folds.length-1,36,(v,_,a)=>{
    const [size,z]=folds[Math.round(v*(folds.length-1))]
    const h=size*cos(a),w=size*sin(a)
    return [s*(.342+.062*h)+.181*w*(1-.72*h),2.218+.348*h+.046*h*h,z-.102*h-s*.058*w]
  },(_,__,___,v)=>folds[Math.round(v*(folds.length-1))][2],{rows:[0,1,2,3,5,6,8],sides:12})
  r.coat(start,'hair')
  const jointTurn=r.turn(joint)
  r.motion(({t})=>{
    const twitch=sin(3.7*t+1.7*s)**17
    const flop=b.glance**2*(s===1?1.04:.26)
    jointTurn.set(-.3*b.bound-.28*flop-.8*b.tuck+.206*b.shake*sin(b.wave-1+s),
      s*(.14+.35*flop),-s*((s===1?.268:.091)+flop+.116*twitch-.146*b.perk+
        .28*b.tuck)+.283*b.shake*cos(b.wave-1)+.137*b.bite*sin(b.wave-.8))
  })
}

function eye(r:Rig,s:number,b:Beat){
  const x=s*.22,y=1.802,z=1.099
  const lid=r.joint('blink.'+s,[x,y,z])
  const rim=r.bind!(0,0)[0]
  const gaze=r.joint('gaze.'+s,[x,y,z],lid)
  const pupil=r.bind!(0,0)[0]
  const start=r.positions.length
  const bands=[[0,.066],[.034,.064],[.037,.063],[.046,.062],[.077,.052],[.082,.05],
    [.09,.046],[.094,.044],[.109,.032],[.119,.026],[.137,.006],[.146,-.035],[.134,-.071]]
  const ice=new Color(0xa8dcff),halo=new Color(0xdcf3ff)
  r.bind=(_,v)=>[pupil,rim,smooth(.44,.796,v)]
  r.rings(bands.length-1,36,(v,_,a)=>{
    const [w,d]=bands[Math.round(v*(bands.length-1))]
    const f=smooth(.46,.729,v)
    return [x+w*sin(a)*(1+.109*f),y+w*cos(a)*(1-.222*f)+s*.19*w*sin(a)*f,z+d-s*.16*w*sin(a)]
  },(_,__,___,v,u)=>{
    const i=Math.round(v*(bands.length-1))
    if(i<2||i>=9)return ink
    if(i===5||i===6)return 0x22334a
    if(i>=7)return 0xe5f5ff
    return i===2?0x417ab1:ice.clone().lerp(halo,(i===3?.11:.89)+.098*sin(u*TAU*13)).multiplyScalar(1.09)
  },{rows:[0,1,2,4,5,7,8,9,10,12],sides:12})
  r.coat(start,'ink')
  r.at(gaze)
  r.oval([x-.017,y+.028,z+.065+s*.004],[.021,.021,.009],0xffffff,undefined,10)
  r.oval([x+.029,y-.019,z+.065-s*.006],[.007,.007,.005],0xe2fbff,undefined,8)
  lid.rotation.set(-.073,s*.504,0,'YXZ')
  r.motion(({t})=>{
    const blink=smooth(.122,.025,abs(t%4.31-1.31))
    lid.scale.y=(1-.95*blink)*(1-.286*b.smug-.29*b.shake-.16*b.tuck+.073*b.perk)
    gaze.position.set(s*.003+.023*b.glance,.004+.012*b.glance,-s*.002*b.glance)
  })
}

function muzzle(r:Rig,b:Beat){
  r.at(r.head)
  const start=r.positions.length
  const white=wash(0xbec7cd,snow,1.459,.156)
  const width=(v:number)=>(.262-.088*v)*sqrt(1-v**9)
  const bridge=(v:number)=>(.158-.066*v+.038*smooth(.63,.255,v))*sqrt(1-v**9)
  const center=(v:number)=>1.619-.067*v
  r.rings(28,40,(v,_,a)=>{
    const split=.004*max(0,cos(a))**16*v
    return [width(v)*sin(a),center(v)-bridge(v)*cos(a)+split-.036*max(0,cos(a))**.45,.939+.591*v]
  },white,{rows:[0,4,8,12,16,20,24,26,28],sides:12})
  r.coat(start,'fur')
  // Freckles continue over the top of the muzzle, visible from the field.
  for(const s of sides){
    for(const [v,a,size] of [[.378,.38,.015],[.482,.64,.022],[.59,.25,.012],[.635,.92,.016],
      [.76,.525,.02],[.71,1.285,.013],[.527,1.39,.016],[.81,1.028,.009],[.59,1.74,.009]]){
      const u=v+s*.023
      r.oval([s*(width(u)-.005)*sin(a),center(u)+(bridge(u)-.004)*cos(a)-.036*max(0,-cos(a))**.45,.939+.591*u],
        [size*.89,size*.65,size*1.04],v>.57?0x656872:0x818590,undefined,8)
    }
  }
  const nose=r.positions.length
  r.lathe([[1.502,.012,.02,1.519],[1.523,.072,.058,1.517],[1.573,.124,.081,1.505],
    [1.623,.141,.083,1.487],[1.672,.122,.071,1.466],[1.688,.069,.037,1.458],
    [1.692,.002,.001,1.455]],wash(0x141216,0x292934,1.565,.13),28,2,{rows:6,sides:10})
  r.coat(nose,'glass')
  const marks=r.positions.length
  for(const s of sides){
    r.oval([s*.074,1.575,1.573],[.042,.028,.016],0x020205,[.22,s*.397,s*.509],14)
    r.oval([s*.074,1.603,1.571],[.028,.004,.006],0x737b89,[.1,s*.42,s*.27],8)
  }
  r.beam([0,1.517,1.558],[0,1.443,1.515],.008,ink,.006)
  r.oval([0,1.458,1.244],[.207,.026,.274],ink,[.06,0,0],28)
  r.coat(marks,'ink')
  const jaw=r.joint('mouth',[0,1.494,1.015])
  const chin=r.positions.length
  r.oval([0,1.423,1.225],[.193,.069,.282],wash(0xc7c8c6,snow,1.371,.099),[.033,0,0],24)
  r.oval([0,1.456,1.25],[.189,.033,.269],0x281520,[.05,0,0],20)
  r.oval([0,1.469,1.307],[.12,.036,.181],0xc35562,[.051,0,0],18)
  for(const s of sides)r.pillar([s*.132,1.469,1.355],.032,.004,.106,snow,10)
  r.coat(chin,'leather')
  const jawTurn=r.turn(jaw)
  r.motion(({talk})=>{
    jawTurn.x=.211*talk+.215*b.perk+b.bite*(.385+.323*sin(b.wave-1.7))+.134*b.shake
  })
}

function leg(r:Rig,s:number,front:boolean,b:Beat){
  const x=s*(front?.289:.268),z=front?.592:-.751
  r.at(r.body)
  const body=r.bind!(0,0)[0]
  const upper=r.joint((front?'shoulder.':'thigh.')+s,[x,.977,z],r.body)
  const limb=r.bind!(0,0)[0]
  const paw=r.joint((front?'hand.':'boot.')+s,[x,.104,z],r.body)
  const foot=r.bind!(0,0)[0]
  const start=r.positions.length
  r.bind=y=>y<.72?[foot,limb,smooth(.236,.706,y)]:[limb,body,smooth(.746,1.229,y)]
  const black=wash(soot,coal,.309,1.02),white=new Color(snow)
  const bend=front?-.06:.125
  r.lathe([[.046,.065,.079,z,x],[.119,.113,.132,z,x],[.207,.108,.111,z-.016,x],
    [.279,.098,.099,z-(front?.025:.064),x],[.412,.103,.102,z-(front?.04:.089),x],
    [.55,.111,.126,z+bend*.15,x],[.681,.147,.183,z+bend,x],[.835,.166,.227,z+bend*.81,x],
    [1.039,.16,.222,z,x*.875],[1.194,.119,.154,z-.06,x*.685],[1.262,.01,.013,z-.05,x*.84]],
    (px,y,pz)=>black(px,y).lerp(white,smooth(.256,.195,y+.013*sin(41*px+28*pz)+.014*s)),20,2,{rows:[0,2,4,6,10,12,14,16,20],sides:8})
  r.coat(start,'hair')
  r.at(paw)
  const sock=r.positions.length
  r.oval([x,.105,z+.054],[.147,.099,.175],snow,undefined,16)
  for(const i of [-1,0,1]){
    const dz=.178-.032*i*i
    r.oval([x+.082*i,.077,z+dz],[.07,.073,.103],snow,[0,i*.13,0],12)
    r.beam([x+.085*i,.061,z+dz+.065],[x+.101*i,.026,z+dz+.137],.026,0x363341,.004,8)
    r.oval([x+.085*i,.021,z+dz],[.042,.019,.06],0x443a42,undefined,8)
  }
  r.oval([x,.019,z+.021],[.096,.019,.083],0x443a42,undefined,10)
  for(const [dx,dy,dz] of [[.072,.179,.121],[.096,.154,.14],[.032,.188,.14]]){
    r.oval([x+s*dx,dy,z+dz],[.012,.009,.014],0x444650,undefined,8)
  }
  r.coat(sock,'leather')
  // Solve the planted paw in level space. During a roll it follows the
  // rib cage instead, with the elbow pulled up and the wrist curled in.
  const inverse=new Quaternion(),curl=new Quaternion(),axis=new Vector3(1,0,0)
  // Finish the paw as a quaternion, outside the rig's own list of angles.
  const upperTurn=r.turn(upper), pawTurn=new Turn(paw), wrist=[pawTurn]
  r.motion(({step,air,climb,turntable})=>{
    const phase=step+s*.423+(front?0:PI)
    const stride=-b.bound*cos(phase),lift=b.bound*max(0,sin(phase))
    const reach=front?b.bite+.47*b.perk:0
    const pull=climb===undefined?0:s*sin(climb)
    const height=climb===undefined?.104+.245*lift+.115*reach+air*.22:(front?.794:.368)+.16*pull
    const travel=.391*stride+.432*reach+(front?.279:-.191)*air+.226*pull
    upperTurn.x=-.38*stride-.344*reach+(front?.689:-.58)*b.tuck
    inverse.copy(r.body.quaternion).invert()
    paw.position.set(x+s*.039*air,height,z+travel)
    if(turntable){
      paw.position.z+=front?-.12:.247
      if(front)paw.position.y+=.081
    }
    paw.position.sub(r.body.position).applyQuaternion(inverse)
    pawTurn.x=.457*lift-.242*reach-.35*air
    applyTurns(wrist)
    paw.quaternion.premultiply(inverse)
    if(b.tuck){
      paw.position.set(mix(paw.position.x,x*.61,b.tuck),mix(paw.position.y,.52-hip,b.tuck),
        mix(paw.position.z,z+(front?-.239:.223),b.tuck))
      paw.quaternion.slerp(curl.setFromAxisAngle(axis,.752),b.tuck)
    }
  })
}

function tail(r:Rig,b:Beat){
  const root=r.joint('wag',[0,1.19,-.903],r.body),base=r.bind!(0,0)[0]
  const curve=r.joint('tail',[0,1.218,-1.398],root),mid=r.bind!(0,0)[0]
  const brush=r.joint('tip',[0,1.51,-1.69],curve),end=r.bind!(0,0)[0]
  if(!r.cached){
    const start=r.positions.length
    const path=new CatmullRomCurve3([new Vector3(0,1.19,-.895),new Vector3(0,1.179,-1.24),
      new Vector3(.026,1.308,-1.552),new Vector3(.09,1.597,-1.717),new Vector3(.147,1.823,-1.669)])
    const rows=28,points=path.getSpacedPoints(rows),frames=path.computeFrenetFrames(rows,false)
    const p=new Vector3()
    r.bind=(_,v)=>v<.546?[base,mid,smooth(.153,.534,v)]:[mid,end,smooth(.55,.908,v)]
    r.rings(rows,16,(v,_,a)=>{
      const i=Math.round(v*rows),w=(.131+.024*sin(PI*v)-.092*v*v)*sqrt(1-v**14)
      p.copy(points[i]).addScaledVector(frames.normals[i],w*cos(a)).addScaledVector(frames.binormals[i],w*sin(a))
      return [p.x,p.y,p.z]
    },wash(soot,coal,1.071,.666),{rows:14})
    r.coat(start,'hair')
  }
  const rootTurn=r.turn(root), curveTurn=r.turn(curve), brushTurn=r.turn(brush)
  r.motion(({t,step,turntable})=>{
    const beat=t*5.59,amp=.33+.258*b.glance+.231*b.perk
    rootTurn.set(-.489*b.bound+.108*cos(beat)+.094*b.bound*cos(step),amp*sin(beat)+.37*b.shake*sin(b.wave-2.3),0)
    if(turntable)rootTurn.x+=1.3
    curveTurn.set(.134*sin(beat-.65),.81*amp*sin(beat-.82),.286*b.shake*cos(b.wave-2.99))
    brushTurn.z=-amp*sin(beat-1.55)+.547*b.shake*sin(b.wave-3.47)
  })
}

export function maiArt():Actor {
  const r=new Rig('mai',hip)
  r.head=r.joint('head',[0,neck,pivot],r.body)
  const beat=movement(r)
  coat(r)
  skull(r)
  muzzle(r,beat)
  for(const s of sides){
    eye(r,s,beat)
    ear(r,s,beat)
    leg(r,s,true,beat)
    leg(r,s,false,beat)
  }
  tail(r,beat)
  return r.finish(.573,false)
}
