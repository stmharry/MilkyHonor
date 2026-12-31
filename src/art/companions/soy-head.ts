import { Color } from 'three'
import { clamp, mix, smooth, TAU } from '../math.ts'
import { Rig, sides } from './rig.ts'

const { PI, abs, cos, exp, max, min, sin, sqrt } = Math
const honey=0xffdc6a, espresso=0x321c18

// The chin draws in below the cheekbones. Use the same skin surface for
// the nose, the rims of the eyes and the closed seam between the lips.
function width(h:number) {
  return .377*(1+.036*h-.119*min(h,0)**2)
}

function front(x:number,y:number) {
  const h=(y-1.477)/.417
  const chin=.038*smooth(1.434,1.105,y)
  const bridge=.019*exp(-((x/.033)**2+((y-1.379)/.071)**2))
  const tip=.03*exp(-((x/.043)**2+((y-1.329)/.032)**2))
  return .056+.339*sqrt(max(0,1-h*h-(x/width(h))**2))+chin+bridge+tip
}

function face(r:Rig) {
  r.at(r.head)
  const skin=new Color(honey), warmth=new Color(0xf8a341), c=new Color()
  r.rings(36,64,(v,_,a)=>{
    // Pack samples into the shallow ridge and rounded tip of the nose.
    const angle=PI*(v-.5), h=sin(angle-.425*sin(angle+.366)*cos(angle))
    const theta=a-.63*sin(a), y=1.477+.417*h
    const x=width(h)*sqrt(1-h*h)*sin(theta)
    const back=.056+.038*smooth(1.434,1.105,y)+.339*sqrt(1-h*h)*cos(theta)
    return [x,y,cos(theta)>0?front(x,y):back]
  },(x,y,z)=>{
    const cheek=exp(-(((abs(x)-.218)/.12)**2+((y-1.291)/.071)**2))
    const nose=exp(-((x/.05)**2+((y-1.308)/.023)**2))
    return c.copy(skin).lerp(warmth,z>.17?.23*cheek+.37*nose:0)
  },{rows:17,sides:28})
}

function eye(r:Rig,s:number) {
  const x=s*.162, y=1.412, z=front(x,y)
  const lid=r.joint('blink.'+s,[x,y,z])
  const lens=(dx:number,dy:number)=>
    front(x+dx,y+dy)+.009+.026*(1-(dx/.098)**2-(dy/.078)**2)
  const eyes=r.positions.length
  // Round irises sit just below the upper lids. A dark limbal ring keeps
  // the warm return of light in the lower iris visible at portrait size.
  const iris=new Color(0x462318), amber=new Color(0xb66d30), c=new Color()
  const bands=[
    [.095,.067],[.099,.072],[.094,.069],
    [.073,.069],[.071,.068],[.064,.063],
    [.054,.056],[.044,.046],[.042,.044],[0,0],
  ]
  r.rings(bands.length-1,32,(v,_,a)=>{
    const i=Math.round(v*(bands.length-1)), [w,h]=bands[i]
    const dx=w*cos(a)-(i>=3?s*.003:0)
    const dy=i>=3?h*sin(a)+.002:h*sin(a)*(1-.16*cos(a)**2)+s*.008*cos(a)
    return [x+dx,y+dy,i===0?front(x+dx,y+dy)-.016:lens(dx,dy)]
  },(_x,py,_z,v)=>{
    const i=Math.round(v*(bands.length-1))
    if(i<4)return 0xfff6e6
    if(i===4)return 0x321915
    if(i>=8)return 0x1c1010
    return c.copy(iris).lerp(amber,smooth(y+.008,y-.051,py)*(i===6?.86:.36))
  },{sides:14})
  for(const [dx,dy,size] of [[-.022,.025,.016],[.02,-.018,.006]]){
    r.oval([x+dx,y+dy,lens(dx,dy)+.002],[size,size,.007],
      0xfffdf2,[-dy*9,s*.42+dx*6,0],12)
  }
  r.coat(eyes,'glass')

  const ink=r.positions.length
  const lash=r.joint('blink.lash.'+s,[x,y,z])
  r.rings(20,8,(v,_,a)=>{
    const t=PI*(.018+.925*v), k=-cos(t), w=sin(t)
    const d=-s*(.005+.008*v)*sin(PI*v)**.53*sin(a)
    const dx=s*(.098+d)*k, dy=(.072+d)*w*(1-.16*k*k)+.008*k
    return [x+dx,y+dy,lens(dx,dy)+.005+.008*cos(a)]
  },espresso,{rows:10})
  r.rings(6,8,(v,_,a)=>{
    const dx=s*(.075+.048*v), dy=.048+.018*v*v-.009*s*(1-v)*sin(a)
    return [x+dx,y+dy,front(x+dx,y+dy)+.016+.006*(1-v)*cos(a)]
  },espresso,{rows:4})
  r.at(r.head)
  r.rings(16,8,(v,_,a)=>{
    const t=-cos(PI*v), w=sin(PI*v)**.72
    const px=x+s*(.001+.091*t)
    const py=y+.137-.017*t*t-.003*t-s*(.012-.006*t)*w*sin(a)
    return [px,py,front(px,py)+.003+.008*w*cos(a)]
  },0x52321d,{rows:8})
  r.coat(ink,'ink')
  r.motion(({t,action})=>{
    const blink=smooth(.11,.021,abs(t%4.67-2.7))*(1-action)
    lid.scale.y=1-.97*blink
    lid.position.z=z-.041*blink
    lash.scale.y=1-.77*blink
    lash.position.z=z+.004*blink
  })
}

function lips(r:Rig) {
  const start=r.positions.length, y=1.216
  const mouth=r.joint('mouth',[0,y,front(0,y)])
  // A shallow cupid's bow over a fine dark seam. The lower lip catches
  // the light during speech without turning the resting mouth into a grin.
  const profile=[
    [-.017,-.004,0xf5b760],[-.013,.007,0xec9251],[-.007,.012,0xe47d48],
    [-.003,.009,0x954123],[.003,.009,0x7d3520],[.007,.012,0xc76b39],
    [.012,.007,0xe88b46],[.015,-.004,0xfab257],
  ]
  r.rings(16,profile.length,(v,u)=>{
    const [dy,dz]=profile[Math.round(u*profile.length)]
    const t=1-2*v, x=.064*t, taper=1-t*t
    const py=y+.003*t*t+dy*taper*(dy>0?1+.37*sin(PI*t)**2:1)
    return [x,py,front(x,py)+dz*sqrt(taper)+.004*t*t]
  },(_x,_y,_z,_v,u)=>profile[Math.round(u*profile.length)][2],{rows:10})
  r.coat(start,'ink')
  const tilt=r.turn(mouth)
  r.motion(({talk,action,charge})=>{
    mouth.scale.set(1-.16*talk,1+.38*talk+.09*action-.13*charge,1)
    tilt.x=.18*talk
  })
}

// From the short side of the part around the back, turn under at the
// opposite cheek and return inside the bob. The close-set columns along
// each temple keep the rounded edge of the fringe at both detail levels.
function hair(r:Rig) {
  const start=r.positions.length
  const bob=r.joint('bob',[0,1.776,-.024])
  // Height, left and right angles from the front, hem bevel.
  const rows=[
    [1.077,-.911,.976,0],[1.077,-.911,.976,.76],[1.09,-.904,.965,1],
    [1.123,-.89,.945,1],[1.218,-.879,.932,1],[1.327,-.876,.923,1],
    [1.425,-.861,.899,1],[1.494,-.799,.873,1],[1.557,-.69,.806,1],
    [1.601,-.541,.736,1],[1.64,-.336,.65,1],[1.671,-.117,.549,1],
    [1.705,.043,.441,1],[1.733,.141,.36,1],[1.758,.222,.281,1],
    [1.776,.255,.255,1],[1.802,.254,.254,1],[1.835,.252,.252,1],
    [1.878,.241,.241,1],[1.919,.221,.221,1],[1.954,.199,.199,1],
    [1.982,.163,.163,1],[2.003,.12,.12,1],[2.017,.07,.07,1],[2.021,0,0,1],
  ]
  const dark=new Color(0x291914), light=new Color(0x482d20)
  const silk=new Color(0xa39389), c=new Color()
  r.rings(rows.length-1,72,(v,u)=>{
    const [y,left,right,bevel]=rows[Math.round(v*(rows.length-1))]
    const i=Math.round(u*72), edge=max(0,min(i-40,72-i))
    const turn=smooth(0,.29,right-left)*bevel
    const split=.019*smooth(1.771,1.884,y)
    const inset=[0,.044,.067,.078,.075,.068,.05][min(edge,6)]*turn
    const inside=clamp((i-46)/20)
    const a=i<=40?mix(right+split,TAU+left-split,i/40)
      :mix(TAU+left,right,inside)+(1-2*inside)*(inset-split*max(0,1-edge/3))
    const roll=[1,.989,.954,.89,.777,.683,.642][min(edge,6)]
    const dome=sqrt(max(0,1-(max(0,y-1.528)/.493)**2))
    const part=smooth(2.1,0,min(i,40-i))*smooth(1.732,1.805,y)
    const radius=dome*(mix(.81,roll,bevel)-.052*part)
    const hem=smooth(1.383,1.077,y)
    const x=.432*radius*sin(a)*(1-.092*hem)
    const z=.435*radius*cos(a)-.024+.023*hem
    return [x,y+hem*(.012*sin(a)-.014*cos(a))-.027*part*dome,z]
  },(x,y,z,_v,u)=>{
    const a=Math.atan2(x,z+.024), i=Math.round(u*72)
    const edge=max(0,min(i-40,72-i))
    const strand=.5+.5*cos(14*a+.68*sin(3*a)+2.2*y)
    const band=smooth(.116,.006,abs(y-1.809-.092*sin(2*a+.42)))
    const crown=smooth(.68,.052,abs(a-.66-.31*(y-1.8)))*smooth(1.788,1.992,y)
    const gloss=band*(.059+.14*strand)+.018*smooth(1.76,2.02,y)
      +.23*crown*(.72+.28*strand)
    c.copy(dark).lerp(light,.09+.75*smooth(1.08,1.86,y)+.16*strand)
    return c.lerp(silk,gloss).multiplyScalar(1-.42*smooth(0,5,edge))
  },{rows:[0,2,4,6,8,10,12,14,15,17,18,19,20,22,24],
    sides:[0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,50,54,58,62,66,68,70]})
  r.coat(start,'hair')
  const bobTurn=r.turn(bob)
  r.motion(({run,step,t,action,air})=>{
    bobTurn.z=.008*sin(t*2)+.021*run*sin(step-.74)+.026*action
    bobTurn.x=.016*run*cos(2*step)+.022*air
  })
}

export function soyHead(r:Rig):void {
  face(r)
  for(const s of sides)eye(r,s)
  lips(r)
  hair(r)
}
