import { smooth, TAU } from '../math.ts'
import type { Actor } from '../contracts.ts'
import { ink, Rig, sides, wash } from './rig.ts'

const { abs, cos, max, sin } = Math

// Cubic B-spline controls in bind space, from the flat sole up through
// the doubled-back point. Extrapolate the end controls to close both poles.
const profile = [
  [0,-.47,0,0],[0,0,0,0],[0,.47,0,0],[.01,.707,0,0],
  [.075,.851,0,0],[.174,.912,0,0],[.26,.896,.006,0],
  [.34,.874,.015,0],[.42,.839,.022,0],[.50,.815,.023,0],
  [.58,.793,.02,0],[.66,.77,.012,0],[.74,.74,.003,0],
  [.82,.716,-.007,0],[.9,.682,-.014,0],[.98,.631,-.018,.008],
  [1.06,.58,-.02,.016],[1.14,.572,-.02,.02],[1.22,.566,-.02,.02],
  [1.3,.538,-.02,.018],[1.38,.48,-.031,-.008],[1.46,.393,-.074,-.008],
  [1.53,.322,-.125,.009],[1.61,.251,-.158,.015],[1.688,.193,-.117,-.018],
  [1.766,.145,.012,-.072],[1.845,.098,.13,-.116],[1.926,.048,.134,-.144],
  [1.957,0,.092,-.152],[1.988,-.048,.05,-.16],
]
const samples=3, rows=(profile.length-3)*samples
const sections=Array.from({length:rows+1},(_,row)=>{
  const i=Math.min(profile.length-4,Math.floor(row/samples)), f=row/samples-i
  return profile[i].map((p,k)=>((1-f)**3*p+(4-6*f*f+3*f**3)*profile[i+1][k]
    +(1+3*f+3*f*f-3*f**3)*profile[i+2][k]+f**3*profile[i+3][k])/6)
})

function face(r:Rig) {
  // Seat the eyes on the slope of the last turn, looking slightly up.
  const green=wash(0x9bfa55,0x51e69a,1.14,.24)
  for(const s of sides){
    const x=s*.217-.02, y=1.272, z=.454
    const start=r.positions.length
    const lid=r.joint('blink.'+s,[x,y,z])
    const rim=r.bind!(0,0)[0]
    const gaze=r.joint('gaze.'+s,[x,y,z],lid)
    const pupil=r.bind!(0,0)[0]
    r.bind=(_,v)=>[pupil,rim,smooth(.32,.62,v)]
    // A shallow, continuous lens with a hard pupil boundary. The outer
    // edge returns into the shell even on the reduced triangle list.
    const lens=[
      [0,.07],[.42,.064],[.69,.051],[.707,.05],[.88,.034],
      [.98,.023],[1,.012],[1.007,-.02],[.865,-.053],[0,-.082],
    ]
    const row=(v:number)=>Math.round(v*(lens.length-1))
    r.rings(lens.length-1,32,(v,_,a)=>{
      const [radius,depth]=lens[row(v)]
      return [x+.145*radius*sin(a),y+.151*radius*cos(a),z+depth]
    },(px,py,_,v)=>row(v)<3?0x070912:row(v)>5?0x33894c:green(px,py))
    r.coat(start,'ink')
    const lidTurn=r.turn(lid,'YXZ')
    r.motion(({t,glance})=>{
      lidTurn.set(-.364,s*.28,0)
      lid.scale.y=.07+.93*smooth(.019,.091,abs(t%4.67-3.19))
      gaze.position.set(.009*glance-.007*s,-.009,0)
    })
  }

  const lip=r.positions.length
  const smile=r.joint('mouth',[-.02,1.136,.542])
  r.rings(16,10,(v,_,a)=>{
    const k=2*v-1, w=.017*Math.sqrt(1-k**8)
    return [-.02+.099*k,1.136+.004*k*k-w*sin(a),.542-.008*k*k+w*cos(a)]
  },ink)
  r.coat(lip,'ink')
  r.motion(({talk})=>{smile.scale.y=1+1.4*talk})
}

export function tricksterArt():Actor {
  const r=new Rig('trickster',.344)
  const body=r.bind!(0,0)[0]
  const base=r.joint('base',[0,0,0],r.body.parent!)
  const sole=r.bind!(0,0)[0]
  // The underside peels up on alternating sides to shuffle forward.
  const feet=sides.map(s=>{
    const foot=r.joint('boot.'+s,[s*.28,0,0],base)
    r.motion(({step,run})=>{
      const lift=max(0,s*sin(step))*run
      foot.position.set(s*.28,.043*lift,-s*.056*run*cos(step))
    })
    return r.bind!(0,0)[0]
  })
  const curl=r.joint('swirl',[-.14,1.54,.01])
  const tip=r.bind!(0,0)[0]
  let lateral=0, fold=0
  r.bind=y=>{
    if(y<.046){
      const peel=smooth(.03,.36,abs(lateral))*smooth(.046,.017,y)
      return [feet[lateral<0?0:1],sole,1-peel]
    }
    return y<.67?[body,sole,smooth(.67,.046,y)]:[body,tip,smooth(1.44,1.74,y)]
  }
  const gold=wash(0xffcf2f,0xffdf41,.06,1.56)
  const start=r.positions.length
  r.rings(rows,48,(v,_,a)=>{
    const [y,outer,x,z]=sections[Math.round(v*rows)]
    // One helical crease separates all four turns. Draw more of the
    // cross sections into the valley, then let it close below the face.
    const phase=TAU*(y-.34)/.316-a+.28*sin(a)
    const depth=smooth(.147,.317,y)*smooth(1.165,.99,y)
    const wave=.5+.5*cos(phase)
    fold=depth*wave*(.65+.35*wave)
    const radius=outer-.147*fold
    lateral=x+radius*sin(a)
    return [lateral,y-.017*depth*sin(phase),z+.91*radius*cos(a)]
  },(x,y)=>gold(x,y).multiplyScalar(1-.14*fold))
  r.coat(start,'shell')
  face(r)

  const curlTurn=r.turn(curl), bodyTurn=r.turn(r.body), baseTurn=r.turn(base)
  r.motion(({t,step,run,action,charge,air,climb})=>{
    const snap=smooth(.08,.89,action)*(1-.36*charge)
    const push=run*sin(step)
    const stretch=.145*snap-.172*charge+.043*air-.038*push*push
    const width=1/Math.sqrt(1+stretch)
    r.body.scale.set(width,1+stretch,width)
    r.body.position.x=.068*push-.072*snap
    r.body.position.y+=.075*charge-.13*push*push+.048*snap
    if(climb===undefined){
      bodyTurn.x=.72*bodyTurn.x-.082*run-.104*charge-.064*action
      bodyTurn.z=.018*sin(t*1.8)+.057*push-.077*charge+.144*snap
    }
    baseTurn.y=.53*bodyTurn.y+.142*run*cos(step-.62)
    curlTurn.set(.16*run*sin(step-.84)+.31*charge+.21*snap,
      -.25*run*sin(step-.6)-.32*charge-.39*snap,
      .079*sin(t*2.1)+.23*run*cos(step-.8)-.73*snap+.38*charge+.16*air)
  })
  return r.finish()
}
