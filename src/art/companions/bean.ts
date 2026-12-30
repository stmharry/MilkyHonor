import { smooth } from '../math.ts'
import type { Actor } from '../contracts.ts'
import type { Point } from '../mesh.ts'
import { ink, Rig, sides, wash } from './rig.ts'

const { PI, abs, sin, cos, max, sqrt } = Math
const hip=.42, seat=.842, width=.723, height=.634, depth=.68
const stance=.28, toe=.028

function stepper(r:Rig,s:number) {
  const x=s*stance
  const leg=r.joint('leg.'+s,[x,.095,toe],r.body.parent!)
  const legTurn=r.turn(leg,'YXZ'), modelTurn=r.turn(r.body.parent!), bodyTurn=r.turn(r.body)
  r.motion(({step,run,air,charge,climb})=>{
    const beat=step*1.73, tuck=sin(modelTurn.x*.5)
    const stride=run*(1-tuck), lift=max(0,s*sin(beat))*stride
    const spread=x+s*(.047*lift+.032*charge-.025*tuck+.067*air)
    const reach=toe-s*.132*stride*cos(beat)+.125*s*air
    const yaw=bodyTurn.y
    leg.position.set(spread*cos(yaw)+reach*sin(yaw),
      .095+.097*lift+.085*air+.116*tuck,reach*cos(yaw)-spread*sin(yaw))
    legTurn.set(-.37*lift*cos(beat)-.42*s*air,yaw+s*.21*lift,-s*.12*lift)
    if(climb!==undefined){
      leg.position.y+=.051*(1+s*cos(climb))
      leg.position.z+=.103*s*sin(climb)
    }
  })
  return r.bind!(0,0)[0]
}

function mochi(r:Rig) {
  const body=r.bind!(0,0)[0]
  const feet=sides.map(s=>stepper(r,s))
  const start=r.positions.length
  let foot=0, weight=0
  r.bind=()=>[body,foot,weight]
  // Run the axis through the cheeks. Crowd the longitudes underneath
  // so the two little steps can be pulled straight out of the same skin.
  r.rings(52,72,(v,_,a)=>{
    const b=PI*(v-.5), angle=a-.54*sin(a)-.058*sin(2*a)
    const x=width*sin(b), y=seat-height*cos(b)*cos(angle), z=-depth*cos(b)*sin(angle)
    weight=0
    if(y>seat)return [x,y,z]
    const dx=x-(x<0?-stance:stance), dz=z-toe
    const d=sqrt(dx*dx+dz*dz)/stance
    if(d>=1)return [x,y,z]
    foot=feet[x<0?0:1]
    weight=smooth(1,.21,d)
    // Broaden the pad before turning up the flank. Both the flare and
    // the drop meet the orb with zero slope at the edge of the patch.
    const flare=(1-d)**2
    return [x+dx*flare,y*smooth(.06,1,d),z+dz*flare]
  },wash(0xffcf2f,0xffdf41,.07,1.29))
  r.coat(start,'shell')
  r.at(r.body)
}

function front(x:number,y:number) {
  return depth*sqrt(1-(x/width)**2-((y-seat)/height)**2)
}

function face(r:Rig,look:{up:number}) {
  // The black centre and mint ring share one convex lens. Fade the
  // pupil's motion to zero before the rim disappears into the cheek.
  const lens=[
    [0,.058],[.063,.052],[.109,.038],[.113,.036],[.135,.025],
    [.16,.009],[.171,-.004],[.176,-.016],[.171,-.049],
  ]
  const row=(v:number)=>Math.round(v*(lens.length-1))
  const green=wash(0xb2f16b,0x70e598,.886,.259)
  for(const s of sides){
    const x=s*.331, y=1.015, z=front(x,y)
    const center:Point=[x,y,z]
    const lid=r.joint('blink.'+s,center)
    const rim=r.bind!(0,0)[0]
    const gaze=r.joint('gaze.'+s,center,lid)
    const pupil=r.bind!(0,0)[0], start=r.positions.length
    r.bind=(_,v)=>[pupil,rim,smooth(.375,.875,v)]
    r.rings(lens.length-1,32,(v,_,a)=>{
      const [radius,relief]=lens[row(v)]
      return [x+radius*sin(a),y+radius*cos(a),z+relief]
    },(px,py,_,v)=>row(v)<=2?0x030709:row(v)>=7?0x33663c:green(px,py))
    r.coat(start,'ink')
    const lidTurn=r.turn(lid,'YXZ')
    r.motion(({t,glance})=>{
      const blink=smooth(.099,.021,abs(t%3.68-2.15))
      lidTurn.set(-.324,s*.463,0)
      lid.scale.set(1,1-.948*blink,1-.36*blink)
      gaze.position.set(-s*.019+.012*glance+.009*look.up,.002+.015*look.up,0)
    })
  }

  const y=.862, mouth=r.joint('mouth',[0,y,front(0,y)])
  const start=r.positions.length
  r.rings(20,8,(v,_,a)=>{
    const k=sin(PI*(v-.5)), x=.154*k
    const w=.016*sqrt(1-k**8), h=y+.007*k*k-w*sin(a)
    return [x,h,front(x,h)+.005-.012*k**8+w*cos(a)]
  },ink)
  r.coat(start,'ink')
  r.motion(({talk})=>{
    mouth.scale.y=1+1.72*talk
    mouth.position.y=y-hip-.026*talk
  })
}

export function beanArt():Actor {
  const r=new Rig('bean',hip)
  const model=r.body.parent!
  const gaze={up:0}
  const modelTurn=r.turn(model), bodyTurn=r.turn(r.body)
  r.motion(({t,step,run,air,action,charge,climb})=>{
    const phase=modelTurn.x
    modelTurn.x=phase-.61*sin(phase)
    const tuck=sin(phase*.5)
    const idle=(1-run)*(1-air)*(1-charge)*(1-action)*(1-tuck)
    // Eyes move first, then the whole bean tips towards the noise.
    const beat=t%3.68
    gaze.up=idle*smooth(.77,.85,beat)*(1-smooth(1.62,1.71,beat))
    const listen=idle*smooth(.94,1.21,beat)*(1-smooth(1.72,1.93,beat))

    // Hold the stare nearly still over the scurrying feet. Compress on
    // charge, then spring forward face first, leaving both soles planted.
    const strike=smooth(.13,.94,action)*(1-charge)
    const squash=.115*charge-.069*strike
    r.body.scale.set(1+.5*squash,1-squash,1+.5*squash+.078*strike)
    r.body.position.x=-.026*run*sin(step)
    r.body.position.y=max(.34,r.body.position.y+.073*charge-.104*run*sin(step)**2+.036*tuck)
    r.body.position.z=.108*strike-.065*charge
    if(climb===undefined)bodyTurn.x-=.17*listen+.187*run+.188*charge+.11*sin(phase)
    bodyTurn.y+=.158*run*cos(step)+.18*listen
    bodyTurn.z+=.094*listen-.036*run*sin(step)+.17*tuck
  })
  mochi(r)
  face(r,gaze)
  return r.finish(.55)
}
