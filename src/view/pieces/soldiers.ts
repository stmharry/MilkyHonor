import { brass, gold, ink, ivory, shadow, sides, type Enamel, type Part } from './sculpt.ts'

type Soldier = 'melee' | 'ranged' | 'super' | 'vanguard' | 'siege'

function helmet(p: Part, c: Enamel, kind: Soldier) {
  const heavy = kind==='super' || kind==='vanguard'
  const eyes = p.hinge([0,.732,.24],(b,m)=>{ b.scale.y = m.blink })
  p.oval(ink,0,.701,.045,.253,.196,.242,0,12)
  for (const s of sides) {
    eyes.oval(c.glow,.094*s,.725,.27,.025,.052,.018,.09*s,6)
    p.oval(ivory,.228*s,.71,.036,.079,.145,.17,.16*s)
    p.oval(brass,.282*s,.741,.043,.049,.073,.076)
    p.oval(c.gem,.319*s,.741,.043,.019,.046,.043)
  }
  p.loft(c.mid,[[.69,0],[.732,.273],[.81,.296]],12)
  p.band(brass,.802,.308,.06)
  if (kind==='ranged') {
    p.loft(c.mid,[[.813,0],[.835,.346],[.89,.32],[1,.16,undefined,0,-.045],
      [1.101,0,0,0,-.137]],12)
    p.band(gold,.839,.35,.042)
    p.gem(c.gem,0,1.066,-.113,.066,.073)
    return
  }
  p.loft(ivory,[[.811,.299],[.85,.292],[.937,.229]],12)
  p.loft(c.mid,[[.937,.229],[.978,.173],[1.002,.091],[1.008,0]],12)
  p.band(gold,.937,.234,.018)
  p.gem(brass,0,.86,.282,.097,.113,.041,4)
  p.gem(c.gem,0,.862,.309,.055,.073,.034,4)
  if (heavy) {
    for (const s of sides) {
      p.loft(gold,[[.82,0,0,.19*s],[.87,.092,.118,.237*s],
        [.975,.065,.08,.326*s],[1.12,0,0,.376*s,-.087]],6)
    }
    p.gem(c.mid,0,.991,0,.104,.119)
  } else {
    const crest = p.hinge([0,.952,0],(b,m)=>{ b.rotation.x = -.14*m.step-.32*m.attack })
    crest.loft(c.mid,[[.946,0],[1,.074,.16,0,-.07],[1.076,.072,.185,0,-.094],
      [1.118,.044,.111,0,-.089],[1.131,0,0,0,-.084]],8)
  }
}

function siege(p: Part, c: Enamel) {
  for (const s of sides) for (const f of sides) {
    const wheel = p.hinge([s*.398,.224,f*.29],(b,m)=>{ b.rotation.x = m.travel/.224 })
      .at(s*.398,.224,f*.29,0,0,-s*Math.PI/2)
    wheel.band(shadow,0,.224,.164)
    wheel.band(brass,.082,.189,.078)
    wheel.band(c.mid,.124,.148,.043)
    wheel.gem(gold,0,.145,0,.087,.055,.087,4)
  }
  const hull = p.hinge([0,.34,0],(b,m)=>{
    b.rotation.z = m.stride*.035
    b.rotation.x = -.13*m.attack-.14*m.hurt
    b.position.y += Math.abs(m.stride)*.025
  })
  hull.loft(c.deep,[[.179,0],[.195,.36,.515],[.361,.459,.591],[.424,.415,.53],[.438,0]])
  hull.oval(ivory,0,.456,0,.484,.165,.631,0,12)
  hull.oval(brass,0,.573,-.26,.36,.102,.33)
  helmet(hull.at(0,.073,-.249),c,'siege')
  const cannon = hull.hinge([0,.64,.29],(b,m)=>{
    b.position.z -= .17*m.attack
    b.rotation.x = -.115*m.attack
  }).at(0,.661,.19,0,1.33)
  cannon.loft(c.mid,[[-.22,0],[-.125,.17],[.06,.224],[.388,.18],[.413,0]])
  cannon.band(brass,.088,.236,.084)
  cannon.band(ivory,.32,.222,.163)
  cannon.band(brass,.417,.235,.083)
  cannon.band(ink,.46,.171,.023)
  cannon.band(c.gem,.478,.099,.025)
}

function buckler(p: Part, c: Enamel) {
  const face = p.at(-.299,.438,.195,-.27,Math.PI/2)
  face.band(brass,0,.186,.071,10)
  face.band(c.mid,.04,.155,.046,10)
  face.gem(gold,0,.069,0,.083,.047,.083,4)
}

function blade(p: Part, c: Enamel) {
  const sword = p.at(.325,.439,.198,0,.29,-.145)
  sword.band(brass,0,.036,.23,6)
  sword.oval(gold,0,.089,0,.116,.03,.041)
  sword.loft(ivory,[[.093,0],[.097,.058,.028],[.303,.075,.034],[.44,0]],4,true)
  sword.gem(c.gem,0,.185,.026,.018,.083,.012,4)
}

export function soldier(p: Part, c: Enamel, kind: Soldier) {
  if (kind==='siege') return siege(p,c)
  const heavy = kind==='super' || kind==='vanguard'
  const ranged = kind==='ranged'
  const chest = p.hinge([0,.21,0],(b,m)=>{
    b.position.y += .053*Math.abs(m.stride)+.011*m.breath
    b.rotation.x = (ranged ? -.18 : .3)*m.attack - .29*m.hurt
    b.rotation.y = .114*m.stride - .24*m.attack
    b.rotation.z = -.061*m.step
  })
  chest.loft(c.deep,[[.128,0],[.15,.209],[.287,.158],[.42,.117],[.57,0]])
  chest.band(brass,.244,.203,.064)
  chest.oval(ivory,0,.402,.017,heavy ? .254 : .216,.17,.203)
  chest.gem(c.mid,0,.424,.211,.097,.121,.033,4)
  chest.band(c.mid,.534,.268,.111)
  const head = chest.hinge([0,.55,0],(b,m)=>{ b.rotation.x = -.131+.035*m.breath+.047*m.step })
  helmet(head,c,kind)
  for (const s of sides) {
    const foot = p.hinge([.122*s,.175,0],(b,m)=>{
      b.position.z += .153*s*m.stride
      b.position.y += .005*Math.abs(m.stride)+.099*Math.max(0,s*m.step)
      b.rotation.x = -.12*m.stride*s
    })
    foot.oval(shadow,s*.122,.091,.039,.112,.091,.146)
    foot.oval(c.mid,s*.122,.144,.014,.094,.099,.11)
    const arm = chest.hinge([s*.246,.474,.025],(b,m)=>{
      b.rotation.x = (ranged ? -.14 : -.31*s)*m.stride + (ranged ? -.33 : s<0 ? -.24 : heavy ? -.38 : .89)*m.attack
      b.position.z += (ranged ? -.025 : s>0 ? .122 : .05)*m.attack
    })
    arm.oval(c.mid,.258*s,.448,.029,.105,.104,.093)
    arm.oval(shadow,.308*s,.422,.133,.078,.083,.102)
    if (heavy) {
      arm.oval(brass,.323*s,.442,.137,.143,.161,.155)
      arm.oval(ivory,.341*s,.465,.184,.138,.139,.156)
      arm.gem(c.gem,.342*s,.466,.336,.067,.086,.021,4)
      arm.oval(c.mid,.315*s,.573,0,.167,.11,.159)
      if (kind==='vanguard') {
        for (let i=0;i<2;i++) {
          const wing = arm.at(.31*s,.51,-.071,0,-.58,-s*(.57+i*.37))
          wing.loft(i ? gold : c.mid,[[0,0],[.126,.092,.086],[.216,.085,.07],[.482-.11*i,0]])
        }
      }
    } else if (ranged) {
      arm.oval(gold,s*.198,.421,.224,.153,.036,.04,-s*.112)
    } else if (s>0) blade(arm,c)
    else buckler(arm,c)
  }
  if (ranged) {
    const cup = chest.hinge([0,.421,.237],(b,m)=>{
      b.position.z -= .025*m.attack
      b.rotation.x = -.14*m.stride-.33*m.attack
    }).at(0,.421,.274,0,1.21)
    cup.loft(ivory,[[-.086,0],[-.086,.082],[.071,.133],[.084,0]],10)
    cup.band(gold,.067,.14,.034,10)
    cup.oval(c.gem,0,.078,0,.107,.085,.107)
  }
}
