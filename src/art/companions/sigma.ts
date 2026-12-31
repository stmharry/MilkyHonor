import * as T from 'three'
import { clamp, mix, smooth } from '../math.ts'
import type { Actor } from '../contracts.ts'
import type { Point } from '../mesh.ts'
import { ink, Rig, sides, wash } from './rig.ts'
import { applyTurns, Turn } from './turns.ts'

const { abs, sin, cos, PI } = Math
const yolk = 0xffd537, olive = 0x555746
const hip=.623, neck=1.394

const ridge=(d:number,width:number)=>smooth(width,0,abs(d))

const down = new T.Vector3(0,-1,0), forward = new T.Vector3(0,0,1)
const extend=new T.Quaternion().setFromUnitVectors(down,forward)
const elbow=new T.Vector3(-.401,1.062,.763), brace=new T.Vector3(.507,.943,.536)

/** The pointing finger folds around the elbow in the thinking pose.
 * A second hinge opens the fingertip once the palm is in the air. */
function waitFinger(r:Rig,hand:T.Bone,origin:T.Vector3,undo:T.Quaternion){
  const local=(x:number,y:number,z:number)=>new T.Vector3(x,y,z).applyQuaternion(undo).add(origin)
  const a=local(-.113,.008,.064),b=local(-.213,.091,.073),c=local(-.263,.027,.003)
  const first=r.joint('index',[a.x,a.y,a.z],hand)
  const base=new T.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(),down)
  const tip=base.clone().invert().multiply(new T.Quaternion().setFromUnitVectors(c.clone().sub(b).normalize(),down))
  const proximal=r.bind!(0,0)[0]
  const fold=r.joint('fingertip',b.toArray(),first)
  const distal=r.bind!(0,0)[0]
  // Sweep one taper along the curled finger. The knuckle shares the
  // twist of both bones so the extended finger has no separate cap.
  const knuckle=a.distanceTo(b), length=knuckle+b.distanceTo(c)
  const lower=base.clone().invert(), upper=base.clone().multiply(tip).invert()
  const frame=new T.Quaternion(), point=new T.Vector3()
  const profile=[
    [-.024,.036],[0,.054],[.059,.054],[knuckle-.032,.051],[knuckle,.05],
    [knuckle+.032,.048],[length-.018,.046],[length,.043],
    [length+.026,.035],[length+.041,.019],[length+.045,0],
  ]
  let blend=0
  r.bind=()=>[proximal,distal,blend]
  r.rings(profile.length-1,12,(v,_,angle)=>{
    const [d,radius]=profile[Math.round(v*(profile.length-1))]
    blend=smooth(knuckle-.047,knuckle+.047,d)
    frame.copy(lower).slerp(upper,blend)
    point.set(radius*sin(angle),0,-radius*cos(angle)).applyQuaternion(frame)
    if(d<knuckle)point.addScaledVector(a,1-d/knuckle).addScaledVector(b,d/knuckle)
    else {
      const u=(d-knuckle)/(length-knuckle)
      point.addScaledVector(b,1-u).addScaledVector(c,u)
    }
    return [point.x,point.y,point.z]
  },0x555847)
  r.motion(({halt})=>{
    first.quaternion.identity().slerp(base,smooth(.11,.73,halt))
    fold.quaternion.identity().slerp(tip,smooth(.48,.92,halt))
  })
}

/** Sculpt the two soft mittens in the held pose, then undo the wrist
 * turn once at bind time. The same web and thumb fold into the punch. */
function fist(r:Rig,hand:T.Bone,x:number,y:number,z:number,chin:boolean,rest:T.Quaternion){
  const start=r.positions.length
  const shade=wash(0x404535,0x777859,-.145,.175)
  const pad=(p:Point,size:Point,tilt:number,roll=0,sides=12)=>{
    r.oval(p,size,(u,h)=>shade(0,chin?-h:u),[roll,0,tilt],sides)
  }
  if(chin){
    // The index rests across the chin. Nest two shorter fingers into
    // the web and leave the thumb standing beside the cheek.
    pad([.001,.06,-.003],[.114,.115,.075],-.26,0,16)
    pad([.077,.149,-.095],[.114,.054,.079],.09,0,18)
    pad([.077,.091,-.05],[.098,.056,.085],.03)
    pad([.066,.042,-.03],[.08,.05,.072],-.11)
    pad([-.096,.107,-.057],[.051,.118,.055],.4,-.38)
  }else{
    // The heel bears the weight. Roll the near thumb up the outside
    // of the hinge, with the fingers cupped round the far edge.
    pad([-.078,0,0],[.151,.105,.118],-.06,0,16)
    for(let i=-1;i<=0;i++){
      pad([-.19+.011*i*i,.043,.063*i],[.097,.052,.054],-.65)
    }
    pad([-.082,.07,.111],[.054,.114,.056],.44,.52)
  }
  const undo=rest.clone().invert(),offset=new T.Vector3(x,y,z)
  const v=new T.Vector3()
  for(let i=start;i<r.positions.length;i+=3){
    v.fromArray(r.positions,i).applyQuaternion(undo).add(offset).toArray(r.positions,i)
  }
  if(!chin)waitFinger(r,hand,offset,undo)
  r.coat(start,'leather')
}

/** The forearm is weighted from the hinge to a sliding wrist. This lets
 * the chin carry the fist through a head turn without stretching the palm,
 * changing the hand socket scale or pulling the other elbow off its brace. */
function rivalArm(r:Rig,s:number) {
  const x=s*.71,y=1.436,z=.128
  const pivot=new T.Vector3(x,y,z)
  const chin=s<0
  const bend=chin?elbow:brace
  // Unfold to the original attack sockets regardless of where the elbow rests.
  const span=chin?.6714:.6924
  const hinge=y-span, wrist=hinge-.644
  const arm=r.joint('arm.'+s,[x,y,z],r.body)
  const top=r.bind!(0,0)[0]
  const insertion=r.joint('triceps.'+s,[x,hinge,z],arm)
  const upperArm=r.bind!(0,0)[0]
  const arc=r.joint('bend.'+s,[x,hinge,z],arm)
  const mid=r.bind!(0,0)[0]
  const fore=r.joint('elbow.'+s,[x,hinge,z],arm)
  const lowerArm=r.bind!(0,0)[0]
  const slide=r.joint('wrist.'+s,[x,wrist,z],fore)
  const tip=r.bind!(0,0)[0]
  const hand=r.joint('hand.'+s,[x,wrist,z],fore)
  const palm=r.bind!(0,0)[0]

  // Each shaft stretches between its own endpoints. Only the crook
  // needs the half-angle pivot, so bending cannot shear the deltoid.
  const muscle=r.positions.length
  r.bind=h=>{
    if(h<wrist+.059)return [tip,palm,smooth(wrist+.059,wrist-.069,h)]
    if(h>hinge)return [upperArm,top,clamp((h-hinge)/span)]
    return [lowerArm,tip,clamp((hinge-h)/(hinge-wrist))]
  }
  const wristShade=wash(olive,yolk,wrist+.037,.159)
  const sections=24
  r.lathe([
    [wrist-.08,.044,.048,z,x],[wrist-.022,.099,.098,z,x],
    [wrist+.07,.107,.11,z,x],[wrist+.177,.113,.124,z-.014,x-s*.007],
    [hinge-.31,.156,.16,z-.018,x-s*.012],[hinge-.173,.181,.178,z-.006,x],
    [hinge-.079,.168,.17,z,x+s*.007],[hinge,.161,.164,z,x+s*.016],
    [hinge+.082,.176,.184,z,x+s*.029],[hinge+.184,.204,.215,z+.009,x+s*.043],
    [hinge+.284,.219,.238,z+.019,x+s*.052],[hinge+.371,.231,.248,z+.01,x+s*.054],
    [y-.208,.262,.254,z-.012,x+s*.057],[y-.098,.307,.282,z-.03,x+s*.05],
    [y+.043,.339,.311,z-.046,x+s*.025],[y+.156,.284,.254,z-.03,x-s*.022],
    [y+.242,.173,.157,z-.026,x-s*.081],[y+.281,.003,.003,z-.024,x-s*.129],
  ],wristShade,sections,2,{rows:17})
  for(let i=muscle;i<r.positions.length;i+=3){
    const d=r.positions[i+1]-hinge
    const joint=clamp(1-abs(d)/.264)**1.3, k=i/3*4
    r.weights[k]*=1-joint
    r.weights[k+1]*=1-joint
    r.bones[k+2]=mid
    r.weights[k+2]=joint

    // The three heads of the shoulder converge on the outside of the
    // humerus in a V. The long bulge below runs down the front instead.
    const a=(i-muscle)/3%sections*(2*PI/sections)
    const side=s*sin(a), front=cos(a)
    const edge=d-.439+.134*side-.081*abs(front)
    const deltoid=smooth(-.036,.094,edge)*smooth(span+.256,span-.05,d)
    const seam=ridge(edge,.099)*smooth(-.37,.53,side)
    const cap=deltoid*ridge(front-.64+.43*(d-.65),.23)*smooth(0,.58,side)
    const flex=ridge(d-.286,.268)
    const biceps=flex*smooth(-.2,.83,front)
    const triceps=flex*smooth(-.02,-.87,front)
    const split=flex*ridge(front-.27-.39*(d-.3),.32)*smooth(.2,.93,side)
    // Broad blade at the elbow, twisting into two long wrist tendons.
    const blade=ridge(d+.258,.287)
    const twist=a+s*(.24+2.04*d)
    const plane=cos(3*twist)
    const shape=.025*deltoid*(.6+.4*cos(4*a))-.015*seam-.022*cap+
      .031*biceps+.018*triceps-.018*split+blade*(.02*plane+.016*cos(twist))
    r.positions[i]+=shape*sin(a)
    r.positions[i+2]+=shape*front
    const shade=.233*seam+.18*cap+.19*split+.092*blade*(1-plane)+.074*ridge(d,.165)
    r.colors[i]*=1-.42*shade
    r.colors[i+1]*=1-1.3*shade
    r.colors[i+2]*=1-1.52*shade
  }
  r.coat(muscle,'shell')
  r.at(hand)
  const rest=new T.Quaternion().setFromEuler(chin?new T.Euler(-.33,0,PI-.3):new T.Euler(0,.08,-1.43))
  fist(r,hand,x,wrist,z,chin,rest)

  // Work in body coordinates so the root and the hips can
  // continue to move independently of the two points of contact.
  const upper=new T.Quaternion().setFromUnitVectors(down,bend.clone().sub(pivot).normalize())
  const folded=bend.distanceTo(pivot)
  const direction=new T.Vector3(), target=new T.Quaternion()
  const shoulderAim=new Turn(new T.Object3D()), foreAim=new Turn(new T.Object3D()), palmAim=new Turn(new T.Object3D())
  const aims=[shoulderAim,foreAim,palmAim]
  const lower=new T.Quaternion(), grip=new T.Quaternion(), axis=new T.Vector3()
  const open=new T.Quaternion().setFromEuler(new T.Euler(-1,0,-s*1.14))
  // At short range bend the elbow. Beyond the ordinary span both
  // segments lengthen, with a little more give below the elbow.
  const pole=new T.Vector3()
  const waitUpper=new T.Quaternion().setFromUnitVectors(down,new T.Vector3(.333,-.264,.528).normalize())
  const waitFore=new T.Vector3(-.079,.934,.183).normalize()
  const waitPalm=new T.Quaternion().setFromEuler(new T.Euler(.11,.31,PI-.083,'YXZ'))
  const knuckle=(chin?new T.Vector3(.076,.139,-.078):new T.Vector3(-.173,.046,0))
    .applyQuaternion(rest.clone().invert()).normalize()
  r.motion(({run,step,air,action,punch,charge,talk,glide,punchAt,halt})=>{
    const reach=action*(s*punch<0?punchAt?.09:.38:1)
    const release=clamp(run+air+action+charge)*(1-halt)
    const swing=run*s*.49*cos(step), lift=s*(.28+.55*air+.52*glide+.23*charge)
    // Sweep forward on release. The guard points nearly straight up,
    // so a shortest-arc blend from it can flip sides during a small nod.
    // Tuck the longer arm clear of the ground on a low charging stride.
    const tuck=run*(.677-.263*charge)+.48*charge*(1-charge)
    shoulderAim.set(swing-.24-1.31*reach-.31*charge,0,lift)
    foreAim.set(swing-1.13-.74*reach-.86*charge-tuck,-s*.32,lift)
    palmAim.set(.16-.42*reach,s*.39,-s*.15)
    applyTurns(aims)
    arm.quaternion.copy(upper).slerp(shoulderAim.node.quaternion,release)

    fore.position.y=-mix(folded,span,release)
    if(chin){
      direction.set(-.165,1.561-neck-.018*talk,.564-.028*talk)
        .applyQuaternion(r.head.quaternion).add(r.head.position)
      direction.y+=hip
      grip.copy(r.head.quaternion).multiply(rest)
    }else{
      direction.copy(elbow).addScaledVector(down,.217)
      direction.x+=.125
      grip.copy(rest)
    }
    // Turn the wrist out so the palm clears his chest. Keep the knuckle
    // against the chin until the hand starts to leave the guard.
    const liftOut=chin?.057*(1-release):0
    direction.z+=liftOut
    direction.sub(bend)
    slide.position.y=hand.position.y=-mix(direction.length(),hinge-wrist,release)
    axis.copy(down).applyQuaternion(foreAim.node.quaternion)
    direction.normalize().lerp(axis,release).addScaledVector(forward,2*release*(1-release))
    if(halt&&!chin){
      arm.quaternion.slerp(waitUpper,halt)
      fore.position.y=mix(fore.position.y,-span,halt)
      slide.position.y=hand.position.y=mix(slide.position.y,-.695,halt)
      direction.lerp(waitFore,halt).addScaledVector(forward,2.4*halt*(1-halt))
    }
    lower.setFromUnitVectors(forward,direction.normalize()).multiply(extend)
    target.multiplyQuaternions(foreAim.node.quaternion,palmAim.node.quaternion)
    grip.slerp(open,clamp(2*release)).slerp(target,clamp(2*release-1))
    if(halt&&!chin)grip.slerp(waitPalm,halt)
    if(punchAt&&punch*s>0){
      const hit=smooth(.02,.985,abs(punch))
      axis.copy(punchAt)
      r.body.worldToLocal(axis).sub(arm.position)
      const d=clamp(axis.length()-.185,.23,5.3)
      axis.normalize()
      const extra=Math.max(0,d+.022-span-(hinge-wrist))
      const a=span+.347*extra,b=hinge-wrist+.653*extra
      const along=(a*a-b*b+d*d)/(2*d)
      pole.set(s*.82,-1,-.17)
      pole.addScaledVector(axis,-pole.dot(axis)).normalize()
      pole.multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along)
      direction.copy(axis).multiplyScalar(d).sub(pole).normalize()
      arm.quaternion.slerp(target.setFromUnitVectors(down,pole.normalize()),hit)
      lower.slerp(target.setFromUnitVectors(down,direction),hit)
      grip.slerp(target.setFromUnitVectors(knuckle,axis),hit)
      fore.position.y=mix(fore.position.y,-a,hit)
      slide.position.y=hand.position.y=mix(slide.position.y,-b,hit)
    }
    fore.quaternion.copy(arm.quaternion).invert().multiply(lower)
    insertion.position.y=arc.position.y=fore.position.y
    arc.quaternion.identity().slerp(fore.quaternion,.5)
    hand.quaternion.copy(lower).invert()
    if(chin){
      hand.position.set(0,0,-liftOut).applyQuaternion(hand.quaternion)
      hand.position.y+=slide.position.y
    }
    hand.quaternion.multiply(grip)
    hand.scale.setScalar(1+.15*reach)
  })
}

/** Splay the knees and flatten the web against the ground. Equal leg
 * segments let the hips sink into the verdict without sliding either pad. */
function plantedLeg(r:Rig,s:number,cue:{commit:number;travel:number}){
  const x=s*.235,start=r.positions.length
  const leg=r.joint('leg.'+s,[x,.648,0],r.body.parent!)
  const thigh=r.bind!(0,0)[0]
  const knee=r.joint('knee.'+s,[x,.388,0],leg)
  const calf=r.bind!(0,0)[0]
  const foot=r.joint('boot.'+s,[x,.128,0],knee)
  const web=r.bind!(0,0)[0]
  r.bind=y=>y>.263?[thigh,calf,smooth(.46,.316,y)]:[calf,web,smooth(.227,.115,y)]
  const pad=wash(olive,yolk,.042,.191)
  r.lathe([
    [0,.01,.01,.08,x],[.008,.149,.202,.087,x],[.055,.183,.242,.087,x],
    [.104,.177,.223,.076,x],[.149,.151,.163,.032,x],[.21,.128,.145,0,x+.013*s],
    [.285,.14,.153,-.01,x+.027*s],[.371,.144,.157,.024,x+.046*s],
    [.475,.166,.177,.016,x+.038*s],[.575,.156,.154,0,x],[.689,.01,.01,0,x-.038*s],
  ],(u,h,z)=>pad(u,h-.101*smooth(.08,.295,z)),20,2,{rows:10})
  for(let i=start;i<r.positions.length;i+=3){
    const spread=smooth(.09,.284,r.positions[i+2])
    const offset=r.positions[i]-x
    r.positions[i]+=.19*offset*spread
    r.positions[i+2]+=.024*spread*cos(46*offset)
  }
  r.coat(start,'shell')
  // Keep the same beat as the arms.
  const root=r.body.parent!.parent!
  const legTurn=r.turn(leg), footTurn=r.turn(foot), kneeTurn=r.turn(knee)
  r.motion(({step,run,air,charge})=>{
    // At mid-stance the opposite arm comes through. Shorten contact
    // at speed so the web can clear the floor before the leg runs out.
    const phase=Math.atan2(-s*cos(step),s*sin(step))
    const cadence=(5+9*run)*clamp(run*6,.25,1)
    const pace=run*clamp(cue.travel,5.8,7.08)/(cadence*root.scale.x)
    const half=Math.min(1.71,(.303-.071*charge)/Math.max(.001,pace))
    const swing=Math.max(0,abs(phase)-half)
    const u=swing/(PI-half)
    const lift=.11*clamp(run*14)*smooth(half-.29,half,abs(phase))+.89*run*smooth(0,1,u)
    const bend=.17+.35*cue.commit+.49*lift*(1-charge)+.39*air+.54*charge
    // Carry the pad past toe-off, then fold the knee for the return.
    const arc=half*cos(u*PI/2)+swing*clamp(1-swing/.51)**2
    const padZ=-Math.sign(phase)*pace*(swing?arc:abs(phase))
    const stride=-Math.asin(clamp(padZ/(.52*cos(bend)),-.88,.88))-air*(.21+s*.62)
    legTurn.set(stride-bend,0,s*.093*air)
    kneeTurn.x=2*bend
    footTurn.set(-stride-bend+.19*lift+.26*air,s*.31,0)
    leg.position.y=.128+.52*cos(bend)*cos(stride)+.169*lift+.148*air
  })
}

/** The eyes find the mark, the chin follows, then nothing moves until the
 * shoulders have reached a decision. The summit cue drives the same beats. */
function deliberate(r:Rig) {
  const cue={glance:0,lift:0,commit:0,travel:0}
  const root=r.body.parent!.parent!, last={x:0,z:0,t:0}
  const headTurn=r.turn(r.head), bodyTurn=r.turn(r.body)
  const frame=[r.turn(r.body.parent!),bodyTurn,headTurn]
  r.motion(({t,run,air,climb,action,charge,glance,halt})=>{
    const still=climb===undefined?1-clamp(run+air+action+charge):0
    const phase=(t+2.65)%4.8
    // A directed look already has a target. Settle before the summit
    // cue even if the free idle was halfway through a turn.
    const sway=.07*sin(.86*t)
    const look=headTurn.y-sway
    const idle=still*(1-smooth(.03,.18,abs(look)+abs(glance)))*(1-halt)
    const release=smooth(2.45,3.1,phase)
    const dart=(smooth(.12,.21,phase)-smooth(2.13,2.26,phase))*idle+smooth(0,.16,glance)
    const tip=(smooth(.31,.56,phase)-release)*idle+smooth(.18,.47,glance)
    const commit=(smooth(1.41,1.67,phase)-release)*idle+still*smooth(.73,1,glance)
    cue.commit=commit
    cue.glance=-.013*dart+.008*commit+.014*halt
    cue.lift=-.008*dart+.003*action+.008*halt
    // Cancel the free sway on the hold while retaining look, stance and speech.
    r.body.position.y-=.016*sin(2.68*t)*still+.065*commit
    bodyTurn.z-=.029*sin(1.7*t)*still
    // On a sideways pass slip one shoulder forward while keeping
    // the gaze on the tower. Leave the planted hold and strike alone.
    const slip=.176*clamp(glance,-1,1)*run*(1-halt)*(1-action)
    bodyTurn.y-=.254*commit+slip
    headTurn.y+=.58*slip
    bodyTurn.x+=.156*commit
    headTurn.x+=.168*tip-.09*commit+.043*charge-.04*sin(2.68*t)*still
    headTurn.y-=.182*tip-.122*commit+sway*still
    // Lean on one hand. Let both eyes tilt together until the turn.
    headTurn.z+=(.164-.045*sin(2*t))*still-.061*commit
    headTurn.x+=.057*still-.036*commit
    r.head.position.z=.075*still
    // The guard and a finishing punch read these joints straight away.
    applyTurns(frame)
    // The rig caps its gait at 5.8 m/s. Measure travel at a sprint for the
    // planted pads. Average across fixed physics ticks.
    const {x,z}=root.position,dt=t-last.t
    const speed=dt>0?Math.hypot(x-last.x,z-last.z)/dt:0
    last.x=x;last.z=z;last.t=t
    cue.travel=mix(cue.travel,Math.min(speed,16),1-Math.exp(-10*dt))
  })
  return cue
}

/** The rival has the same wide-eyed stare as the frog on the hill. Roll
 * the iris with the eye, so it still hugs the cornea in profile. Keeping
 * them on one skin also prevents a floating pupil at the coarser LOD. */
function stare(r:Rig,cue:ReturnType<typeof deliberate>) {
  const radius=.099,y=1.962,z=.397,half=.154,eyes=r.positions.length
  for(const s of sides){
    const x=s*half
    const lid=r.joint('blink.'+s,[x,y,z])
    const globe=r.joint('gaze.'+s,[x,y,z],lid)
    // Latitude runs around the gaze axis. Both meshes keep the iris
    // edge on one ring even when the sphere has only twelve sides.
    r.rings(12,24,(v,_,a)=>{
      const p=PI*v,d=radius*sin(p)
      return [x+d*cos(a),y+d*sin(a),z-radius*cos(p)]
    },wash(0x78ec83,0xc1ff6c,y-radius,radius*2))
    const lidTurn=r.turn(lid,'YXZ'), globeTurn=r.turn(globe,'YXZ')
    r.motion(({t,action,charge})=>{
      const blink=smooth(.091,.013,abs(t%4.8-1.05))
      lidTurn.set(-.235,s*.365,0)
      lid.scale.set(1,(1-.938*blink)*(1-.054*action-.034*charge),.758-.391*blink)
      globeTurn.set(-cue.lift*13+.058,cue.glance*10-s*.264,0)
    })
  }
  r.motif(eyes,0x060e0a,(_x,_y,d)=>(z-d)/radius+.704)
  r.coat(eyes,'ink')
  r.at(r.head)
}

function frown(r:Rig) {
  const y=1.798,z=.459
  const head=r.bind!(0,0)[0]
  const jaw=r.joint('mouth',[0,y,z])
  const lower=r.bind!(0,0)[0]
  let weight=0
  r.bind=()=>[head,lower,weight]
  const start=r.positions.length
  r.rings(16,12,(v,_,a)=>{
    const u=2*v-1, radius=.011*(1-.89*u*u)
    weight=(1-cos(a))*.5*(1-u*u)
    return [u*.126,y-.012*u*u+radius*cos(a),z-.027*u*u+radius*sin(a)]
  },ink)
  r.coat(start,'ink')
  const rest=jaw.position.clone()
  r.motion(({talk,action})=>{
    const open=clamp(talk+.3*action)
    jaw.position.y=rest.y-open*.047
    jaw.position.z=rest.z-open*.018
  })
}

function rivalBody(r:Rig){
  r.at(r.body)
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  r.bind=y=>[body,head,smooth(1.465,1.667,y)]
  const start=r.positions.length, sections=64
  // Stack the three rows of abdominals between the iliac crest and
  // rib cage. Above the traps the profile cuts back under the chin.
  r.lathe([
    [.35,.006],[.419,.28,.262],[.52,.375,.325],[.61,.38,.338,.004],
    [.699,.367,.337,.011],[.792,.375,.348,.018],[.88,.403,.354,.024],
    [.974,.461,.36,.023],[1.062,.54,.374,.017],[1.15,.64,.386,.014],
    [1.218,.72,.401,.012],[1.312,.789,.43,-.003],[1.41,.803,.413,-.009],
    [1.51,.702,.366,-.003],[1.58,.58,.33,.009],[1.636,.458,.304,.026],
    [1.68,.381,.317,.076],[1.716,.336,.332,.114],[1.752,.312,.326,.129],
    [1.798,.299,.317,.14],[1.847,.297,.309,.146],[1.9,.302,.296,.157],
    [1.975,.29,.28,.163],[2.065,.263,.253,.146],[2.151,.193,.197,.12],
    [2.203,.098,.109,.114],[2.217,.003,.004,.11],
  ],yolk,sections,2,{rows:[0,2,4,6,8,9,10,11,12,13,14,15,16,17,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,48,50,52]})
  const coat=wash(0xffbd29,0xffda39,.39,1.34)
  const cream=new T.Color(0xffefbf)
  let depth=0,width=0
  for(let i=start;i<r.positions.length;i+=3){
    const y=r.positions[i+1]
    // Concentrate samples over the sternum, including at reduced detail.
    const col=(i-start)/3%sections
    const angle=col*2*PI/sections
    const a=angle-.48*sin(angle)*smooth(.36,.91,y)*smooth(1.79,1.49,y)
    if(col===0){
      // Read the untouched front, back and side before shaping this row.
      depth=(r.positions[i+2]-r.positions[i+3*(sections/2)+2])*.5
      width=r.positions[i+3*(sections/4)]
    }
    const x=abs(width*sin(a)),front=smooth(.04,.71,cos(a)),back=smooth(.02,-.8,cos(a))
    const cleft=ridge(x,.081)
    const chest=smooth(1.085,1.24,y)*smooth(1.636,1.482,y)
    const pecX=(x-.31)/.31, pecY=(y-1.353-.117*x)/.205
    const pec=(pecX**4+pecY**4)**.25
    const crest=smooth(1.17,.13,pec)
    const breast=ridge(pec-1,.24)*smooth(1.55,1.287,y)
    const sternum=cleft*chest
    const collar=ridge(y-1.488-.171*x,.052)*smooth(.05,.18,x)*smooth(.574,.397,x)
    const socket=ridge(x+.35*(1.4-y)-.596,.087)*chest

    // A shallow bevel and a warm occlusion line follow each paired
    // muscle, with a common cream field underneath the whole relief.
    const absY=y+.075*x
    const rowY=clamp(Math.round((absY-.71)/.18),0,2)*.18+.71
    const ax=(x-.143)/(.139+.057*(rowY-.89)), ay=(absY-rowY)/.092
    const block=(ax**4+ay**4)**.25
    const belly=smooth(.565,.696,absY)*smooth(1.19,1.118,absY)*smooth(.346,.251,x)
    const muscle=smooth(1.14,.27,block)
    const groove=belly*(1-muscle)
    const oblique=ridge(x-.328-.212*(y-.86),.06)*ridge(y-.916,.298)
    const bib=smooth(.34,.229,x)*smooth(.45,.62,y)*smooth(1.22,1.134,y)
    const panel=smooth(1.152,.673,pec)*smooth(1.602,1.318,y)

    const trap=ridge(x-.257-(1.742-y)*1.33,.134)*ridge(y-1.622,.186)
    const under=ridge(y-1.642-.348*x,.038)*smooth(.344,.181,x)
    const wing=smooth(1.076,.21,Math.hypot((x-.347)/.44,(y-1.329+.27*x)/.421))
    const spine=cleft*ridge(y-1.328,.495)
    // Pull the cheek in below the zygomatic ridge and push the jaw
    // corners out. The central chin projects just over the thinking hand.
    const hollow=ridge(y-1.704-.54*x,.052)*ridge(x-.204,.095)
    const cheek=ridge(y-1.776-.428*x,.049)*ridge(x-.223,.104)
    const jaw=ridge(y-1.665-.395*x,.043)*ridge(x-.164,.144)
    const chin=ridge(y-1.708,.055)*ridge(x,.131)
    const socketEye=ridge(Math.hypot(x-.154,y-1.962),.129)
    r.positions[i]=width*sin(a)
    r.positions[i+2]+=depth*(cos(a)-cos(angle))+
      front*(.101*crest-.025*breast-.034*sternum-.042*socket-.017*collar+
        .053*muscle-.012*groove-.014*oblique+.041*trap-.02*under+
        .031*cheek-.031*hollow+.016*jaw+.014*chin-.016*socketEye)
      -back*(.074*wing+.049*trap-.04*spine)
    const color=coat(0,y).lerp(cream,front*Math.max(bib,.87*panel))
    const shade=front*(.194*breast+.217*sternum+.119*socket+.129*collar+
      .241*groove+.107*oblique+.327*under+.201*hollow+.107*socketEye)+.18*back*spine
    color.r*=1-.58*shade
    color.g*=1-1.19*shade
    color.b*=1-1.47*shade
    color.toArray(r.colors,i)
  }
  r.coat(start,'shell')
  r.at(r.head)
}

export function sigmaArt():Actor {
  const r=new Rig('sigma',hip,neck)
  const cue=deliberate(r)
  for(const s of sides)plantedLeg(r,s,cue)
  rivalBody(r)
  stare(r,cue)
  frown(r)
  for(const s of sides)rivalArm(r,s)
  return r.finish(.54)
}
