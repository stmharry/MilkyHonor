import { Color } from 'three'
import type { Actor } from '../contracts.ts'
import { mix, smooth } from '../math.ts'
import { Rig, sides, wash } from './rig.ts'

const { PI, abs, cos, max, sin, sqrt } = Math
const yellow=0xffcf2f, light=0xffdf41, cream=0xffefbf

// Keep the soles planted independently of the body's sway. Blend each
// leg back into the hip in a single sweep, including the rounded toe.
function steps(r:Rig) {
  const hip=r.bind!(0,0)[0]
  for(const s of sides){
    const x=s*.193
    const leg=r.joint('leg.'+s,[x,.121,0],r.body.parent!)
    const foot=r.bind!(0,0)[0]
    r.bind=y=>[foot,hip,smooth(.105,.409,y)]
    r.lathe([[0,.002,.002,.065,x],[.009,.099,.137,.067,x],
      [.052,.145,.201,.067,x],[.125,.16,.212,.058,x],
      [.23,.152,.159,.017,x],[.331,.175,.176,.002,x],
      [.44,.157,.14,0,x],[.497,.002,.002,0,x]],wash(yellow,light,.025,.49),20)
    r.motion(({run,step,air,charge})=>{
      const lift=run*max(0,-s*sin(step))
      leg.position.set(x+s*.036*air,.121+.108*lift+.101*air,
        s*.184*run*cos(step)+air*(s*.16+.031)+charge*.022)
      leg.rotation.set(.27*lift+.34*air,s*(.09+.12*lift),-s*.15*air)
    })
  }
  r.at(r.body)
}

function serve(r:Rig) {
  const torso=r.bind!(0,0)[0], z=.765
  const bowl=r.joint('bowl',[0,.564,z],r.body)
  const grip=r.bind!(0,0)[0]
  // Turn the foot, convex outer wall, rolled lip and hollow return in
  // one piece. Cool horizon bands and long highlights read at low LOD.
  const steel=r.positions.length
  const wall=[
    [.001,.407,0x69829a],[.142,.407,0x71869b],[.152,.416,0xe4f1fb],
    [.151,.439,0x42546c],[.19,.451,0x97b3cb],[.251,.481,0xebf5ff],
    [.302,.537,0x9eb8ce],[.328,.595,0x52677e],[.339,.64,0xbed7e9],
    [.344,.668,0xf7fcff],[.345,.68,0x607994],[.359,.685,0x738ca3],
    [.365,.697,0xdceefa],[.36,.709,0xffffff],[.344,.713,0xf7ffff],
    [.333,.705,0xa0baca],[.328,.691,0x43536c],[.317,.628,0x6f8aa5],
    [.282,.55,0xe3f4ff],[.232,.511,0xb0c4d3],[.149,.48,0x728ca7],
    [.001,.469,0xddebf1],
  ]
  const row=(v:number)=>wall[Math.round(v*(wall.length-1))]
  const color=new Color(), glint=new Color(0xfaffff)
  r.rings(wall.length-1,40,(v,_,a)=>{
    const [radius,y]=row(v)
    return [radius*sin(a),y,z+radius*cos(a)]
  },(_x,y,_z,v,u)=>{
    const ray=cos(4*PI*u+1.24+.97*(y-.6))
    return color.set(row(v)[2]).lerp(glint,.86*smooth(.85,1,ray))
  })
  r.coat(steel,'brass')

  for(const s of sides){
    // A broad crook turns into the palm. Weight along the sweep so the
    // shoulder follows the body while both sets of fingers follow the rim.
    const path=[
      [.287,.806,.005,.044],[.315,.81,.036,.118],[.376,.764,.107,.143],
      [.435,.72,.192,.145],[.46,.655,.279,.138],[.467,.604,.376,.128],
      [.467,.579,.482,.115],[.453,.572,.589,.11],[.441,.569,.676,.11],
      [.43,.566,.759,.104],[.407,.563,.818,.077],[.387,.56,.867,.002],
    ]
    r.bind=(_,v)=>[torso,grip,smooth(.1,.83,v)]
    r.rings(path.length-1,16,(v,_,a)=>{
      const [x,y,depth,radius]=path[Math.round(v*(path.length-1))]
      return [s*x+radius*cos(a),y+radius*sin(a)*.94,depth]
    },wash(yellow,light,.49,.32))
    r.joint('hand.'+s,[s*.505,.622,z],bowl)
    const tips=r.positions.length
    for(const i of [-1,0,1]){
      r.oval([s*(.349+.016*i),.555+.056*i,.864-.012*i],
        [.043,.038,.078],0x656348,[0,-s*.47,s*.09],12)
    }
    r.oval([s*.383,.645,.724],[.047,.059,.062],0x706c50,[.42,0,-s*.3],12)
    r.coat(tips,'shell')
  }
  const level=bowl.quaternion.clone()
  r.motion(({run,step,charge,action,air,talk})=>{
    // Dip, then present the bowl. Counter-rotate before moving its centre
    // to keep the lip level even in a banked sprint or sideways cast.
    bowl.quaternion.copy(r.body.quaternion).invert()
    level.setFromAxisAngle(r.body.up,.36*r.body.rotation.y)
    bowl.quaternion.multiply(level)
    bowl.position.set(-.079*action,.033+.019*run*cos(2*step)-.045*charge+
      .164*action+.057*air+.024*talk,z+.211*action+.035*charge)
  })
}

// The hairline climbs into a part over the right eye. Sweep the longer
// side across the forehead, curling the lower edge back under the chin.
function hair(r:Rig) {
  const start=r.positions.length
  const bob=r.joint('bob',[0,1.787,-.038])
  const dark=new Color(0x472024), chestnut=new Color(0x9a4829)
  const shine=new Color(0xd98248), c=new Color()
  r.rings(18,64,(v,_,a)=>{
    const side=sin(a), front=cos(a)
    const part=smooth(.32,.03,abs(side-.38))
    const fringe=smooth(.5,.76,front)
    const hem=mix(1.043+.018*side+.016*cos(7*a),1.671+.074*side+.071*part,fringe)
    const row=Math.round(v*18), t=max(0,(row-3)/15)
    const y=row<3?hem+[.083,.014,0][row]:mix(hem+.021,1.974,sin(t*PI/2))
    const radius=sqrt(max(0,1-(max(0,y-1.456)/.518)**2))
    const roll=row<3?[.42,.82,.95][row]:1
    const sweep=a-.12*sin(PI*t)*front
    const tuck=1-.095*smooth(1.27,.975,y)+.008*cos(8*sweep)
    const cut=.064*part*fringe*sin(PI*t)
    const width=radius*roll*(tuck-cut)
    return [.65*width*sin(sweep)+.039*t*t,y,.574*width*cos(sweep)-.036+.069*fringe*radius]
  },(_x,y,_z,v,u)=>{
    const a=2*PI*u, shineY=1.783+.032*sin(3*a+.3)+.011*cos(7*a)
    const stripe=smooth(.066,.009,abs(y-shineY))
    c.copy(dark).lerp(chestnut,.84*smooth(1.052,1.917,y))
    c.lerp(shine,stripe*(.18+.086*cos(9*a))+.024*cos(11*a+v*3))
    const part=smooth(.154,.023,abs(sin(a)-.38))*smooth(.59,.83,cos(a))
    c.lerp(dark,.56*part*smooth(1,.58,v))
    return c.multiplyScalar(.54+.46*smooth(.05,.23,v))
  })
  r.coat(start,'fur')
  r.motion(({run,step,t,action,air})=>{
    bob.rotation.z=.008*sin(t*2)+.027*run*sin(step-.74)+.034*action
    bob.rotation.x=.018*run*cos(2*step)+.023*air
  })
}

function face(r:Rig) {
  r.at(r.head)
  const skin=new Color(0xffda59), blush=new Color(0xff816c), color=new Color()
  // Sample the same cheek curve for the expression as for the head.
  const front=(x:number,y:number)=>{
    const h=(y-1.451)/.419, k=1-.088*h
    return .054+.46*sqrt(max(0,(1-h*h)*k*k-(x/.571)**2))
  }
  r.rings(24,48,(v,_,a)=>{
    const angle=PI*(v-.5), h=sin(angle), k=cos(angle)*(1-.088*h)
    return [.571*k*sin(a),1.451+.419*h,.054+.46*k*cos(a)]
  },(x,y,z)=>{
    const edge=Math.hypot((abs(x)-.333)/.145,(y-1.339)/.098)
    return color.copy(skin).lerp(blush,z>0?smooth(1.15,.32,edge):0)
  })

  const eyes=r.positions.length
  const coffee=new Color(0x27151a), amber=new Color(0xab5423)
  for(const s of sides){
    const x=s*.203,y=1.454,z=front(x,y)
    const lid=r.joint('blink.'+s,[x,y,z])
    // Low, convex lenses. Paint a warm reflected crescent under the
    // pupil, leaving the two white catchlights as the only pale marks.
    const lens=(dx:number,dy:number)=>{
      const radius=(dx/.115)**2+(dy/.136)**2
      return front(x+dx,y+dy)+.009+.04*(1-radius)
    }
    // Turn the edge back into the cheek so a three-quarter view never
    // shows daylight under the eye, including during a blink.
    r.rings(10,24,(v,_,a)=>{
      const radius=v<.2?v*9:(1-v)/.8
      const dx=.115*radius*cos(a),dy=.136*radius*sin(a)
      return [x+dx,y+dy,v<.2?front(x+dx,y+dy)-.022:lens(dx,dy)]
    },(_x,py,_z,v)=>{
      const arc=smooth(.22,.34,v)*smooth(.57,.39,v)*smooth(y,y-.096,py)
      return color.copy(coffee).lerp(amber,arc)
    })
    for(const [dx,dy,radius] of [[-.036,.05,.034],[.038,-.037,.015]]){
      r.oval([x+dx,y+dy,lens(dx,dy)+.003],[radius,radius,.012],
        0xfffef9,[-.35*dy/.05,s*.3+dx*4,0],12)
    }
    r.motion(({t,action,charge})=>{
      const blink=smooth(.107,.017,abs(t%4.67-2.7))*(1-action)
      lid.scale.y=1-.94*blink
      lid.position.z=z+.005*charge-.02*blink
    })
  }
  r.coat(eyes,'glass')

  const lips=r.positions.length
  const jaw=r.joint('mouth',[0,1.286,front(0,1.286)])
  for(const tongue of [false,true]){
    r.rings(5,24,(v,_,a)=>{
      const radius=v===0?.94:(1-v)/.8
      const u=radius*cos(a), h=radius*sin(a)
      const x=(tongue?.081:.129)*u
      const y=tongue?1.254+.026*h+.012*u*u:1.285+.068*h+.043*u*u
      return [x,y,front(x,y)+(v===0?-.013:tongue?.021:.012)]
    },tongue?0xff7665:0x561f25)
  }
  r.coat(lips,'ink')
  r.motion(({talk,action,charge})=>{
    const open=.19*talk+.09*action-.13*charge
    jaw.scale.y=1+open
    jaw.rotation.x=.49*open
  })
}

/** Soy banks into a delivery while her hands carry the bowl level. */
export function soyArt():Actor {
  const r=new Rig('soy',.531,1.061)
  steps(r)
  const body=r.positions.length
  r.lathe([[.183,.001],[.203,.236,.191,.019],[.26,.361,.303,.025],
    [.376,.449,.383,.03],[.53,.478,.402,.026],[.701,.446,.37,.018],
    [.862,.377,.323,.007],[1.007,.278,.257],[1.113,.18,.163],[1.15,.002]],
    wash(yellow,light,.21,.57),32)
  r.motif(body,cream,(x,y,z)=>max(.08-z,Math.hypot(x/(.346-.145*(y-.54)),(y-.561)/.349)-1))
  r.motion(({run,step,action,charge,air,climb})=>{
    const bank=.052+.064*run+.069*air+.308*action-.143*charge
    r.body.position.x=.039*run*sin(step)+.067*action
    r.body.position.y=max(.447+.092*action,r.body.position.y-.071*run*sin(step)**2)
    r.body.rotation.z=.54*r.body.rotation.z-bank
    r.body.rotation.y*=.48
    if(climb===undefined)r.body.rotation.x*=.48
    r.head.rotation.x+=-.136+.043*run-.107*action
    r.head.rotation.y+=.134*action
    r.head.rotation.z=.57*r.head.rotation.z+.54*bank
  })
  serve(r)
  face(r)
  hair(r)
  return r.finish(.616)
}
