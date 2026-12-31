import * as T from 'three'
import type { Accessory, HeroId, Look } from '../sim/types.ts'
import { MeshBuilder, type Point } from './mesh.ts'
import { TAU, clamp } from './math.ts'
import * as pieces from './ornaments.ts'

export { dye } from './coatings.ts'

type Fit = {
  eyes: [halfSpan:number, y:number, front:number]
  mouth: [y:number, front:number]
  crown: [y:number, z:number]
  collar: [y:number, radiusX:number, radiusZ:number, z:number]
  frame: [halfWidth:number, top:number, bottom:number, z:number]
}

// Bind-space measurements. Ears, crests and raised tails are intentionally
// independent of the hat seat. All dimensions inherit the rig's own scale.
const fits:Record<HeroId,Fit>={
  frog: {eyes:[.155,2.131,.485],mouth:[2.01,.466],crown:[2.25,.23],collar:[1.69,.39,.423,.065],frame:[.77,2.54,.48,-.36]},
  powder:{eyes:[.123,2.111,.458],mouth:[2.009,.428],crown:[2.24,.18],collar:[1.68,.37,.4,.055],frame:[.91,2.55,.48,-.36]},
  bean:{eyes:[.331,1.015,.679],mouth:[.862,.681],crown:[1.45,.01],collar:[.815,.742,.684,0],frame:[1,1.76,.14,-.46]},
  sigma:{eyes:[.15,2.006,.457],mouth:[1.825,.466],crown:[2.185,.114],collar:[1.65,.52,.51,.034],frame:[1.16,2.49,.34,-.37]},
  dog:{eyes:[.206,1.747,.914],mouth:[1.433,.977],crown:[2.018,.52],collar:[1.231,.414,.406,.552],frame:[.72,2.4,.54,.15]},
  mai:{eyes:[.22,1.802,1.156],mouth:[1.464,1.516],crown:[2.153,.773],collar:[1.275,.385,.404,.568],frame:[.861,2.77,.484,.06]},
  cat:{eyes:[.274,1.32,.905],mouth:[1.124,.904],crown:[1.598,.44],collar:[.91,.717,.939,-.022],frame:[.926,2.07,.25,-.25]},
  mouse:{eyes:[.216,1.29,.453],mouth:[1.127,.483],crown:[1.632,.03],collar:[.998,.52,.493,.046],frame:[1.09,2.33,.19,-.29]},
  rabbit:{eyes:[.251,1.56,.534],mouth:[1.456,.527],crown:[1.895,.2],collar:[1.164,.621,.568,.027],frame:[.81,2.39,.29,-.28]},
  rooster:{eyes:[.226,1.718,.61],mouth:[1.541,.613],crown:[2.452,.18],collar:[1.328,.561,.6,.1],frame:[.94,2.72,.33,-1.048]},
  fish:{eyes:[.221,1.565,.65],mouth:[1.361,.654],crown:[1.911,.14],collar:[1.157,.613,.621,.074],frame:[1.04,2.281,.24,-.38]},
  soy:{eyes:[.162,1.412,.436],mouth:[1.216,.362],crown:[1.999,-.024],collar:[.92,.253,.274,.016],frame:[.659,2.277,.251,-.492]},
  tea:{eyes:[.294,1.422,.674],mouth:[1.107,.724],crown:[1.731,.108],collar:[.913,.695,.696,0],frame:[1.052,2.175,.261,-.458]},
  little:{eyes:[.225,1.203,.469],mouth:[1.024,.442],crown:[1.555,.015],collar:[.905,.475,.457,.039],frame:[.856,1.849,.17,-.3]},
  egg:{eyes:[.222,1.309,.557],mouth:[1.157,.618],crown:[1.605,0],collar:[.933,.703,.74,0],frame:[.881,1.929,.157,-.46]},
  veil:{eyes:[.155,3.059,.288],mouth:[2.943,.321],crown:[3.204,.04],collar:[2.679,.216,.212,-.014],frame:[.499,3.43,2.088,-.149]},
  bottle:{eyes:[.22,.993,.519],mouth:[.819,.466],crown:[1.834,0],collar:[.74,.513,.489,0],frame:[.783,2.092,.215,-.399]},
  trickster:{eyes:[.217,1.272,.543],mouth:[1.136,.542],crown:[1.849,-.116],collar:[.779,.78,.75,.013],frame:[1.019,2.28,.276,-.418]},
}

const gold=0xffbd39, light=0xffed99, bronze=0x9a4624, jade=0x10c6ab
const ink=0x24172c, cream=0xfffae4, red=0xf33946
const sides=[-1,1]
const loop=new T.TorusGeometry(1,.214,5,12)
function ring(m:MeshBuilder,at:Point,size:Point,color:number,rot?:Point|T.Quaternion) {
  m.append(loop,at,size,color,rot)
}

// Stepped gilt moulding, inset enamel and a leaf spray in each corner.
function frame(m:MeshBuilder,w:number,h:number) {
  const u=Math.min(w,h)*.122
  for(const s of sides){
    for(const [inset,depth,thickness,color] of [[0,0,1.42,bronze],[0,.34,1.24,gold],
      [0,.68,.51,bronze],[.51,.72,.22,light],[-.42,.72,.19,light]]){
      m.box([0,s*(h-u*inset),depth*u],[2*w+u*(thickness-2*inset),u*thickness,u*.6],color)
      m.box([s*(w-u*inset),0,depth*u],[u*thickness,2*(h-u*inset)-thickness*u,u*.6],color)
    }
    for(const t of sides){
      for(let i=1;i<=3;i++){
        const a=i*Math.PI/8
        m.oval([s*(w+u*Math.cos(a)),t*(h+u*Math.sin(a)),.14*u],
          [1.16*u,.35*u,.37*u],gold,[0,0,s*t*a],8)
      }
      m.rock([s*w,t*h,u],[1.112*u,1.112*u,.58*u],light,[0,0,.78])
      m.rock([s*w,t*h,1.36*u],[.74*u,.74*u,.4*u],jade)
    }
    m.oval([0,s*h,u],[1.68*u,.76*u,.35*u],light)
    m.rock([0,s*h,1.24*u],[.82*u,.58*u,.28*u],jade)
  }
}

// Two folded paper faces. The red pencil marks lie on the forward slope.
function exam(m:MeshBuilder) {
  const tilt=-.524
  m.box([0,0,0],[1.45,.072,.716],0xffedc8)
  for(const s of sides){
    m.box([0,.299,s*.174],[1.48,.812,.029],s>0?cream:0xffdb98,[s*tilt,0,0])
    m.box([0,.013,s*.356],[1.56,.127,.055],s>0?0xffe8af:cream,[s*.196,0,0])
  }
  const point=(x:number,y:number):Point=>[x,.299+y*Math.cos(tilt),.199+y*Math.sin(tilt)]
  const stroke=(x:number,y:number,u:number,v:number,w=.03,c=red)=>m.beam(point(x,y),point(u,v),w,c,w,8)
  for(const y of [-.195,0,.195])stroke(-.69,y,.69,y,.005,0x83cce3)
  stroke(-.434,.116,-.303,.214)
  stroke(-.303,.214,-.329,-.113)
  for(const x of [-.058,.261])ring(m,point(x,.054),[.119,.17,.138],red,[tilt,0,-.168])
  stroke(-.426,-.196,.373,-.144,.023)
  stroke(-.241,-.259,.456,-.194,.016)
  stroke(.448,.102,.506,.021,.021)
  stroke(.506,.021,.671,.251,.021)
}

function shades(m:MeshBuilder) {
  for(const s of sides){
    const x=s*.5
    m.oval([x,0,0],[.486,.39,.104],gold,[0,0,s*.112],20)
    m.oval([x,.003,.023],[.451,.356,.107],0x100f22,[0,0,s*.112],20)
    m.oval([x,.003,.058],[.393,.304,.094],0x293866,[0,0,s*.112],20)
    m.beam([x-.197,.014,.143],[x-.049,.198,.137],.029,0x98eafa,.021)
    m.beam([x-.111,-.019,.153],[x-.043,.071,.154],.016,cream)
    m.beam([s*.878,.155,0],[s*.824,.046,-1.123],.052,ink,.036)
    m.oval([s*.876,.154,.063],[.064,.063,.052],light)
  }
  m.beam([-.939,.254,.022],[.939,.254,.022],.041,ink)
  m.beam([-.149,.059,.018],[.149,.059,.018],.044,gold)
}

function pacifier(m:MeshBuilder) {
  for(const s of sides){
    m.oval([s*.353,0,0],[.63,.453,.21],cream,[0,s*.168,0])
    m.oval([s*.353,0,.037],[.575,.398,.214],0xff798d,[0,s*.168,0])
    m.oval([s*.648,.059,.192],[.094,.113,.031],0xc33763,[0,s*.29,0])
  }
  m.oval([0,0,.234],[.418,.394,.218],light)
  m.oval([0,0,.337],[.352,.334,.212],jade)
  m.oval([-.084,.109,.535],[.073,.046,.016],cream)
  ring(m,[0,-.393,.425],[.336,.395,.37],0x54f6d7)
}

function sticker(m:MeshBuilder) {
  // Crimped paper edge surrounding a bold percent sign.
  m.oval([0,0,0],[.99,.99,.122],light,undefined,24)
  for(let i=0;i<18;i++){
    const a=i*TAU/18
    m.oval([.856*Math.cos(a),.856*Math.sin(a),0],[.205,.205,.082],light,undefined,8)
  }
  m.oval([0,0,.062],[.863,.863,.145],red,undefined,24)
  for(const s of sides)ring(m,[s*.317,-s*.304,.196],[.171,.171,.235],cream)
  m.beam([-.329,-.501,.216],[.329,.501,.216],.064,cream)
}

function boba(m:MeshBuilder) {
  m.lathe([[-.65,.002],[-.646,.34],[-.594,.407],[.479,.532],[.489,.001]],0xf4ac71,20,1)
  for(let j=0;j<2;j++)for(let i=0;i<9;i++){
    const angle=TAU*(i+j*.5)/9, r=.368+.019*j
    m.oval([r*Math.sin(angle),-.501+.171*j,r*Math.cos(angle)],[.098,.098,.098],ink,undefined,8)
  }
  m.pillar([0,.032,0],.478,.512,.398,jade,20)
  m.oval([0,.045,.496],[.222,.214,.041],cream)
  m.rock([0,.053,.538],[.146,.148,.039],gold)
  m.pillar([0,.495,0],.562,.569,.116,cream,20)
  m.oval([0,.551,0],[.505,.209,.505],0xffdbb7,undefined,16)
  m.beam([0,.616,0],[.294,1.248,0],.08,red)
  m.beam([.178,.996,0],[.218,1.081,0],.081,cream)
  m.beam([.292,1.246,0],[.295,1.25,0],.055,ink)
  m.beam([-.264,.27,.448],[-.269,.382,.467],.029,cream)
}

function chain(m:MeshBuilder,x:number,z:number,cat:boolean) {
  const u=Math.sqrt(x*z), drop=(cat?.36:.42)*u
  const axis=new T.Vector3(1,0,0), q=new T.Quaternion()
  const pos=(a:number)=>{
    const c=Math.cos(a), drape=Math.max(0,c)**2
    // The front links flare over Cat's rounded bib as they descend.
    return new T.Vector3((x+(cat?.16*drape:0))*Math.sin(a),-drop*drape,z*c)
  }
  for(let i=0;i<28;i++){
    const a=TAU*i/28
    const tangent=pos(a+.01).sub(pos(a-.01)).normalize()
    q.setFromUnitVectors(axis,tangent)
    if(i%2)q.premultiply(new T.Quaternion().setFromAxisAngle(tangent,1.06))
    ring(m,pos(a).toArray(),[.151*u,.097*u,.139*u],i%2?light:gold,q)
  }
  const y=-drop-.229*u
  m.oval([0,y,z+.079*u],[.265*u,.283*u,.087*u],bronze)
  m.oval([0,y,z+.116*u],[.251*u,.269*u,.089*u],gold)
  m.rock([0,y,z+.195*u],[.162*u,.202*u,.07*u],jade)
  m.rock([-.037*u,y+.065*u,z+.241*u],[.056*u,.079*u,.03*u],cream)
}

function hatBone(bones:T.Bone[],hero:HeroId) {
  const special = hero === 'trickster' ? 'swirl' : hero === 'bottle' ? 'teat' : hero === 'rooster' ? 'comb' : 'head'
  return bones.find(b => b.name === special) ?? bones.find(b => b.name === 'head') ??
    bones.find(b => b.name === 'chest' || b.name === 'body')!
}

// The worn mesh and socket share a pivot, including the animated comb,
// teat and swirl. Measure the fitted top once, accounting for hat tilt.
export function hatSocket(root:T.Group,hero:HeroId,item?:Look['head']) {
  const mesh=root.getObjectByProperty('isSkinnedMesh',true) as T.SkinnedMesh
  const { bones, boneInverses }=mesh.skeleton
  const bone=hatBone(bones,hero)
  const point=new T.Object3D()
  point.name='cappa-socket'
  const worn=item && bone.getObjectByName(item)
  if(worn instanceof T.Mesh){
    worn.updateMatrix()
    const vertex=new T.Vector3(), attr=worn.geometry.attributes.position
    point.position.copy(worn.position)
    for(let i=0;i<attr.count;i++){
      vertex.fromBufferAttribute(attr,i).applyMatrix4(worn.matrix)
      point.position.y=Math.max(point.position.y,vertex.y)
    }
  }else{
    const [y,z]=fits[hero].crown
    point.position.set(hero==='trickster'?.101:0,y,z).applyMatrix4(boneInverses[bones.indexOf(bone)])
  }
  bone.add(point)
  return point
}

// Sample the unposed surface once before switching detail. Keep small
// appliqués tangent even on the bean's strongly curved belly.
function surface(mesh:T.SkinnedMesh,x:number,y:number){
  const ray=new T.Raycaster(new T.Vector3(x,y,2),new T.Vector3(0,0,-1))
  return ray.intersectObject(new T.Mesh(mesh.geometry,mesh.material),false)[0]
}

function applique(hit:T.Intersection|undefined,pos:T.Vector3,rot:T.Euler,lift:number){
  if(!hit)return
  const normal=hit.normal?.normalize()??new T.Vector3(0,0,1)
  pos.copy(hit.point).addScaledVector(normal,lift)
  rot.setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),normal))
}

// Attach rigid ornaments in the same rest space used to sculpt the mesh.
// Inverting the live head transform here would bake in its first idle pose.
function ornament(mesh:T.SkinnedMesh,hero:HeroId,item:Accessory) {
  const {eyes:[span,eyeY,eyeZ],mouth:[lipY,lipZ],crown:[capY,capZ],
    collar:[y,x,z,center],frame:[width,top,bottom,back]}=fits[hero]
  const {bones,boneInverses}=mesh.skeleton
  const torso=bones.find(b=>b.name==='chest'||b.name==='body')!
  const head=bones.find(b=>b.name==='head')??torso
  let bone=head, scale=1
  const m=new MeshBuilder()
  const pos=new T.Vector3(), rot=new T.Euler()
  const size=Math.sqrt(x*z)
  const hat=clamp(span*1.82,.278,.544)
  switch(item){
    case 'frame': {
      bone=torso
      // Leave room for corner flourishes below the lower rail.
      const rail=Math.max(bottom,width*.46)
      frame(m,width,(top-rail)/2)
      // Reserve clearance behind the brim through a head turn, even if
      // the wearer changes hats.
      pos.set(0,(top+rail)/2,Math.min(back,capZ-1.54*hat-.137))
      // Two narrow braces join the inner rails to the shoulder blades.
      for(const side of sides){
        const offset=y-pos.y
        m.beam([side*width,offset,0],[side*x*.44,offset,center-pos.z-z*.56],.045,bronze)
      }
      break
    }
    case 'exam':
    case 'boba':
    case 'crown':
    case 'shower':
    case 'chef':
    case 'sprout': {
      bone=hatBone(bones,hero)
      pos.set(hero==='trickster'?.101:0,capY,capZ)
      if(item==='exam'){
        scale=clamp(span*2.39,.378,.64)
        if(hero==='trickster'){
          // The curl snaps down towards the glasses during a strike.
          scale=.379
          pos.set(.049,capY+.064,capZ)
        }
        if(hero==='dog'){
          // The paper spans both moving ears. Seat its brim on a short band.
          pos.y+=.119
          m.pillar([0,-.144,0],.323,.36,.286,bronze,24)
          m.pillar([0,-.057,0],.349,.349,.053,gold,24)
        }
        rot.z=-.073
        exam(m)
      }else if(item==='boba'){
        scale=clamp(size*.79,.26,.43)
        pos.y+=.49*scale
        boba(m)
      }else{
        scale=item==='shower'&&hero!=='trickster'?hat*1.23:item==='sprout'?hat*1.21:hat
        if(item==='shower')pos.y+=.093*scale
        pieces[item](m)
      }
      break
    }
    case 'pixel':
    case 'shades':
      pos.set(hero==='trickster'?-.02:0,eyeY,eyeZ)
      scale=span*2
      if(item==='pixel')pieces.pixel(m)
      else shades(m)
      break
    case 'monocle':
      pos.set(span-(hero==='trickster'?.02:0),eyeY,eyeZ+.009)
      scale=span*(hero==='cat'?.91:1.16)
      if(hero==='dog'){
        // The brow recedes above the lid and rolls out towards the ear.
        // Seat the bezel at the brow and cheek without cutting the lower arc.
        scale=span*1.02
        pos.z-=.062
        rot.set(-.478,.61,0)
      }
      pieces.monocle(m)
      break
    case 'bandage': {
      // Keep the plaster below protruding eyes and beside broad smiles.
      const wide=hero==='tea'||hero==='dog'
      scale=span*(wide||hero==='bean'?.487:.61)
      const cheek=-span*(wide?1.49:hero==='bean'?1.38:1.17)
      const height=Math.min(lipY+.18*(eyeY-lipY),eyeY-(hero==='bean'?.697:.976)*span)
      pos.set(cheek,height,lipZ)
      applique(surface(mesh,cheek,height),pos,rot,.047*scale)
      rot.z-=.382
      pieces.bandage(m)
      break
    }
    case 'straw':
      pos.set(hero==='trickster'?-.018:0,lipY,lipZ)
      scale=clamp(span*1.54,.238,.46)
      rot.set(1.31,0,-.711)
      pieces.straw(m)
      break
    case 'pacifier':
      pos.set(hero==='trickster'?-.018:0,lipY,lipZ+.022)
      scale=Math.max(.125,span*.854)
      pacifier(m)
      break
    case 'sticker': {
      bone=hero==='veil' ? head : torso
      // Short torsos need room between the badge and the cheek or pacifier.
      scale=hero==='soy'?.116:hero==='bean'?.156:.324*size
      const badgeX=hero==='soy'?-.105:-.29*x
      const badgeY=hero==='soy'?.67:hero==='bean'?.467:Math.min(y-.33*size,eyeY-1.48*span-1.12*scale)
      pos.set(badgeX,badgeY,center+z*.968)
      applique(surface(mesh,badgeX,badgeY),pos,rot,.028*scale)
      rot.z+=.217
      sticker(m)
      break
    }
    case 'chain':
      bone=torso
      pos.set(0,y,center)
      chain(m,x,z,hero==='cat')
      break
    case 'bowtie': {
      bone=hero==='veil'?head:torso
      scale=clamp(size*.63,.165,.41)
      const height=hero==='soy'?y+.035:Math.min(y-.14*size,lipY-span*.81-.48*scale)
      const hit=surface(mesh,0,height)
      pos.set(0,height,(hit?.point.z??center+z)+.049*scale)
      pieces.bowtie(m)
      break
    }
    case 'wings':
    case 'cape': {
      bone=hero==='veil'?head:torso
      const long=hero==='mai'||hero==='dog'
      const shoulder=long?y+(item==='cape'?.29:.13):y
      const rear=long?back:center-z
      pos.set(0,shoulder,rear)
      if(item==='wings'){
        scale=width*.882
        pieces.wings(m)
      }else{
        const drop=long?.97:Math.min(shoulder*.79,Math.max(shoulder-bottom,.61*width))
        pieces.cape(m,width,drop,long,hero==='dog')
      }
      break
    }
  }
  const anchor=bones.indexOf(bone)
  return {geometry:m.geometry(),anchor,pos:pos.applyMatrix4(boneInverses[anchor]),scale,rot}
}

// The field batch forwards this same roughness/metalness pair per piece.
const finish:Record<Accessory,[roughness:number,metalness:number]>={
  exam:[.78,.055], boba:[.34,.055], crown:[.225,.68], shower:[.293,.041], chef:[.8,.015], sprout:[.405,.02],
  shades:[.34,.055], pacifier:[.34,.055], pixel:[.19,.25], monocle:[.2,.52], bandage:[.83,0], straw:[.26,.04],
  frame:[.34,.41], chain:[.34,.41], sticker:[.34,.055], wings:[.58,.045], bowtie:[.466,.067], cape:[.332,.216],
}

// Cache bind-space data only. Never retain the first wearer's bone or material.
const ornaments=new Map<string,ReturnType<typeof ornament>>()
export function clearOrnaments(){ornaments.clear()}
export function dress(mesh:T.SkinnedMesh,hero:HeroId,item:Accessory) {
  const key=hero+'/'+item
  let fit=ornaments.get(key)
  if(!fit)ornaments.set(key,fit=ornament(mesh,hero,item))
  const {geometry,anchor,pos,scale,rot}=fit
  const [roughness,metalness]=finish[item]
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness,metalness})
  const piece=new T.Mesh(geometry,material)
  piece.castShadow=piece.receiveShadow=true
  piece.name=item
  piece.position.copy(pos)
  piece.scale.setScalar(scale)
  piece.rotation.copy(rot)
  mesh.skeleton.bones[anchor].add(piece)
  return piece
}
