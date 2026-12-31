import * as T from 'three'
import { clamp, mix, smooth } from '../math.ts'
import type { Actor } from '../contracts.ts'
import type { Point } from '../mesh.ts'
import { ink, Rig, sides, wash } from './rig.ts'
import { applyTurns, Turn } from './turns.ts'

const { abs, sin, cos, PI } = Math
const yolk = 0xffb519, amber = 0xe18f18
const hip=.623, neck=1.394

const ridge=(d:number,width:number)=>smooth(width,0,abs(d))

const down = new T.Vector3(0,-1,0), forward = new T.Vector3(0,0,1)
const extend=new T.Quaternion().setFromUnitVectors(down,forward)

/** The top hand hooks the opposite biceps. Two hinges straighten the
 * index in sequence for the wait gesture, leaving the other pads curled. */
function waitFinger(r:Rig,hand:T.Bone,x:number,y:number,z:number,paint:ReturnType<typeof palmShade>){
  const a=new T.Vector3(x-.078,y-.127,z+.039)
  const b=new T.Vector3(x-.088,y-.224,z+.031)
  const c=new T.Vector3(x-.084,y-.254,z-.127)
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
    [-.024,.036],[0,.054],[.034,.054],[knuckle-.032,.051],[knuckle,.05],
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
  },paint,{rows:7})
  r.motion(({halt})=>{
    first.quaternion.identity().slerp(base,smooth(.11,.73,halt))
    fold.quaternion.identity().slerp(tip,smooth(.48,.92,halt))
  })
}

function palmShade(z:number){
  const shade=wash(amber,yolk,z-.104,.162)
  return (_x:number,_y:number,d:number)=>shade(0,d)
}

/** The back of the hand faces +Z in bind space. The fingers wrap
 * towards the palm. Only the upper hand has an articulated index. */
function fist(r:Rig,hand:T.Bone,x:number,y:number,z:number,s:number){
  const start=r.positions.length
  const paint=palmShade(z)
  const pad=(p:Point,size:Point,tilt:number,roll=0,sides=12)=>{
    r.oval([x+p[0],y+p[1],z+p[2]],size,paint,[roll,0,tilt],sides)
  }
  pad([0,-.082,0],[.137,.151,.092],0,0,16)
  for(let i=s>0?0:-1;i<=1;i++){
    pad([s*.082*i,-.211+.014*i,.014],[.054,.086-.009*i,.062],.062*s*i,.76)
  }
  pad([-s*.109,-.098,-.047],[.062,.115,.064],-s*.21,.39)
  if(s>0)waitFinger(r,hand,x,y,z,paint)
  r.coat(start,'shell')
}

function rivalArm(r:Rig,s:number) {
  const x=s*.71,y=1.436,z=.128
  const pivot=new T.Vector3(x,y,z)
  const over=s>0
  // Stack the pointing arm diagonally above and in front of its support.
  // Leave the palms on the biceps, behind the thickest part of each blade.
  const bend=over?new T.Vector3(.696,.774,.684):new T.Vector3(-.712,.77,.54)
  const hold=over?new T.Vector3(-.525,1.183,.691):new T.Vector3(.435,.937,.565)
  const span=over?.6924:.6714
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
  const sections=24
  r.lathe([
    [wrist-.08,.06,.062,z,x],[wrist-.022,.121,.121,z,x],
    [wrist+.07,.141,.147,z,x],[wrist+.177,.168,.171,z-.014,x-s*.007],
    [hinge-.31,.209,.212,z-.018,x-s*.012],[hinge-.173,.242,.231,z-.006,x],
    [hinge-.079,.217,.218,z,x+s*.007],[hinge,.19,.202,z,x+s*.016],
    [hinge+.082,.208,.224,z,x+s*.029],[hinge+.184,.244,.256,z+.012,x+s*.043],
    [hinge+.284,.268,.279,z+.028,x+s*.052],[hinge+.371,.268,.272,z+.016,x+s*.054],
    [y-.208,.278,.269,z-.012,x+s*.057],[y-.098,.334,.319,z-.03,x+s*.05],
    [y+.043,.352,.332,z-.036,x+s*.038],[y+.151,.291,.27,z-.024,x-s*.011],
    [y+.219,.183,.18,z-.021,x-s*.048],[y+.265,.003,.003,z-.014,x-s*.069],
  ],wash(0xf2a21b,yolk,wrist,.56),sections,2,{rows:17})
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
    const edge=d-.476+.126*side-.085*abs(front)
    const deltoid=smooth(-.036,.094,edge)*smooth(span+.256,span-.05,d)
    const seam=ridge(edge,.08)*smooth(-.8,.16,side)
    const cap=deltoid*ridge(front-.64+.43*(d-.65),.23)*smooth(0,.58,side)
    const flex=ridge(d-.245,.243)
    const biceps=flex*smooth(-.2,.83,front)
    const triceps=flex*smooth(-.02,-.87,front)
    const split=flex*ridge(front-.452-.61*(d-.3),.307)*smooth(.2,.75,side)
    // Broad blade at the elbow, twisting into two long wrist tendons.
    const blade=ridge(d+.258,.287)
    const twist=a+s*(.24+2.04*d)
    const plane=cos(3*twist)
    const tendon=blade*ridge(front+.295+.99*(d+.248),.34)*smooth(.32,.91,side)
    const extensor=blade*ridge(front-.51+.56*(d+.27),.38)*smooth(.38,.86,side)
    const shape=.031*deltoid*(.88+.12*cos(4*a))-.032*seam-.034*cap+
      .067*biceps+.028*triceps-.034*split+blade*(.018*plane+.016*cos(twist))-
      .022*tendon-.014*extensor
    r.positions[i]+=shape*sin(a)
    r.positions[i+2]+=shape*front
    const shade=.397*seam+.338*cap+.328*split+.121*blade*(1-plane)+
      .119*ridge(d,.165)+.248*tendon+.173*extensor
    r.colors[i]*=1-.42*shade
    r.colors[i+1]*=1-1.3*shade
    r.colors[i+2]*=1-1.52*shade
  }
  r.coat(muscle,'shell')
  r.at(hand)
  fist(r,hand,x,wrist,z,s)
  const rest=new T.Quaternion().setFromEuler(new T.Euler(0,over?-.237:.54,over?-1.586:1.455,'YXZ'))
  const upper=new T.Quaternion().setFromUnitVectors(down,bend.clone().sub(pivot).normalize())
  const folded=bend.distanceTo(pivot), crossed=hold.distanceTo(bend)
  const across=hold.sub(bend).normalize()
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
  r.motion(({run,step,air,action,punch,charge,glide,punchAt,halt})=>{
    const reach=action*(s*punch<0?punchAt?.09:.38:1)
    const release=clamp(run+air+action+charge)*(1-halt)
    const swing=run*s*.49*cos(step), lift=s*(.28+.55*air+.52*glide+.23*charge)
    // Tuck the longer arm clear of the ground on a low charging stride.
    const tuck=run*(.677-.263*charge)+.48*charge*(1-charge)
    shoulderAim.set(swing-.24-1.31*reach-.31*charge,0,lift)
    foreAim.set(swing-1.13-.74*reach-.86*charge-tuck,-s*.32,lift)
    palmAim.set(.16-.42*reach,s*.39,-s*.15)
    applyTurns(aims)
    arm.quaternion.copy(upper).slerp(shoulderAim.node.quaternion,release)

    fore.position.y=-mix(folded,span,release)
    // Swing the top hand forward first. The low hand leaves under it.
    slide.position.y=hand.position.y=-mix(crossed,hinge-wrist,release)
    axis.copy(down).applyQuaternion(foreAim.node.quaternion)
    direction.copy(across).lerp(axis,release).addScaledVector(forward,(over?2.6:1.1)*release*(1-release))
    if(halt&&over){
      arm.quaternion.slerp(waitUpper,halt)
      fore.position.y=mix(fore.position.y,-span,halt)
      slide.position.y=hand.position.y=mix(slide.position.y,-.695,halt)
      direction.lerp(waitFore,halt).addScaledVector(forward,2.4*halt*(1-halt))
    }
    lower.setFromUnitVectors(forward,direction.normalize()).multiply(extend)
    target.multiplyQuaternions(foreAim.node.quaternion,palmAim.node.quaternion)
    grip.copy(rest).slerp(open,clamp(2*release)).slerp(target,clamp(2*release-1))
    if(halt&&over)grip.slerp(waitPalm,halt)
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
      grip.slerp(target.setFromUnitVectors(down,axis),hit)
      fore.position.y=mix(fore.position.y,-a,hit)
      slide.position.y=hand.position.y=mix(slide.position.y,-b,hit)
    }
    fore.quaternion.copy(arm.quaternion).invert().multiply(lower)
    insertion.position.y=arc.position.y=fore.position.y
    arc.quaternion.identity().slerp(fore.quaternion,.5)
    hand.quaternion.copy(lower).invert().multiply(grip)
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
  const pad=wash(0x88461d,yolk,.042,.191)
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
    headTurn.x+=.082*tip-.12*commit+.043*charge-.04*sin(2.68*t)*still
    headTurn.y-=.182*tip-.122*commit+sway*still
    // Hold the brow level against the idle sway until the deliberate turn.
    headTurn.z-=.045*sin(2*t)*still+.061*commit
    headTurn.x-=.061*still+.036*commit
    r.head.position.z=.026*still
    // The strike needs the new torso transform before solving for reach.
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

/** Keep the dark iris and the narrow amber rim on the same surface
 * so the pupil follows the gaze even on the sparse battle rings. */
function stare(r:Rig,cue:ReturnType<typeof deliberate>) {
  const radius=.079,y=2.006,z=.393,half=.15,eyes=r.positions.length
  for(const s of sides){
    const x=s*half
    const lid=r.joint('blink.'+s,[x,y,z])
    const globe=r.joint('gaze.'+s,[x,y,z],lid)
    // Latitude runs around the gaze axis. Both meshes keep the iris
    // edge on one ring even when the sphere has only twelve sides.
    r.rings(12,24,(v,_,a)=>{
      const p=PI*v,d=radius*sin(p)
      return [x+d*cos(a),y+d*sin(a),z-radius*cos(p)]
    },wash(0xd39b3e,0x74421e,y-radius,radius*2))
    const lidTurn=r.turn(lid,'YXZ'), globeTurn=r.turn(globe,'YXZ')
    r.motion(({t,action,charge})=>{
      const blink=smooth(.091,.013,abs(t%4.8-1.05))
      lidTurn.set(-.09,s*.365,s*.083)
      lid.scale.set(1,.664*(1-.938*blink)*(1-.054*action-.034*charge),.758-.391*blink)
      globeTurn.set(-cue.lift*13+.04,cue.glance*10-s*.206,0)
    })
  }
  r.motif(eyes,0x160e0b,(_x,_y,d)=>(z-d)/radius+.636)
  r.coat(eyes,'ink')
  r.at(r.head)
}

function frown(r:Rig) {
  const y=1.825,z=.463
  const head=r.bind!(0,0)[0]
  const jaw=r.joint('mouth',[0,y,z])
  const lower=r.bind!(0,0)[0]
  let weight=0
  r.bind=()=>[head,lower,weight]
  const start=r.positions.length
  r.rings(16,12,(v,_,a)=>{
    const u=2*v-1, radius=.009*(1-.69*u*u)
    weight=(1-cos(a))*.5*(1-u*u)
    return [u*.139,y-.007*u**4+radius*cos(a),z-.033*u*u+radius*sin(a)]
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
  r.bind=y=>[body,head,smooth(1.548,1.704,y)]
  const start=r.positions.length, sections=64
  // Stack the three rows of abdominals between the iliac crest and
  // rib cage. Above the traps the profile cuts back under the chin.
  r.lathe([
    [.35,.006],[.419,.28,.262],[.52,.375,.325],[.61,.38,.338,.004],
    [.699,.367,.337,.011],[.792,.375,.348,.018],[.88,.403,.354,.024],
    [.974,.461,.36,.023],[1.062,.54,.374,.017],[1.15,.64,.386,.014],
    [1.218,.739,.418,.012],[1.312,.806,.436,-.003],[1.41,.824,.42,-.009],
    [1.508,.768,.383,-.003],[1.591,.682,.369,-.022],[1.654,.586,.349,-.036],
    [1.697,.504,.362,-.022],[1.734,.433,.405,.036],[1.775,.375,.4,.063],
    [1.825,.327,.372,.089],[1.878,.308,.356,.103],[1.948,.302,.325,.125],
    [2.006,.293,.302,.134],[2.049,.28,.281,.133],[2.114,.241,.235,.118],
    [2.179,.147,.15,.114],[2.202,.003,.004,.11],
  ],yolk,sections,2,{rows:[0,2,4,6,8,9,10,11,12,13,14,15,16,17,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,48,50,52]})
  const coat=wash(0xef9516,0xffb81e,.39,1.34)
  const gold=new T.Color(0xffcf45)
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
    const cleft=ridge(x,.065)
    const chest=smooth(1.085,1.24,y)*smooth(1.661,1.49,y)
    const pecX=(x-.325)/.325, pecY=(y-1.338-.126*x)/.207
    const pec=(abs(pecX)**2.4+abs(pecY)**2.4)**(1/2.4)
    const crest=smooth(1.24,.09,pec)
    const breast=ridge(pec-1,.24)*smooth(1.55,1.287,y)
    const sternum=cleft*chest
    const collar=ridge(y-1.512-.18*x,.051)*smooth(.05,.18,x)*smooth(.574,.397,x)
    const socket=ridge(x+.35*(1.4-y)-.596,.087)*chest

    // Continue the golden chest down three pairs of abdominal planes.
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

    const trap=ridge(x-.258-(1.801-y)*1.57,.152)*ridge(y-1.652,.202)
    const tendon=ridge(x-.076-(y-1.547)*.831,.083)*ridge(y-1.671,.207)
    const under=ridge(y-1.693-.285*x,.054)*smooth(.241,.124,x)
    const wing=smooth(1.076,.21,Math.hypot((x-.347)/.44,(y-1.329+.27*x)/.421))
    const spine=cleft*ridge(y-1.328,.495)
    // Carry the square chin back into the corner of the jaw. Above it,
    // carve a shallow socket under a continuous overhanging brow.
    const hollow=ridge(y-1.736-.488*x,.058)*ridge(x-.218,.104)
    const cheek=ridge(y-1.842-.391*x,.056)*ridge(x-.21,.116)
    const jaw=ridge(y-1.728-.221*x,.059)*ridge(x-.195,.169)
    const chin=ridge(y-1.754,.069)*ridge(x,.142)
    const socketEye=ridge(Math.hypot(x-.15,y-2.006),.13)
    const arch=y-2.024-.137*x+.65*(x-.15)**2
    const brow=ridge(arch,.068)*smooth(.006,.073,x)*smooth(.279,.183,x)
    const lid=ridge(arch+.029,.029)*ridge(x-.151,.115)
    // Tip the underside of the jaw up toward the ear, independent
    // of the horizontal mouth seam and the shelf of the clavicles.
    const angleJaw=ridge(y-1.704,.122)*front
    r.positions[i+1]+=angleJaw*(.086*smooth(.084,.316,x)-.024)
    r.positions[i]=width*sin(a)
    r.positions[i+2]+=depth*(cos(a)-cos(angle))+
      front*(.141*crest-.03*breast-.049*sternum-.043*socket-.021*collar+
        .053*muscle-.012*groove-.014*oblique+.074*trap+.075*tendon-.021*under+
        .039*cheek-.031*hollow+.046*jaw+.019*chin-.02*socketEye+.072*brow)
      -back*(.08*wing+.103*trap-.047*spine)
    const color=coat(0,y).lerp(gold,front*Math.max(.56*bib,.47*panel))
    const shade=front*(.248*breast+.327*sternum+.197*socket+.223*collar+
      .241*groove+.107*oblique+.331*under+.254*hollow+.259*socketEye+.293*lid)+.18*back*spine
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
