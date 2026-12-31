import { Color } from 'three'
import { clamp, mix, smooth, TAU } from '../math.ts'
import { Rig, sides } from './rig.ts'

const { PI, abs, cos, max, sin, sqrt } = Math
const butter=0xf9eeaa, cocoa=0x392124

// Use the same low, full cheek section for the skin and every facial stroke.
function front(x:number,y:number) {
  const h=(y-1.46)/.437
  return .059+.47*sqrt(max(0,(1-h*h)*(1-.138*h)**2-(x/.566)**2))
}

function cheeks(r:Rig) {
  r.at(r.head)
  const skin=new Color(butter), rose=new Color(0xff9585), color=new Color()
  r.rings(26,48,(v,_,a)=>{
    const angle=PI*(v-.5), h=sin(angle), k=cos(angle)*(1-.138*h)
    // Spend more of each ring on the cheeks than under the back of the bob.
    const theta=a-.36*sin(a)
    return [.566*k*sin(theta),1.46+.437*h,.059+.47*k*cos(theta)]
  },(x,y,z)=>{
    const d=((abs(x)-.326)/.146)**2+((y-1.277)/.091)**2
    return color.copy(skin).lerp(rose,z>0?.76*Math.exp(-1.38*d):0)
  },{rows:14})
  for(const s of sides){
    r.oval([s*.588,1.347,.107],[.086,.091,.079],butter,[0,s*.38,s*.1],20)
  }
}

function eye(r:Rig,s:number) {
  const x=s*.206, y=1.39, z=front(x,y)
  const lid=r.joint('blink.'+s,[x,y,z])
  const lens=(dx:number,dy:number)=>
    front(x+dx,y+dy)+.011+.032*(1-(dx/.114)**2-(dy/.095)**2)
  const eyes=r.positions.length
  // Carry the whites, limbal ring and pupil on a single domed surface.
  // Tight pairs of rings keep the edges clean at both detail levels.
  const iris=new Color(0x422225), honey=new Color(0xca803c), c=new Color()
  const bands=[
    [.107,.084],[.114,.095],[.108,.092],
    [.08,.086],[.079,.085],[.071,.077],
    [.061,.068],[.047,.054],[.045,.052],[0,0],
  ]
  r.rings(bands.length-1,28,(v,_,a)=>{
    const i=Math.round(v*(bands.length-1)), [w,h]=bands[i]
    const dx=w*cos(a)-(i>=3?s*.004:0), dy=h*sin(a)+(i>=3?.004:0)
    return [x+dx,y+dy,i===0?front(x+dx,y+dy)-.018:lens(dx,dy)]
  },(_x,py,_z,v)=>{
    const i=Math.round(v*(bands.length-1))
    if(i<4)return 0xffffff
    if(i===4)return 0x361d21
    if(i>=8)return 0x240f16
    return c.copy(iris).lerp(honey,smooth(y+.015,y-.065,py)*(i===6?.94:.39))
  })
  for(const [dx,dy,size] of [[-.024,.029,.019],[.025,-.022,.008]]){
    r.oval([x+dx,y+dy,lens(dx,dy)+.002],[size,size,.008],
      0xffffff,[-dy*9,s*.31+dx*6,0],12)
  }
  r.coat(eyes,'glass')

  // A separate lid keeps a dark curved line when the lens blinks away.
  const ink=r.positions.length
  const lash=r.joint('blink.lash.'+s,[x,y,z])
  r.rings(18,8,(v,_,a)=>{
    const t=PI*(.01+.91*v), k=-cos(t), w=sin(t)
    const width=(.007+.009*v)*sin(PI*v)**.42
    const d=-s*width*sin(a)
    const dx=s*(.113+d)*k, dy=(.094+d)*w
    return [x+dx,y+dy,lens(dx,dy)+.006+.009*cos(a)]
  },cocoa,{rows:8})
  r.rings(8,8,(v,_,a)=>{
    const dx=s*(.084+.073*v), dy=.065+.009*v+.015*v*v-.013*s*(1-v)*sin(a)
    return [x+dx,y+dy,front(x+dx,y+dy)+.022+.009*(1-v)*cos(a)]
  },cocoa,{rows:8})
  r.at(r.head)
  r.rings(16,8,(v,_,a)=>{
    const t=-cos(PI*v), w=sin(PI*v)**.72
    const px=x+s*(.008+.109*t)
    const py=y+.183-.028*t*t-.012*t-s*(.018-.009*t)*w*sin(a)
    return [px,py,front(px,py)+.004+.01*w*cos(a)]
  },0x63402e,{rows:8})
  r.coat(ink,'ink')
  r.motion(({t,action})=>{
    const blink=smooth(.11,.021,abs(t%4.67-2.7))*(1-action)
    lid.scale.y=1-.97*blink
    lid.position.z=z-.046*blink
    lash.scale.y=1-.79*blink
    lash.position.z=z+.008*blink
  })
}

function smile(r:Rig) {
  const lips=r.positions.length, y=1.196
  const jaw=r.joint('mouth',[0,y,front(0,y)])
  // An almost level top edge and rounded corners above a pink crescent.
  for(const tongue of [false,true]){
    r.rings(16,8,(v,_,a)=>{
      const t=-cos(PI*v), w=sin(PI*v), x=(tongue?.059:.092)*t
      const top=tongue?y-.002-.017*t*t:y+.035+.008*t*t
      const py=top-(tongue?.032:.081)*w**1.28*(1+sin(a))*.5
      return [x,py,front(x,py)+(tongue?.017:.006)+.007*w*cos(a)]
    },tongue?0xff8e82:0x6b2a2b,{rows:10})
  }
  r.coat(lips,'ink')
  const jawTurn=r.turn(jaw)
  r.motion(({talk,action,charge})=>{
    const open=.24*talk+.09*action-.13*charge
    jaw.scale.y=1+open
    jawTurn.x=.53*open
  })
}

// Each horizontal section runs from the short side of the part around the
// back, turns under at the opposite cheek, then returns inside the bob.
// Keep the rolled edges on even columns so compact detail retains the cut.
function hair(r:Rig) {
  const start=r.positions.length
  const bob=r.joint('bob',[0,1.776,-.032])
  // Height, left and right angles from the front, hem bevel.
  const rows=[
    [1.008,-.83,.846,0],[1.008,-.83,.846,.84],[1.021,-.83,.846,1],
    [1.071,-.83,.846,1],[1.205,-.827,.844,1],[1.333,-.824,.84,1],
    [1.425,-.795,.828,1],[1.494,-.737,.799,1],[1.557,-.638,.737,1],
    [1.61,-.515,.663,1],[1.657,-.374,.568,1],[1.697,-.203,.46,1],
    [1.727,-.026,.35,1],[1.749,.114,.258,1],[1.76,.194,.194,1],
    [1.787,.191,.191,1],[1.829,.188,.188,1],[1.87,.181,.181,1],
    [1.912,.172,.172,1],[1.951,.155,.155,1],[1.981,.13,.13,1],
    [2.003,.094,.094,1],[2.016,.052,.052,1],[2.021,0,0,1],
  ]
  const dark=new Color(0x3c2a28), light=new Color(0x543b34)
  const pearl=new Color(0xd7bcae), c=new Color()
  r.rings(rows.length-1,72,(v,u)=>{
    const [y,left,right,bevel]=rows[Math.round(v*(rows.length-1))]
    const i=Math.round(u*72), edge=Math.max(0,Math.min(i-40,72-i))
    const turn=smooth(0,.29,right-left)*bevel
    const inset=[0,.044,.067,.078,.075,.068,.05][Math.min(edge,6)]*turn
    // Fold the outer wall and lining onto the same rail beneath the hem.
    const inside=clamp((i-46)/20)
    const a=i<=40?mix(right,TAU+left,i/40)
      :mix(TAU+left,right,inside)+(1-2*inside)*inset
    const roll=[1,.989,.954,.89,.777,.683,.642][Math.min(edge,6)]
    const dome=sqrt(max(0,1-(max(0,y-1.413)/.608)**2))
    const part=smooth(3,0,Math.min(i,abs(i-40),72-i))*smooth(1.718,1.784,y)
    const radius=dome*(mix(.81,roll,bevel)-.034*part)
    const hem=smooth(1.33,1.008,y)
    const x=.622*radius*sin(a)*(1+.012*hem)
    return [x,y+hem*(.018*sin(a)-.011*cos(a)),.582*radius*cos(a)-.032-.029*hem]
  },(x,y,z,_v,u)=>{
    const a=Math.atan2(x,z+.032), i=Math.round(u*72)
    const edge=Math.max(0,Math.min(i-40,72-i))
    const strand=.5+.5*cos(10*a+.66*sin(3*a)+2*y)
    const band=smooth(.092,.005,abs(y-1.862-.039*sin(2*a+.42)))
    const crown=smooth(.56,.058,abs(a-.44-.33*(y-1.8)))*smooth(1.785,1.986,y)
    const gloss=band*(.035+.064*strand)+.023*smooth(1.76,2.02,y)
      +.23*crown*(.72+.28*strand)
    c.copy(dark).lerp(light,.12+.76*smooth(1.05,1.88,y)+.12*strand)
    return c.lerp(pearl,gloss).multiplyScalar(1-.52*smooth(0,5,edge))
  },{rows:[0,2,4,6,8,10,12,14,16,17,18,19,20,22,23],
    sides:[0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,50,54,58,62,66,68,70]})
  r.coat(start,'hair')
  const bobTurn=r.turn(bob)
  r.motion(({run,step,t,action,air})=>{
    bobTurn.z=.008*sin(t*2)+.021*run*sin(step-.74)+.026*action
    bobTurn.x=.016*run*cos(2*step)+.022*air
  })
}

export function soyHead(r:Rig):void {
  cheeks(r)
  for(const s of sides)eye(r,s)
  smile(r)
  hair(r)
}
