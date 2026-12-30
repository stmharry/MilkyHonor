import { BufferAttribute, Color } from 'three'
import { decay, mix, smooth, TAU } from '../math.ts'
import type { Actor } from '../contracts.ts'
import { Rig, sides, wash } from './rig.ts'

const { abs, cos, sin, max, sqrt, PI } = Math
const gold=0xffcf37, olive=0x60562d
const cream=new Color(0xffefbf)
const neckZ=.512, columns=80

function underside(x:number,y:number,z:number) {
  return (1-smooth(.59,.97,y))*(1-smooth(.21,.47,abs(x)))*smooth(-.76,.53,z)*smooth(.233,.432,y)
}

// Horizontal sections from the shoulders to the crown. The last two values
// steer the columns around the smile and into the back of the mouth.
type Slice=[y:number,width:number,front:number,back:number,gap?:number,depth?:number]
const slices:Slice[]=[
  [.815,.514,.93,-1.05],
  [.882,.511,.938,-1.047],[.934,.504,.939,-1.035],[.986,.492,.936,-1.014],
  [1.031,.478,.93,-.987,.215],[1.074,.464,.926,-.951,.211],[1.119,.45,.925,-.903,.195],
  [1.163,.436,.927,-.835,.173],[1.203,.424,.932,-.75,.146],
  [1.235,.416,.937,-.663,.102],[1.256,.412,.941,-.588,.073],
  [1.268,.41,.943,-.527,.047],[1.274,.409,.944,-.489,.035,.008],
  [1.279,.408,.945,-.451,.048,.041],[1.288,.407,.946,-.387,.076,.104],
  [1.304,.406,.947,-.293,.101,.157],[1.326,.405,.948,-.2,.127,.189],
  [1.356,.404,.949,-.109,.151,.214],[1.391,.402,.95,-.034,.173,.232],
  [1.433,.399,.95,.027,.194,.24],[1.471,.395,.95,.065,.212,.232],
  [1.508,.391,.949,.09,.226,.209],[1.529,.388,.948,.1,.231,.16],
  [1.539,.387,.947,.104,.23,.1],[1.546,.386,.946,.107,.226,.046],
  [1.551,.385,.945,.109,.22,.01],[1.557,.384,.944,.111,.208],
  [1.575,.382,.94,.116],[1.612,.378,.932,.123],[1.659,.372,.919,.133],
  [1.717,.362,.902,.145],[1.775,.348,.883,.163],[1.826,.33,.862,.184],
  [1.875,.306,.836,.21],[1.918,.277,.803,.242],[1.955,.241,.764,.282],
  [1.988,.195,.715,.33],[2.012,.14,.658,.385],[2.027,.076,.595,.447],
  [2.033,.001,.522,.52],
]

// Keep the sculpt and the ink on the same surface. The bridge rolls into
// two cheek pads, with a shallow socket tucked under each rounded brow.
function relief(x:number,y:number) {
  const side=abs(x)
  const bridge=.096*(1-smooth(.01,.32,side))*(1-smooth(.014,.17,abs(y-1.559)))
  const chin=.049*(1-smooth(0,.25,side))*(1-smooth(.012,.14,abs(y-1.293)))
  const cheek=.036*(1-smooth(0,.146,abs(side-.235)))*(1-smooth(.024,.215,abs(y-1.505)))
  const orbit=1-smooth(.018,.151,abs(side-.202))
  const brow=.023*(1-smooth(0,.096,abs(y-1.827)))
  const lid=.014*(1-smooth(0,.074,abs(y-1.748)))
  return bridge+chin+cheek+orbit*(brow-lid)
}

function coat(r:Rig) {
  r.at(r.body)
  const body=r.bind!(0,0)[0]
  r.at(r.head)
  const head=r.bind!(0,0)[0]
  const fur=wash(gold,0xffdf49,1.24,.81)
  const throat=wash(0x511c29,0x260f19,1.29,.22)
  // Keep extra columns at the corners even in the compact index buffer.
  const rows=slices.length-1
  let turn=0,inside=false
  r.bind=()=>[body,head,turn]
  r.rings(rows,columns,(v,u,a)=>{
    const [y,rx,front,back,gap=.217,depth=0]=slices[Math.round(v*rows)]
    const col=Math.round(Math.min(u,1-u)*columns)
    const edge=Math.asin(Math.min(.69,gap/rx))
    const angle=col<12?edge*.95*col/12:col<=16?edge*(.95+.025*(col-12)):
      col<=24?mix(edge*1.05,.975,(col-16)/8):mix(.975,PI,(col-24)/16)
    const b=mix(Math.min(a,TAU-a),angle,smooth(.815,1.197,y)*(1-smooth(1.59,1.925,y)))
    const x=rx*sin(b)*(u>.5?-1:1), d=.5-.5*cos(b)
    const length=front-back
    const z=front-length*d+max(0,length-.8)*d*(1-d)*smooth(.934,1.29,y)
    const face=1-smooth(.21,.49,d)
    const smile=.051*(x/.23)**2*(1-smooth(.215,.366,abs(x)))*smooth(1.319,1.52,y)*(1-smooth(1.56,1.719,y))*face
    turn=mix(smooth(.935,1.686,y),smooth(.821,1.253,y),smooth(-.121,.675,z))
    inside=depth>0&&col<=14
    const inset=depth*(1-smooth(7,15,col))+(inside?.009:0)
    return [x,y+smile,z+face*relief(x,y)-inset]
  },(x,y,z)=>{
    if(inside)return throat(x,y)
    const muzzle=(1-smooth(.12,.29,abs(y-1.449)))*(1-smooth(.158,.294,abs(x)))*smooth(.66,.88,z)
    const fold=(1-smooth(.01,.082,abs(y-1.733)))*(1-smooth(.055,.148,abs(abs(x)-.206)))*smooth(.58,.72,z)
    return fur(x,y).lerp(cream,underside(x,y,z)+.22*muzzle).multiplyScalar(1-.19*fold)
  },{rows:[0,2,4,6,8,10,11,12,14,16,19,21,23,25,26,28,30,32,34,36,38,39]})
  r.coat(0,'fur')
}

function laugh(r:Rig) {
  r.at(r.head)
  const eyes=r.positions.length
  for(const s of sides) {
    // Follow the skull between the two sections either side of the lids.
    r.rings(18,8,(v,_,a)=>{
      const k=2*v-1, x=s*.206+.09*k
      const y=1.731+.029*(1-k*k), t=(y-1.717)/.058
      const rx=mix(.362,.348,t), front=mix(.902,.883,t), back=mix(.145,.163,t)
      const z=front-(front-back)*.5*(1-sqrt(1-(x/rx)**2))+relief(x,y)
      const w=sqrt(1-k*k)
      return [x,y-.016*w*sin(a),z+.003+.02*w*cos(a)]
    },0x200e12,{rows:10})
  }
  r.coat(eyes,'ink')

  // The bite socket also keeps the teeth and tongue out of coat dyes.
  r.joint('bite',[0,1.433,.977])
  // One curved enamel band rooted behind the upper lip. Shallow scallops
  // and a little local shadow suggest the individual teeth along its edge.
  const teeth=r.positions.length, enamel=new Color()
  r.rings(32,12,(v,_,a)=>{
    const k=2*v-1, x=.221*k
    const groove=(.5+.5*cos(8*PI*k))**3
    const h=(.044-.014*k*k-.003*groove)*sqrt(1-k**8)
    const y=1.528+.057*k*k+.002*groove
    return [x,y-h*sin(a),.991-.113*k*k+(.031-.009*groove)*cos(a)*sqrt(1-k**8)]
  },(x,y,z,v)=>{
    const shade=1-.43*smooth(.146,.222,abs(x))-.11*(.5+.5*cos(16*PI*v))**3
    return enamel.set(0xfff2d9).multiplyScalar(shade)
  },{rows:16})
  r.coat(teeth,'enamel')

  // The tongue curls up from the throat, over the lip, then down at the
  // tip. A shallow crease fades away before the rounded end.
  const tongue=r.positions.length
  r.rings(12,16,(v,_,a)=>{
    const w=sqrt(1-(2*v-1)**4), x=-.109*w*sin(a)
    const crease=.01*(1-smooth(.005,.046,abs(x)))*sin(PI*v)
    return [x+.019*v,1.31+.027*sin(PI*v)-.043*v**4+.035*w*cos(a)-crease,.811+.23*v]
  },wash(0xa13442,0xf37b79,1.267,.096),{rows:8})
  r.coat(tongue,'leather')
}

function chuckle(t:number) {
  const phase=t%5.6
  const burst=smooth(3.94,4.21,phase)-smooth(4.46,4.92,phase)
  return burst*sin(23*t)
}

function ears(r:Rig) {
  const start=r.positions.length
  r.at(r.head)
  const skull=r.bind!(0,0)[0]
  for(const s of sides){
    const ear=r.joint('ear.'+s,[s*.27,1.91,neckZ])
    const flap=r.bind!(0,0)[0]
    r.bind=(_,v)=>[skull,flap,smooth(.14,.78,v)]
    // Roll a broad, padded fold over the temple. Turning the section more
    // slowly than the spine keeps the inside of the bend from pinching.
    const shade=wash(olive,0x897748,1.61,.54)
    const lining=new Color(0x60452e)
    r.rings(26,20,(v,_,a)=>{
      const bend=PI*v, fold=2.81*(v-.445)
      const x=.124+.364*v+.038*sin(bend)
      const y=1.807+.291*sin(bend)-.126*v*v
      const round=sqrt(1-v**8)
      const thick=(.069+.037*smooth(.5,.82,v))*round*cos(a)
      const width=(.109+.081*sin(bend)+.033*v)*round
      return [s*(x-sin(fold)*thick),y-cos(fold)*thick,neckZ+.073*v-s*width*sin(a)]
    },(x,y,z,v,u)=>shade(x,y).lerp(lining,.75*smooth(-.27,.67,cos(TAU*u))),{rows:13})
    const earTurn=r.turn(ear)
    r.motion(({t,run,step,air,talk})=>{
      earTurn.set(.26*run+.16*air+.095*run*cos(2*step-.7*s),0,
        s*(.031*sin(4*t+s)+.085*run+.072*talk+.045*chuckle(t-.064)*(1-run)))
    })
  }
  r.coat(start,'fur')
}

function tail(r:Rig) {
  const start=r.positions.length
  const wag=r.joint('wag',[0,1.035,-.88],r.body)
  const base=r.bind!(0,0)[0]
  const tip=r.joint('tip',[0,1.31,-1.259],wag)
  const end=r.bind!(0,0)[0]
  r.bind=(_,v)=>[base,end,smooth(.36,.91,v)]
  r.rings(24,16,(v,_,a)=>{
    const angle=-1.936+2.906*v
    const w=(.094-.044*v*v)*sqrt(1-v**11)
    return [-w*sin(a),1.362+(.416+w*cos(a))*sin(angle),-.948-(.484+w*cos(a))*cos(angle)]
  },wash(gold,0xffdc49,.99,.61),{rows:12})
  r.coat(start,'fur')
  const wagTurn=r.turn(wag), tipTurn=r.turn(tip)
  r.motion(({t,run,talk,step})=>{
    const beat=t*6.1+.34*sin(2*t), swing=.34+.19*run+.23*talk
    wagTurn.set(.049*cos(beat*2)+.066*run*cos(step*2)+.052*chuckle(t-.106)*(1-run),.47*swing*sin(beat),swing*sin(beat))
    tipTurn.z=.72*swing*sin(beat-.91)
  })
}

// One quarter of the belly grows out of each ankle. Its outside edge
// joins the chest ring. The other two edges meet the neighbouring legs.
function leg(r:Rig,s:number,front:boolean,seams:number[]) {
  const x=s*(front?.346:.317), z=front?.626:-.756
  r.at(r.body)
  const body=r.bind!(0,0)[0]
  const paw=r.joint((front?'hand.':'boot.')+s,[x,.087,z],r.body.parent!)
  const foot=r.bind!(0,0)[0]
  let weight=0
  r.bind=()=>[foot,body,weight]
  const start=r.positions.length
  const fur=wash(0xca9036,gold,.03,.178), tip=new Color(olive)
  const rows=18, cols=48, sign=front?1:-1
  // Each foot rolls from its soft toe pads into a narrow ankle, then
  // fans out into the shoulder or the slightly deeper rear haunch.
  const sole=[
    [0,.001,.001,.071],[.002,.114,.148,.071],[.021,.139,.192,.075],
    [.067,.151,.21,.079],[.107,.148,.201,.076],[.15,.137,.17,.047],
    [.195,.132,.151,.008],[.248,.137,.153,-.012],
  ]
  r.rings(rows,cols,(v,u)=>{
    const j=Math.round(v*rows), i=Math.round((s===sign?u:1-u)*cols)%cols
    const a=i<20?mix(-.76,2.15,i/20):mix(2.15,TAU-.76,(i-20)/28)
    const dx=s*sin(a), dz=sign*cos(a)
    if(j<sole.length){
      const [y,w,d,shift]=sole[j]
      const toes=smooth(.49,.94,dz)*smooth(0,.021,y)*(1-smooth(.084,.173,y))
      const cleft=.023*toes*(1-smooth(0,.31,abs(abs(dx)-.36)))
      weight=smooth(.095,.815,y)
      return [x+w*dx,y,z+d*dz+shift-cleft]
    }
    const ankle=sole.length-1, t=(j-ankle)/(rows-ankle)
    const arc=i<=20?i/20:i<=34?(34-i)/14:(i-34)/14
    const h=arc*PI/2
    const tx=i>34?0:s*.514*sin(h)
    const tz=-.06+(i<=20?cos(h):i<=34?0:sin(h))*sign*.99
    const ty=i<=20?.815:.815-.451*cos(h)
    const bulge=sin(PI*t)
    const y=mix(.248,ty,t)+.028*bulge*smooth(.04,.39,.815-ty)
    // Keep weights constant around each ring when the paw lifts.
    weight=smooth(.095,.815,mix(.248,.815,t))
    const w=smooth(.11,1,t)
    if(j===rows)seams.push(r.positions.length/3)
    return [mix(x+.137*dx,tx,w)+dx*(front?.036:.049)*bulge,y,
      mix(z-.012+.153*dz,tz,w)+((front?.039:.058)*dz+(front?-.017:.031))*bulge]
  },(px,y,pz)=>{
    const toe=smooth(.064,.198,pz-z)*(1-smooth(.087,.173,y))
    return fur(px,y).lerp(cream,underside(px,y,pz)).lerp(tip,toe)
  },{rows:[0,1,2,4,6,8,10,12,14,16,18]})
  r.coat(start,'fur')
  // Opposing pairs move together. Ease the swing through the air but
  // keep the speed of the loaded paw nearly constant along the ground.
  const diagonal=front?s:-s
  const pawTurn=r.turn(paw)
  r.motion(({run,step,air,action,punch,climb})=>{
    const phase=diagonal*sin(step), lift=max(0,phase)**2*run
    const stride=diagonal*cos(step)
    const travel=run*(.252*stride+.076*stride**3)
    const reach=front&&s*punch>=0?action*(1-.26*action):0
    paw.position.set(x+s*(.071*air+.095*reach),.087+.179*lift+.464*reach+air*(front?.27:.176),
      z-travel+.422*reach+air*(front?.225:-.19))
    pawTurn.x=.23*lift-.94*reach-.24*air
    if(climb!==undefined){
      paw.position.y=(front?.56:.17)+(front?.145:.074)*diagonal*cos(climb)
      paw.position.z=z+.29+diagonal*.18*sin(climb)
      pawTurn.x=front?-.58:-.3
    }
  })
}

export function dogArt():Actor {
  const r=new Rig('dog',.774)
  r.head=r.joint('head',[0,1.256,neckZ],r.body)
  coat(r)
  laugh(r)
  ears(r)
  tail(r)
  const seams=Array.from({length:columns},(_,i)=>i)
  for(const s of sides)for(const front of [false,true])leg(r,s,front,seams)
  const mood={line:-Infinity,time:0,turn:0}
  const headTurn=r.turn(r.head), bodyTurn=r.turn(r.body)
  r.motion(({t,run,step,air,action,talk,charge,climb})=>{
    const quiet=climb===undefined?(1-run)*(1-air)*(1-action)*(1-charge):0
    if(talk>.04)mood.line=t
    const phase=t%5.6
    const glance=smooth(3.249,3.708,phase)-smooth(4.84,5.56,phase)
    const laugh=quiet*chuckle(t)
    const turn=mood.turn=mix(mood.turn,quiet*.31*glance*smooth(.36,.95,t-mood.line),decay(16,t-mood.time))
    mood.time=t
    headTurn.y+=turn
    headTurn.z+=.43*turn+.078*talk
    headTurn.x+=.046*laugh-.092*talk+.062*run-.042
    r.body.position.y+=.018*laugh-.043*run*sin(step)**2
    // The long rump would pass below the hind paws on a steep climb.
    if(climb!==undefined){
      bodyTurn.x=-.52
      r.body.position.y+=.23
    }else bodyTurn.x+=.035*laugh-.117*run-.225*action
    bodyTurn.z+=.025*run*cos(step)
  })
  const weld=blendSeams(r,seams)
  return r.finish(.78,true,mesh=>{
    // The compact buffer keeps even columns along every shared edge.
    // Weld both lists so the lighting follows the moving skin as well.
    const geo=mesh.geometry, combined=geo.index!, index=combined.array
    for(let i=0;i<index.length;i++)index[i]=weld.get(index[i])??index[i]
    // Sample the full surface only. Counting compact faces a second
    // time would give every other column a different normal.
    geo.setIndex(new BufferAttribute(index.subarray(0,geo.drawRange.count),1))
    geo.computeVertexNormals()
    geo.setIndex(combined)
  })
}

// Relax adjacent triangles together across the four quarter seams. Keep
// duplicate edge vertices coincident so the compact rings join up too.
function blendSeams(r:Rig,seams:number[]) {
  const p=r.positions, index=r.indices
  const groups=new Map<string,number>()
  const ids=new Map<number,number>()
  if(r.cached)return ids
  for(const i of seams){
    const key=p.slice(i*3,i*3+3).map(n=>Math.round(n*1e5)).join()
    const id=groups.get(key)??i
    groups.set(key,id)
    ids.set(i,id)
  }
  const edges:number[]=[]
  const n=p.length/3, degree=new Uint8Array(n), delta=new Float64Array(p.length)
  for(let i=0;i<index.length;i+=3){
    for(let k=0;k<3;k++){
      const a=ids.get(index[i+k])??index[i+k]
      const b=ids.get(index[i+(k+1)%3])??index[i+(k+1)%3]
      if(p[3*a+1]<.205||p[3*a+1]>1.014)continue
      degree[a]++
      edges.push(a,b)
    }
  }
  for(let pass=0;pass<12;pass++){
    delta.fill(0)
    for(let i=0;i<edges.length;i+=2){
      const a=3*edges[i],b=3*edges[i+1]
      delta[a]+=p[b]-p[a]
      delta[a+1]+=p[b+1]-p[a+1]
      delta[a+2]+=p[b+2]-p[a+2]
    }
    for(let i=0;i<n;i++){
      if(!degree[i])continue
      const y=p[i*3+1]
      const blend=.81*smooth(.205,.396,y)*(1-smooth(.76,1.014,y))/degree[i]
      for(let k=0;k<3;k++)p[3*i+k]+=delta[3*i+k]*blend
    }
  }
  for(const [i,id] of ids)for(let k=0;k<3;k++)p[3*i+k]=p[3*id+k]

  return ids
}
