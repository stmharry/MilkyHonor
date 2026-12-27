import { brass, gold, ink, ivory, sides, white, type Part } from './sculpt.ts'

function body(p: Part, height: number, float = false) {
  return p.hinge([0,height*.35,0],(b,m)=>{
    b.position.y += height*((float ? .064 : .016)*m.breath+.067*Math.abs(m.stride))
    b.rotation.x = .206*m.attack-.21*m.hurt+.033*m.breath
    b.rotation.z = -.079*m.step
    b.position.z += height*(.059*m.attack-.042*m.hurt)
    b.scale.y = 1+.019*m.breath-.062*m.hurt
  })
}

function eyes(p: Part, gap: number, y: number, z: number, size: number, sleepy = false) {
  const lids = p.hinge([0,y,z],(b,m)=>{ b.scale.y = m.blink })
  for (const s of sides) {
    lids.oval(ink,gap*s,y,z,size,size*(sleepy ? .38 : 1.45),size*.66)
    if (!sleepy) lids.oval(white,gap*s-size*.23,y+size*.49,z+size*.59,size*.31,size*.315,size*.17,0,6)
  }
}

function feet(p: Part, color: number, gap: number, size: number, z = 0) {
  for (const s of sides) {
    const paw = p.hinge([s*gap,size,z],(b,m)=>{
      b.position.z += .71*size*m.stride*s
      b.position.y += .47*size*Math.max(0,m.step*s)
    })
    paw.oval(color,s*gap,size,z,size*1.22,size,size*1.32)
    for (const toe of sides) paw.oval(ivory,s*gap+toe*size*.42,.67*size,z+size*1.03,size*.3,size*.31,size*.49)
  }
}

// Two squat guardians with matching whiskers. One has a kettle-flame mane,
// the other a fringe of frost crystals and long frozen whisker tips.
export function guardian(p: Part, cold: boolean) {
  const dark = cold ? 0x344588 : 0x982643
  const fur = cold ? 0x489ee4 : 0xf25032
  const accent = cold ? 0x7ffbff : 0xffb123
  feet(p,dark,.324,.241,.087)
  const chest = body(p,2)
  chest.oval(fur,0,.791,0,.714,.651,.621,0,14)
  chest.oval(cold ? 0xbafaff : 0xffba63,0,.754,.327,.524,.472,.37,0,12)
  chest.gem(dark,0,.69,.696,.159,.184,.039)
  chest.surface('cabochon').gem(accent,0,.69,.722,.102,.137,.033)
  const head = chest.hinge([0,1.21,0],(b,m)=>{
    b.rotation.x = -.191+.098*m.attack+.051*m.breath
    b.rotation.y = .064*Math.sin(m.time*1.56)
  })
  head.oval(dark,0,1.397,-.14,.811,.661,.631,0,14)
  head.oval(fur,0,1.39,.143,.689,.571,.567,0,14)
  eyes(head,.232,1.468,.672,.069,cold)
  for (const s of sides) {
    for (let i=0;i<3;i++) {
      const lock = head.at(s*(.279+i*.179),1.778-.11*i,-.426,0,-.56,-s*(.261+i*.334))
      if (cold) lock.gem(i===1 ? white : accent,0,0,0,.135,.294,.161)
      else lock.oval(i===1 ? 0xff922c : fur,0,0,0,.152,.308,.178)
    }
    head.oval(cold ? 0xa5ecff : 0xff9272,.38*s,1.349,.599,.119,.047,.034)
    head.oval(ink,.254*s,1.58,.642,.222,.054,.075,s*(cold ? -.175 : .366))
    head.oval(ivory,.191*s,1.226,.684,.25,.138,.147,(cold ? -.429 : .198)*s,10)
    if (cold) {
      head.gem(white,.338*s,1.099,.7,.093,.185)
      head.at(.505*s,1.712,-.017,0,-.21,-s*.77).gem(accent,0,.145,0,.179,.426)
    } else {
      head.loft(gold,[[1.649,0,0,.445*s],[1.75,.162,.16,.529*s],
        [1.969,.11,.11,.689*s,-.085],[2.216,0,0,.679*s,-.163]],8)
    }
    const arm = chest.hinge([s*.559,1.048,0],(b,m)=>{
      b.rotation.x = -.4*m.stride*s - (s>0 ? 1.15 : .61)*m.attack
      b.rotation.z = s*.09*m.breath
      b.position.z += .26*m.attack
    })
    arm.oval(dark,.707*s,.851,.057,.261,.422,.298,.36*s)
    arm.oval(fur,.833*s,.618,.323,.317,.319,.334,0,10)
    arm.oval(dark,.843*s,.64,.518,.272,.227,.182)
    arm.gem(brass,.843*s,.647,.665,.161,.179,.057,4)
    arm.surface('cabochon').gem(accent,.843*s,.647,.706,.109,.132,.046,4)
    arm.oval(accent,.753*s,1.05,.01,.238,.145,.244,.369*s)
  }
  head.oval(ink,0,1.33,.799,.132,.091,.082)
  if (cold) {
    head.gem(accent,0,1.971,0,.219,.402)
    head.gem(white,0,1.803,.541,.102,.165,.068)
  } else {
    const flame = head.hinge([0,1.81,0],(b,m)=>{ b.rotation.z = m.breath*.129 })
    flame.loft(0xff7131,[[1.847,0],[1.94,.279,.304],[2.137,.177,.193,-.047,-.077],
      [2.281,.091,.088,.029,-.122],[2.421,0,0,.113,-.063]])
    flame.gem(accent,0,2.052,.168,.131,.219,.109)
  }
}

export function crab(p: Part) {
  for (const s of sides) {
    for (let i=-1; i<=1; i++) {
      const leg = p.hinge([s*.291,.233,i*.17],(b,m)=>{
        b.rotation.x = (i===0 ? -1 : 1)*s*.34*m.stride
        b.position.y += .031*Math.abs(m.stride)
        b.position.y += .085*Math.max(0,(i===0 ? -1 : 1)*m.step*s)
      })
      leg.loft(0xb94439,[[0,0,0,s*.626,i*.291],[.218,.083,.076,s*.521,i*.21],
        [.267,.074,.068,s*.394,i*.152],[.267,0,0,s*.271,i*.117]],6)
    }
  }
  const shell = body(p,1)
  shell.oval(0xffaf71,0,.338,0,.463,.256,.369,0,12)
  shell.oval(0xe3573e,0,.45,-.042,.491,.249,.404,0,12)
  for (const s of sides) {
    shell.oval(ivory,s*.161,.558,.296,.11,.154,.092)
    const claw = shell.hinge([.379*s,.311,.104],(b,m)=>{
      b.rotation.x = -.48*m.attack-.23*s*m.stride
      b.rotation.z = s*(.56*m.attack+.116*m.breath)
      b.position.z += .192*m.attack
    })
    claw.oval(0xf77546,.492*s,.332,.294,.096,.136,.171)
    claw.oval(0xe5453c,.559*s,.465,.438,.19,.171,.154)
    claw.oval(0xff693b,.659*s,.591,.47,.09,.156,.093,.375*s)
    claw.oval(0xff9b55,.449*s,.556,.481,.065,.114,.081,-.34*s)
  }
  eyes(shell,.152,.589,.387,.055,true)
  shell.oval(ink,0,.393,.379,.055,.019,.017)
  // A lily pad pulled low, with a tiny blossom tucked behind one eye.
  const pad = shell.at(0,.739,0,0,.066,-.157)
  pad.oval(0x278766,0,0,0,.457,.06,.394,0,12)
  pad.oval(0x83ce66,0,.044,0,.433,.059,.376,0,12)
  pad.at(-.263,.075,.062).around(5,.074,petal=>petal.oval(ivory,0,.025,0,.046,.059,.072))
  pad.oval(gold,-.263,.136,.062,.065,.05,.062)
}

export function boar(p: Part) {
  const fur = 0x9e4f43
  feet(p,0x533147,.191,.151,.206)
  feet(p,0x533147,.191,.151,-.301)
  const head = body(p,1.15)
  head.oval(fur,0,.581,-.084,.476,.473,.659,0,12)
  head.oval(0xe78954,0,.636,.318,.432,.414,.354,0,12)
  for (const s of sides) {
    head.oval(fur,s*.324,.95,.223,.137,.235,.092,-s*.601)
    head.oval(0xffb184,s*.34,.985,.305,.075,.14,.032,-s*.601)
    head.loft(ivory,[[.411,0,0,s*.21,.522],[.471,.079,.081,s*.267,.58],
      [.538,.075,.081,s*.324,.6],[.728,0,0,s*.357,.644]],8)
    head.oval(ink,s*.083,.542,.811,.033,.052,.021)
  }
  head.oval(0xffaa8e,0,.546,.689,.221,.145,.129,0,10)
  eyes(head,.186,.745,.636,.04)
  for(let i=0;i<3;i++) {
    head.at(0,1.016-.044*i,.179-.195*i,0,-.611).oval(0x5c2f39,0,.024,0,.104,.208-.02*i,.13)
  }
}

export function wisp(p: Part) {
  const spirit = body(p,1.32,true)
  spirit.loft(0x39bfad,[[.212,0],[.249,.214],[.451,.394],[.704,.389],[.937,.232,undefined,.077,-.043],
    [1.152,.098,undefined,.01,-.12],[1.317,0,0,-.141,-.138]],14)
  spirit.oval(0xccffe1,0,.581,.225,.301,.288,.203,0,12)
  eyes(spirit,.112,.639,.411,.036)
  spirit.oval(ink,0,.552,.427,.025,.029,.013)
  for (const s of sides) spirit.oval(0xffab90,.183*s,.567,.375,.046,.023,.019)
  spirit.gem(gold,0,.854,.308,.104,.131,.048)
  spirit.surface('cabochon').gem(0x89ffda,0,.854,.348,.067,.084,.036)
  for (const s of sides) {
    const fin = spirit.hinge([.28*s,.461,0],(b,m)=>{ b.rotation.z = s*(.39*m.breath+.81*m.attack) })
    fin.oval(0x7afbed,.411*s,.486,.026,.089,.224,.172,-s*.911)
  }
  const pearls = p.hinge([0,.256,0],(b,m)=>{ b.rotation.y = m.time*1.4 })
  pearls.surface('cabochon').around(3,.314,(bead,i)=>bead.oval(0xc5ff97,0,.118+.084*i,0,.067,.067,.067))
}

// The camera often sees the bosses in profile. Carry the colours of the
// breast jewel out onto a curved clasp on the shoulder of each wing.
function clasp(p: Part, dark: number, jewel: number, night: boolean) {
  p.loft(brass,[[-.123,0],[-.088,.213],[.004,.264],[.067,.241],[.075,.182]],12)
  p.loft(gold,[[.051,.252],[.084,.237],[.093,.187],[.077,.161]],12)
  p.surface('lacquer').loft(dark,[[.066,.194],[.097,.175],[.131,0]],12)
  const center = p.surface('cabochon')
  if (night) {
    center.gem(jewel,0,.138,0,.106,.096,.177,4)
    for (const s of sides) p.gem(gold,s*.155,.089,0,.034,.043,.068,4)
  } else {
    center.oval(jewel,0,.119,0,.13,.091,.13,0,10)
    p.around(6,.2,r=>r.gem(gold,0,.088,0,.044,.049,.088,4))
  }
}

// Broad primaries overlap like roof tiles. A lighter inner vane returns
// along the back, visible from the opposite bank of the pit.
function primary(p: Part, color: number, light: number, jewel: number, night: boolean) {
  const tip = night ? .876 : .736
  p.loft(color,[[-.605,0],[-.385,.158,.161],[-.139,.211,.298],
    [.107,.215,.336],[.384,.184,.243,0,-.033],[.601,.111,.14,0,-.085],[tip,0,0,0,-.183]],10)
  p.loft(light,[[-.33,0,0,0,-.193],[.087,.153,.082,0,-.291],
    [.394,.119,.061,0,-.242],[.58,.068,.056,0,-.19],[tip-.024,0,0,0,-.184]],8)
  p.gem(gold,0,.088,.29,.123,.307,.054,4)
  p.surface('cabochon').gem(jewel,0,.097,.33,.073,.213,.036,4)
}

// The dawn bird and the night owl: a rumpled comb versus tired eyes behind
// gilt spectacles. Their wings fold back at rest and sweep forward to strike.
export function boss(p: Part, night: boolean) {
  const plumage = night ? 0x554091 : 0xd34237
  const dark = night ? 0x29244e : 0x88254b
  const light = night ? 0xb095eb : 0xff9744
  const jewel = night ? 0x50eddb : 0xffcf42
  feet(p,night ? dark : brass,.539,.345,.216)
  const torso = body(p,3)
  torso.oval(plumage,0,1.221,-.105,1.089,1.094,1.019,0,16)
  torso.oval(night ? 0xe3c9fc : 0xffdeb0,0,1.16,.349,.851,.898,.691,0,14)
  const head = torso.hinge([0,1.845,0],(b,m)=>{
    b.rotation.x = -.22+.055*m.breath+.257*m.attack
    b.rotation.z = .049*Math.sin(m.time*1.29)-.085*m.hurt
    b.position.z += .17*m.attack
  })
  head.oval(plumage,0,2.092,.044,1.046,.893,.885,0,20)
  // A tilted fillet sweeps over the brows and disappears under the tufts.
  const crown = head.at(0,2.471,.044,0,-.184)
  crown.loft(brass,[[-.044,.804,.668],[-.044,1.02,.828],[.015,1.023,.825],[.076,.974,.782]],24)
  crown.loft(gold,[[.052,.996,.802],[.089,.978,.787],[.112,.797,.617]],24)
  for (let i=-1;i<=1;i++) {
    const plume = torso.at(i*.223,1.04,-.772,0,-.913,-i*.628)
    const h = i ? 1.14 : 1.36
    plume.loft(i ? plumage : dark,[[0,0],[.39,.207,.154],[h*.68,.232,.134],
      [h*.891,.133,.068,0,.084],[h,0,0,0,.219]],10)
    plume.loft(light,[[.279,0,0,0,-.137],[.655,.145,.059,0,-.106],
      [h*.84,.102,.036,0,-.052],[h*.974,0,0,0,.141]],6)
  }
  for (const s of sides) {
    head.oval(night ? light : ivory,s*.383,2.149,.633,.488,.47,.331,-.16*s,12)
    head.oval(night ? dark : 0xfac48b,s*.376,2.099,.88,.227,.114,.068,s*.066)
    head.oval(ink,s*.407,2.391,.899,.318,.072,.082,s*(night ? -.147 : .326))
    const tuft = head.at(s*.431,2.514,-.243,0,-.65,-s*.38)
    tuft.loft(dark,[[0,0],[.221,.263,.209],[.46,.181,.169],[.721,0,0,0,.089]],10)
    tuft.loft(light,[[.167,0,0,0,.211],[.362,.143,.073,0,.155],
      [.554,.093,.069,0,.118],[.684,0,0,0,.107]],8)
    if (night) {
      const specs = head.at(s*.39,2.177,.962,-s*.005,Math.PI/2)
      specs.loft(gold,[[-.022,.273],[-.022,.311],[0,.322],[.022,.311],[.022,.273],[0,.262],[-.022,.273]],16)
      head.loft(dark,[[2.065,0,0,s*.592],[2.398,.37,.395,s*.706],[2.758,.281,.295,s*.98,-.121],
        [3.175,.138,.131,s*1.174,-.206],[3.643,0,0,s*1.095,-.156]],10)
      head.surface('cabochon').loft(jewel,[[2.45,0,0,s*.741,.317],[2.64,.122,.073,s*.886,.232],
        [3.099,.059,.051,s*1.118,-.033],[3.254,0,0,s*1.164,-.064]],6)
    } else {
      head.loft(gold,[[2.114,0,0,.797*s],[2.331,.236,.256,.873*s],
        [2.61,.18,.215,1.114*s,-.15],[3.038,0,0,1.137*s,-.309]],8)
      head.oval(plumage,.499*s,1.861,.753,.166,.112,.074)
    }
    const tail = torso.hinge([0,1,-.66],(b,m)=>{
      b.rotation.y = .19*m.stride+.073*m.breath
      b.rotation.x = -.23*m.attack
    }).at(.211*s,1.121,-.848,0,-.69,-.362*s)
    tail.oval(dark,0,.268,0,.26,.698,.237)
    tail.gem(light,0,.678,-.107,.156,.333,.156)
    tail.surface('cabochon').gem(jewel,0,.711,-.22,.089,.192,.084)
    const wing = torso.hinge([s*.879,1.71,0],(b,m)=>{
      b.rotation.z = s*(.101*m.breath+.75*m.attack)
      b.rotation.y = -s*(.119*m.stride+1.069*m.attack)
      b.position.z += .46*m.attack
    })
    wing.oval(dark,1.063*s,1.323,-.184,.425,.704,.663,.353*s,12)
    for(let i=0;i<3;i++) {
      const feather = wing.at((.978+i*.177)*s,1.312+i*.103,.198-i*.287,0,-.544-i*.155,-s*.263)
      primary(feather,i===1 ? light : plumage,i===1 ? plumage : light,jewel,night)
    }
    wing.oval(brass,1.054*s,1.532,.216,.371,.282,.294,.351*s,10)
    wing.oval(light,1.051*s,1.605,.205,.378,.26,.318,.351*s,12)
    clasp(wing.at(1.287*s,1.714,.291,s*1.07,.93),dark,jewel,night)
  }
  eyes(head,.389,2.193,.974,.123,true)
  head.loft(night ? gold : 0xffa923,[[1.785,0,0,0,1.27],[1.978,.253,.293,0,1.077],
    [2.132,.147,.151,0,.995],[2.217,0,0,0,.884]],8)
  if (night) {
    head.oval(brass,0,2.197,.999,.123,.027,.022)
    head.gem(gold,0,2.641,.754,.199,.284,.102)
    head.surface('cabochon').gem(jewel,0,2.65,.821,.121,.202,.082)
    const tie = torso.hinge([0,1.601,1],(b,m)=>{ b.rotation.z = .13+.176*m.stride })
    tie.gem(dark,0,1.184,1.017,.206,.45,.097,4)
    tie.surface('cabochon').gem(jewel,0,1.553,1.029,.188,.15,.11,4)
    tie.surface('cabochon').gem(jewel,0,1.081,1.112,.097,.153,.034,4)
  } else {
    const comb = head.hinge([0,2.79,0],(b,m)=>{ b.rotation.x = -.19*m.attack+.072*m.breath })
    for(let i=0;i<3;i++) {
      comb.at(0,2.863-i*.062,.308-i*.437,0,-.393-i*.272)
        .oval(i===1 ? 0xff723a : 0xf53e32,0,.204,0,.202,.604,.288,-.151)
    }
    head.gem(brass,0,2.613,.825,.149,.182,.082)
    head.surface('cabochon').gem(jewel,0,2.631,.877,.097,.125,.067)
    head.oval(0xc82738,0,1.706,.989,.164,.284,.133)
    torso.gem(gold,0,1.266,1.034,.204,.289,.094)
    torso.gem(plumage,0,1.266,1.106,.118,.183,.064)
  }
}
