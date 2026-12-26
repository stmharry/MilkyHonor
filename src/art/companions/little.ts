import { Color } from 'three'
import type { Actor } from '../contracts.ts'
import type { Point } from '../mesh.ts'
import { clamp, mix, smooth } from '../math.ts'
import { Rig, sides, wash } from './rig.ts'

const { abs, sin, cos, sqrt, min, max, PI } = Math

// The baby watches the raised foot and copies the first wave a beat later.
function skip(r:Rig) {
  const cue={glance:0,lift:0,grin:0,step:0,reach:0,balance:0,answer:0}
  const beat=(phase:number,a:number,b:number,c:number,d:number)=>smooth(a,b,phase)-smooth(c,d,phase)
  r.motion(({t,run,step,action,air,charge,climb})=>{
    const idle=climb===undefined?1-clamp(run+action+air+charge):0
    const phase=(t+2.11)%4.6
    // Watch, crouch, overshoot the step. The first arm only catches up
    // after the knee is up. The other copies it a beat too late.
    const shift=idle*beat(phase,.3,.89,2.6,3.19)
    const dip=idle*beat(phase,2.39,2.64,2.65,3.01)
    cue.step=idle*beat(phase,.7,1.12,2.24,2.63)
    cue.reach=idle*beat(phase,1,1.47,2.17,2.54)
    cue.balance=idle*beat(phase,.99,1.39,1.45,1.94)
    cue.answer=idle*beat(phase,2.36,2.86,3.24,3.76)
    cue.glance=idle*(.145*beat(phase,.04,.25,1.18,1.43)-.14*beat(phase,2.1,2.52,3.22,3.52))
    cue.lift=.069*shift-.12*dip
    cue.grin=.08+.89*idle*beat(phase,1.22,1.62,2.71,3.47)
    r.body.position.x=-.142*shift-.06*run*sin(step)
    r.body.position.y+=.083*cue.step-.054*shift-.022*dip
    r.body.rotation.z+=.036*shift+.08*run*sin(step)
    r.head.rotation.z+=.214*shift-.196*cue.answer-.092*run*sin(step-.69)
    r.head.rotation.y+=.91*cue.glance
    r.head.rotation.x+=.16*dip-.07*cue.step
  })
  return cue
}

type Cue = ReturnType<typeof skip>

function limbs(r:Rig,s:number,cue:Cue) {
  const arm=r.joint('arm.'+s,[s*.444,.826,.03],r.body)
  const shoulder=r.bind!(0,0)[0]
  r.joint('hand.'+s,[s*.75,.801,.061],arm)
  // Anchor the heel to the floor independently of the body bob. On the
  // upbeat, roll the entire plump leg forward to present the yellow sole.
  const leg=r.joint('leg.'+s,[s*.272,.187,.069],r.body.parent!)
  const foot=r.bind!(0,0)[0]
  r.motion(({t,step,run,talk,charge,air,action,punch,glide})=>{
    const wave=s<0?cue.reach:cue.answer
    const brace=s<0?.22*cue.step:.42*cue.step+.13*cue.balance
    const reach=action*(s*punch<0?.26:1)
    const lift=.06*sin(4.6*t-s*.89)+.21*talk+.35*air+.21*glide
    arm.rotation.set(0,-s*(.23+.56*s*cos(step-.5)*run*(1-reach)+.77*reach),
      s*(-.22+lift+.97*wave+.15*wave*sin(t*10)+brace+.27*reach),'YXZ')
    arm.scale.x=1+.29*reach

    const stride=run*(1-action)
    const swing=s*cos(step)*stride, up=max(0,s*sin(step))*stride
    const leading=punch<0?-1:1
    const kick=max(s>0?cue.step:0,s===leading?action:0)
    const high=max(kick,up)
    const yaw=r.body.rotation.y
    const x=s*(.272+.133*kick+.085*up+.058*air+.032*charge)
    const z=.069+mix(-.171*swing+.211*up,.388,kick)+.116*s*air
    leg.position.set(x*cos(yaw)+z*sin(yaw),.187+.222*high+.056*kick+.083*air,
      z*cos(yaw)-x*sin(yaw))
    leg.rotation.set(-1.34*kick-(.97-.44*s*cos(step))*up*(1-kick)-.52*s*air,
      yaw+s*(.19*high+.09*air),s*(.24*high+.17*air),'YXZ')
  })
  return {shoulder,foot}
}

function join(a:number,b:number,k:number) {
  const h=max(0,k-abs(a-b))
  return min(a,b)-h*h/(4*k)
}

const samples:Point[]=[]
// Trace rays from the middle of the star, keeping a single uninterrupted
// grid across both shoulders, the arch between the feet and the soles.
function surface(v:number,a:number):Point {
  const b=(v-.5)*PI, angle=a-.23*sin(a)
  const dx=sin(angle)*cos(b), dy=-cos(angle)*cos(b), dz=.61*sin(b)
  let lo=0,hi=1.2
  for(let i=0;i<14;i++){
    const d=(lo+hi)*.5
    const x=abs(dx*d), y=.808+dy*d, z=.032+dz*d
    const rx=.501+.058*smooth(.842,.445,y)
    let field=.43*(sqrt((x/rx)**2+((y-.907)/.673)**2+((z-.032)/.43)**2)-1)
    if(y<.68){
      const t=smooth(.46,.187,y)
      const leg=sqrt((x-.211-.061*t)**2+((y-clamp(y,.187,.46))*1.09)**2+
        ((z-.069*t)/(1+.225*t))**2)-.227+.023*t
      field=join(field,leg,.144)
    }
    if(y>.45&&x>.19){
      const t=smooth(.378,.749,x)
      const arm=sqrt((x-clamp(x,.378,.749))**2+(y-.842+.041*t)**2+
        (z-.03-.031*t)**2)-.206+.073*t
      field=join(field,arm,.148)
    }
    if(field<0)lo=d
    else hi=d
  }
  return [dx*lo,.808+dy*lo,.032+dz*lo]
}

function star(r:Rig,cue:Cue) {
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  const [left,right]=sides.map(s=>limbs(r,s,cue))
  const warm=wash(0xffcf2f,0xffdf41,.12,1.4), sole=new Color(0xffed84)
  const start=r.positions.length
  let index=0, joint=0, weight=0
  r.bind=()=>[body,joint,weight]
  r.rings(40,112,(v,_,a)=>{
    // All actors trace the same rest surface, so solve it only once.
    const point=(samples[index++]??=surface(v,a))
    const [x,y]=point, side=x<0?left:right
    if(y<.568){
      joint=side.foot
      weight=smooth(.564,.165,y)*smooth(0,.156,abs(x))
    }else{
      joint=side.shoulder
      weight=smooth(.42,.712,abs(x))
    }
    return point
  },(x,y)=>warm(x,y).lerp(sole,smooth(.132,.018,y)))
  // The signed outline follows the skin weights through every skip. The
  // fragment shader paints it over the dyed shell, keeping the cream clean.
  r.motif(start,0xfff4d6,(x,y,z)=>max(.20-z,Math.hypot(x/.306,(y-.661)/.231)-1),1.38)
  // Split the remaining torso influence between neck and hips so the
  // head can tilt into a waving shoulder without a hard weight change.
  for(let i=start/3;i<r.positions.length/3;i++){
    const y=r.positions[3*i+1], face=smooth(.114,.412,r.positions[3*i+2])
    const neck=r.weights[4*i]*smooth(.587,1.197-.31*face,y)
    r.bones[4*i+2]=head
    r.weights[4*i+2]=neck
    r.weights[4*i]-=neck
  }
  r.coat(start,'shell')
  r.at(r.head)
}

function eyes(r:Rig,cue:Cue) {
  const green=wash(0xadff42,0x56f995,1.083,.242)
  for(const s of sides){
    const x=s*.225,y=1.217,z=.36
    const lid=r.joint('blink.'+s,[x,y,z])
    const rim=r.bind!(0,0)[0]
    const gaze=r.joint('gaze.'+s,[x,y,z],lid)
    const pupil=r.bind!(0,0)[0]
    // The inner edge follows the pupil. The rolled outside edge stays
    // embedded in the cheek through the sidelong glance and the blink.
    const lens=[
      [0,.088],[.061,.08],[.102,.065],[.105,.064],[.132,.045],
      [.148,.026],[.154,.011],[.156,-.017],[.141,-.094],
    ]
    const start=r.positions.length
    r.bind=(_,v)=>[pupil,rim,smooth(.375,.75,v)]
    r.rings(lens.length-1,40,(v,_,a)=>{
      const [radius,depth]=lens[Math.round(v*(lens.length-1))]
      return [x+radius*sin(a),y+radius*cos(a),z+depth]
    },(px,py,_,v)=>v<.375?0x050910:v>.75?0x269d50:green(px,py))
    r.at(gaze)
    r.oval([x-.033,y+.046,z+.081],[.021,.021,.008],0xffffef)
    r.oval([x+.037,y-.032,z+.083],[.009,.009,.005],0xc3ffec,undefined,8)
    r.coat(start,'enamel')
    r.motion(({t,action,charge,glance})=>{
      const blink=(1-action)*smooth(.094,.018,abs(t%3.98-2.65))
      lid.rotation.set(-.286,s*.345,0,'YXZ')
      lid.scale.set(1,(1-.93*blink)*(1-.06*action-.1*charge),1-.6*blink)
      gaze.position.set(.073*cue.glance+.01*glance,.079*cue.lift,0)
    })
  }
}

function smile(r:Rig,cue:Cue) {
  const start=r.positions.length
  const jaw=r.joint('mouth',[0,1.064,.451])
  const vermilion=wash(0xff8051,0xd52b16,.936,.116)
  // Wrap the D around the muzzle, with a shallow top and upturned corners.
  const lip=[[0,.018],[.61,.016],[.853,.013],[.88,.013],[1,.01],[1.035,-.013]]
  r.rings(lip.length-1,48,(v,_,a)=>{
    const [radius,depth]=lip[Math.round(v*(lip.length-1))]
    const u=radius*sin(a), h=radius*cos(a)
    const x=.154*u,y=1.032+.032*u*u+(h<0?.115:.025)*h
    return [x,y,.032+.43*sqrt(1-(x/.501)**2-((y-.907)/.673)**2)+depth]
  },(x,y,_,v)=>v>.45?0x81231a:vermilion(x,y))
  r.coat(start,'ink')
  r.motion(({talk,action})=>{
    jaw.scale.y=.93+.19*cue.grin+.16*action+.18*talk
  })
}

export function littleArt():Actor {
  const r=new Rig('little',.422,.954)
  const cue=skip(r)
  star(r,cue)
  eyes(r,cue)
  smile(r,cue)
  return r.finish(.63)
}
