import { brass, gold, ivory, type Enamel, type Part, type Point } from './sculpt.ts'

const jade = 0x193c43
const tile = 0x27716f
const shadow = 0x789b86
const tau = Math.PI * 2

// Bind-space anchors. Attack, bob and recoil keep these points inside the gem.
export const towerCoreY = 3.45
export const crystalCoreY = 2.94

// Six shared vertices suffice for enamel studs and flecks of fire.
function stud(p: Part, color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
  p.at(x,y,z).loft(color,[[-h,0],[0,w,d],[h,0]],4)
}

// The crystal finale leaves the same sixteen-sided rim and eight sockets.
function footing(p: Part, c: Enamel, r: number) {
  const stone = p.surface('stone')
  stone.loft(shadow, [[0,r*.95],[.065,r],[.165,r],[.23,r*.925]],16,true)
  p.surface('bronze').loft(0x885336,[[.16,r*.99],[.22,r*.976],[.38,r*.9],[.42,r*.8]],16)
  // Individual stones have a narrow reveal and a bevel on both edges.
  stone.around(16,0,(block,i)=>{
    const cut = (x: number, y: number, z: number): Point => [x*r,y,z*r]
    const a = cut(-.182,.211,.963), b = cut(.182,.211,.963)
    const d = cut(-.176,.35,.931), e = cut(.176,.35,.931)
    const color = i%3 ? ivory : 0xeedab7
    block.face(color,cut(-.18,.173,.947),cut(.18,.173,.947),b,a,.67)
    block.face(color,a,b,e,d,.89)
    block.face(color,d,e,cut(.15,.405,.827),cut(-.15,.405,.827))
  }, Math.PI/16)
  p.loft(brass, [[.364,r*.94],[.405,r*.939],[.439,r*.85]], 16)
  p.loft(c.deep, [[.425,r*.87],[.59,r*.8]], 16)
  p.loft(gold, [[.55,r*.836],[.612,r*.835],[.64,r*.79]], 16)
  p.surface('lacquer').loft(jade,[[.61,r*.81],[.64,r*.78],[.64,0]],16)
  p.around(8,r*.846,(socket,i)=>{
    stud(socket,gold,0,.49,0,.184,.144,.087)
    stud(socket,i%2 ? c.mid : c.gem,0,.49,.065,.111,.1,.062)
  })
}

// A scalloped jade calyx. The ribs lift at the gaps between the stone leaves.
// The underside rolls up into a gold edge and then folds down into the cup.
function calyx(p: Part) {
  const profile = [
    [.64,1.81,0], [.85,1.995,.047], [1.145,2.106,.139], [1.37,2.158,.324],
    [1.365,2.23,.346], [1.263,2.26,.298], [.906,2.301,.058], [.677,2.441,0],
  ]
  const colors = [jade,jade,tile,brass,gold,tile,jade]
  const glaze = p.surface('lacquer')
  const point = (row: number, i: number): Point => {
    const [r,h,lift] = profile[row]
    const a = i*tau/36 + tau/12
    const crest = [1,.56,.16,0,.16,.56][i%6]
    const radius = r-(1-crest)*lift*.86
    return [radius*Math.sin(a), h+lift*crest, radius*Math.cos(a)]
  }
  for (let i=0; i<36; i++) {
    for (let j=0; j<colors.length; j++) {
      const panel = j===3 || j===4 ? p : glaze
      panel.face(colors[j], point(j,i), point(j,i+1), point(j+1,i+1), point(j+1,i),
        [1.16,.98,.83,.76,.9,1.08][i%6])
    }
  }
  p.around(6,0,rib=>{
    rib.loft(brass,[[1.85,0,0,0,.664],[2.017,.056,.057,0,.861],
      [2.218,.088,.072,0,1.138],[2.477,.051,.062,0,1.334],[2.586,0,0,0,1.356]],6)
  },tau/12)
}

// Cupped petals turn back towards the jewel above the widest section.
// A raised golden keel continues into the point above the porcelain.
function petal(p: Part, c: Enamel, y: number, h: number, w: number, flare: number) {
  p.surface('stone').loft(ivory, [
    [y,w*.39,.12], [y+.29*h,w*.74,.18,0,flare*.23],
    [y+.56*h,w,.191,0,flare*.68], [y+.72*h,w*.86,.17,0,flare*.907],
    [y+.824*h,w*.62,.118,0,flare*.98], [y+.947*h,0,0,0,flare*.97],
  ], 12)
  // The inner glaze faces the elevated camera. The porcelain margin is
  // widest near the lip and tapers out at the root of the leaf.
  p.loft(c.deep, [
    [y+.14*h,0,0,0,-.06],[y+.32*h,w*.49,.088,0,flare*.27-.124],
    [y+.56*h,w*.73,.073,0,flare*.68-.155],
    [y+.72*h,w*.49,.057,0,flare*.907-.135],[y+.84*h,0,0,0,flare-.116],
  ], 8)
  p.loft(brass, [
    [y,0,0,0,.11], [y+.29*h,w*.13,.042,0,flare*.23+.175],
    [y+.6*h,w*.41,.064,0,flare*.73+.19], [y+.82*h,w*.23,.05,0,flare*.98+.11],
    [y+.94*h,0,0,0,flare+.025],
  ], 4)
  stud(p,c.gem,0,y+.61*h,flare*.73+.241,w*.27,.155*h,.052)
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
  orbit.loft(brass, [[y+.03,r-.11],[y-.056,r-.11],[y-.056,r-.035],[y-.028,r],[y+.024,r]],40)
  orbit.loft(gold, [[y+.024,r],[y+.03,r-.11]],40)
  orbit.around(8,r-.05,(glyph,i)=>{
    if (i%2) {
      for (const s of [-1,1]) stud(glyph,c.gem,.078*s,y+.02,0,.047,.057,.14)
    } else {
      stud(glyph,gold,0,y,0,.157,.117,.245)
      stud(glyph,c.glow,0,y+.09,0,.081,.072,.145)
      if (base) {
        glyph.surface('crystal').gem(c.mid,0,y-.24,0,.165,.43,.18,5)
        glyph.surface('crystal').gem(c.gem,0,y+.23,0,.124,.32,.133,5)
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
    cracks.around(2,0,branch=>{
      const path = paths[stage]
      for (let k=1; k<profile.length; k++) {
        const [ay,ar] = profile[k-1], [by,br] = profile[k]
        for (let j=0; j<2; j++) {
          const plane = j ? branch.surface('fire') : branch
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
    stud(spark.surface('fire'),i%2 ? 0xff8731 : 0xffef95,0,center,0,.069,.162,.069)
  })
}

function jewel(p: Part, c: Enamel, base: boolean) {
  const center = base ? crystalCoreY : towerCoreY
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
  const cut = heart.surface('crystal')
  // Follow the same eight planes as the damage seams. Bright caustics
  // converge at the crown, with a deeper saturated edge at the girdle.
  for (let i=0; i<8; i++) {
    const a = point(1,i), b = point(1,i+1), d = point(2,i), e = point(2,i+1)
    const f = point(3,i), g = point(3,i+1)
    const light = [1.05,.54,.8,.42][i%4]
    cut.face(c.mid,point(0,i),b,a,undefined,[1.38,.28*light,.52*light])
    cut.face(c.mid,a,b,e,undefined,[.43*light,.76*light,1.37*light])
    cut.face(i%2 ? c.gem : c.mid,a,e,d,undefined,[.21*light,.89*light,1.25*light])
    cut.face(c.mid,d,e,f,undefined,[.85*light,.32*light,1.57*light])
    cut.face(i%4 ? c.gem : c.glow,e,g,f,undefined,[.39*light,.94*light,1.32*light])
    cut.face(i%2 ? c.mid : c.gem,f,g,point(4,i),undefined,[.56*light,.9*light,1.76])
  }
  fractures(heart,profile,center)
}

export function tower(p: Part, c: Enamel, tier: number) {
  footing(p,c,1.4)
  p.loft(c.deep,[[.59,1],[.99,.69],[1.87,.57],[2.32,.77]],12)
  p.around(6,0,flute=>{
    flute.surface('stone').loft(ivory,[[.61,.426,.255,0,.871],[.724,.426,.273,0,.887],
      [.889,.357,.259,0,.827],[1.23,.257,.193,0,.668],[1.67,.219,.164,0,.591],
      [1.876,.258,.166,0,.597],[2.117,.341,.179,0,.743]],10)
    flute.loft(brass,[[.682,0,0,0,1.147],[.886,.126,.063,0,1.07],
      [1.25,.164,.074,0,.844],[1.636,.092,.056,0,.751],[1.819,0,0,0,.764]],6)
    flute.loft(c.mid,[[.874,0,0,0,1.13],[1.245,.101,.037,0,.911],
      [1.578,.049,.033,0,.808],[1.694,0,0,0,.784]],6)
    stud(flute,c.gem,0,1.251,.945,.065,.142,.034)
  })
  // A gilded ribbon for each defensive line.
  for (let i=0; i<tier; i++) {
    const y = 1.718+i*.115, r = .77+i*.036
    p.loft(gold,[[y,r-.078],[y+.024,r],[y+.076,r+.015],[y+.086,r-.12]],18)
  }
  calyx(p)
  p.loft(c.mid,[[2.24,.78],[2.46,.8],[2.57,.69],[2.57,0]],12)
  p.around(6,.72,leaf=>petal(leaf,c,2.19,1.038,.467,.431))
  jewel(p,c,false)
}

export function crystal(p: Part, c: Enamel) {
  footing(p,c,2)
  p.surface('stone').loft(ivory,[[.6,1.57],[.77,1.53],[.96,1.26],[.96,0]],16)
  p.loft(brass,[[.91,1.37],[1,1.34],[1.03,1.11]],16)
  // Recess the luminous well between gilded lips instead of filling the
  // entire pedestal with the brightest team colour.
  p.surface('lacquer').loft(jade,[[.951,1.29],[1.056,1.212],[1.114,1.02],[1.057,.76],[1.057,0]],24)
  p.loft(gold,[[1.048,1.225],[1.088,1.201],[1.095,1.114]],24)
  p.surface('crystal').loft(c.gem,[[1.102,1.08],[1.132,1.012],[1.105,.887]],24)
  p.loft(c.mid,[[1.087,.916],[1.105,.744],[1.119,0]],24)
  p.around(8,1.23,(leaf,i)=>{
    if (i%2) petal(leaf,c,.48,1.88,.58,.57)
    else petal(leaf,c,.5,1.17,.51,.61)
  })
  jewel(p,c,true)
}
