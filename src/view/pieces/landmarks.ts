import { brass, gold, ivory, sand, type Enamel, type Part } from './sculpt.ts'

const stone = 0x907970
const verdigris = 0x388883

function footing(p: Part, c: Enamel, radius: number) {
  const r = radius
  p.loft(stone, [[0,0],[0,r*.95],[.08,r],[.17,r],[.22,r*.94],[.22,0]], 16, true)
  p.loft(ivory, [[.18,0],[.18,r*.92],[.25,r*.98],[.32,r*.98],[.39,r*.91],[.4,0]], 16)
  p.band(brass,.38,r*.92,.075,16)
  p.band(c.deep,.49,r*.82,.19,16)
  p.band(gold,.58,r*.84,.055,16)
  p.around(8,r*.826,(tile,i)=>{
    tile.gem(i%2 ? verdigris : c.gem,0,.49,0,.115,.11,.065,4)
  })
}

// A flared porcelain leaf with a raised spine and a gilt diamond at the tip.
function petal(p: Part, c: Enamel, y: number, h: number, w: number, flare: number) {
  p.loft(ivory,[[y,0],[y+.14*h,w*.65,.18],[y+.48*h,w,.22,0,flare*.32],
    [y+.7*h,w*.75,.16,0,flare*.69],[y+h,0,0,0,flare]],8)
  p.loft(brass,[[y+.12*h,0,0,0,.14],[y+.45*h,w*.23,.065,0,flare*.32+.195],
    [y+.7*h,w*.32,.05,0,flare*.69+.13],[y+.98*h,0,0,0,flare+.02]],6)
  p.gem(c.mid,0,y+.68*h,flare*.69+.17,.11,.22,.065,4)
}

export function tower(p: Part, c: Enamel, tier: number) {
  footing(p,c,1.4)
  p.loft(sand,[[.56,0],[.56,1.06],[.69,1.02],[.86,.78],[1.9,.56],[2.33,.79],[2.36,0]],12)
  p.loft(c.deep,[[.8,.81],[1.38,.71],[1.99,.66],[2.37,.85]],12)
  p.around(6,0,(flute,i)=>{
    flute.loft(ivory,[[.56,0,0,0,.62],[.6,.36,.22,0,.87],[.89,.33,.25,0,.77],
      [1.19,.27,.17,0,.67],[1.91,.235,.155,0,.59],[2.32,.31,.16,0,.74],[2.34,0,0,0,.76]],8)
    flute.gem(brass,0,1.47,.816,.165,.42,.073,4)
    flute.gem(c.mid,0,1.47,.866,.113,.3,.061,4)
    if (i%2===0) flute.gem(c.gem,0,.82,1.016,.12,.18,.053,4)
  })
  // One, two or three engraved ribbons indicate the defensive line.
  for (let i=0; i<tier; i++) p.band(gold,1.89+i*.105,.78+.032*i,.073)
  p.band(brass,2.26,.96,.17)
  p.loft(ivory,[[2.28,0],[2.3,.94],[2.51,1.14],[2.6,1.14],[2.67,.98],[2.67,0]],16)
  p.band(c.mid,2.61,1.136,.128,16)
  p.band(gold,2.7,1.1,.08,16)
  p.band(c.deep,2.75,.84,.08)
  p.band(c.gem,2.81,.6,.12)
  p.around(4,.8,leaf=>petal(leaf,c,2.24,1.58,.37,.48),Math.PI/4)
  const jewel = p.hinge([0,3.55,0],(b,m)=>{
    b.position.y += .062*m.breath-.19*m.attack
    b.rotation.y = m.time*.62
    b.scale.setScalar(1+.145*m.attack-.07*m.hurt)
  })
  jewel.loft(c.mid,[[2.79,0],[3.38,.61],[3.85,.555]],8,true)
  jewel.band(brass,3.43,.638,.136,8)
  jewel.band(c.gem,3.43,.65,.071,8)
  jewel.around(4,.55,g=>g.gem(c.glow,0,3.61,0,.13,.32,.086,4))
  jewel.loft(c.gem,[[3.85,.555],[4.32,0]],8,true)
}

export function crystal(p: Part, c: Enamel) {
  footing(p,c,2)
  p.band(sand,.658,1.46,.185,16)
  p.band(ivory,.8,1.57,.23,16)
  p.band(brass,.92,1.49,.076,16)
  p.band(verdigris,.98,1.27,.068,16)
  p.band(c.gem,1.04,1.05,.13,16)
  p.around(8,1.27,(leaf,i)=>{
    if (i%2) petal(leaf,c,.43,1.94,.485,.59)
    else {
      petal(leaf,c,.4,1.11,.48,.68)
      leaf.gem(gold,0,1.18,-.01,.21,.38,.2)
    }
  })
  const heart = p.hinge([0,2.94,0],(b,m)=>{
    b.position.y += m.breath*.115 - .13*m.hurt
    b.rotation.y = -.34*m.time
    b.scale.setScalar(1+.05*m.attack-.045*m.hurt)
  })
  heart.loft(c.mid,[[1.27,0],[2.52,.93],[3.52,.845]],8,true)
  heart.loft(c.gem,[[3.52,.845],[4.15,.38],[4.61,0]],8,true)
  heart.band(brass,2.59,.96,.16,8)
  heart.band(gold,2.665,.955,.063,8)
  heart.around(4,.89,node=>{
    node.gem(gold,0,2.68,0,.25,.55,.125,4)
    node.gem(c.glow,0,2.7,.08,.157,.38,.095,4)
    node.at(0,3.56,-.072,0,-.36).gem(c.glow,0,0,0,.078,.243,.097,4)
  })
  const orbit = p.hinge([0,2.72,0],(b,m)=>{
    b.rotation.y = m.time*.51
    b.rotation.z = .155*m.breath
    b.position.y += .23*m.attack
  })
  orbit.around(4,1.41,node=>{
    const satellite = node.at(0,2.72,0,0,.235)
    satellite.gem(c.gem,0,0,0,.23,.625)
    satellite.band(gold,-.05,.251,.102,6)
    satellite.gem(c.glow,0,.84,0,.084,.135)
  })
}
