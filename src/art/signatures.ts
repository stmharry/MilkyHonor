import * as T from 'three'
import type { HeroId, Look, Signature } from '../sim/types.ts'
import type { dress } from './cosmetics.ts'
import { MeshBuilder, type Paint, type Point } from './mesh.ts'
import { mix, TAU } from './math.ts'

const {sin, cos, PI} = Math
const sides = [-1, 1]
const gold = 0xffaf26, lemon = 0xffec93, bronze = 0x9a421d, ivory = 0xfff8df
const navy = 0x171448, violet = 0x7837dc, jade = 0x00ba97
const ice = new T.Color(.21, 1.72, 2.45), rose = new T.Color(2.05, .12, .63)

// A cut stone with a raised centre on both faces. Splitting facets preserves
// the sharp ridges in the same smooth-shaded batch as cloth and petals.
function star(m:MeshBuilder, at:Point, r:number, tint:Paint, yaw=0, rays=4) {
  const [x,y,z] = at
  const rim = (i:number):Point => {
    const a = PI*i/rays, w = i%2 ? r*.38 : r
    return [x+w*sin(a)*cos(yaw), y+w*cos(a), z-w*sin(a)*sin(yaw)]
  }
  for (const s of sides) for (let i=0;i<2*rays;i++) {
    const start = m.positions.length/3
    m.vertex(x+s*r*.33*sin(yaw),y,z+s*r*.33*cos(yaw),ivory)
    m.vertex(...rim(i),i%2 ? lemon : tint)
    m.vertex(...rim(i-s),i%2 ? tint : lemon)
    m.indices.push(start,start+1,start+2)
  }
}

// A low lotus with the tips curled back. The pink inner whorl cups the
// cheeks, the jade sepal layer shows its gold midribs on the reverse.
function lotus(m:MeshBuilder) {
  for (const s of sides) {
    for (const [x,y,z,w,green] of [
      [.32,2.175,.095,.17,1],[.695,2.046,.035,.179,1],[.794,1.783,-.073,.128,1],
      [.478,2.137,.179,.15,0],[.679,1.942,.186,.144,0],[.532,1.794,.266,.107,0],
    ]) {
      const dx = x-.2, dy = y-1.585, length = Math.hypot(dx,dy)
      const point = (v:number,a:number):Point => {
        const bulge = sin(PI*v)**.82
        const cross = w*bulge*sin(a)
        return [s*(.2+dx*v)+cross*dy/length,1.585+dy*v-s*cross*dx/length,
          mix(-.093,z,v)+bulge*(.056*cos(a)+.092*sin(a)**2)-.046*v**4]
      }
      m.rings(8,8,(v,_,a)=>point(v,a),(_x,_y,_z,v,u)=>{
        if (v===1) return lemon
        if (green) return v<.35 ? 0x005561 : u===.5 ? 0x59ffd1 : jade
        return v<.25 ? 0xb41360 : v>.81 ? ivory : u===0 ? 0xffb8d3 : 0xff5289
      })
      if (green) for (let i=0;i<4;i++) {
        const vein = (v:number):Point => {
          const [px,py,pz] = point(v,PI)
          return [px,py,pz-.004]
        }
        m.beam(vein(.14+.2*i),vein(.34+.2*i),.012,gold,.008,5)
      }
    }
    m.beam([s*.35,1.69,.106],[s*.59,2.042,.118],.022,gold,.012)
    m.rock([s*.59,2.042,.118],[.044,.061,.044],lemon)
    m.oval([s*.402,1.685,.222],[.112,.099,.071],gold,undefined,8)
    m.rock([s*.402,1.685,.273],[.081,.086,.06],ice)
    m.beam([s*.41,1.655,.214],[0,1.646,-.209],.052,0x056862,.081)
  }
  m.oval([0,1.684,-.217],[.242,.153,.055],gold,[.6,0,0])
  m.oval([0,1.69,-.254],[.195,.121,.041],0x036451,[.6,0,0])
  for (let i=-1;i<=1;i++) m.rock([.108*i,1.69,-.287+.008*i*i],[.043,.061,.022],lemon,[.6,0,0])
}

// Saddle post bags with a folded envelope, a wax seal on each flap and
// swept brass flight feathers. The broad face reads in profile on all fours.
function courier(m:MeshBuilder) {
  for (const s of sides) {
    const x = s*.547, z = -.273
    m.box([x,.903,z],[.26,.494,.639],navy)
    m.box([x,.906,z],[.275,.421,.595],0x5532b6)
    for (const t of sides) {
      m.box([x,.91,z+t*.243],[.287,.513,.053],gold)
      m.box([x,.906+t*.201,z],[.28,.034,.661],0xd16232)
      m.oval([x,.898,z+t*.337],[.118,.144,.034],0x174aaf,undefined,8)
      star(m,[x,.898,z+t*.369],.117,gold)
    }
    m.box([s*.694,.915,z],[.052,.339,.532],ivory)
    for (const t of sides) {
      m.beam([s*.725,1.081,z+t*.259],[s*.725,.913,z],.016,bronze)
      m.beam([s*.722,.757,z+t*.258],[s*.722,.947,z],.012,0xe19a53)
    }
    m.pillar([s*.733,.906,z],.091,.086,.046,0xe12f65,10,[0,0,-s*PI/2])
    star(m,[s*.757,.906,z],.064,gold,s*PI/2)
    m.beam([x,1.14,z],[0,1.292,z],.059,navy,.084,8)
    m.beam([x,1.17,z],[0,1.332,z],.029,gold)
    for (let i=0;i<3;i++) {
      const y = 1.119+.092*i
      m.rings(6,8,(v,_,a)=>{
        const f = sin(v*PI)**.61
        const tilt=.36+i*.254
        const side=.081*f*sin(a)
        return [s*(.48+v*(.457-.059*i))+side*sin(tilt),y+v*(.153+.102*i)-s*side*cos(tilt),
          -.174-v*(.25+.038*i)+.099*f*cos(a)]
      },(_x,_y,_z,v)=>v>.76 ? lemon : i===1 ? 0x56c3ff : ivory)
    }
    m.oval([s*.603,1.165,-.122],[.165,.168,.091],gold)
    m.oval([s*.603,1.165,-.097],[.148,.151,.095],navy)
    star(m,[s*.603,1.165,-.001],.173,gold)
    star(m,[s*.603,1.165,-.222],.133,gold)
  }
}

// Articulated armour. Each socket rotates with its own upper arm, including
// when the forearm shortens to prop up Sigma's chin.
function pauldron(m:MeshBuilder,s:number) {
  const x=s*.755
  m.lathe([
    [1.202,.211,.216,.1,x],[1.226,.34,.335,.1,x],[1.266,.355,.352,.1,x],
    [1.324,.321,.33,.1,x],[1.355,.411,.38,.1,x],[1.397,.411,.38,.1,x],
    [1.445,.372,.369,.1,x],[1.472,.414,.411,.1,x],[1.522,.414,.411,.1,x],
    [1.658,.337,.331,.1,x],[1.752,.208,.207,.1,x],[1.785,.003,.003,.1,x],
  ],(_x,_y,_z,v,u)=>{
    const i=Math.round(v*11)
    if (i===3||i===6) return navy
    if (i===2||i===5||i===8) return lemon
    return cos(8*PI*u)<-.5 ? 0xd46813 : gold
  },16,1)
  for (const t of sides) {
    m.box([x,1.492,.1+t*.387],[.242,.242,.073],bronze,[0,0,PI/4])
    m.box([x,1.492,.1+t*.409],[.211,.211,.066],lemon,[0,0,PI/4])
    m.rock([x,1.492,.1+t*.463],[.096,.143,.075],0xe91642)
    for (let i=0;i<3;i++) {
      const a=.55+i*.378
      m.rock([x+s*.407*sin(a),1.493,.1+t*.406*cos(a)],[.033,.033,.033],ivory)
    }
  }
  for (let i=-1;i<=1;i++) {
    const tip:Point=[s*(1.248-.119*i*i),1.921-.152*i*i,.1+i*.269]
    m.beam([s*.936,1.593,.1+.166*i],tip,.112,bronze,.01,5)
    m.beam([s*.97,1.633,.1+.182*i],tip,.111,lemon,.003,5)
  }
  star(m,[s*1.163,1.49,.1],.176,0xff5212,s*PI/2)
}

// Hexagonal transducers below the ear hinges. Long split prisms sweep
// behind the skull and leave both the twitching ear and its lining exposed.
function frost(m:MeshBuilder) {
  for (const s of sides) {
    const y=1.708, z=.691
    for (const [x,r,h,c] of [
      [.446,.245,.092,navy],[.486,.238,.043,0x1589f4],[.506,.212,.029,0xbfffff],
      [.524,.18,.024,navy],[.536,.148,.021,0x2847a2],
    ]) m.pillar([s*x,y,z],r,r,h,c,6,[0,0,-s*PI/2])
    for (let i=0;i<6;i++) {
      const a=i*PI/3, node:Point=[s*.553,y+.126*cos(a),z+.126*sin(a)]
      m.beam([s*.553,y,z],node,.013,ice,.008,4)
      m.box(node,[.03,.04,.04],i%2 ? ice : rose)
    }
    m.rock([s*.561,y,z],[.023,.062,.062],ice)
    for (let i=0;i<3;i++) {
      const tip:Point=[s*(.566-.017*i),2.035-.213*i,.105+.06*i]
      const root:Point=[s*.45,1.807-.091*i,.599]
      const waist:Point=[mix(root[0],tip[0],.47),mix(root[1],tip[1],.47),.443]
      m.beam(root,waist,.037,0x2043bc,.084,4)
      m.beam(waist,tip,.084,i===1 ? 0x21adff : ice,.005,4)
      m.beam([s*.51,1.866-.105*i,.614],tip,.02,i===1 ? rose : ivory,.002,4)
    }
    // Two offset digital traces on the forward edge of the ear cup.
    for (const t of sides) {
      m.box([s*.483,y+t*.061,.898],[.109,.039,.042],t>0 ? ice : rose)
      m.box([s*(.54+t*.032),y+t*.185,.369],[.048,.084,.082],t>0 ? ice : 0x5789ff,[0,.21,.25])
    }
  }
}

// Pull the ends of a crescent to points, with a warm inner bevel wrapping
// around the back. The smaller moon rides the last joint of the curled tail.
function moon(m:MeshBuilder,[x,y,z]:Point,s:number,r:number) {
  m.rings(20,8,(v,_,a)=>{
    const angle=(v-.5)*4.28, w=r*sin(PI*v)**.79
    const d=r+.316*w*sin(a)
    return [x+s*d*cos(angle),y+s*d*sin(angle),z+.232*w*cos(a)]
  },(_x,_y,_z,v,u)=>v<.11||v>.89 ? ivory : u>.5 ? 0xffb834 : u===.25 ? 0x9951ed : 0xffedad)
}

function phantom(m:MeshBuilder) {
  for (const s of sides) {
    const x=s*.796
    m.oval([x,1.193,.215],[.177,.187,.153],navy)
    m.oval([s*.868,1.213,.294],[.142,.147,.125],violet)
    moon(m,[s*.885,1.298,.369],s,.252)
    star(m,[s*.921,1.312,.411],.127,0x5beaff)
    m.beam([s*1.029,1.083,.37],[s*1.029,.808,.37],.014,gold)
    for (const y of [.898,1.004]) m.rock([s*1.029,y,.37],[.042,.053,.042],lemon)
    m.rock([s*1.029,.755,.37],[.071,.129,.074],rose)
    m.pillar([s*1.029,.838,.37],.065,.038,.063,gold,8)
    // Layered indigo scarf ends swept along the cheeks.
    for (let i=0;i<2;i++) {
      m.rings(9,8,(v,_,a)=>{
        const w=sin(PI*v)**.73
        return [s*(.78+.33*w)+.061*w*sin(a),1.206-.209*i*v+.106*w*cos(a)+.256*v**3,
          .243-(.923-.121*i)*v]
      },(_x,_y,_z,v,u)=>v>.846 ? lemon : u===.25||u===.75 ? rose : i ? violet : navy)
    }
  }
}
function tailMoon(m:MeshBuilder) {
  m.pillar([-1.085,.905,-1.161],.148,.15,.094,gold,12,[.26,0,-.08])
  moon(m,[-.823,1.289,-1.07],-1,.208)
  star(m,[-.81,1.308,-1.07],.107,0xb787ff)
}

// Elliptic orbits cross at the sides of the long neck. Set their highest
// point below the chin so the star dial never enters the eye line.
function oracle(m:MeshBuilder) {
  for (const s of sides) {
    const orbit=(a:number):Point=>[.559*sin(a),2.572+s*.205*cos(a),.345*cos(a)-.022]
    m.rings(32,6,(v,_,a)=>{
      const b=TAU*v, [x,y,z]=orbit(b)
      return [x+.019*sin(b)*cos(a),y-.019*sin(a),z+.019*cos(b)*cos(a)]
    },s>0 ? gold : lemon)
    for (let i=0;i<8;i++) {
      const point=orbit(i*PI/4)
      if (i%4===2) continue
      m.rock(point,[.04,.04,.04],i%2 ? gold : ice)
    }
    const x=s*.563
    m.beam([s*.14,2.662,0],[x,2.572,-.022],.054,0x312584,.033)
    m.oval([x,2.572,-.022],[.124,.125,.11],violet)
    star(m,[x,2.572,.062],.223,gold)
    star(m,[x,2.572,-.105],.188,0x9a86ff)
    m.beam([x,2.491,-.022],[x,2.147,-.022],.012,gold)
    m.rock([x,2.273,-.022],[.042,.061,.04],lemon)
    m.rock([x,2.109,-.022],[.073,.144,.066],ice)
  }
  for (const t of sides) {
    const z=t*.34-.022
    m.oval([0,2.572,z],[.163,.221,.044],navy)
    for (let i=0;i<12;i++) {
      const a=i*PI/6
      m.box([.135*sin(a),2.572+.19*cos(a),z+t*.032],[.019,i%3 ? .039 : .072,.019],gold,[0,0,-a])
    }
    star(m,[0,2.572,z+t*.042],.151,violet,0,8)
    m.rock([0,2.572,z+t*.092],[.057,.089,.041],ice)
  }
}

type Mount = [bone:string, sculpt:(m:MeshBuilder)=>void, roughness:number, metalness:number]
const designs:Record<Signature,{hero:HeroId, mounts:Mount[]}> = {
  pondSovereign:{hero:'frog',mounts:[['head',lotus,.31,.29]]},
  starCourier:{hero:'dog',mounts:[['body',courier,.34,.24]]},
  gildedTitan:{hero:'sigma',mounts:sides.map(s=>['arm.'+s,m=>pauldron(m,s),.235,.655])},
  frostByte:{hero:'mai',mounts:[['head',frost,.18,.39]]},
  moonPhantom:{hero:'cat',mounts:[['head',phantom,.296,.38],['plume',tailMoon,.225,.53]]},
  celestialOracle:{hero:'veil',mounts:[['head',oracle,.24,.49]]},
}

// Cache only immutable geometry in bone-local space. The field batch keys
// by hero and piece name, so any optional fit adjustments live in the pose.
const templates = new Map<string,T.BufferGeometry>()
export function clearRegalia() { templates.clear() }

export function regalia(mesh:T.SkinnedMesh,hero:HeroId,id:Signature,look:Look):ReturnType<typeof dress>[] {
  const design = designs[id]
  if (design?.hero !== hero) return []
  const {bones,boneInverses} = mesh.skeleton
  return design.mounts.map(([bone,sculpt,roughness,metalness])=>{
    const anchor = bones.findIndex(b=>b.name===bone)
    let parent = bones[anchor]
    const name = 'signature/'+id+'/'+bone
    let geometry = templates.get(name)
    if (!geometry) {
      const m = new MeshBuilder()
      sculpt(m)
      geometry = m.geometry().applyMatrix4(boneInverses[anchor])
      templates.set(name,geometry)
    }
    const piece = new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness,metalness}))
    piece.name = name
    piece.castShadow = piece.receiveShadow = true
    if (look.back==='frame'||look.back==='cape'||look.back==='wings') {
      if (id==='pondSovereign') piece.scale.z=.87
      if (id==='moonPhantom'&&bone==='head') piece.scale.z=.72
      if (id==='starCourier') piece.position.z=look.back==='frame' ? -.215 : -.115
      if (id==='celestialOracle'&&look.back!=='frame') {
        // Nest the rear dial inside the robe clasp, keeping the front
        // dial at the same depth and both satellite drops clear.
        piece.scale.z=.67
        piece.position.z=.132
      }
    } else if (id==='celestialOracle'&&look.back) {
      // Below a bow, medallion or sticker the neck follows the torso.
      // Rebase the same dial on the torso pivot so head turns cannot
      // pull its supporting bars out of the shoulders.
      const body = bones.findIndex(b=>b.name==='body')
      parent = bones[body]
      piece.position.set(0,-.42,.047).applyMatrix4(boneInverses[anchor].clone().invert())
        .applyMatrix4(boneInverses[body])
    }
    parent.add(piece)
    return piece
  })
}
