import type { Actor } from '../contracts.ts'
import { smooth } from '../math.ts'
import { Rig, sides, wash } from './rig.ts'
import { soyHead } from './soy-head.ts'

const { cos, max, sin } = Math
const honey=0xeda51e, gold=0xffd342, light=0xffdc61
const hip=.531, stance=.176

function body(r:Rig) {
  // Run the topology from the middle of the belly to the middle of the
  // back. Two close rings paint the bib directly onto the pear, even in
  // the packed battle mesh. The neck disappears into the underside of the jaw.
  const yellow=wash(honey,light,.17,.786), cream=wash(0xffebba,0xfff8dd,.246,.611)
  const angles=[0,.173,.337,.506,.657,.765,.81,.848,.89,1.01,1.16,1.34,
    1.52,1.68,1.85,2.02,2.19,2.36,2.53,2.7,2.86,3.01,Math.PI]
  r.rings(angles.length-1,36,(v,_,a)=>{
    const t=angles[Math.round(v*(angles.length-1))]
    const h=-sin(t)*sin(a), shoulder=1+.12*smooth(.57,.86,h)
    return [.377*sin(t)*cos(a)*(1-.21*h)*shoulder, .562+.417*h, .016+.349*cos(t)*(1-.16*h)*shoulder]
  },(x,y,_z,v)=>yellow(x,y).lerp(cream(x,y),smooth(8,6,v*(angles.length-1))),
  {rows:[0,2,4,6,8,10,12,14,16,18,20,22]})
  r.lathe([[.87,.224,.211,.016],[.924,.172,.163,.014],[.98,.13,.127,.012],
    [1.029,.122,.122,.012],[1.125,.155,.15,.012]],yellow,20,2,{rows:4})
}

function foot(r:Rig,s:number) {
  r.at(r.body)
  const torso=r.bind!(0,0)[0], x=s*stance
  const leg=r.joint('leg.'+s,[x,.12,0],r.body.parent!)
  const sole=r.bind!(0,0)[0]
  // Keep the little flat soles planted while the hips rock above them.
  r.bind=y=>[sole,torso,smooth(.133,.412,y)]
  r.lathe([[0,.001,.001,.066,x],[.005,.1,.142,.066,x],
    [.018,.127,.186,.068,x],[.047,.136,.202,.071,x],
    [.083,.134,.194,.065,x],[.124,.128,.159,.041,x],
    [.169,.13,.137,.01,x],[.246,.143,.148,0,x],
    [.327,.152,.151,-.005,x],[.397,.113,.098,0,x],[.426,.002,.002,0,x]],
    wash(0xe9a122,gold,.01,.33),16,2,{rows:[0,2,4,6,9,12,15,18,20]})
  return r.turn(leg)
}

function arm(r:Rig,s:number) {
  r.at(r.body)
  const torso=r.bind!(0,0)[0]
  const shoulder=r.joint('arm.'+s,[s*.238,.817,.011],r.body)
  const upper=r.bind!(0,0)[0]
  const hand=r.joint('hand.'+s,[s*.388,.401,.191],shoulder)
  const palm=r.bind!(0,0)[0]
  // One uninterrupted curve out from the shoulder, around the soft elbow
  // and back beside the cream patch. Let the thumb lead on the downswing.
  r.bind=y=>y>.837?[upper,torso,smooth(.837,.918,y)]:[upper,palm,smooth(.568,.423,y)]
  r.lathe([[.307,.001,.001,.22,s*.373],[.322,.055,.058,.217,s*.377],
    [.366,.085,.091,.203,s*.382],[.409,.09,.099,.187,s*.389],
    [.467,.088,.095,.153,s*.404],[.536,.095,.105,.111,s*.417],
    [.604,.108,.113,.074,s*.415],[.676,.118,.118,.047,s*.387],
    [.773,.119,.116,.025,s*.329],[.838,.109,.111,.012,s*.263],
    [.887,.08,.084,.005,s*.208],[.912,.001,.001,0,s*.152]],
    wash(0xf1ab25,light,.31,.53),16,2,{rows:11})
  r.at(hand)
  r.oval([s*.341,.416,.261],[.044,.058,.041],0xffc33e,[-.44,0,-s*.28],10)
  return {swing:r.turn(shoulder,'ZXY'),wrist:r.turn(hand)}
}

export function soyArt():Actor {
  const r=new Rig('soy',hip,1.061)
  body(r)
  const feet=sides.map(s=>foot(r,s)), arms=sides.map(s=>arm(r,s))
  const bodyTurn=r.turn(r.body), headTurn=r.turn(r.head)
  r.motion(({t,step,run,air,action,punch,charge,talk,climb,castAge,slot})=>{
    const age=castAge??1
    const flick=slot===0?smooth(0,.137,age)*smooth(.482,.158,age):0
    const skid=slot===1?smooth(0,.073,age)*smooth(.508,.233,age):0
    const dip=slot===2?smooth(0,.121,age)*smooth(.27,.125,age):0
    const heave=slot===2?smooth(.108,.302,age)*smooth(.787,.341,age):0
    const skill=max(flick,skid,dip,heave), reach=action*(1-skill)
    const free=1-max(reach,skill)
    const beat=step*1.29, stride=run*(1-skid)
    const sway=stride*sin(beat), bounce=stride*sin(beat)**2
    const bank=.012+.084*sway+.147*reach-.231*flick+.268*skid-.096*charge

    // Replace the common walk bounce with two quick pushes per cycle.
    r.body.position.x=.046*sway+.052*reach-.061*flick+.084*skid
    r.body.position.y=max(.424,r.body.position.y-.11*run*sin(step)**2+
      .072*bounce-.068*skid-.096*dip+(.092+.13*charge)*heave)
    bodyTurn.z=.48*bodyTurn.z-bank
    bodyTurn.y=.35*bodyTurn.y+.146*flick-.256*skid
    if(climb===undefined)bodyTurn.x=.53*bodyTurn.x-.31*skid+.157*dip-.14*heave
    headTurn.x+=-.101+.044*run-.088*reach+.18*skid-.083*dip
    headTurn.y+=.119*reach-.094*flick+.159*skid
    headTurn.z=.55*headTurn.z+.63*bank-.063*heave

    for(let i=0;i<feet.length;i++){
      const leg=feet[i], s=sides[i]
      const lift=stride*max(0,-s*sin(beat))
      const kick=s*cos(beat), slide=s*skid
      const plant=(s<0?.04:.007)*skid
      leg.node.position.set(s*(stance+.034*lift+.046*air+.061*skid+.041*dip),
        .12+.142*lift+.106*air+plant,
        (.307-.075*kick*kick)*stride*kick+air*(s*.166+.031)+.271*slide+.083*skid)
      leg.set(-.73*lift*kick-.47*s*air-.269*slide,
        s*(.118+.137*lift+.23*skid),-s*(.134*air+.085*lift))

      // Alternate hands against the running feet. Flick one wrist up for
      // the vial, skim with both arms swept back, then scoop and throw wide.
      const strike=s===(punch<0?-1:1)?reach:0, toss=s<0?flick:0
      const swing=free*(.73*stride*s*cos(beat-.29)-.19*talk+.035*sin(t*2.68))
      const spread=.082*run+.22*air+.22*(reach-strike)+.66*(flick-toss)
      const {swing:armTurn,wrist}=arms[i]
      armTurn.set(swing-1.26*strike-1.72*toss+1.02*skid-.47*dip-2.32*heave,
        s*(-.37*strike-.22*toss+.36*skid-.56*dip+.56*heave),
        s*(spread+(.93+.31*s)*skid-.19*heave+.023*sin(t*2.68+s)))
      wrist.set(-.24*run*free-.36*strike-.51*toss+.27*skid+.36*heave,0,
        s*(.14*talk+.28*toss-.23*dip+.2*heave))
    }
  })
  soyHead(r)
  return r.finish(.616)
}
