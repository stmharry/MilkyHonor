import type { Actor } from '../contracts.ts'
import { smooth } from '../math.ts'
import type { Point } from '../mesh.ts'
import { ink, Rig, sides, wash } from './rig.ts'

const { sin, cos, sqrt, PI, max, min } = Math
const yellow=0xffcf2f, sun=0xffdf41, olive=0x68694e
const glaze=wash(yellow,sun,.36,1.22)

function mug(r:Rig) {
  // One wall from the rounded seat, over the rolled lip, into the bowl.
  const wall=[
    [.001,.325],[.29,.325],[.403,.339],[.505,.377],[.584,.438],
    [.642,.523],[.674,.61],[.689,.706],[.692,.8],[.688,.9],
    [.684,1],[.68,1.1],[.676,1.2],[.672,1.3],[.668,1.4],[.664,1.5],
    [.664,1.567],[.674,1.605],[.699,1.643],[.704,1.679],
    [.69,1.712],[.661,1.733],[.628,1.738],[.596,1.725],
    [.575,1.698],[.572,1.652],[.57,1.57],[.525,1.525],[.001,1.525],
  ]
  const start=r.positions.length
  r.rings(wall.length-1,40,(v,_,a)=>{
    const [rad,y]=wall[Math.round(v*(wall.length-1))]
    return [rad*sin(a),y,rad*cos(a)]
  },(x,y,_,v)=>v>.84 ? 0xe8a22f : y>1.722 ? 0xffed81 : glaze(x,y))
  r.motif(start,0xffefbf,(x,y,z)=>max(.04-z,Math.hypot(x/.443,(y-.655)/.275)-1))

  // A pulled loop, swept back enough to clear the hand during a flourish.
  const path=[
    [.544,1.49,.14],[.67,1.509,.127],[.792,1.541,.112],[.914,1.552,.105],
    [1.02,1.526,.101],[1.108,1.458,.1],[1.15,1.36,.099],[1.15,1.251,.097],
    [1.115,1.146,.095],[1.053,1.044,.094],[.971,.952,.094],[.881,.877,.1],
    [.776,.818,.11],[.669,.786,.13],[.531,.756,.143],
  ]
  r.rings(path.length-1,16,(v,_,a)=>{
    const i=Math.round(v*(path.length-1)), [x,y,d]=path[i]
    const [px,py]=path[max(0,i-1)], [nx,ny]=path[min(i+1,path.length-1)]
    const offset=d*cos(a)/Math.hypot(nx-px,ny-py)
    return [x-(ny-py)*offset,y+(nx-px)*offset,-.163-.4*(x-.53)+d*sin(a)]
  },glaze)
}

function infusion(r:Rig) {
  const brew=r.joint('brew',[0,1.654,0])
  const start=r.positions.length
  r.lathe([[1.603,.588],[1.658,.588],[1.653,.553],[1.652,.504],[1.654,.41],[1.654,.001]],
    (_x,_y,_z,v)=>v<.5 ? 0x52202a : 0x792f19,40,1)
  for(const s of sides) {
    r.oval([s*.457,1.657,-s*.088],[.027,.01,.123],0xffca75,[0,-.18,0],10)
    r.oval([s*.398,1.657,-s*.245],[.022,.011,.032],0xffdf9a,undefined,8)
  }
  r.coat(start,'glass')

  // Two folded blades share a stem. Their raised veins catch the light
  // as the tea spins, even when only the top of the mug is visible.
  for(const s of sides){
    const angle=s>0?2.29:-2.05, length=s>0?.481:.411
    const dx=sin(angle), dz=cos(angle)
    r.rings(10,12,(v,_,a)=>{
      const w=sin(PI*v)**.84, side=.133*w*sin(a)
      return [dx*v*length-dz*side,1.664+.035*w*cos(a)+.044*v*v,
        .148+dz*v*length+dx*side]
    },(_x,_y,_z,_v,u)=>u===0?0xdafa67:u<.5?0x68c534:0x9fe538)
  }
  r.oval([.008,1.666,.17],[.02,.012,.057],0x96ce35,[0,.26,0],10)
  const steam=r.joint('steam',[-.296,1.654,-.301])
  r.lathe([[1.634,.012,.009,-.301,-.296],[1.755,.047,.034,-.321,-.355],
    [1.86,.056,.04,-.343,-.268],[1.969,.042,.031,-.355,-.211],
    [2.058,.023,.02,-.376,-.284],[2.157,.001,.001,-.364,-.246]],
    wash(0xffce72,0xfff8d8,1.7,.29),12,3)

  const brewTurn=r.turn(brew,'XZY'), steamTurn=r.turn(steam), bodyTurn=r.turn(r.body)
  r.motion(({t,talk,run,step,action,charge,climb})=>{
    const beat=3.8*t, sway=(1-run)*(1-action)
    bodyTurn.z+=.076*sin(beat)*sway-.12*charge+.215*action
    bodyTurn.y=.55*bodyTurn.y+.135*cos(beat)*sway+.206*action
    if(climb===undefined)bodyTurn.x+=-.014-.16*run+.068*talk+.092*action
    brewTurn.set(-.039*Math.tanh(4*bodyTurn.x),.46*sin(.89*t)+PI*action,
      -.034*Math.tanh(4*bodyTurn.z))
    steamTurn.set(-bodyTurn.x-.42*run,.45*sin(3*t),
      .22*sin(t*4)+.18*run*cos(step)-bodyTurn.z)
    steam.scale.y=.94+.084*sin(3*t)+.22*action-.39*charge
  })
}

function laugh(r:Rig) {
  // Wrap the expression around the straight part of the cup wall.
  const front=(x:number,y:number)=>sqrt((.724-.04*y)**2-x*x)
  const eyes=r.positions.length
  for(const s of sides){
    r.joint('blink.'+s,[s*.294,1.413,.6])
    r.rings(16,8,(v,_,a)=>{
      const k=-cos(PI*v), x=s*.294+.156*k
      const d=.042*sin(PI*v)**.66, y=1.482-.101*k*k-.01*k*s-d*sin(a)
      return [x,y,front(x,y)+.009+.74*d*cos(a)]
    },ink,{rows:10})
    r.oval([s*.474,1.267,.476],[.104,.049,.019],0xff9271,[0,s*.783,0],12)
  }
  r.coat(eyes,'ink')

  const mouth=r.positions.length
  const smile=r.joint('mouth',[0,1.25,.674])
  // Cross sections run from corner to corner. The arcs share curvature
  // so the teeth and tongue stay inset when the jaw stretches.
  function arc(width:number,top:number,bottom:number,rise:number,depth:number,color:number){
    r.rings(20,8,(v,_,a)=>{
      const k=-cos(PI*v), x=width*k, w=sin(PI*v)
      const y=top+rise*k*k-(top-bottom)*w**1.42*(1+sin(a))*.5
      return [x,y,front(x,y)+depth+.013*w*cos(a)]
    },color,{rows:12})
  }
  arc(.371,1.247,.924,.062,.009,ink)
  arc(.328,1.224,.953,.047,.018,0x6d1b32)
  arc(.268,1.219,1.132,.021,.029,0xfff9de)
  arc(.201,1.085,.959,-.042,.03,0xff6475)
  r.coat(mouth,'ink')
  r.motion(({talk,action,charge})=>{
    smile.scale.y=1+.077*talk+.062*action-.21*charge
  })
}

function arm(r:Rig,s:number){
  const shoulder:Point=[s*.555,1.021,.209], palm:Point=[s*.773,.62,.493]
  const arm=r.joint('arm.'+s,shoulder), upper=r.bind!(0,0)[0]
  const hand=r.joint('hand.'+s,palm,arm), lower=r.bind!(0,0)[0]
  r.bind=y=>[lower,upper,smooth(.605,.766,y)]
  // Carry the shoulder contour through the heel of the hand.
  r.lathe([[.488,.001,.001,.533,s*.77],[.513,.09,.059,.525,s*.773],
    [.573,.142,.103,.502,s*.776],[.639,.132,.114,.473,s*.781],
    [.711,.134,.13,.409,s*.792],[.808,.147,.152,.336,s*.777],
    [.915,.165,.164,.274,s*.724],[1.005,.171,.168,.23,s*.642],
    [1.092,.124,.122,.2,s*.564],[1.129,.001,.001,.19,s*.508]],
    wash(olive,yellow,.614,.124),14)
  r.at(hand)
  for(const d of [-1,0,1]){
    r.oval([s*(.778+d*.097),.474+.026*d*d,.547],[.056,.116,.055],
      olive,[-.318,0,s*.213*d],10)
  }
  r.oval([s*.642,.569,.56],[.064,.099,.061],olive,[-.39,0,-s*.76],10)
  const armTurn=r.turn(arm,'ZYX'), handTurn=r.turn(hand)
  r.motion(({t,talk,run,step,charge,action,air})=>{
    const reach=s*sin(t*3.8)*(1-run)*(1-charge)
    const lead=s<0?1:.53
    // Gather both palms against the belly, then throw the leading hand high.
    const gather=charge*(1-action)
    const swing=.41*s*run*cos(step)-.21*talk-.104*reach
    armTurn.set(swing*(1-action)*(1-charge)-lead*action-.68*gather,
      s*(.1*run-.924*gather),s*(.064*reach+.69*air+.85*lead*action))
    handTurn.set(-.12*reach-.26*action,0,s*(.1*reach+.38*action))
  })
}

function foot(r:Rig,s:number){
  const x=.254*s
  const leg=r.joint('leg.'+s,[x,.462,0],r.body.parent!), upper=r.bind!(0,0)[0]
  const foot=r.joint('boot.'+s,[x,.123,.045],leg), lower=r.bind!(0,0)[0]
  r.bind=y=>[lower,upper,smooth(.122,.436,y)]
  r.lathe([[.005,.001,.001,.089,x],[.016,.131,.164,.09,x],
    [.066,.172,.231,.089,x],[.128,.166,.217,.075,x],
    [.194,.145,.157,.018,x],[.255,.148,.149,0,x],
    [.363,.165,.165,0,x],[.46,.17,.161,0,x],[.507,.084,.08,0,x]],
    wash(olive,yellow,.153,.1),14)
  r.at(foot)
  for(const d of [-1,0,1]){
    r.oval([x+s*(.048+d*.124),.069,.297-.032*d*d],[.076,.069,.165],
      olive,[.018,s*(.144+d*.298),0],16)
  }
  const footTurn=r.turn(foot)
  r.motion(({run,step,air,charge})=>{
    const lift=max(0,-s*sin(step))*run, reach=s*cos(step)*run
    foot.position.set(0,-.339+.132*lift+air*(.116-.032*s),
      .045+.192*reach+air*(s*.218+.035))
    footTurn.x=.23*lift*(-reach+.26)+.19*air
    footTurn.y=s*(.128*charge+.137*lift)
  })
}

export function teaArt():Actor {
  const r=new Rig('tea',.55)
  mug(r)
  infusion(r)
  laugh(r)
  for(const s of sides){
    arm(r,s)
    foot(r,s)
  }
  return r.finish(.71)
}
