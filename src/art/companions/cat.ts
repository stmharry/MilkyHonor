import { CatmullRomCurve3, Vector3 } from 'three'
import type { Actor } from '../contracts.ts'
import { smooth } from '../math.ts'
import { ink, Rig, sides, wash } from './rig.ts'
import { applyTurns } from './turns.ts'

const { sin, cos, max, abs } = Math
const honey=0xffbe32, sun=0xffdc48

/** A glance, one creeping paw, then the little startled hop. */
function catStalk(r:Rig) {
  const beat={lean:0,reach:0,startle:0,glance:0}
  r.motion(({t,air,action,run,charge,climb,talk})=>{
    const idle=climb===undefined ? (1-air-run)*(1-action)*(1-charge)*smooth(.11,0,talk) : 0
    const phase=t%4
    beat.glance=2*(smooth(1.5,1.61,phase)-smooth(3.23,3.43,phase))-1
    beat.lean=idle*(smooth(1.64,1.99,phase)-smooth(2.53,2.78,phase))
    beat.reach=idle*(smooth(2.04,2.2,phase)-smooth(2.62,3,phase))
    beat.startle=idle*(smooth(2.38,2.49,phase)-smooth(2.66,2.93,phase))
  })
  return beat
}
type Beat=ReturnType<typeof catStalk>

function catPaw(r:Rig,s:number,front:boolean,beat:Beat) {
  r.at(r.body)
  const body=r.bind!(0,0)[0]
  const x=s*(front ? .444 : .516), z=front ? .756 : -.582
  const paw=r.joint((front ? 'hand.' : 'boot.')+s,[x,.16,z],r.body.parent!)
  const foot=r.bind!(0,0)[0]
  r.bind=y=>[foot,body,smooth(.32,.72,y)]
  // A low metacarpal arches back into the shoulder. Furrows on the
  // leading edge part the three pads without splitting the sole.
  const rows=[
    [.002,.001,.001,0],[.006,.121,.18,0],[.022,.174,.232,.013],
    [.049,.205,.263,.023],[.084,.22,.279,.031],[.124,.22,.28,.024],
    [.151,.207,.271,-.003],[.176,.183,.246,-.055],[.192,.153,.205,-.15],
    [.206,.133,.163,-.256],[.296,.139,.157,-.316],[.449,.164,.165,-.277],
    [.581,.131,.123,-.285],[.682,.001,.001,-.306],
  ]
  const start=r.positions.length
  r.rings(rows.length-1,front ? 40 : 20,(v,_,a)=>{
    const [y,w,d,offset]=rows[Math.round(v*(rows.length-1))]
    const forward=cos(a)
    const groove=max(0,forward)**3*(1-cos(10*a))*.5
    const toe=groove*smooth(.004,.069,y)*smooth(.191,.12,y)
    return [x*(1-.18*smooth(.124,.266,y))+w*sin(a)*(front ? 1 : .87),y-.039*toe,
      z+(front ? offset : -.25*offset)+(d*forward-.082*toe)*(front ? 1 : .88)]
  },wash(honey,sun,.02,.36))
  r.coat(start,'fur')

  const diagonal=front ? s : -s
  const shoulder=new Vector3(x,.601,z-.251)
  const offset=new Vector3(),up=new Vector3(0,1,0)
  const pawTurn=r.turn(paw,'YXZ'), bodyTurn=r.turn(r.body), swipe=[pawTurn]
  r.motion(({run,step,action,punch,air,climb,talk})=>{
    const lift=max(0,diagonal*sin(step))*run
    const strike=front && s*punch>=0 ? action : 0
    const creep=front && s>0 ? beat.reach : 0
    const curl=front && s>0 ? .135*talk : 0
    const sweep=1.13*strike+(front ? .45*air : 0)
    // Swing the entire paw around the shoulder, keeping its length fixed.
    // The combat ribbons carry the slash past the end of the toes.
    pawTurn.set(-sweep+.17*lift+curl,-s*(.31*strike+.08*creep),0)
    applyTurns(swipe)
    offset.set(0,-.441,.251).applyQuaternion(paw.quaternion)
    paw.position.copy(shoulder).add(offset)
    paw.position.y+=.133*lift+curl+.098*air
    paw.position.z-=diagonal*cos(step)*run*(front ? .162 : .116)
    // Stalk with a sliding step. Only lift the pads for a swipe or a leap.
    paw.position.z+=air*(front ? .121 : -.105)+.083*creep
    if(action) {
      const yaw=bodyTurn.y*action
      paw.position.applyAxisAngle(up,yaw)
      pawTurn.y+=yaw
    }
    if(climb!==undefined) {
      const grip=diagonal*sin(climb)
      paw.position.set(x,(front ? .805 : .31)+.148*grip,front ? .91 : -.239)
      pawTurn.x=front ? -.99 : -.31
    }
  })
}

function catEye(r:Rig,s:number,beat:Beat) {
  const x=s*.274,y=1.32,z=.83
  const lid=r.joint('blink.'+s,[x,y,z])
  const rim=r.bind!(0,0)[0]
  const gaze=r.joint('gaze.'+s,[x,y,z],lid)
  const pupil=r.bind!(0,0)[0]
  const eye=r.positions.length
  const bands=[[0,.058],[.033,.054],[.058,.043],[.071,.032],[.076,.026],
    [.079,.022],[.083,.012],[.084,0],[.079,-.022],[.061,-.044]]
  // Align each dark bead and the blink plane with the rounded cheek.
  lid.rotation.set(-.248,s*.46,0,'YXZ')
  const p=new Vector3()
  r.bind=(_,v)=>[pupil,rim,smooth(.34,.71,v)]
  r.rings(bands.length-1,32,(v,_,a)=>{
    const [w,d]=bands[Math.round(v*(bands.length-1))]
    p.set(w*sin(a),1.04*w*cos(a),d).applyQuaternion(lid.quaternion)
    return [x+p.x,y+p.y,z+p.z]
  },(_,__,___,v)=>v<.54 ? 0x07090a : 0x193829)
  r.coat(eye,'enamel')
  r.motion(({t,climb})=>{
    const blink=1-smooth(.035,.141,abs(t%4-3.13))
    lid.scale.y=(1-.946*blink)*(1-.07*beat.lean+.075*beat.startle)
    gaze.position.set(-s*.003+.005*beat.glance,climb!==undefined ? .007 : .001,-.028*blink)
    gaze.scale.set(1+.07*beat.startle,1+.07*beat.startle,1)
  })
}

function catMouth(r:Rig) {
  const y=1.124,z=.904
  const jaw=r.joint('mouth',[0,y,z])
  const mouth=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  const start=r.positions.length
  r.bind=(_,v)=>[mouth,head,(2*v-1)**2]
  r.rings(16,8,(v,_,a)=>{
    const u=2*v-1,d=.012*Math.sqrt(1-u**8)
    return [.113*u,y+.017*u*u+.004*(1-u*u)**9+d*cos(a),z-.015*u*u+d*sin(a)]
  },ink)
  r.coat(start,'ink')
  r.motion(({talk})=>{jaw.scale.y=1+2.3*talk})
}

/** Short upright ears with a golden lip around a recessed honey cup. */
function catEar(r:Rig,s:number,beat:Beat) {
  const ear=r.joint('point.'+s,[s*.335,1.49,.404])
  const start=r.positions.length
  const folds=[[0,.478,0xd78516],[.47,.508,0xed9f18],[.64,.527,0xffb828],
    [.74,.533,sun],[.89,.513,sun],[1,.454,sun],[.97,.379,honey],[.74,.306,honey],[0,.264,honey]]
  r.rings(folds.length-1,28,(v,_,a)=>{
    const [size,d]=folds[Math.round(v*(folds.length-1))]
    const up=cos(a)*size,side=sin(a)*size
    return [s*(.344+.061*up)+.152*side*(1-.78*up),
      1.568+.214*up,d-.058*up-s*.035*side]
  },(_,__,___,v)=>folds[Math.round(v*(folds.length-1))][2])
  r.coat(start,'fur')
  const earTurn=r.turn(ear)
  r.motion(({t,action,run})=>{
    earTurn.z=s*(.083*sin(t*4+s)**11-.15*action-.102*beat.lean+.148*beat.startle)
    earTurn.x=-.21*run-.18*action-.132*beat.lean
  })
}

function catTail(r:Rig,beat:Beat) {
  const tail=r.joint('balance',[0,.557,-.795],r.body)
  const base=r.bind!(0,0)[0]
  const brush=r.joint('plume',[-.958,.572,-1.267],tail)
  const tip=r.bind!(0,0)[0]
  r.bind=(_,v)=>[base,tip,smooth(.33,.83,v)]
  const start=r.positions.length
  const spline=new CatmullRomCurve3([
    new Vector3(0,.557,-.795),new Vector3(-.254,.466,-1.173),new Vector3(-.681,.444,-1.312),
    new Vector3(-.958,.572,-1.267),new Vector3(-1.101,.864,-1.186),
    new Vector3(-1.036,1.098,-1.096),new Vector3(-.834,1.183,-1.044),
  ])
  const rows=32,centers=spline.getSpacedPoints(rows)
  const {normals,binormals}=spline.computeFrenetFrames(rows,false)
  const p=new Vector3()
  r.rings(rows,16,(v,_,a)=>{
    const i=Math.round(v*rows)
    const radius=.153*(1-.22*v*v)*Math.sqrt(1-v**22)
    p.copy(centers[i]).addScaledVector(normals[i],radius*cos(a))
      .addScaledVector(binormals[i],radius*sin(a))
    return [p.x,p.y,p.z]
  },wash(honey,sun,.48,.62))
  r.coat(start,'fur')
  const tailTurn=r.turn(tail), brushTurn=r.turn(brush)
  r.motion(({t,run,air,action})=>{
    // Curl against the haunch when resting, then unfurl for balance.
    const curl=(1-run-air)*(1-.52*action)*(1-.17*beat.startle)
    tailTurn.set(.835*curl+.084*air,1.098*curl+(.072-.054*curl)*sin(t*2)+.08*action,
      -.315*curl+.025*cos(t*2.3)-.174*beat.startle)
    brushTurn.set(-.139*curl+.05*sin(t*2-.85),.045*curl+.066*sin(t*2-.68),
      .92*curl-.048*cos(t*2.3-.61)+.16*run+.39*beat.startle)
  })
}

/** Seat the round cheeks just above a low, gently sloping back. */
export function catArt():Actor {
  const r=new Rig('cat',.656,1.015)
  const beat=catStalk(r)
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  r.bind=y=>[body,head,smooth(.274,1.108,y)]
  r.lathe([[.048,.001,.001,-.071],[.064,.395,.482,-.073],[.114,.621,.778,-.079],
    [.233,.751,.945,-.089],[.43,.808,1.009,-.096],[.625,.79,.998,-.098],
    [.767,.735,.936,-.079],[.878,.65,.876,-.05],[.954,.564,.808,.008],
    [1.013,.518,.73,.109],[1.068,.51,.665,.207],[1.133,.524,.598,.305],
    [1.206,.53,.531,.382],[1.265,.521,.481,.429],
    [1.32,.508,.456,.445],[1.42,.467,.409,.445],[1.506,.386,.337,.442],
    [1.567,.269,.24,.44],[1.602,.148,.13,.44],[1.616,.001,.001,.44]],
    wash(honey,sun,.091,1.24),40,2,{rows:30})
  r.coat(0,'fur')
  catTail(r,beat)
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head,'YXZ')
  r.motion(({run,action,air,step,climb})=>{
    r.body.position.y=max(.641,r.body.position.y-.073*run*sin(step)**2-.025*beat.lean)
    const pitch=.053*beat.lean-.045*run
    bodyTurn.x=Math.min(.129,.58*bodyTurn.x+pitch)
    r.head.position.set(-.057*beat.lean,.359-.075*beat.lean+.044*beat.startle,.086*beat.lean+.044*action)
    headTurn.x-=pitch+.105+.054*beat.startle
    // Keep the questioning tilt across a complete idle cycle, including
    // the stalk. Ease it away for a sprint, leap or swipe.
    const tilt=(1-run-air)*(1-action)
    headTurn.z=tilt*(.245-.003*beat.lean+.016*beat.startle-bodyTurn.z)+.135*headTurn.z
    headTurn.y+=.077*beat.lean
    if(climb!==undefined){
      bodyTurn.x=-.291
      bodyTurn.y=.14*cos(climb)
      headTurn.x=-.16
      headTurn.z=.102*sin(climb+.56)
    }
  })
  for(const s of sides) {
    catPaw(r,s,false,beat)
    catPaw(r,s,true,beat)
    catEar(r,s,beat)
    catEye(r,s,beat)
  }
  catMouth(r)
  return r.finish(.76)
}
