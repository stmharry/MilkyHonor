import type { Actor } from '../contracts.ts'
import { decay, smooth } from '../math.ts'
import { ink, Rig, sides, wash } from './rig.ts'

const { abs, sin, cos, max, sqrt, hypot, PI } = Math
const gold = wash(0xffcf2f,0xffdf41,.23,1.45)
const hip = .68, neck = 1.2

/** Run the same skin from the two trailing edges, around the bend of
 * the tail and up to the crown. Tilt the fork halfway towards the viewer
 * so the cut between the lobes also reads in the overhead camera. */
function body(r:Rig) {
  const trunk=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  const tail=r.joint('fluke',[.392,.32,-.205],r.body)
  const stem=r.bind!(0,0)[0]
  const fork=r.joint('fork',[.828,.252,-.43],tail)
  const tip=r.bind!(0,0)[0]

  // Height, distance down the tail, half span, depth along the ground
  // and downwards, roll of the section, extension at the two tips.
  const fluke=[
    [.448,1.198,.382,-.0001,.00012,.79,.489],
    [.441,1.189,.418,-.024,.029,.79,.493],
    [.427,1.171,.444,-.042,.049,.79,.477],
    [.397,1.14,.454,-.06,.071,.78,.432],
    [.359,1.096,.435,-.073,.091,.76,.342],
    [.324,1.04,.369,-.085,.111,.7,.231],
    [.291,.972,.285,-.085,.13,.59,.121],
    [.266,.898,.22,-.073,.147,.42,.044],
    [.24,.817,.192,-.049,.161,.29,0],
    [.224,.732,.205,-.023,.177,.17,0],
    [.221,.642,.24,.013,.188,.08,0],
    [.238,.539,.299,.081,.205,.02,0],
    [.27,.435,.367,.169,.232,0,0],
    [.308,.329,.434,.268,.249,0,0],
    [.367,.225,.498,.374,.229,0,0],
    [.449,.131,.553,.475,.187,0,0],
    [.497,.09,.578,.521,.157,0,0],
    [.548,.056,.598,.562,.125,0,0],
    [.602,.031,.614,.593,.09,0,0],
    [.657,.013,.625,.618,.054,0,0],
    [.717,.003,.633,.631,.022,0,0],
  ]
  // Height, radius and forward shift. Ease the forehead forward to
  // keep the muzzle proud of the top of the bib.
  const pear=[
    [.78,.637,.009],[.829,.637,.017],[.877,.634,.026],[.926,.628,.035],
    [.976,.62,.044],[1.025,.61,.053],
    [1.073,.598,.063],[1.171,.572,.08],[1.267,.548,.098],
    [1.36,.529,.114],[1.443,.517,.127],[1.518,.504,.136],
    [1.587,.484,.141],[1.653,.454,.144],[1.715,.415,.145],
    [1.772,.364,.145],[1.822,.307,.144],[1.864,.241,.142],
    [1.896,.167,.141],[1.916,.086,.14],[1.923,0,.14],
  ]
  const rows=fluke.length+pear.length-1
  const angle=PI*.366, dx=sin(angle), dz=-cos(angle)
  r.bind=(y,v)=>{
    const i=Math.round(v*rows)
    if(i<9)return [stem,tip,smooth(9,3,i)]
    if(i<16)return [trunk,stem,smooth(16,9,i)]
    return [trunk,head,smooth(1.06,1.351,y)]
  }
  r.rings(rows,48,(v,_,a)=>{
    const i=Math.round(v*rows)
    if(i>=fluke.length){
      const [y,r,z]=pear[i-fluke.length]
      return [r*sin(a-angle),y,z+r*cos(a-angle)]
    }
    const [y,d,w,h,drop,roll,reach]=fluke[i]
    const k=sin(a), radius=hypot(h,drop)
    const across=w*k*cos(roll)-radius*cos(a)*sin(roll)
    const down=w*k*sin(roll)/radius+cos(a)*cos(roll)
    const split=reach*(sqrt(k*k+.009)-.095)*1.105
    const along=d-h*down+.756*split+.08*smooth(.74,1.16,d)*(1-k)
    return [dx*along-dz*across,y-drop*down+.655*split,dz*along+dx*across]
  },gold)
  r.motif(0,0xffefbf,(x,y,z)=>max(.071-z,hypot(x/.47,(y-.822)/.452)-1))

  const tailTurn=r.turn(tail), forkTurn=r.turn(fork)
  r.motion(({t,run,glide,air,charge,action,punch,talk,turntable})=>{
    // The fork follows the hip by a quarter beat, then snaps open
    // behind the striking flipper as the fish surges forwards.
    const beat=4.12*t, speed=max(run,glide,.56*air)
    tailTurn.set(.031*cos(beat-.51)+.13*charge+.17*action,
      (.079+.294*speed)*sin(beat-.88)+.44*speed-.19*punch,
      .055*sin(beat-.51)+.16*action)
    forkTurn.set(.096*cos(beat-1.71)+.105*speed,
      (.142+.275*speed)*sin(beat-1.81)+.23*charge-.26*action,
      (.087+.125*speed)*sin(beat-1.81)+.09*talk-.21*charge)
    // Sweep the fork up behind the shoulder on the turntable.
    if(turntable){
      tailTurn.z+=.88
      forkTurn.z+=.87
    }
    fork.scale.x=1+.116*action-.083*charge
  })
}

function paddle(r:Rig,s:number) {
  r.at(r.body)
  const trunk=r.bind!(0,0)[0]
  const arm=r.joint('paddle.'+s,[s*.535,1.13,.049],r.body)
  const base=r.bind!(0,0)[0]
  const fringe=r.joint('rays.'+s,[s*.777,.79,.022],arm)
  const end=r.bind!(0,0)[0]
  // The upper edge sweeps away from the neck, the underside turns
  // sharply out of the armpit. Only the end of the blade curls back.
  const blade=[
    [.931,.427,-.15,0,0,0],[.931,.439,-.139,.03,.011,.056],
    [.928,.469,-.121,.055,.021,.099],[.918,.519,-.093,.078,.031,.141],
    [.9,.589,-.056,.097,.04,.177],[.868,.673,-.017,.11,.049,.202],
    [.826,.762,.018,.12,.058,.215],[.78,.85,.046,.126,.068,.218],
    [.728,.931,.063,.133,.083,.214],[.668,.998,.068,.148,.105,.207],
    [.597,1.06,.067,.164,.123,.204],[.522,1.108,.066,.168,.142,.196],
    [.446,1.156,.068,.152,.15,.177],[.363,1.202,.074,.144,.164,.14],
    [.294,1.236,.081,.092,.115,.09],[.23,1.258,.092,0,0,0],
  ]
  r.bind=(_,v)=>v>.39?[trunk,base,smooth(.929,.39,v)]:[base,end,smooth(.39,.01,v)]
  r.rings(blade.length-1,24,(v,_,a)=>{
    const [x,y,z,rx,ry,rz]=blade[Math.round(v*(blade.length-1))]
    const height=y+ry*cos(a)+.058*smooth(.95,.43,y), depth=z-s*rz*sin(a)
    const side=x+rx*cos(a)-.09*smooth(.985,.52,height)
    // Roll the shoulder edge flush with the pear before it disappears
    // into the chest, giving the join a gradual change of slope.
    const radial=hypot(side,depth-.067-.18*(height-1.1))
    const gap=radial-(.59-.24*(height-1.1))
    const blend=.87*smooth(.88,1.11,height)*smooth(.16,0,abs(gap))
    return [s*(side-blend*gap),height,depth]
  },gold)
  const armTurn=r.turn(arm), fringeTurn=r.turn(fringe)
  r.motion(({t,run,air,action,talk,charge,glide,punch})=>{
    const swim=max(glide,run,.56*air), beat=4.12*t
    const stroke=sin(beat+.85*s), reach=action*(s*punch<0?.27:1)
    armTurn.set(.067*stroke+swim*(.26+.32*cos(beat+.85*s))-.97*reach,
      -s*(.47*reach+.16*swim*cos(beat)),
      s*(.066*stroke+swim*(.295+.16*stroke)+.244*talk+.38*charge+.29*reach))
    fringeTurn.z=s*(.077+.162*swim)*sin(beat+.85*s-1.18)
    fringeTurn.x=.143*swim*cos(beat+s-.99)-.275*reach
  })
}

function eye(r:Rig,s:number) {
  const x=.221*s,y=1.565,z=.579
  const lid=r.joint('blink.'+s,[x,y,z])
  const rim=r.bind!(0,0)[0]
  const gaze=r.joint('gaze.'+s,[x,y,z],lid)
  const pupil=r.bind!(0,0)[0]
  // Radius, relief, pigment. Move the central disc within a fixed
  // rounded green rim instead of sliding the entire eye over the face.
  const lens=[
    [0,.055,0x060d10],[.078,.045,0x060d10],[.084,.043,0x060d10],
    [.088,.042,0x8beb73],[.114,.031,0xaaf883],[.131,.016,0x8de879],
    [.138,.005,0x499348],[.14,-.004,0x377134],[.132,-.043,0x377134],
  ]
  const row=(v:number)=>lens[Math.round(v*(lens.length-1))]
  r.bind=(_,v)=>[pupil,rim,smooth(.27,.74,v)]
  const start=r.positions.length
  r.rings(lens.length-1,32,(v,_,a)=>{
    const [radius,h]=row(v)
    return [x+radius*sin(a),y+radius*cos(a),z+h]
  },(_x,_y,_z,v)=>row(v)[2])
  r.coat(start,'ink')
  lid.rotation.set(-.304,s*.455,0,'YXZ')
  r.motion(({t,glance,action,talk})=>{
    const phase=t%4.41
    const look=smooth(1.42,1.51,phase)-smooth(2.19,2.27,phase)
    const blink=1-smooth(.037,.134,abs(phase-2.37))
    lid.scale.y=1-.93*blink*(1-smooth(.016,.11,talk))
    gaze.position.set(.017*look+.011*glance,.006*action,0)
  })
}

function smile(r:Rig) {
  const start=r.positions.length
  const mouth=r.joint('mouth',[0,1.361,.645])
  r.rings(24,8,(v,_,a)=>{
    const k=-cos(PI*v), taper=smooth(1,.93,abs(k))
    return [.169*k,1.361+.025*k*k+.012*taper*cos(a),
      .647-.028*k*k+.014*taper*sin(a)]
  },ink)
  r.coat(start,'ink')
  r.motion(({talk,action})=>{
    mouth.scale.y=1+.69*talk+.19*action
    mouth.position.y=1.361-neck-.013*talk
  })
}

export function fishArt():Actor {
  const r=new Rig('fish',hip,neck)
  const ease={last:0,blend:0}
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head)
  r.motion(m=>{
    ease.blend+=(m.glide-ease.blend)*decay(15,m.t-ease.last)
    ease.last=m.t
    m.glide=ease.blend
    const {t,run,glide,air,action,charge,climb}=m
    const beat=4.12*t, swim=max(run,glide,.56*air)
    // Replace the common walk cycle with a buoyant scull. The head
    // counter-rotates to keep the patient gaze level on each stroke.
    r.body.position.y=hip+.034*sin(beat+.54)+.106*swim+.066*action+.032*charge+.34*max(0,-bodyTurn.x)
    r.body.position.z=.158*action-.068*charge
    if(climb===undefined)bodyTurn.x+=.13*glide-.043*run+.047*swim*cos(beat)
    bodyTurn.y+=.18*run*cos(m.step)+.106*swim*sin(beat)
    bodyTurn.z=(.028+.081*swim)*sin(beat)-.095*m.punch
    headTurn.x-=.07+.109*glide
    headTurn.z-=.64*bodyTurn.z
  })
  body(r)
  for(const s of sides)paddle(r,s)
  r.coat(0,'shell')
  for(const s of sides)eye(r,s)
  smile(r)
  return r.finish()
}
