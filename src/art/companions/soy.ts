import { Color, Object3D, Quaternion } from 'three'
import type { Actor } from '../contracts.ts'
import { smooth } from '../math.ts'
import { Rig, sides, wash } from './rig.ts'
import { soyHead } from './soy-head.ts'
import { applyTurns, Turn } from './turns.ts'

const { PI, cos, max, sin } = Math
const butter=0xf4e48e, light=0xf9eeaa
const hip=.531, depth=.855, gripY=.631, milkY=.804

function body(r:Rig) {
  // Carry the weight low and a little forward, with a short neck tucked
  // inside the chin. The legs share the hip above the instep.
  const torso=r.bind!(0,0)[0]
  r.lathe([[.17,.001],[.195,.226,.204,.019],[.258,.363,.322,.028],
    [.358,.428,.382,.034],[.475,.448,.401,.034],[.603,.438,.392,.029],
    [.746,.401,.355,.013],[.858,.343,.304],[.936,.267,.246],
    [.996,.178,.17],[1.091,.146,.143],[1.147,.001]],
    wash(butter,light,.228,.641),24,2,{rows:11})

  return sides.map(s=>{
    const x=s*.193
    const leg=r.joint('leg.'+s,[x,.12,0],r.body.parent!)
    const foot=r.bind!(0,0)[0]
    r.bind=y=>[foot,torso,smooth(.132,.43,y)]
    r.lathe([[0,.002,.002,.06,x],[.008,.098,.129,.066,x],
      [.026,.13,.173,.07,x],[.06,.149,.199,.074,x],[.111,.157,.21,.071,x],
      [.162,.154,.19,.053,x],[.242,.156,.163,.008,x],
      [.339,.169,.166,-.005,x],[.447,.109,.094,0,x],[.478,.002,.002,0,x]],
      wash(butter,light,.028,.464),16,1)
    return leg
  })
}

function basin(r:Rig) {
  const bowl=r.joint('bowl',[0,gripY,depth],r.body)
  // Spin the raised foot, convex wall, rolled lip and inner return as a
  // single shell. Narrow lathe lines cross the long reflected highlights.
  const steel=r.positions.length
  const wall=[
    [.001,.391,0x708092],[.213,.391,0x77869a],[.226,.4,0xdce6ee],
    [.228,.417,0x5d6576],[.221,.425,0x464e61],[.265,.432,0x8b98a6],
    [.322,.453,0xd3d9dc],[.371,.486,0xf5f7f6],[.404,.534,0xaebac7],
    [.42,.593,0x768398],[.425,.653,0x8592a4],[.426,.662,0x9fabb9],
    [.427,.67,0x8d9aab],[.432,.769,0xd4e0e9],[.433,.79,0xf3f8ff],
    [.435,.798,0x697586],[.457,.803,0x4b5364],[.466,.816,0xa6b5c3],
    [.463,.834,0xf4faff],[.451,.843,0xffffff],[.432,.843,0xd4dce6],
    [.419,.834,0x687588],[.415,.816,0x505769],[.405,.696,0xc6c9cb],
    [.001,.586,0x778099],
  ]
  const row=(v:number)=>wall[Math.round(v*(wall.length-1))]
  const color=new Color(), glint=new Color(0xfffefa), shade=new Color(0x393e52)
  r.rings(wall.length-1,36,(v,_,a)=>{
    const [radius,y]=row(v)
    return [radius*sin(a),y,depth+radius*cos(a)]
  },(_x,y,_z,v,u)=>{
    const a=2*PI*u+.36*(y-.62)
    const ray=smooth(.72,1,cos(3*a+1.47))
    const edge=smooth(.94,1,cos(5*a-.86))
    return color.set(row(v)[2]).lerp(shade,.54*smooth(.68,1,cos(3*a-1.09)))
      .lerp(glint,.69*ray+.26*edge)
  },{rows:[0,1,2,4,6,7,8,10,13,14,15,17,18,20,21,22,24]})

  for(const s of sides){
    // D-shaped ears are welded into the sides at both ends. Turn each
    // section with the bend so the tube stays round at the corners.
    const lug=[
      [.365,-.178,0],[.509,-.178,0],[.552,-.167,.45],[.581,-.136,1.12],
      [.588,-.09,PI/2],[.588,.09,PI/2],[.581,.136,PI-1.12],
      [.552,.167,PI-.45],[.509,.178,PI],[.365,.178,PI],
    ]
    r.rings(lug.length-1,12,(v,_,a)=>{
      const [x,z,bend]=lug[Math.round(v*(lug.length-1))]
      return [s*x+.027*sin(bend)*cos(a),.697+.03*sin(a),depth+z-s*.027*cos(bend)*cos(a)]
    },wash(0x535c72,0xf2f6fc,.674,.047))
  }
  r.coat(steel,'brass')
  return bowl
}

function hug(r:Rig,bowl:Rig['body']) {
  r.at(r.body)
  const torso=r.bind!(0,0)[0]
  r.at(bowl)
  const grip=r.bind!(0,0)[0]
  for(const s of sides){
    // Sweep a soft elbow into the palm below the handle, then curl
    // three fingers up its outside and hook the thumb over the grip.
    const path=[
      [.236,.819,.005,.041],[.291,.819,.04,.114],[.353,.788,.109,.144],
      [.407,.731,.193,.151],[.455,.671,.282,.147],[.487,.625,.377,.135],
      [.51,.598,.481,.121],[.526,.59,.582,.113],[.537,.589,.693,.111],
      [.55,.586,.792,.116],[.553,.586,.874,.113],[.545,.589,.946,.082],
      [.535,.595,.982,.002],
    ]
    r.bind=(_,v)=>[torso,grip,smooth(.075,.68,v)]
    r.rings(path.length-1,12,(v,_,a)=>{
      const [x,y,z,radius]=path[Math.round(v*(path.length-1))]
      return [s*x+radius*cos(a),y+.92*radius*sin(a),z]
    },wash(butter,light,.49,.334))
    r.joint('hand.'+s,[s*.588,.697,depth],bowl)
    for(const i of [-1,0,1]){
      r.oval([s*(.624-.007*i*i),.644-.012*i*i,depth+.069*i],
        [.051,.085,.046],light,[.12*i,0,s*.21],10)
    }
    r.oval([s*.55,.709,depth-.074],[.069,.056,.079],light,[.22,0,s*.16],10)
  }
}

function froth(r:Rig,bowl:Rig['body']) {
  r.at(bowl)
  const rim=r.bind!(0,0)[0]
  const milk=r.joint('milk',[0,milkY,depth],bowl)
  const liquid=r.bind!(0,0)[0]
  const start=r.positions.length
  // Pin the meniscus to the metal. Only the interior follows the wave,
  // so even a sharp flick can't push a disc through the side of the pot.
  const rings=[
    [.417,.789],[.416,.811],[.403,.806],[.372,.808],[.318,.82],
    [.239,.838],[.167,.849],[.084,.855],[.001,.858],
  ]
  r.bind=(_,v)=>[rim,liquid,smooth(.25,.5,v)]
  r.rings(rings.length-1,36,(v,_,a)=>{
    const [radius,y]=rings[Math.round(v*(rings.length-1))]
    const ripple=.009*sin(v*PI)*sin(3*a+v*5)+.004*sin(v*PI)*cos(5*a)
    return [radius*sin(a),y+ripple,depth+radius*cos(a)]
  },wash(0xf2e2c0,0xfffef5,.792,.046),{rows:[0,1,2,4,6,8]})
  r.at(milk)
  for(const [x,z,y,radius] of [
    [-.207,.091,.84,.052],[-.139,.117,.846,.031],[-.233,.026,.834,.026],
    [.149,-.131,.842,.064],[.224,-.097,.836,.037],[.094,-.181,.84,.026],
    [.076,.219,.833,.035],[.021,.247,.83,.021],
  ])r.oval([x,y,depth+z],[radius,.82*radius,radius],0xfffef8,undefined,10)
  r.coat(start,'enamel')
  return milk
}

export function soyArt():Actor {
  const r=new Rig('soy',hip,1.061)
  const feet=body(r)
  const bowl=basin(r)
  hug(r,bowl)
  const milk=froth(r,bowl)
  const inverse=new Quaternion(), tilt=new Turn(new Object3D(),'YXZ')
  const legTurns=feet.map(leg=>r.turn(leg)), milkTurn=r.turn(milk)
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head), carry=[bodyTurn,tilt]

  r.motion(({t,step,run,air,action,charge,talk,climb,castAge,slot})=>{
    const age=castAge??1
    const flick=slot===0?smooth(0,.137,age)*smooth(.482,.158,age):0
    const skid=slot===1?smooth(0,.073,age)*smooth(.508,.233,age):0
    const dip=slot===2?smooth(0,.121,age)*smooth(.27,.125,age):0
    const heave=slot===2?smooth(.108,.302,age)*smooth(.787,.341,age):0
    const reach=action*(1-max(flick,skid,dip,heave))
    const beat=step*1.29, stride=run*(1-skid)
    const sway=stride*sin(beat), bounce=stride*sin(beat)**2
    const bank=.032+.084*sway+.147*reach-.231*flick+.268*skid-.096*charge

    // Replace the common walk bounce with two quick pushes per cycle.
    r.body.position.x=.046*sway+.052*reach-.061*flick+.084*skid
    r.body.position.y=max(.424,r.body.position.y-.11*run*sin(step)**2+
      .072*bounce-.068*skid-.096*dip+(.092+.13*charge)*heave)
    bodyTurn.z=.48*bodyTurn.z-bank
    bodyTurn.y=.35*bodyTurn.y+.146*flick-.256*skid
    if(climb===undefined)bodyTurn.x=.53*bodyTurn.x-.31*skid+.157*dip-.14*heave
    headTurn.x+=-.112+.044*run-.088*reach+.18*skid-.083*dip
    headTurn.y+=.119*reach-.094*flick+.159*skid
    headTurn.z=.55*headTurn.z+.63*bank-.063*heave

    for(let i=0;i<feet.length;i++){
      const leg=feet[i], s=sides[i]
      const lift=stride*max(0,-s*sin(beat))
      const kick=s*cos(beat), slide=s*skid
      const plant=(s<0?.04:.007)*skid
      leg.position.set(s*(.193+.034*lift+.046*air+.061*skid+.041*dip),
        .12+.142*lift+.106*air+plant,
        (.307-.075*kick*kick)*stride*kick+air*(s*.166+.031)+.271*slide+.083*skid)
      legTurns[i].set(-.73*lift*kick-.47*s*air-.269*slide,
        s*(.118+.137*lift+.23*skid),-s*(.134*air+.085*lift))
    }

    // Describe the carry in upright space, then undo the parent's bank
    // for both the grip centre and its orientation. The hands inherit
    // exactly the same transform as the steel, including during a skid.
    const pitch=.088+.027*stride*cos(2*beat)+.17*flick-.119*skid+.109*heave
    const roll=.025*sway-.303*flick+.175*skid+.055*reach
    tilt.set(pitch,.38*bodyTurn.y+.133*flick,roll)
    applyTurns(carry)
    inverse.copy(r.body.quaternion).invert()
    bowl.position.set(.04*sway+.178*flick-.186*skid-.072*reach,
      gripY-hip-.039*bounce+.028*air+.019*talk+.081*reach+.039*flick-.086*dip+.183*heave,
      depth+.044*run+.069*charge+.114*flick+.057*skid+.108*reach+.192*heave+.048*dip)
      .applyQuaternion(inverse)
    bowl.quaternion.multiplyQuaternions(inverse,tilt.node.quaternion)

    // The wave trails each footfall, then rocks back as the pot settles.
    const echo=sin(19*age)*smooth(.87,.24,age)*smooth(0,.12,age)
    milkTurn.set(-.51*pitch+.048*stride*sin(2*beat-.52)+.048*echo,
      0,-.58*roll+.054*stride*sin(beat-.93)+.022*echo)
    milk.position.y=milkY-gripY+.003*sin(3.2*t)+.009*stride*cos(2*beat-.84)+.013*echo
  })
  soyHead(r)
  return r.finish(.616)
}
