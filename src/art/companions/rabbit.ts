import type { Actor } from '../contracts.ts'
import { decay, smooth } from '../math.ts'
import type { Point } from '../mesh.ts'
import { ink, Rig, sides, wash } from './rig.ts'

const { abs, cos, max, sin, sqrt } = Math

/** The lunar courier. The face stays level as the heels kick back together. */
export function rabbitArt():Actor {
  const r=new Rig('rabbit',.677,1.258)
  const trunk=r.bind!(0,0)[0]
  r.at(r.head)
  const skull=r.bind!(0,0)[0]
  const honey=wash(0xffcf2f,0xffdf41,.14,1.39)
  // Keep a single taper through the shoulders. Spread the counter-rotation
  // of the head well down the back so the chin doesn't pinch on takeoff.
  r.bind=y=>[trunk,skull,smooth(.68,1.39,y)]
  r.lathe([[.148,.001],[.174,.266,.251,-.012],[.244,.465,.423,-.012],
    [.378,.604,.536,-.005],[.564,.663,.586,.004],[.758,.659,.59,.011],
    [.987,.62,.555,.018],[1.187,.578,.514,.027],[1.35,.553,.489,.042],
    [1.456,.54,.479,.05],[1.56,.515,.454,.053],[1.678,.463,.409,.049],
    [1.79,.374,.334,.04],[1.878,.254,.229,.032],[1.926,.124,.113,.027],
    [1.94,.001,.001,.025]],honey,36)
  const puff=r.joint('puff',[0,.472,-.439],r.body)
  r.oval([0,.531,-.584],[.194,.19,.179],0xffdf55,[-.33,0,0],16)
  r.coat(0,'fur')

  const jump={launch:0,flight:0,gather:0,takeoff:0,trail:0,last:0}
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head), puffTurn=r.turn(puff)
  r.motion(({t,step,run,air,charge,carry,action})=>{
    jump.gather=run*max(0,-cos(step))**2
    jump.launch=run*smooth(.04,.934,-sin(step))
    if(air<.15)jump.takeoff=t
    // A second push when the jump lasts longer than an ordinary dash.
    const recoil=1-smooth(.018,.149,abs(t-jump.takeoff-.303))
    jump.flight=air*(.97-.566*recoil)*(1-carry)
    const drive=jump.launch+jump.flight
    const load=.36*run+.64*jump.launch+jump.flight+.42*action
    jump.trail+=(load-jump.trail)*decay(10,t-jump.last)
    jump.last=t
    const lean=.19*run+.241*jump.launch+.47*jump.flight+.14*charge
    r.body.position.y+=.118*drive+.04*charge-.096*jump.gather-.036*run*sin(step)**2
    bodyTurn.x+=lean
    bodyTurn.y+=.165*run*cos(step)
    headTurn.x-=.87*lean+.19*air+.27*charge+.04*run+.046
    headTurn.z*=.33
    r.head.position.z=.038*drive+.011*run
    r.head.position.y=.581+.136*drive-.055*jump.gather
    puffTurn.x=.56*drive-.31*jump.gather
  })

  for(const s of sides) {
    courierHeel(s)
    courierPaw(s)
    courierEar(s)
    courierEye(s)
  }

  const jaw=r.joint('mouth',[0,1.456,.536])
  const lip=r.bind!(0,0)[0], rest=jaw.position.y
  const start=r.positions.length
  r.bind=(_,v)=>[lip,skull,(2*v-1)**2]
  r.rings(16,8,(v,_,a)=>{
    const x=2*v-1, d=.012*sqrt(1-x**8)
    return [.118*x,1.456+.012*x*x+d*cos(a),.536-.017*x*x+d*sin(a)]
  },ink)
  r.coat(start,'ink')
  r.motion(({talk})=>{
    jaw.scale.y=1+1.45*talk
    jaw.position.y=rest-.009*talk
  })
  return r.finish(.79)

  function courierHeel(s:number) {
    const x=s*.326
    const foot=r.joint('boot.'+s,[x,.092,-.023],r.body.parent!)
    const heel=r.bind!(0,0)[0]
    const leg=r.positions.length
    // A long flat sole rolls up into a high instep and a plump haunch.
    // Keep the whole sole rigid without introducing a separate shoe.
    r.bind=y=>[heel,trunk,smooth(.14,.565,y)]
    r.lathe([[0,.001,.001,.086,x],[.002,.122,.203,.089,x],
      [.013,.176,.269,.086,x],[.033,.21,.302,.083,x],
      [.08,.235,.321,.076,x],[.128,.231,.304,.061,x],
      [.172,.217,.269,.02,x],[.223,.214,.236,-.036,x],
      [.268,.234,.242,-.055,x*1.037],[.318,.255,.257,-.064,x*1.063],
      [.377,.26,.259,-.063,x*1.07],[.438,.253,.252,-.058,x*1.07],
      [.556,.175,.18,-.037,x],[.643,.001,.001,-.038,x*.93]],
      (px,y)=>y<.014 ? 0xff9c90 : honey(px,y),24,1)
    r.coat(leg,'fur')
    const footTurn=r.turn(foot)
    r.motion(({step,run,air,charge})=>{
      const kick=jump.launch+jump.flight
      const reach=run*max(0,sin(step))
      foot.position.set(x+s*(.052*charge+.086*air+.04*jump.gather),
        .092+.468*jump.launch+.516*jump.flight+.092*air+.123*reach,
        -.023+.328*reach-.701*jump.launch-.791*jump.flight+.041*charge)
      footTurn.set(1.49*kick+.29*(air-jump.flight)-.276*reach,s*(.213-.14*kick),s*.125*kick)
    })
  }

  function courierPaw(s:number) {
    const arm=r.joint('arm.'+s,[s*.521,1.03,.232],r.body)
    const upper=r.bind!(0,0)[0]
    const hand=r.joint('hand.'+s,[s*.613,.739,.355],arm)
    const palm=r.bind!(0,0)[0]
    const start=r.positions.length
    r.bind=y=>[palm,upper,smooth(.701,.945,y)]
    r.lathe([[.584,.001,.001,.375,s*.59],[.599,.069,.074,.374,s*.598],
      [.65,.121,.127,.369,s*.608],[.737,.145,.149,.353,s*.616],
      [.845,.15,.156,.315,s*.617],[.972,.153,.16,.266,s*.588],
      [1.079,.145,.145,.213,s*.526],[1.167,.098,.103,.165,s*.45],
      [1.235,.001,.001,.139,s*.379]],honey,20)
    r.coat(start,'fur')
    const armTurn=r.turn(arm), handTurn=r.turn(hand)
    r.motion(({t,talk,run,air,action,punch,charge})=>{
      const reach=action*(s*punch<0 ? .19 : 1)
      const stream=(.57*run+.34*jump.launch+.96*air)*(1-action)
      armTurn.set(stream-1.31*reach-.23*talk+.21*charge,
        -s*.172*reach,s*(.022*sin(t*2+s)+.39*stream+.16*talk))
      handTurn.set(-.32*stream+.26*reach-.16*talk,0,-s*(.065+.15*talk))
    })
  }

  function courierEar(s:number) {
    const z=s*.048
    const ear=r.joint('sail.'+s,[s*.216,1.805,z])
    const base=r.bind!(0,0)[0]
    const fold=r.joint('fold.'+s,[s*.27,2.385,z],ear)
    const tip=r.bind!(0,0)[0]
    const start=r.positions.length
    // Nested contours run up the pink hollow, over the lip and around
    // the convex back. The entire lining bends with the surrounding rim.
    const bowl=[
      [0,0,-.046,0xff9289],[.056,.244,-.032,0xff958b],
      [.099,.355,.009,0xffa394],[.115,.389,.067,0xffb5a0],
      [.124,.406,.098,0xffc198],[.135,.427,.11,0xffde46],
      [.156,.478,.113,0xffe454],[.183,.532,.079,0xffdc3b],
      [.193,.56,.012,0xffd638],[.183,.534,-.068,0xffd336],
      [.144,.429,-.123,0xffd83b],[.084,.247,-.15,0xffda3e],
      [0,0,-.159,0xffdb40],
    ]
    r.bind=y=>y<2.13 ? [skull,base,smooth(1.808,2.063,y)]
      : [base,tip,smooth(2.135,2.645,y)]
    r.rings(bowl.length-1,40,(v,_,a)=>{
      const [width,height,depth]=bowl[Math.round(v*(bowl.length-1))]
      const dy=height*cos(a), dx=width*sin(a)*(1+.38*dy)
      return [s*(.274+.111*dy)+dx,2.347+dy-.075*smooth(-.414,-.56,dy),z+depth+.14*dy*dy-.11*s*dx]
    },(_,__,___,v)=>bowl[Math.round(v*(bowl.length-1))][3])
    r.coat(start,'fur')
    const earTurn=r.turn(ear), foldTurn=r.turn(fold)
    r.motion(({t,run,air,charge,carry,action})=>{
      const sweep=.23*run+.23*jump.launch+.48*jump.flight+.17*charge+.21*action
      earTurn.set(s*.084-sweep+.024*sin(2*t+s),s*.082,
        -s*(.118-.033*s+.094*(run+air)+.075*charge))
      foldTurn.x=-.34*jump.trail+.107*jump.gather
      foldTurn.z=-s*(.091*jump.trail+.071*sin(4*t+s)**11)
      earTurn.x+=(-.114-earTurn.x)*carry
      earTurn.z+=(s*.065-earTurn.z)*carry
      foldTurn.x*=1-carry
    })
  }

  function courierEye(s:number) {
    const center:Point=[s*.251,1.56,.454]
    const lid=r.joint('blink.'+s,center)
    const rim=r.bind!(0,0)[0]
    const gaze=r.joint('gaze.'+s,center,lid)
    const pupil=r.bind!(0,0)[0]
    const start=r.positions.length
    // Keep a sharp pupil boundary and a full green band at both LODs.
    const rows=[[0,.065],[.065,.057],[.096,.046],[.101,.044],
      [.127,.029],[.146,.011],[.156,-.008],[.16,-.055]]
    r.bind=(_,v)=>[pupil,rim,smooth(.43,.79,v)]
    r.rings(rows.length-1,32,(v,_,a)=>{
      const [radius,depth]=rows[Math.round(v*(rows.length-1))]
      return [center[0]+radius*sin(a),center[1]+1.027*radius*cos(a),center[2]+depth]
    },(_,y,__,v)=>v<.42 ? 0x080812 : v>.82 ? 0x509b42 : y>center[1] ? 0x78df78 : 0xb1f765)
    r.coat(start,'enamel')
    lid.rotation.set(-.32,s*.465,0,'YXZ')
    r.motion(({t,air,glance,action,run})=>{
      const blink=(1-air)*(1-action)*(1-run)*(1-smooth(.022,.101,abs(t%3.98-2.65)))
      lid.scale.y=1-.918*blink
      gaze.position.set(-.006*s+.015*glance,-.006+.011*air,-.035*blink)
    })
  }
}
