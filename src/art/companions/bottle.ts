import { Vector3 } from 'three'
import type { Actor } from '../contracts.ts'
import { smooth } from '../math.ts'
import type { Point } from '../mesh.ts'
import { Rig, sides, wash } from './rig.ts'

const { abs, cos, hypot, max, sin, sqrt } = Math
const hip=.575, gold=0xffcf2f, lemon=0xffdf41, pupil=0x040906

// A broad heel, almost parallel sides and a short rolled shoulder. Sample
// the same wall for the eyes, mouth and graduations in both detail levels.
const wall=[
  [.164,.001],[.164,.036],[.164,.065],[.164,.096],[.164,.124],[.164,.15],
  [.164,.178],[.164,.205],[.164,.234],[.166,.264],[.17,.294],[.175,.32],
  [.182,.346],[.192,.373],[.206,.398],[.223,.421],[.246,.444],
  [.302,.477],[.362,.492],[.445,.501],[.548,.503],[.668,.501],
  [.77,.496],[.866,.49],[.96,.486],[1.032,.48],[1.092,.467],
  [1.147,.442],[1.194,.397],[1.227,.349],[1.26,.332],[1.302,.33],
]

function front(x:number,y:number) {
  const i=wall.findIndex(([h])=>h>=y)
  const [h,r]=wall[i-1], [top,rim]=wall[i]
  const radius=r+(rim-r)*(y-h)/(top-h)
  return .944*sqrt(radius*radius-x*x)
}

function vessel(r:Rig) {
  // Pull both short feet out of the same shell, feathering the stride
  // weight to zero before it reaches the side of the bottle.
  const body=r.bind!(0,0)[0]
  const feet=sides.map(s=>foot(r,s))
  const start=r.positions.length
  let weight=0, sole=0
  r.bind=()=>[body,sole,weight]
  r.rings(wall.length-1,48,(v,_,a)=>{
    const [y,radius]=wall[Math.round(v*(wall.length-1))]
    const x=radius*sin(a), z=.944*radius*cos(a)
    weight=0
    if(y>.246)return [x,y,z]
    const dx=x-(x<0?-.214:.214), dz=z-.047
    const d=hypot(dx/.213,dz/.271)
    if(d>=1)return [x,y,z]
    sole=feet[x<0?0:1]
    weight=smooth(.975,.395,d)
    const spread=1.19*(1-d)**2
    return [x+dx*spread,y*smooth(.2,.974,d),z+dz*spread]
  },wash(gold,lemon,.267,.823))
  r.motif(start,0xffefbf,(x,y,z)=>max(.084-z,hypot(x/.35,(y-.5)/.265)-1))
  r.coat(start,'shell')
  r.at(r.body)

  // Half-ounce marks with rounded ends hug the curved milk patch.
  for(let i=0;i<7;i++) {
    const width=i%2?.059:.109
    r.rings(8,6,(v,_,a)=>{
      const k=v*2-1, d=.012*sqrt(1-k**12)
      const x=k*width, y=.34+.055*i-d*sin(a)
      return [x,y,front(x,y)+.001+.455*d*cos(a)]
    },0xedc377)
  }
}

function cap(r:Rig) {
  const collar=r.positions.length
  // Flute the grip between the two rolled edges of the screw collar.
  const band=[
    [1.245,.319,0],[1.245,.391,0],[1.258,.415,0],[1.274,.422,0],
    [1.292,.421,0],[1.304,.412,0],[1.314,.411,.007],[1.39,.411,.007],
    [1.405,.41,0],[1.423,.401,0],[1.436,.381,0],[1.441,.357,0],
    [1.441,.318,0],[1.434,.3,0],[1.418,.296,0],
  ]
  r.rings(band.length-1,64,(v,_,a)=>{
    const [y,rib,depth]=band[Math.round(v*(band.length-1))]
    const radius=rib+depth*cos(16*a)
    return [radius*sin(a),y,radius*cos(a)]
  },wash(0xffdfad,0xfffae6,1.253,.11))
  r.coat(collar,'enamel')

  // A milky flange pinched into a soft peach teat. The lower edge stays
  // seated in the collar when the tip flicks on release.
  const base=r.bind!(0,0)[0]
  const silicone=r.positions.length
  const tip=r.joint('teat',[0,1.518,0])
  const flex=r.bind!(0,0)[0]
  r.bind=y=>[base,flex,smooth(1.456,1.67,y)]
  r.lathe([[1.41,.312],[1.45,.307],[1.483,.295],[1.523,.264],
    [1.557,.211],[1.589,.154],[1.623,.119],[1.662,.109],
    [1.736,.114],[1.786,.107],[1.826,.08],[1.85,.043],[1.858,.014],
    [1.851,.007],[1.85,.001]],wash(0xffbc80,0xffebcd,1.481,.315),32,1)
  r.coat(silicone,'glass')
  r.at(r.body)
  return tip
}

function face(r:Rig,s:number) {
  const x=s*.22, y=.993
  const eye:Point=[x,y,front(x,y)]
  const lid=r.joint('blink.'+s,eye)
  const socket=r.bind!(0,0)[0]
  const gaze=r.joint('gaze.'+s,eye,lid)
  const center=r.bind!(0,0)[0]
  // Keep the rim embedded in the wall as the dark centre glances down.
  const lens=[
    [0,.075],[.35,.07],[.604,.058],[.623,.057],[.77,.046],
    [.917,.027],[.98,.012],[1,.004],[1.025,-.016],
  ]
  const index=(v:number)=>Math.round(v*(lens.length-1))
  const mint=wash(0xa2ed63,0x66db8b,.86,.265)
  const start=r.positions.length
  r.bind=(_,v)=>[center,socket,smooth(.619,1,lens[index(v)][0])]
  r.rings(lens.length-1,32,(v,_,a)=>{
    const [radius,h]=lens[index(v)]
    const u=x+.137*radius*sin(a), w=y+.135*radius*cos(a)
    return [u,w,front(u,w)+h]
  },(u,w,_,v)=>index(v)<3?pupil:index(v)>6?0x517a2a:mint(u,w))
  r.coat(start,'ink')
  return {lid,gaze}
}

function foot(r:Rig,s:number) {
  const x=s*.214
  const foot=r.joint('foot.'+s,[x,.117,0],r.body.parent!)
  const sole=r.bind!(0,0)[0]
  const footTurn=r.turn(foot,'YXZ'), bodyTurn=r.turn(r.body)
  r.motion(({run,step,air,charge})=>{
    const lift=max(0,-s*sin(step))*run, reach=s*cos(step)*run
    // Let the feet pivot with the bottle so a twisting cast cannot
    // pull the inner soles through the belly.
    const yaw=.85*bodyTurn.y
    const side=x+s*.042*charge, forward=.138*reach+air*(s*.13+.035)
    foot.position.set(side*cos(yaw)+forward*sin(yaw),.117+.084*lift+.073*air,
      forward*cos(yaw)-side*sin(yaw))
    footTurn.set(.28*lift*(.26-reach)+.29*air,yaw+s*(.13*charge+.17*lift),0)
  })
  return sole
}

function arm(r:Rig,s:number) {
  // One curved mitten from shoulder to palm. Slice perpendicular to the
  // changing centreline so the crook stays plump as the hand comes forward.
  const path=[
    [.352,.864,.073,.076],[.423,.822,.116,.121],[.492,.76,.176,.129],
    [.53,.689,.256,.122],[.53,.632,.331,.119],[.497,.58,.404,.125],
    [.441,.541,.463,.129],[.39,.52,.5,.116],[.35,.51,.519,.087],
    [.326,.505,.531,.053],[.314,.505,.538,.001],
  ]
  const points=path.map(([x,y,z])=>new Vector3(s*x,y,z))
  const body=r.bind!(0,0)[0]
  const arm=r.joint('arm.'+s,points[1].toArray())
  const upper=r.bind!(0,0)[0]
  const hand=r.joint('hand.'+s,points[6].toArray(),arm)
  const palm=r.bind!(0,0)[0]
  const last=points.length-1
  r.bind=(_,v)=>v<.4?[body,upper,smooth(0,.32,v)]:[upper,palm,smooth(.4,.7,v)]
  const side=new Vector3(1,0,0)
  const sections=points.map((p,i)=>{
    const along=points[Math.min(i+1,last)].clone().sub(points[max(i-1,0)]).normalize()
    const up=along.clone().cross(side).normalize()
    side.crossVectors(up,along)
    return {p,side:side.clone(),up,radius:path[i][3]}
  })
  const start=r.positions.length
  r.rings(last,20,(v,_,a)=>{
    const {p,side,up,radius}=sections[Math.round(v*last)]
    return p.clone().addScaledVector(side,radius*cos(a)).addScaledVector(up,radius*sin(a)).toArray()
  },wash(gold,lemon,.267,.823))
  r.coat(start,'shell')
  r.at(r.body)
  return {arm,hand}
}

export function bottleArt():Actor {
  const r=new Rig('bottle',hip)
  vessel(r)
  const tip=cap(r)
  const mouth=r.positions.length
  const jaw=r.joint('mouth',[0,.819,.466])
  r.rings(16,8,(v,_,a)=>{
    const k=2*v-1, d=.014*sqrt(1-k**8)
    const x=.117*k, y=.819+.013*k*k-d*sin(a)
    return [x,y,front(x,y)+.004+d*cos(a)]
  },pupil)
  r.coat(mouth,'ink')

  // A quick look and then the long listening bend. The cap nods twice
  // while the hands pat the sides of the bottle in sequence.
  const cue={phase:0,check:0,listen:0,beat:0,lookDown:0}
  const hold=(start:number,inTime:number,end:number,outTime:number)=>
    smooth(start,start+inTime,cue.phase)*smooth(end+outTime,end,cue.phase)
  const tipTurn=r.turn(tip), bodyTurn=r.turn(r.body)
  r.motion(({t,run,step,air,charge,action,talk,climb})=>{
    cue.phase=t%5
    const idle=climb===undefined?1-max(run,air,charge,action,smooth(0,.11,talk)):0
    cue.lookDown=idle*hold(.42,.09,2.48,.12)
    cue.check=idle*hold(.61,.49,2.21,.43)
    cue.listen=idle*hold(.84,.52,2.05,.38)
    cue.beat=idle*(hold(1.34,.09,1.43,.16)+hold(1.87,.09,1.96,.16))
    const transfer=2*smooth(-.82,.82,sin(step))-1
    r.body.position.x=.048*run*transfer-.027*cue.listen
    r.body.position.y+=.058*max(charge,action)-.095*run*sin(step)**2-.018*cue.listen
    r.body.position.y=max(hip-.083,r.body.position.y)
    bodyTurn.z+=-.108*run*transfer+.107*cue.listen
    bodyTurn.y+=.13*run*cos(step)-.134*cue.listen
    if(climb===undefined)bodyTurn.x+=-.068+.189*cue.listen-.138*run-.14*charge-.194*action
    tipTurn.set(.19*cue.listen-.24*air+.34*action,0,.15*run*sin(step-.86)+.19*cue.beat)
    tip.scale.y=1-.29*charge+.18*action
    jaw.scale.set(1-.23*talk,1+2.5*talk+.37*action,1)
  })

  for(const s of sides) {
    const {lid,gaze}=face(r,s)
    r.at(r.body)
    const limb=arm(r,s)
    const armTurn=r.turn(limb.arm), handTurn=r.turn(limb.hand)
    r.motion(({t,run,step,air,glide,action,talk,charge,glance})=>{
      lid.scale.y=1-.91*smooth(.09,.022,abs(t%5-2.32))
      gaze.position.set(-s*.009*cue.lookDown+.019*glance,-.02*cue.lookDown,-s*.009*glance)
      const touch=s<0?smooth(0,.74,cue.check):smooth(.26,1,cue.check)
      const reach=max(action,glide,.44*air)
      const feel=max(touch,charge)*(1-reach)
      const swing=smooth(s<0?.04:.19,.84,reach)
      armTurn.set(-.35*feel-.108*talk+.21*run*s*cos(step)-.48*swing-.058*cue.beat,
        s*(.99*swing-.11*feel),s*(.095*talk+.42*reach+.129*run))
      handTurn.set(-.14*feel,-s*.27*swing,s*(.15*feel-.15*reach))
    })
  }
  return r.finish(.58)
}
