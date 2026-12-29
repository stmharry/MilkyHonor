import * as T from 'three'
import { mix, smooth, TAU } from './math.ts'
import type { MeshBuilder, Point } from './mesh.ts'

const { sin, cos, PI } = Math
const sides = [-1, 1]
const gold = 0xffb524, lemon = 0xffeb85, ruby = 0xe81952, ivory = 0xfffae7, ink = 0x1a1432

// The inside and outside share a scalloped rim. Each point flares out
// from the velvet band and ends in a pearl.
export function crown(m: MeshBuilder) {
  m.pillar([0,.074,0],.53,.58,.2,0xa51846,30)
  m.pillar([0,.004,0],.56,.566,.077,gold,30)
  m.pillar([0,.126,0],.588,.6,.048,lemon,30)
  m.rings(5,40,(v,_,a)=>{
    const peak=(.5+.5*cos(5*a))**2
    const [r,y]=[[.57,.132],[.627,.3],[.7+.08*peak,.364+.38*peak],
      [.633+.08*peak,.364+.38*peak],[.561,.3],[.51,.132]][Math.round(v*5)]
    return [r*sin(a),y,r*cos(a)]
  },(_x,_y,_z,v)=>v<.3?gold:v<.7?lemon:0xc36417)
  for(let i=0;i<5;i++){
    const a=i*TAU/5
    const at=(r:number,y:number):Point=>[r*sin(a),y,r*cos(a)]
    m.oval(at(.745,.742),[.085,.085,.085],lemon,undefined,8)
    m.rock(at(.652,.346),[.137,.173,.089],gold,[0,a,0])
    m.rock(at(.689,.35),[.102,.139,.091],i===0?ruby:0x00bfba,[0,a,0])
  }
}

// Gathered waterproof satin with an elastic frill and a tiny bath duck.
export function shower(m: MeshBuilder) {
  m.rings(12,48,(v,_,a)=>{
    const t=v*PI, r=sin(t)*(.907+.05*cos(12*a)*sin(t)**2)
    return [r*sin(a),.261-.446*cos(t),r*.86*cos(a)]
  },(_x,_y,_z,v,u)=>v<.39?0xff82b3:cos(12*TAU*u)<-.4?0xff9ec9:0xffc6da)
  m.pillar([0,.024,0],.724,.796,.114,0xee578a,24)
  for(let i=0;i<16;i++){
    const a=TAU*i/16
    m.oval([.785*sin(a),.048,.683*cos(a)],[.206,.095,.124],ivory,[0,a,.22],8)
  }
  m.oval([.268,.366,.717],[.218,.142,.125],gold)
  m.oval([.182,.5,.737],[.134,.14,.128],0xffdf46)
  m.oval([.353,.375,.824],[.114,.071,.041],lemon,[0,0,.24],8)
  m.oval([.144,.53,.854],[.027,.029,.024],ink,undefined,8)
  m.oval([.066,.468,.799],[.094,.044,.061],0xff6b21,undefined,8)
}

export function chef(m: MeshBuilder) {
  m.pillar([0,.246,0],.526,.551,.557,ivory,24)
  m.pillar([0,.068,0],.536,.54,.094,0xb01932,24)
  m.pillar([0,.137,0],.543,.544,.023,gold,24)
  // Star pin on the hatband.
  for(let i=0;i<5;i++){
    const a=i*TAU/5
    m.beam([0,.263,.544],[.118*sin(a),.263+.118*cos(a),.553],.05,gold,.005,5)
  }
  m.rings(5,40,(v,_,a)=>{
    const r=(.53+.133*v+.028*cos(10*a))*(1+.08*sin(v*PI))
    return [r*sin(a),.38+.344*v,r*cos(a)]
  },(_x,_y,_z,_v,u)=>cos(10*TAU*u)<-.4?0xb4c9e9:0xf3faff)
  for(let i=0;i<7;i++){
    const a=i*TAU/7
    m.oval([.461*sin(a),.782+.048*cos(a),.461*cos(a)],[.371,.347,.312],0xfffcf3,[0,a,0])
  }
  m.oval([0,.908,0],[.554,.35,.549],0xffffff)
}

export function sprout(m: MeshBuilder) {
  m.oval([0,0,0],[.275,.101,.209],0x139963)
  m.beam([0,0,0],[-.082,.331,0],.065,0x16814e,.048)
  m.beam([-.082,.322,0],[.022,.573,0],.051,0x4dbb43,.043)
  for(const s of sides){
    const point=(v:number):Point=>[.014+s*v*(s>0?.887:.779),
      .501+v*(s>0?.327:.16)+.174*sin(PI*v),.031*v]
    // Fit each vein to the arched, cupped blade.
    m.rings(10,10,(v,_,a)=>{
      const [x,y,z]=point(v), w=sin(v*PI)**.7
      return [x,y-s*.16*w*sin(a)-.12*w*cos(a)**2,z+.274*w*cos(a)]
    },(_x,_y,_z,v,u)=>v>.84?0xcaf658:u>.5?0x2cb945:0x80e342)
    for(let j=0;j<6;j++){
      const vein=(v:number):Point=>{
        const [x,y,z]=point(v)
        return [x,y-.052*sin(PI*v),z+.253*sin(PI*v)**.7]
      }
      m.beam(vein(j/7),vein((j+1)/7),.018,0xe2ff81,.013)
    }
  }
  m.oval([.558,.817,.184],[.081,.088,.082],0x8deeff,undefined,8)
  m.oval([.543,.849,.252],[.026,.024,.017],ivory,undefined,8)
}

export function pixel(m: MeshBuilder) {
  m.box([0,.227,0],[2.18,.146,.14],ink)
  for(const s of sides){
    m.beam([s*.974,.217,0],[s*.86,.074,-1.13],.06,ink,.04)
    m.box([s*.978,.223,.074],[.108,.072,.026],0xfa3587)
    for(let j=0;j<4;j++){
      m.box([s*.53,.089-.124*j,.007],[.952-Math.max(0,j-1)*.233,.126,.13],j<3?0x09081a:0x332559)
      const x=s*.53+.114*(j-1.6)
      m.box([x,.087-.124*j,.079],[.116,.124,.018],j===3?0x54bfff:0x9cffff)
      if(j<2)m.box([x+.24,.087-.124*j,.079],[.116,.124,.018],ivory)
    }
  }
}

const bezel = new T.TorusGeometry(.468,.047,8,32)
export function monocle(m: MeshBuilder) {
  // Open glass keeps every rig's painted or animated eye visible.
  m.append(bezel,[0,0,0],[1,1,1],gold)
  m.append(bezel,[0,0,.008],[.856,.856,.63],0x8ceaff)
  m.beam([-.342,.092,.044],[-.121,.348,.044],.023,ivory)
  m.beam([-.241,.099,.044],[-.135,.221,.044],.013,ivory)
  m.oval([.447,-.111,0],[.099,.091,.063],lemon,undefined,8)
  const bead=(v:number):Point=>[.462+.328*v+.093*sin(v*PI),-.137-.894*v,-.38*v*v]
  for(let i=0;i<10;i++){
    m.beam(bead(i/10),bead((i+1)/10),.02,gold)
    m.oval(bead(i/10),[.039,.047,.035],i%2?gold:lemon,undefined,6)
  }
  m.rock(bead(1),[.11,.147,.089],0x11cfab)
}

export function bandage(m: MeshBuilder) {
  m.box([0,0,0],[1.366,.606,.106],0xffb46c)
  for(const s of sides){
    m.pillar([s*.677,0,0],.303,.303,.104,0xffb46c,16,[PI/2,0,0])
    for(const t of sides)for(const x of [.474,.717])
      m.oval([s*x,t*.115,.053],[.043,.042,.015],0xa65838,undefined,6)
  }
  m.box([0,0,.064],[.694,.648,.049],ivory)
  for(const s of sides)m.box([0,0,.102],[s>0?.459:.15,s>0?.15:.459,.039],ruby)
}

export function straw(m: MeshBuilder) {
  // A rolled lip and a recessed interior read as a tube even from above.
  m.lathe([[-.13,.12],[1.617,.12],[1.649,.116],[1.649,.083],[1.593,.083],[1.348,.08],[1.348,.001]],
    (_x,_y,_z,v)=>v>.54?ink:v>.2?0xffeaa9:0xff355e,16,1)
  for(let i=0;i<4;i++)m.pillar([0,.224+i*.37,0],.123,.123,.14,ivory,16)
  m.pillar([0,.054,0],.143,.143,.081,0xe31a52,16)
}

export function wings(m: MeshBuilder) {
  for(const s of sides){
    // Long flight feathers fan out behind a second tier of small coverts.
    for(let i=0;i<4;i++){
      const h=.978-.125*i, tip=1.347-.126*i
      m.rings(10,10,(v,_,a)=>{
        const w=sin(PI*v)**.57
        return [s*(.21+tip*v)+.119*w*sin(a),-.073-.052*i+(h-.071*i)*v**1.61+.17*w*(1-s*sin(a)),
          -.205*v-.036*i+.121*w*cos(a)]
      },(_x,_y,_z,v)=>v<.26?0x86b2e6:v>.8?ivory:i%2?0xc8e4ff:0xe0f4ff)
    }
    for(const side of sides){
      for(let i=0;i<3;i++)
        m.oval([s*(.64-.1*i),.23-.168*i,-.148+side*.154],[.498-.044*i,.139,.101],
          i===0?ivory:0xe6faff,[0,0,s*(.61-.173*i)],10)
    }
    m.oval([s*.239,-.012,0],[.296,.281,.168],0xfffbe9)
  }
  m.rock([0,.006,-.184],[.203,.24,.103],gold)
  m.rock([0,.008,-.251],[.121,.166,.083],0x46d7f4)
}

export function bowtie(m: MeshBuilder) {
  for(const s of sides){
    m.oval([s*.539,0,0],[.491,.326,.159],0xa20d31)
    for(const t of sides)
      m.oval([s*.554,t*.128,.042],[.477,.213,.164],t>0?0xfb2847:0xde1536,[0,0,s*t*.346])
    m.beam([s*.218,0,.172],[s*.777,0,.172],.059,0x870c36,.009)
  }
  m.oval([0,0,.151],[.301,.282,.186],0xb60d2b)
  m.pillar([0,0,.149],.224,.231,.506,0xff3d47,10)
  m.rock([0,0,.368],[.108,.115,.056],lemon)
}

// Two faces of a pleated mantle, joined at the selvedges. The bright piping
// uses linear vertex colours so it also shines in the shared field material.
export function cape(m: MeshBuilder, width: number, drop: number, long: boolean, split = false) {
  const cyan=new T.Color(.05,2.8,3.7), pink=new T.Color(3.3,.07,1.3)
  const edge=20
  const cloth=(x:number,t:number,side:number):Point=>{
    const flare=.38+.68*t
    const hem=t*(1-.14*Math.abs(x)+.063*cos(3*PI*x))
    const fold=width*(.245*x*x-.062*cos(3*PI*x)+side*.024)
    // On four legs the centre panel follows the spine before falling
    // past the rump. Let the outside folds hang over the flanks.
    if(long){
      // On Dog leave the middle of the saddle open around the waving
      // tail. The two longer corners fall to either side of the haunches.
      const trail=split?t*mix(.58,1,smooth(.24,.8,Math.abs(x))):t
      const drape=mix(trail**4,1,x**4)
      return [x*width*flare,-drop*hem*drape-fold,-1.44*trail-.11*trail*trail+fold*.34]
    }
    return [x*width*flare,-drop*hem,-width*.634*t+fold]
  }
  m.rings(12,2*(edge+1),(v,u)=>{
    const i=Math.round(u*2*(edge+1)), front=i<=edge
    const x=(front?i:2*edge+1-i)/edge*2-1
    return cloth(x,1-v,v===0||v===1?0:front?1:-1)
  },(_x,_y,_z,v,u)=>{
    const i=Math.round(u*2*(edge+1)), j=i<=edge?i:2*edge+1-i
    if(j===0||j===edge||v===0)return j<edge/2?cyan:pink
    if(j===1||j===edge-1||v<.16)return 0x442475
    return i<=edge?0x681948:cos(3*PI*(j/edge*2-1))>0?0x372281:0x171740
  })
  for(const s of sides){
    const pos=cloth(s*.8,0,-1)
    m.rock(pos,[.124*width,.113*width,.097*width],s<0?cyan:pink)
    // Twin chevrons follow the folds on the outside of the cloak.
    for(const t of [.31,.48]){
      const chevron=(v:number)=>cloth(s*v*.56,mix(t+.207,t,v),-2)
      for(let j=0;j<6;j++)
        m.beam(chevron(j/6),chevron((j+1)/6),.031*width,s<0?0x41ffff:0xff4fe1)
    }
  }
}
