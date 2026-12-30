import { Color, CubicBezierCurve3, Vector3 } from 'three'
import { decay, mix, smooth, TAU } from '../math.ts'
import type { Actor } from '../contracts.ts'
import { ink, Rig, sides, wash } from './rig.ts'

const { sin, cos, PI, abs, max, sqrt }=Math
const yellow=wash(0xffcf2f,0xffdf41,.08,1.65)

// Blend the stance once per frame before the individual joints read it.
// A glide can start in mid-flap or end before the feet land.
function easeGlide(r:Rig) {
  const ease={last:0,blend:0}
  r.motion(m=>{
    ease.blend+=(m.glide-ease.blend)*decay(15,m.t-ease.last)
    ease.last=m.t
    m.glide=ease.blend
  })
}

// Each hip meets half of the breast ring. The other eight edges of the
// socket run down the centre of the belly and join the opposite leg.
function leg(r:Rig,s:number,cue:Strut,hip:number,body:number,seams:Map<number,number>) {
  const foot=r.joint('leg.'+s,[s*.267,.38,.045],r.body.parent!)
  const ankle=r.bind!(0,0)[0]
  const sole=[
    [0,.001,.001,.092],[.004,.12,.165,.092],[.026,.163,.223,.087],
    [.066,.185,.256,.081],[.12,.196,.269,.068],[.178,.202,.275,.048],
  ]
  const top=r.positions.length/3+10*24
  r.bind=(_,v)=>[ankle,body,smooth(.36,1,v)]
  r.rings(10,24,(v,u)=>{
    const j=Math.round(v*10), i=Math.round(u*24)
    const a=(s===1?i:16-i)*TAU/24-PI/6
    const [y,rx,rz,z]=sole[Math.min(j,5)]
    const x=.267+rx*sin(a), depth=z+rz*cos(a)
    if(j<=5)return [s*x,y,depth]
    const t=(j-5)/5, arc=PI*i/16, inner=PI*(i-16)/8
    const outer=i<=16
    const hipX=outer?.602*sin(arc):0
    const hipY=outer?.452:.452-.165*sin(inner)**.68
    const hipZ=-.024+s*(outer?.627*cos(arc):-.627*cos(inner))
    // Round over the inner thigh and flow into the flanks without a cuff.
    const midX=outer?mix(x,hipX,.32):0
    const midZ=mix(depth,hipZ,.48)
    const midY=outer?.313:hipY
    return [s*(mix(x,hipX,t)+t*(1-t)*(2*midX-x-hipX)),
      mix(y,hipY,t)+t*(1-t)*(2*midY-y-hipY),
      mix(depth,hipZ,t)+t*(1-t)*(2*midZ-depth-hipZ)]
  },yellow)
  for(let i=0;i<=16;i++)seams.set(top+i,hip+(s===1?i:(16+i)%32))
  // The inner edges run in opposite directions on the two legs.
  if(s===1)for(let i=17;i<24;i++)seams.set(top+i,top-11*24+40-i)
  const footTurn=r.turn(foot)
  r.motion(({step,run,air,glide,climb,carry})=>{
    const tuck=climb===undefined?max(glide,air*.58)*(1-carry):0
    const lift=s===1?cue.lift:0, walk=run*(1-tuck)
    const swing=-s*.48*walk*cos(step)-.59*lift+.74*tuck-.16*carry
    footTurn.set(swing,s*.09,s*(.29*lift+.13*air))
    // Let the broad sole rock from its heel to the leading edge.
    const dx=sin(swing),dy=cos(swing)
    let pivot=0
    for(let i=0;i<sole.length;i++){
      const row=sole[i]
      pivot=max(pivot,(.38-row[0])*dy+(row[3]-.045)*dx+row[2]*abs(dx))
    }
    foot.position.y=pivot+.089*walk*max(0,s*sin(step))+.064*lift+.092*tuck
    foot.position.z=.045+.175*lift-.12*tuck
  })
}

function breast(r:Rig,cue:Strut,seams:Map<number,number>) {
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  const hackles=r.joint('hackles',[0,1.278,.38],r.body)
  const down=r.bind!(0,0)[0]
  // Breathe through the breast itself. Fade out the puff before the
  // neck turns so there is no collar between the belly and the face.
  r.bind=y=>y>1.12?[body,head,smooth(1.12,1.49,y)]:
    [body,down,smooth(.452,.78,y)*smooth(1.12,.82,y)]
  const hip=r.positions.length/3
  r.lathe([
    [.452,.602,.627,-.024],[.601,.666,.698,-.008],[.79,.685,.721,.007],
    [.974,.658,.684,.023],[1.152,.59,.614,.046],[1.318,.508,.523,.086],
    [1.49,.475,.477,.136],[1.634,.465,.464,.147],[1.757,.447,.448,.146],
    [1.875,.387,.39,.133],[1.968,.271,.274,.118],[2.029,.123,.131,.109],
    [2.043,.002,.002,.105],
  ],yellow,32)
  for(const s of sides)leg(r,s,cue,hip,body,seams)
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head), hacklesTurn=r.turn(hackles)
  r.motion(({t,step,run,air,glide,talk})=>{
    // Hold the head still over each foot, then jab it forward in one beat.
    const jab=run*(1-glide)*(smooth(-.35,.4,-cos(step*2-.35))-.5)
    const breath=sin(2.68*t-.47)
    r.body.position.y+=glide*(.085+.037*sin(t*3.6)-.11*run*sin(step)**2)
    r.body.position.z=.037*jab
    bodyTurn.x+=.054*jab+.058*glide
    r.head.position.z=.117*jab+.008*breath+.043*talk
    headTurn.x-=.032+.112*jab+.2*glide+.061*talk
    hacklesTurn.x=-.027*breath-.052*run*sin(2*step-1.17)-.043*air-.041*talk
    hacklesTurn.z=.051*run*sin(step)
  })
}

// The whole paddle unfolds from a broad shoulder. Its trailing edge bends
// behind the stroke instead of separating into rigid flight feathers.
function wing(r:Rig,s:number,cue:Strut) {
  const arm=r.joint('wing.'+s,[s*.493,1.139,.035],r.body)
  const shoulder=r.bind!(0,0)[0]
  const wrist=r.joint('primaries.'+s,[s*.741,.784,-.063],arm)
  const tip=r.bind!(0,0)[0]
  r.bind=y=>[shoulder,tip,smooth(.96,.45,y)]
  r.lathe([
    [.349,.002,.002,-.348,s*.695],[.382,.061,.123,-.295,s*.721],
    [.469,.101,.235,-.211,s*.752],[.623,.141,.32,-.123,s*.767],
    [.799,.17,.372,-.03,s*.735],[.97,.174,.346,.048,s*.658],
    [1.117,.14,.266,.087,s*.561],[1.197,.085,.162,.091,s*.494],
    [1.234,.002,.002,.088,s*.445],
  ],wash(0xffbe27,0xffdd42,.33,.77),20)
  const armTurn=r.turn(arm), wristTurn=r.turn(wrist)
  r.motion(({t,step,air,run,action,glide,talk,charge,punch})=>{
    const lift=air*(1-glide), beat=t*11, soar=t*3.6+s*.28
    const reach=action*(s*punch<0?.31:1)
    const spread=max(glide,.71*air,reach)
    const balance=(.19+.09*s)*cue.wobble
    armTurn.set(.3*run*s*cos(step)*(1-glide)-1.28*reach+.14*lift*sin(beat)-.13*glide,
      -s*(.39*reach+.12*glide+.077*run),s*(.028*sin(t*3)+balance+.13*run+.23*talk+.46*charge+
      max(glide*(1.08+.12*sin(soar)),lift*(.86+.51*sin(beat)),.59*reach)))
    wristTurn.set(-.16*run*s*cos(step)*(1-glide)+.16*glide,.14*s*glide,
      s*(.22*spread+.34*lift*sin(beat-.98)+.149*glide*sin(soar-1.08)))
    wrist.scale.y=1+.42*spread
  })
}

// Sickle feathers rise together out of the rump, then curl over at
// different heights. Their broad faces follow the fan through each turn.
function train(r:Rig,cue:Strut) {
  const fan=r.joint('train',[.113,.828,-.49],r.body)
  const base=r.bind!(0,0)[0]
  const stem=new Vector3(.082,.689,-.35)
  const across=new Vector3(),out=new Vector3(),p=new Vector3(),tangent=new Vector3()
  const root=new Color(0xffac1c), light=new Color(0xffdf41), paint=new Color()
  for(let i=0;i<5;i++) {
    const f=i/4
    const spine=new CubicBezierCurve3(stem,
      new Vector3(.376+.408*f,1.695-.688*f,-.738+.205*f),
      new Vector3(.326+1.231*f,2.412-.855*f,-1.848+.783*f),
      new Vector3(-.239+1.716*f,1.32-.642*f,-1.725+.795*f))
    const axis=new Vector3(.88-.68*f,.04,.34+.55*f).normalize()
    const feather=r.joint('plume.'+i,[.205,.958,-.736],fan)
    const tip=r.bind!(0,0)[0]
    r.bind=(_,v)=>[base,tip,smooth(.23,.83,v)]
    r.rings(18,12,(v,u,a)=>{
      if(u===0){
        const t=.16*v+.84*(.5-.5*cos(PI*v))
        spine.getPoint(t,p)
        spine.getTangent(t,tangent)
        out.crossVectors(axis,tangent).normalize()
        across.crossVectors(tangent,out).normalize()
      }
      const size=max(.001,sin(PI*v))**.79*(1.41-.41*smooth(.18,.52,v))
      const w=(.254-.042*f)*size*sin(a), d=(.155-.019*f)*size*cos(a)
      return [p.x+w*across.x+d*out.x,p.y+w*across.y+d*out.y,p.z+w*across.z+d*out.z]
    },(_x,_y,_z,v,u)=>paint.copy(root).lerp(light,.14+.78*smooth(.14,.83,v)+.08*cos(2*TAU*u)))
    const featherTurn=r.turn(feather)
    r.motion(({t,step,run,charge,action,glide})=>{
      const wave=.042*sin(t*2.68-.57*i)+.062*run*cos(step-.42*i)
      const open=(f-.5)*(.396*action+.188*glide-.26*charge)
      featherTurn.set(wave,-open,-.44*open)
    })
  }
  const fanTurn=r.turn(fan)
  r.motion(({t,run,step,air,glide,charge,action,turntable})=>{
    fanTurn.set(.044*cos(t*2.68-.96)+.114*run*sin(step*2-1.31)-.27*air-.195*glide+.18*action,
      .047*sin(t*2)+.118*run*cos(step-.78)+.139*glide-.16*charge,
      -.033*cos(t*2)-.101*cue.poise+.158*cue.wobble+.19*action)
    if(turntable){
      fanTurn.x+=.51
      fanTurn.z+=.8
    }
    fan.scale.x=1+.14*glide+.11*action
  })
}

type Strut={aside:number,poise:number,lift:number,plant:number,wobble:number}

function stare(r:Rig,s:number,cue:Strut) {
  const x=s*.226,y=1.718,z=.536
  const lid=r.joint('blink.'+s,[x,y,z])
  const rim=r.bind!(0,0)[0]
  const gaze=r.joint('gaze.'+s,[x,y,z],lid)
  const pupil=r.bind!(0,0)[0]
  const start=r.positions.length
  // A single domed lens keeps the iris intact even in profile and when
  // blinking. Only the inner rings move with the pupil.
  const lens=[
    [0,.068],[.47,.059],[.614,.053],[.646,.051],[.842,.034],
    [.96,.017],[1,-.002],[.969,-.026],[.82,-.064],
  ]
  const mint=wash(0x8ce962,0x77edaa,1.56,.271)
  r.bind=(_,v)=>[pupil,rim,smooth(.375,.715,v)]
  r.rings(lens.length-1,24,(v,_,a)=>{
    const [radius,h]=lens[Math.round(v*(lens.length-1))]
    return [x+.149*radius*sin(a),y+.145*radius*cos(a),z+h]
  },(x,y,_,v)=>v<=.25?0x030909:v<.75?mint(x,y):0x40994e)
  r.coat(start,'ink')
  const lidTurn=r.turn(lid,'YXZ')
  r.motion(({t,talk,glide,glance})=>{
    const blink=1-smooth(.035,.144,abs(t%5.18-2.81))
    lidTurn.set(-.221,s*.438,0)
    lid.scale.y=1-.94*blink
    gaze.position.set(-s*.008-.019*cue.aside+.011*glance,.004*talk-.007*glide,0)
  })
}

function roosterFace(r:Rig,cue:Strut) {
  for(const s of sides)stare(r,s,cue)
  const soft=r.positions.length
  const cap=r.joint('comb',[0,1.972,.143])
  // A single scalloped crest across the skull on a diagonal.
  // Along the ridge, top, bottom, half thickness.
  const ridge=[
    [-.475,2.107,2.103,.001],[-.451,2.185,2.004,.064],[-.393,2.24,1.979,.104],
    [-.309,2.257,1.953,.121],[-.246,2.222,1.936,.127],[-.226,2.357,1.929,.14],
    [-.206,2.434,1.924,.146],[-.12,2.46,1.916,.154],[-.043,2.427,1.913,.155],
    [.034,2.351,1.904,.155],[.051,2.453,1.909,.148],[.118,2.489,1.921,.141],
    [.197,2.466,1.932,.135],[.264,2.39,1.946,.127],[.287,2.295,1.957,.121],
    [.341,2.333,1.976,.11],[.407,2.306,2.013,.083],[.442,2.25,2.063,.049],
    [.456,2.168,2.164,.001],
  ]
  r.rings(ridge.length-1,16,(v,_,a)=>{
    const [along,top,bottom,radius]=ridge[Math.round(v*(ridge.length-1))]
    const side=radius*sin(a),y=bottom+(top-bottom)*(.5-.5*cos(a))
    const d=along-.21*(y-2)
    return [.72*d+.694*side,y,.11+.694*d-.72*side]
  },wash(0xc9121e,0xff3625,1.962,.387))
  r.coat(soft,'shell')

  // Trace the smile directly against the curve of the face.
  const seam=r.positions.length
  const mouth=r.joint('mouth',[0,1.541,.612])
  r.rings(16,8,(v,_,a)=>{
    const u=2*v-1, radius=sqrt(max(.001,1-u**10))
    return [.145*u,1.541+.009*u**4+.012*radius*cos(a),.614-.024*u*u+.015*radius*sin(a)]
  },ink)
  r.coat(seam,'ink')
  const capTurn=r.turn(cap)
  r.motion(({step,run,t,air,talk,action})=>{
    capTurn.x=.053*sin(t*2.68-.56)+run*.21*sin(step*2-.88)-.21*air+.17*cue.plant-.13*cue.wobble-.17*action
    capTurn.z=.116*run*sin(step)+.124*talk+.124*cue.poise+.19*cue.wobble
    mouth.scale.y=1+2.1*talk
  })
}

/** A long inspection, one suspended foot, then a very short step. */
function ceremony(r:Rig) {
  const cue:Strut={aside:0,poise:0,lift:0,plant:0,wobble:0}
  const clock={start:0,last:0}
  const headTurn=r.turn(r.head), bodyTurn=r.turn(r.body)
  r.motion(({t,run,air,action,talk,charge,glide,climb})=>{
    // Ease out of an interrupted step. Start the inspection from scratch
    // once both feet are back on the ground.
    if(climb!==undefined||max(run,air,action,talk,charge,glide)>.04)clock.start=t
    const phase=(t-clock.start)%5.18
    if(t-clock.start<.5){
      const release=1-decay(24,t-clock.last)
      cue.aside*=release
      cue.poise*=release
      cue.lift*=release
      cue.plant*=release
      cue.wobble*=release
    }else{
      cue.aside=smooth(.71,.806,phase)-smooth(1.81,1.895,phase)
      cue.poise=smooth(.84,1.08,phase)-smooth(1.71,1.98,phase)
      cue.lift=smooth(1.12,1.28,phase)-smooth(1.625,1.737,phase)
      // The foot sticks. The rest of the bird needs two tries to stop.
      cue.wobble=smooth(1.71,1.86,phase)-1.46*smooth(1.86,2.03,phase)+.46*smooth(2.03,2.2,phase)
      cue.plant=smooth(1.69,1.77,phase)-smooth(1.77,1.93,phase)
    }
    clock.last=t
    const {poise,plant,wobble}=cue
    r.body.position.x=-.113*poise+.073*wobble
    r.body.position.y-=.042*plant
    headTurn.x+=.121*plant
    bodyTurn.z+=.082*poise-.098*wobble
    headTurn.z-=.176*poise-.134*wobble
    headTurn.y-=.172*poise
  })
  return cue
}

/** A golden pear, an oversized fan and one very deliberate step. */
export function roosterArt():Actor {
  const r=new Rig('rooster',.545,1.209)
  easeGlide(r)
  const cue=ceremony(r)
  const seams=new Map<number,number>()
  breast(r,cue,seams)
  for(const s of sides)wing(r,s,cue)
  train(r,cue)
  r.coat(0,'feather')
  roosterFace(r,cue)
  return r.finish(.54,true,mesh=>{
    // Both detail lists sample matching even columns along each hip seam.
    // Weld once after decimation so the normals remain smooth at either LOD.
    const index=mesh.geometry.index!.array
    for(let i=0;i<index.length;i++)index[i]=seams.get(index[i])??index[i]
    mesh.geometry.computeVertexNormals()
  })
}
