import { CatmullRomCurve3, Vector3 } from 'three'
import type { Actor } from '../contracts.ts'
import { smooth } from '../math.ts'
import { ink, Rig, sides, wash } from './rig.ts'
import { applyTurns } from './turns.ts'

const { sin, cos, max, abs } = Math
const honey=0xffcf2f, sun=0xffdf41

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
  const x=s*(front ? .488 : .539), z=front ? .853 : -.56
  const paw=r.joint((front ? 'hand.' : 'boot.')+s,[x,.16,z],r.body.parent!)
  const foot=r.bind!(0,0)[0]
  r.bind=y=>[foot,body,smooth(.32,.72,y)]
  // Roll the sole into the shoulder. Two shallow grooves scallop the
  // leading edge into three toes without separate balls or rigid nails.
  const rows=[
    [.002,.001,.001,0],[.006,.137,.182,0],[.025,.196,.243,.013],
    [.063,.231,.281,.021],[.121,.248,.31,.023],[.188,.252,.315,.012],
    [.247,.248,.307,-.01],[.307,.237,.279,-.052],[.369,.23,.253,-.104],
    [.462,.235,.242,-.164],[.564,.241,.238,-.208],[.655,.206,.194,-.241],
    [.723,.134,.134,-.265],[.764,.001,.001,-.29],
  ]
  const start=r.positions.length
  r.rings(rows.length-1,front ? 40 : 20,(v,_,a)=>{
    const [y,w,d,offset]=rows[Math.round(v*(rows.length-1))]
    const forward=cos(a)
    const groove=max(0,forward)**4*(1-cos(10*a))*.5
    const toe=groove*smooth(.005,.104,y)*smooth(.325,.186,y)
    return [x*(1-.22*smooth(.302,.696,y))+w*sin(a)*(front ? 1 : .93),y-.03*toe,
      z+(front ? offset*.84 : -.25*offset)+(d*forward-.064*toe)*(front ? 1 : .82)]
  },wash(honey,sun,.02,.27))
  r.coat(start,'fur')

  const diagonal=front ? s : -s
  const shoulder=new Vector3(x,.601,z-.251)
  const offset=new Vector3(),up=new Vector3(0,1,0)
  const pawTurn=r.turn(paw,'YXZ'), bodyTurn=r.turn(r.body), swipe=[pawTurn]
  r.motion(({run,step,action,punch,air,climb,talk,turntable})=>{
    const lift=max(0,diagonal*sin(step))*run
    const strike=front && s*punch>=0 ? action : 0
    const creep=front && s>0 ? beat.reach : 0
    const curl=front && s>0 ? .107*beat.lean+.135*talk : 0
    const sweep=1.13*strike+.46*creep+(front ? .45*air : 0)
    // Swing the entire paw around the shoulder, keeping its length fixed.
    // The combat ribbons carry the slash past the end of the toes.
    pawTurn.set(-sweep+.17*lift+curl,-s*(.31*strike+.24*creep),0)
    applyTurns(swipe)
    offset.set(0,-.441,.251).applyQuaternion(paw.quaternion)
    paw.position.copy(shoulder).add(offset)
    paw.position.y+=.133*lift+curl+.098*air
    paw.position.z-=diagonal*cos(step)*run*(front ? .162 : .116)
    paw.position.z+=air*(front ? .121 : -.105)
    if(front && turntable)paw.position.z-=.30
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
  const x=s*.34,y=1.364,z=.773
  const lid=r.joint('blink.'+s,[x,y,z])
  const rim=r.bind!(0,0)[0]
  const gaze=r.joint('gaze.'+s,[x,y,z],lid)
  const pupil=r.bind!(0,0)[0]
  const eye=r.positions.length
  const bands=[[0,.07],[.062,.065],[.111,.052],[.116,.05],
    [.121,.048],[.158,.032],[.179,.012],[.183,-.009],[.178,-.037],[.15,-.091]]
  r.bind=(_,v)=>[pupil,rim,smooth(.43,.76,v)]
  r.rings(bands.length-1,32,(v,_,a)=>{
    const [w,d]=bands[Math.round(v*(bands.length-1))]
    return [x+w*sin(a),y+1.04*w*cos(a),z+d]
  },(_,py,__,v)=>v<.4 ? 0x080b10 : v>.74 ? 0x59be50 : py>y ? 0x71ed80 : 0xb2fa58)
  r.coat(eye,'enamel')
  lid.rotation.set(-.514,s*.354,0,'YXZ')
  r.motion(({t,climb})=>{
    const blink=1-smooth(.035,.141,abs(t%4-3.13))
    lid.scale.y=(1-.946*blink)*(1-.07*beat.lean+.075*beat.startle)
    gaze.position.set(-s*.005+.011*beat.glance,climb!==undefined ? .012 : .003,-.033*blink)
    gaze.scale.set(1+.07*beat.startle,1+.07*beat.startle,1)
  })
}

function catMouth(r:Rig) {
  const y=1.178,z=.885
  const jaw=r.joint('mouth',[0,y,z])
  const mouth=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  const start=r.positions.length
  r.bind=(_,v)=>[mouth,head,(2*v-1)**2]
  r.rings(16,8,(v,_,a)=>{
    const u=2*v-1,d=.015*Math.sqrt(1-u**10)
    return [.149*u,y+.009*u*u+d*cos(a),z-.019*u*u+d*sin(a)]
  },ink)
  r.coat(start,'ink')
  r.motion(({talk})=>{jaw.scale.y=1+2.3*talk})
}

/** Wide folded ears with a recessed peach lining and a rolled golden rim. */
function catEar(r:Rig,s:number,beat:Beat) {
  const ear=r.joint('point.'+s,[s*.514,1.511,.28])
  const start=r.positions.length
  const folds=[[0,.427,0xff9762],[.52,.459,0xffad72],[.68,.476,0xffbf81],
    [.74,.483,sun],[.89,.46,sun],[1,.391,sun],[.97,.284,honey],[.74,.207,honey],[0,.159,honey]]
  r.rings(folds.length-1,28,(v,_,a)=>{
    const [size,d]=folds[Math.round(v*(folds.length-1))]
    const up=cos(a)*size,side=sin(a)*size
    return [s*(.538+.091*up)+.221*side*(1-.61*up),
      1.605+.212*up+.015*up*up,d-.052*up-s*.046*side]
  },(_,__,___,v)=>folds[Math.round(v*(folds.length-1))][2])
  r.coat(start,'fur')
  const earTurn=r.turn(ear)
  r.motion(({t,action,run})=>{
    earTurn.z=s*(.083*sin(t*4+s)**11-.15*action-.102*beat.lean+.148*beat.startle)
    earTurn.x=-.21*run-.18*action-.132*beat.lean
  })
}

function catTail(r:Rig,beat:Beat) {
  const tail=r.joint('balance',[0,.557,-.895],r.body)
  const base=r.bind!(0,0)[0]
  const brush=r.joint('plume',[-.958,.572,-1.267],tail)
  const tip=r.bind!(0,0)[0]
  r.bind=(_,v)=>[base,tip,smooth(.33,.83,v)]
  const start=r.positions.length
  const spline=new CatmullRomCurve3([
    new Vector3(0,.557,-.895),new Vector3(-.254,.466,-1.173),new Vector3(-.681,.444,-1.312),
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
  r.motion(({t,run,air,action,turntable})=>{
    tailTurn.set(.084*air,.072*sin(t*2)+.08*action,.038*cos(t*2.3)-.174*beat.startle)
    if(turntable){
      tailTurn.z-=1.33
      tailTurn.y-=.38
    }
    brushTurn.set(.096*sin(t*2-.85),.132*sin(t*2-.68),
      -.088*cos(t*2.3-.61)+.16*run+.39*beat.startle)
  })
}

/** The loaf, cheek pads and low, broad crown share one uninterrupted skin. */
export function catArt():Actor {
  const r=new Rig('cat',.656,1.015)
  const beat=catStalk(r)
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  r.bind=y=>[body,head,smooth(.699,1.173,y)]
  r.lathe([[.052,.001,.001,.026],[.079,.439,.575,.009],[.158,.673,.863,-.04],
    [.318,.857,1.002,-.068],[.552,.913,1.069,-.079],[.773,.905,1.053,-.08],
    [.968,.885,.982,-.048],[1.112,.862,.859,.036],[1.227,.836,.742,.116],
    [1.318,.807,.657,.171],[1.394,.765,.571,.219],[1.52,.662,.424,.273],
    [1.61,.513,.302,.296],[1.665,.31,.181,.301],[1.686,.118,.082,.301],
    [1.691,.001,.001,.3]],wash(honey,sun,.11,1.23),40)
  r.coat(0,'fur')
  catTail(r,beat)
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head)
  r.motion(({run,action,step,climb})=>{
    r.body.position.y=max(.641,r.body.position.y-.073*run*sin(step)**2-.025*beat.lean)
    const pitch=.053*beat.lean-.045*run
    bodyTurn.x=Math.min(.129,.58*bodyTurn.x+pitch)
    r.head.position.set(-.057*beat.lean,.359-.075*beat.lean+.044*beat.startle,.086*beat.lean+.044*action)
    headTurn.x-=pitch+.105+.054*beat.startle
    headTurn.z+=.036-.192*beat.lean+.137*beat.startle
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
