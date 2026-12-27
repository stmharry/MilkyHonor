import { brass, gold, ivory, type Enamel, type Part, type Point } from './sculpt.ts'

const jade = 0x193c43
const tile = 0x27716f
const shadow = 0x789b86
const bronze = 0x9d5024
const tau = Math.PI * 2

// Six shared vertices suffice for enamel studs and flecks of fire.
function stud(p: Part, color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
  p.at(x,y,z).loft(color,[[-h,0],[0,w,d],[h,0]],4)
}

// The crystal finale leaves the same sixteen-sided rim and eight sockets.
function footing(p: Part, c: Enamel, r: number) {
  p.loft(shadow, [[0,r*.95],[.07,r],[.18,r],[.24,r*.91]], 16, true)
  p.loft(ivory, [[.18,r*.96],[.24,r*.98],[.39,r*.92],[.42,r*.76]], 16)
  p.loft(brass, [[.35,r*.94],[.41,r*.94],[.43,r*.84]], 16)
  p.loft(c.deep, [[.42,r*.85],[.59,r*.8]], 16, true)
  p.loft(gold, [[.55,r*.83],[.62,r*.83],[.64,0]], 16)
  p.around(8,r*.84,(socket,i)=>{
    stud(socket,i%2 ? gold : c.gem,0,.49,0,.125,.105,.069)
  })
}

// Six ridges sweep up from a dark soffit. Between them the roof sags in
// two pitches, leaving a thin line of sun along the scalloped lip.
function eaves(p: Part, y: number, r: number) {
  const profile = [
    [.52,-.15,0,jade], [.98,-.1,.25,bronze], [1,0,.26,gold],
    [.93,.035,.23,brass], [.72,.09,.08,tile], [.48,.31,0,tile],
  ]
  const point = (row: number, i: number): Point => {
    const [d,h,lift] = profile[row]
    const a = i*tau/24
    const corner = [1,.23,0,.23][i%4]
    const radius = r*d*(.89+.11*corner)
    return [radius*Math.sin(a), y+r*(h+lift*corner), radius*Math.cos(a)]
  }
  for (let i=0; i<24; i++) {
    for (let j=1; j<profile.length; j++) {
      p.face(profile[j][3], point(j-1,i), point(j-1,i+1), point(j,i+1), point(j,i),
        i%4===0 ? 1.18 : i%4===3 ? .76 : 1)
    }
  }
}

// Cupped petals turn back towards the jewel above the widest section.
// A raised golden keel continues into the point above the porcelain.
function petal(p: Part, c: Enamel, y: number, h: number, w: number, flare: number) {
  p.loft(ivory, [
    [y,w*.39,.12], [y+.29*h,w*.69,.18,0,flare*.23],
    [y+.6*h,w,.19,0,flare*.73], [y+.82*h,w*.63,.125,0,flare*.98],
    [y+.96*h,0,0,0,flare*.97],
  ], 8)
  p.loft(brass, [
    [y,0,0,0,.11], [y+.29*h,w*.13,.042,0,flare*.23+.175],
    [y+.6*h,w*.34,.064,0,flare*.73+.17], [y+.82*h,w*.23,.05,0,flare*.98+.11],
    [y+.94*h,0,0,0,flare+.025],
  ], 4)
  stud(p,c.gem,0,y+.61*h,flare*.73+.228,w*.21,.14*h,.048)
  p.loft(gold, [[y+.81*h,w*.65,.13,0,flare*.98],
    [y+.925*h,w*.33,.083,0,flare], [y+h,0,0,0,flare*.9]], 6, true)
}

// Hollow in section, with open sky between the spinning seal and the stone.
// Four long diamond strokes alternate with pairs of short enamel notches.
function seal(p: Part, c: Enamel, y: number, r: number, base: boolean) {
  const orbit = p.hinge([0,y,0], (b,m)=>{
    b.rotation.set(.14+.045*m.breath, m.time*(base ? .51 : -.57), .07*m.breath, 'YXZ')
    b.position.y += .1*m.attack+.041*m.breath
  })
  orbit.loft(brass, [[y+.03,r-.11],[y-.056,r-.11],[y-.056,r],[y+.024,r]],32)
  orbit.loft(gold, [[y+.024,r],[y+.03,r-.11]],32)
  orbit.around(8,r-.05,(glyph,i)=>{
    if (i%2) {
      for (const s of [-1,1]) stud(glyph,c.gem,.078*s,y+.02,0,.047,.057,.14)
    } else {
      stud(glyph,gold,0,y,0,.157,.117,.245)
      stud(glyph,c.glow,0,y+.09,0,.081,.072,.145)
      if (base) {
        glyph.gem(c.mid,0,y-.24,0,.165,.43,.18,5)
        glyph.gem(c.gem,0,y+.23,0,.124,.32,.133,5)
      }
    }
  })
}

type Section = [y: number, radius: number]

// Lay the broken seams on the same eight planes as the facets. At bind
// (including the finale) they are tucked inside the stone. Each hinge lifts
// two opposing branches clear as health falls, following the gem's spin.
function fractures(heart: Part, profile: Section[], center: number) {
  const paths = [[0,-.19,.21,-.12,0], [0,.24,-.16,.1,0], [0,-.08,.18,-.14,0]]
  for (let stage=0; stage<paths.length; stage++) {
    const cracks = heart.hinge([0,center,0],(b,m)=>{
      const scale = m.damage > .24+stage*.24 ? 1.15 : 1
      b.scale.set(scale,1,scale)
    })
    cracks.around(2,0,plane=>{
      const path = paths[stage]
      for (let k=1; k<profile.length; k++) {
        const [ay,ar] = profile[k-1], [by,br] = profile[k]
        for (let j=0; j<2; j++) {
          const w = j ? .027 : .064
          const z = j ? .839 : .82
          const ax = ar*path[k-1], bx = br*path[k]
          const color = j ? 0xffcc58 : 0x39162a
          if (!ar) plane.face(color,[0,ay,0],[bx+w,by,z*br],[bx-w,by,z*br])
          else if (!br) plane.face(color,[ax-w,ay,z*ar],[ax+w,ay,z*ar],[0,by,0])
          else plane.face(color,[ax-w,ay,z*ar],[ax+w,ay,z*ar],[bx+w,by,z*br],[bx-w,by,z*br])
        }
      }
    }, Math.PI/8+stage*Math.PI/4)
  }
  const radius = profile[1][1]
  heart.around(6,0,(node,i)=>{
    const dx = Math.sin(i*tau/6), dz = Math.cos(i*tau/6)
    const spark = node.hinge([0,center,0],(b,m)=>{
      const t = (m.time*.89+i*.382)%1
      const amount = Math.min(1,Math.max(0,(m.damage-.32)*2.3)+m.hurt)
      const r = (.77+.68*t)*radius
      b.position.x += r*dx
      b.position.z += r*dz
      b.position.y += 1.25*t-.32
      b.scale.setScalar(.001+Math.sin(t*Math.PI)*amount)
    })
    stud(spark,i%2 ? 0xff8731 : 0xffef95,0,center,0,.069,.162,.069)
  })
}

function jewel(p: Part, c: Enamel, base: boolean) {
  const center = base ? 2.94 : 3.45
  const profile: Section[] = base
    ? [[1.27,0],[2.52,.93],[3.52,.845],[4.15,.38],[4.61,0]]
    : [[2.55,0],[3.18,.68],[3.71,.57],[4.06,.29],[4.32,0]]
  // The finale drives the first two hinges (heart, seal) directly.
  const heart = p.hinge([0,center,0],(b,m)=>{
    b.position.y += (base ? .102 : .064)*m.breath-.16*m.attack-.07*m.hurt
    b.rotation.y = m.time*(base ? -.34 : .46)
    b.scale.setScalar(1+.042*m.breath+.12*m.attack-.052*m.hurt)
  })
  seal(p,c,base ? 2.78 : 3.53,base ? 1.51 : 1.13,base)
  const point = (k: number, i: number): Point => {
    const [y,r] = profile[k], a = tau*i/8
    return [r*Math.sin(a), y, r*Math.cos(a)]
  }
  for (let i=0; i<8; i++) {
    const a = point(1,i), b = point(1,i+1), d = point(2,i), e = point(2,i+1)
    const f = point(3,i), g = point(3,i+1)
    const light = [1.3,.73,1,.86][i%4]
    heart.face(c.deep,point(0,i),b,a)
    heart.face(c.mid,a,b,e,undefined,light)
    heart.face(i%3 ? c.gem : c.mid,a,e,d,undefined,light*.83)
    heart.face(c.mid,d,e,f,undefined,light)
    heart.face(i%4 ? c.gem : c.glow,e,g,f,undefined,light)
    heart.face(i%2 ? c.mid : c.gem,f,g,point(4,i),undefined,light)
  }
  fractures(heart,profile,center)
}

export function tower(p: Part, c: Enamel, tier: number) {
  footing(p,c,1.4)
  p.loft(c.deep,[[.59,1],[.99,.69],[1.87,.57],[2.32,.77]],12,true)
  p.around(6,0,flute=>{
    flute.loft(ivory,[[.57,.39,.23,0,.86],[.86,.315,.23,0,.765],
      [1.31,.217,.17,0,.61],[1.83,.19,.145,0,.56],[2.21,.31,.19,0,.72]],6)
    stud(flute,brass,0,1.48,.737,.13,.346,.085)
    stud(flute,c.mid,0,1.48,.814,.078,.22,.045)
  })
  eaves(p,.86,1.24)
  // A gilded ribbon for each defensive line.
  for (let i=0; i<tier; i++) {
    const y = 1.76+i*.108, r = .742+i*.042
    p.loft(gold,[[y,r],[y+.068,r+.021],[y+.074,r-.12]],12)
  }
  eaves(p,2.19,1.37)
  p.loft(c.mid,[[2.24,.78],[2.46,.8],[2.57,.69],[2.57,0]],12)
  p.around(6,.72,leaf=>petal(leaf,c,2.21,1.07,.43,.455))
  jewel(p,c,false)
}

export function crystal(p: Part, c: Enamel) {
  footing(p,c,2)
  p.loft(ivory,[[.6,1.57],[.77,1.53],[.96,1.26],[.96,0]],16)
  p.loft(brass,[[.91,1.37],[1,1.34],[1.03,1.11]],16)
  p.band(c.gem,1.04,1.15,.15,16)
  p.around(8,1.23,(leaf,i)=>{
    if (i%2) petal(leaf,c,.48,1.88,.58,.57)
    else petal(leaf,c,.5,1.17,.51,.61)
  })
  jewel(p,c,true)
}
