import type {Arena,Vec,Circle} from '../../sim/types.ts'
import {add,dir,dist,dot} from '../../sim/math.ts'
import {fixtures} from './courts.ts'
import {sampler,tau} from './garden.ts'
import {floorCanvas} from './paving-cache.ts'

const {cos,sin,PI}=Math
const gold='#dfb660',ivory='#fff0bf', bronze='#89734d'
const banks=['#c7d674','#b5cf77','#92bd68','#65ad6e','#499c79','#317f72']
const limestone=['#d5ceae','#c7c8aa','#cdcbb1','#d8d3b5','#bfc3aa','#cfcfae']
const alabaster=['#e6d6bc','#d9d2c1','#e3d9c9','#ddd7c1','#d5d1bd','#e0d6bf']
export const margin=12

// All coordinates in metres. The alpha channel carries the water mask for
// the two moving layers of reflected light, so the surface stays at y = 0.
export function paving(arena:Arena,islands:Circle[],compact=false) {
  const density=arena.mode==='duel'?(compact?22:32):(compact?16:23)
  return floorCanvas(arena,islands,density,()=>paint(arena,islands,density))
}

function paint(arena:Arena,islands:Circle[],density:number) {
  const random=sampler(9913)
  const pick=(palette:string[])=>palette[Math.floor(random()*palette.length)]
  const {width:w,height:h}=arena, duel=arena.mode==='duel'
  const marbles=duel?alabaster:limestone
  const canvas=document.createElement('canvas')
  canvas.width=(w+2*margin)*density
  canvas.height=(h+2*margin)*density
  // The next consumer is a WebGL texture upload. A CPU-backed plate avoids
  // synchronizing two graphics contexts over thousands of tiny vector paths.
  const c=canvas.getContext('2d', { willReadFrequently: true })!
  c.scale(density,density)
  c.translate(margin,margin)
  c.lineCap='round'
  c.lineJoin='round'
  function fill(paint:string,shape?:Path2D) {
    c.fillStyle=paint
    if(shape)c.fill(shape)
    else c.fill()
  }
  function line(paint:string,size:number,shape?:Path2D) {
    c.strokeStyle=paint
    c.lineWidth=size
    if(shape)c.stroke(shape)
    else c.stroke()
  }
  function disk(x:number,z:number,r:number,paint:string,scale=1) {
    c.beginPath()
    c.ellipse(x,z,r,r*scale,0,0,tau)
    fill(paint)
  }
  // A single soft edge per tint, scaled to the footprint. These small
  // sources are only used during the bake, never retained by the scene.
  const washes=new Map<string,HTMLCanvasElement>()
  function wash(x:number,z:number,r:number,color:string,scale=1) {
    let sprite=washes.get(color)
    if(!sprite) {
      sprite=document.createElement('canvas')
      sprite.width=sprite.height=128
      const brush=sprite.getContext('2d', { willReadFrequently: true })!
      const g=brush.createRadialGradient(64,64,0,64,64,64)
      g.addColorStop(0,color)
      g.addColorStop(.58,color)
      g.addColorStop(1,color.slice(0,7)+'00')
      brush.fillStyle=g
      brush.fillRect(0,0,128,128)
      washes.set(color,sprite)
    }
    c.drawImage(sprite,x-r,z-r*scale,2*r,2*r*scale)
  }
  function path(points:Vec[],close=false) {
    c.beginPath()
    points.forEach(({x,z},i)=>i?c.lineTo(x,z):c.moveTo(x,z))
    if(close)c.closePath()
  }
  function arc(r:number,stroke:string,size:number,start=0,end=tau) {
    c.beginPath()
    c.arc(0,0,r,start,end)
    line(stroke,size)
  }
  function diamond(x:number,z:number,r:number,paint:string) {
    path([{x:x-r,z},{x,z:z-r*1.38},{x:x+r,z},{x,z:z+r*1.38}],true)
    fill(paint)
  }

  // Broad swathes of warm and cool grass, flecked with strokes in the
  // prevailing wind direction. The small details are deliberately clustered.
  c.fillStyle=duel?'#9dd1be':'#81b870'
  c.fillRect(-margin,-margin,w+2*margin,h+2*margin)
  for(let i=0;i<w*h*.061;i++) {
    wash(random()*w,random()*h,2+random()*6,pick(banks)+'a3',.78)
  }
  // Keep the original wash and stone seeds, but draw the fine blades in
  // sixteen reusable patches. The gutter lets every tuft cross a tile edge.
  // The washes and the paths through them stay unique across the whole map.
  const tile=8, gutter=2, pitch=tile+2*gutter
  const atlas=document.createElement('canvas')
  atlas.width=atlas.height=pitch*4*density
  const lawn=atlas.getContext('2d', { willReadFrequently: true })!
  lawn.scale(density,density)
  const colors=[...banks.map(tint=>tint+'65'),'#46896259','#eff59575','#fffcc4eb']
  const count=Math.ceil(w*h*.66), pattern=sampler(5377)
  for(let i=0;i<16;i++) {
    const px=(i%4)*pitch+gutter,pz=(i>>2)*pitch+gutter
    const patch=colors.map(()=>new Path2D())
    for(let j=0;j<42;j++) {
      const x=px+pattern()*tile,z=pz+pattern()*tile,s=.15+pattern()*.58
      const tuft=patch[Math.floor(pattern()*banks.length)]
      tuft.moveTo(x+s,z)
      tuft.bezierCurveTo(x+s*.37,z+s*.41,x-s*.16,z+s*.37,x-s,z+s*.2)
      tuft.bezierCurveTo(x-s*.41,z-s*.23,x+s*.11,z-s*.44,x+s,z)
      for(let k=0;k<4;k++) {
        const a=x+s*(pattern()*4-2),b=z+s*(pattern()*3-1.5)
        const blade=patch[banks.length+k%2]
        blade.moveTo(a,b)
        blade.lineTo(a+.06,b-.03)
        blade.lineTo(a+.04+s*.24,b-s*.21)
      }
      if((i*42+j)%15===0) {
        const buds=patch[banks.length+2]
        for(let k=0;k<5;k++) {
          const a=x+pattern()*.7,b=z+pattern()*.46,r=.027+.041*pattern()
          buds.moveTo(a+r,b)
          buds.arc(a,b,r,0,tau)
        }
      }
    }
    patch.forEach((shape,index)=>{
      lawn.fillStyle=colors[index]
      lawn.fill(shape)
    })
  }
  const size=pitch*density
  for(let x=0;x<w;x+=tile)for(let z=0;z<h;z+=tile) {
    const i=Math.floor(pattern()*16)
    c.drawImage(atlas,(i%4)*size,(i>>2)*size,size,size,x-gutter,z-gutter,pitch,pitch)
  }
  // Each original tuft took twelve draws plus fifteen for every flower.
  for(let n=count*12+Math.ceil(count/15)*15;n>0;n--)random()

  // In Duel the marble spine rises above shallow jade shelves. The same
  // polygon carries the reflected-light mask after the paint and contact pass.
  const pools=new Path2D()
  if(duel) {
    const road=arena.roads.mid!
    for(const side of [-1,1]) {
      const edge=side<0?0:h
      pools.moveTo(0,edge)
      pools.lineTo(w,edge)
      pools.lineTo(w,h/2+side*4.21)
      for(let j=road.length-1;j>=0;j--) pools.lineTo(road[j].x,road[j].z+side*4.21)
      pools.lineTo(0,h/2+side*4.21)
      pools.closePath()
    }
    c.fillStyle='#c3c2ac'
    c.fillRect(0,h/2-5.9,w,11.8)
    fill('#56c1bc',pools)
    for(const p of arena.rocks) {
      wash(p.x,p.z,p.r*1.79,'#98e1c3d9',.92)
      disk(p.x,p.z,p.r*1.08,'#92af78')
    }
    // Short reflected strokes lie under the moving water, behind the islands.
    for(let i=0;i<110;i++) {
      const x=random()*w, z=random()*6.9
      disk(x,i%2?z:h-z,.18+random()*1.17,i%3?'#d9ffe941':'#11758236',.16)
    }
  } else {
    // Curves of young tea and cooler furrows wrap the outcrops. The
    // contour fades under the roads and at each objective clearing.
    for(const {x,z,r} of arena.rocks) {
      const a=sin(x+z)*PI
      c.save()
      c.translate(x,z)
      for(let i=0;i<2;i++) {
        const t=r+.22+i*.37, start=a+i*.25
        arc(t,'#29684e29',.39,start,start+1.94)
        arc(t+.11,'#c7dc6539',.14,start+.13,start+1.73)
      }
      c.restore()
    }
  }

  // Build one course per bend. Within a course the stones share paint
  // and bevel passes, then the inlay and moss sit above the joints.
  function course() {
    const faces=new Map<string,Path2D>()
    const sun=new Path2D(), shade=new Path2D(), cracks=new Path2D(), rails=new Path2D()
    const flowers:Vec[]=[]
    function slab(points:Vec[],color:string) {
      let face=faces.get(color)
      if(!face)faces.set(color,face=new Path2D())
      // Clip individual corners and expose a light bevel on the sunny side.
      let first:Vec=points[0]
      for(let i=0;i<4;i++) {
        const p=points[i],r=.035+random()*.104
        const left=add(p,dir(p,points[(i+3)%4]),r),right=add(p,dir(p,points[(i+1)%4]),r)
        const bevel=i<2?sun:shade
        if(!i) {
          face.moveTo(left.x,left.z)
          first=left
        } else face.lineTo(left.x,left.z)
        face.lineTo(right.x,right.z)
        if(i%2)bevel.lineTo(left.x,left.z)
        else bevel.moveTo(left.x,left.z)
        bevel.lineTo(right.x,right.z)
      }
      face.closePath()
      if(random()<.26) {
        const m=add(first,dir(first,points[2]),.22),end=add(m,dir(points[1],points[2]),.17)
        cracks.moveTo(first.x,first.z)
        cracks.lineTo(m.x,m.z)
        cracks.lineTo(end.x,end.z)
      }
    }
    function finish(angle:number) {
      for(const [color,face] of faces)fill(color,face)
      for(const face of faces.values())line(duel?'#7e82796e':'#516e647d',duel ? .039 : .051,face)
      line('#fff3d3a8',.041,sun)
      line('#88795867',.049,shade)
      line('#788d7855',.026,cracks)
      line('#78613dc9',duel ? .146 : .105,rails)
      line('#ffe198',duel ? .078 : .052,rails)
      for(const center of flowers) {
        c.save()
        c.translate(center.x,center.z)
        c.rotate(angle)
        c.beginPath()
        for(let j=0;j<4;j++) {
          c.rotate(PI/2)
          c.moveTo(0,.1)
          c.quadraticCurveTo(.22,.24,0,.51)
          c.quadraticCurveTo(-.22,.24,0,.1)
        }
        line('#8a8a656e',.047)
        diamond(0,0,.089,'#b5a36a')
        c.restore()
      }
    }
    return {slab,rails,flowers,finish}
  }

  const leaves=[new Path2D(),new Path2D()]
  for(let j=0;j<7;j++) {
    const y=j*.155,x=.24-.36*cos(y*PI)+(j%2?.069:-.069),angle=j%2?-.83:.83
    const leaf=leaves[j%2]
    leaf.moveTo(x+.081*cos(angle),y+.081*sin(angle))
    leaf.ellipse(x,y,.081,.162,angle,0,tau)
  }
  function road(route:Vec[],width:number) {
    path(route)
    if(duel) {
      line('#1a576286',width+2.31)
      line('#215f66',width+1.36)
      line('#61897f',width+.94)
      line('#bead86',width+.68)
      line('#f9e4b6',width+.37)
    } else {
      line('#2c594a55',width+1.56)
      line('#95b366',width+.91)
      line('#446f59',width+.28)
      line('#9aab88',width)
    }
    // Interpolate mitered cross sections to keep joints connected through
    // bends, including the split at the main garden entrances.
    const frames=route.map((p,i)=>{
      const a=dir(route[Math.max(0,i-1)],route[Math.max(1,i)])
      const b=dir(route[Math.min(route.length-2,i)],route[Math.min(route.length-1,i+1)])
      const scale=1/(1+dot(a,b))
      return {x:-(a.z+b.z)*scale,z:(a.x+b.x)*scale}
    })
    const lanes=[0,.085,.32,.68,.915,1].map(t=>(t-.5)*width)
    for(let i=1;i<route.length;i++) {
      const a=route[i-1],b=route[i],n=Math.max(2,Math.round(dist(a,b)/(duel?2.45:1.97)))
      function corner(t:number,u:number) {
        const p=add(a,frames[i-1],u),q=add(b,frames[i],u)
        return {x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t}
      }
      const stones=course()
      const angle=Math.atan2(b.z-a.z,b.x-a.x)
      for(let row=0;row<5;row++) {
        const l=lanes[row],r=lanes[row+1], border=row===0||row===4
        let start=0
        const count=n+(row%2)
        for(let k=1;k<=count;k++) {
          const end=k===count?1:(k-(row%2)*.5+(random()-.5)*.25)/n
          const color=border?pick(duel?['#bcac88','#c9c0a4','#cdc09b']:['#97a581','#afb18c','#95a58a']):pick(marbles)
          stones.slab([corner(start,l),corner(end,l),corner(end,r),corner(start,r)],color)
          if(border) {
            const t=(r+l)*.5,p=corner(start+.012,t),q=corner(end-.012,t)
            stones.rails.moveTo(p.x,p.z)
            stones.rails.lineTo(q.x,q.z)
          } else if(!duel&&row===2&&k%4===1)stones.flowers.push(corner((start+end)*.5,0))
          start=end
        }
      }
      stones.finish(angle)
      // The paired inlays aim along the route. Leave the centre of the lane
      // empty for the moving units and their selection rings.
      for(const side of [-1,1]){
        const mark=corner(.5,side*width*.37)
        c.save()
        c.translate(mark.x,mark.z)
        c.rotate(angle)
        c.scale(i<=route.length/2?1:-1,side)
        c.beginPath()
        c.moveTo(-1.44,.17)
        c.bezierCurveTo(-.51,.21,-.32,-.56,.81,.03)
        c.bezierCurveTo(.18,.11,-.28,.54,-1.44,.17)
        fill(duel?'#c7a05b90':'#638970a6')
        line('#fff1cdb5',.052)
        diamond(.96,.025,.119,'#b28b44')
        diamond(.96,.025,.062,'#ffecbb')
        c.restore()
      }
      if(duel)continue
      // Little tongues of moss and a paired leaf scroll crossing the joints.
      for(const side of [-1,1]) for(let k=0;k<n;k++) {
        const t=random(),p=corner(t,side*width*.5)
        wash(p.x,p.z,.41+random()*.81,'#6c9f559c')
        if(random()>.47)continue
        c.save()
        c.translate(p.x,p.z)
        c.rotate(angle)
        c.scale(1,-side)
        c.beginPath()
        c.moveTo(-.15,-.2)
        c.bezierCurveTo(-.31,.48,.74,.51,.52,1.17)
        line('#60874a',.047)
        fill('#619854',leaves[0])
        fill('#8db652',leaves[1])
        c.restore()
      }
    }
  }
  for(const route of Object.values(arena.roads)) road(route,duel?7.4:6.64)

  // Inlaid rosettes. Each petal has a brass border, a pale edge and an
  // enamel heart. The fountain's two outer courses are individual stones.
  function wreath(count:number,draw:(shape:Path2D)=>void) {
    const motif=new Path2D(),ring=new Path2D()
    draw(motif)
    for(let i=0;i<count;i++) {
      const angle=i*tau/count
      ring.addPath(motif,{a:cos(angle),b:sin(angle),c:-sin(angle),d:cos(angle)})
    }
    return ring
  }
  const petals=wreath(8,p=>{
    p.moveTo(0,.23)
    p.bezierCurveTo(.18,.34,.13,.48,0,.645)
    p.bezierCurveTo(-.13,.48,-.18,.34,0,.23)
  })
  const hearts=[.063,.026].map(r=>wreath(8,p=>{
    p.moveTo(-r,.46)
    p.lineTo(0,.46-r*1.38)
    p.lineTo(r,.46)
    p.lineTo(0,.46+r*1.38)
    p.closePath()
  }))
  const stone=new Path2D()
  stone.arc(0,0,1,0,tau/20)
  stone.arc(0,0,.76,tau/20,0,true)
  stone.closePath()
  const rings=[0,.009].map(offset=>{
    const p=new Path2D()
    for(const radius of [.98,.77,.68,.31]) {
      p.moveTo(radius+offset,0)
      p.arc(0,0,radius+offset,0,tau)
    }
    return p
  })
  function rosette(p:Vec,r:number,accent:string,plaza=false) {
    c.save()
    c.translate(p.x,p.z)
    c.scale(r,r)
    disk(0,.049,1.05,'#174d526f')
    disk(0,0,1.025,'#4e776c')
    for(let i=0;i<20;i++) {
      c.rotate(tau/20)
      fill(pick(marbles),stone)
      line('#8c957d',.013,stone)
      if(plaza) {
        arc(.9,ivory,.028,.025,.28)
        c.rotate(PI/20)
        diamond(.87,0,.046,bronze)
        diamond(.87,0,.03,gold)
        c.rotate(-PI/20)
      }
    }
    disk(0,0,.77,plaza?'#c7d1ba':'#b7bfaa')
    line(bronze,.037,rings[0])
    line(gold,.023,rings[0])
    line(ivory,.008,rings[1])
    if(plaza) arc(.724,accent,.05)
    fill(plaza?ivory:'#e8dfbc',petals)
    line('#ad945d',.016,petals)
    fill(accent,hearts[0])
    fill(ivory,hearts[1])
    disk(0,0,.264,accent)
    arc(.246,ivory,.016)
    diamond(0,0,.154,gold)
    diamond(0,0,.104,ivory)
    c.restore()
  }

  const teams=['#479ec4','#e07655']
  for(const p of arena.structures) {
    rosette(p,p.kind==='crystal'?(duel?3.22:5.22):2.22,teams[p.team],p.kind==='crystal')
  }
  if(duel) for(const rally of arena.runes) rosette(rally,3.27,'#6d978f')
  arena.bases.forEach((p,i)=>rosette(p,duel?3.42:4.65,teams[i],true))
  for(const p of arena.camps) {
    if(['overlord','tyrant','sprite'].includes(p.kind))continue
    wash(p.x,p.z,4.6,'#d2c48aaa')
    wash(p.x+.18,p.z-.19,3.18,'#15483cde')
    rosette(p,2.47,p.kind==='red'?teams[1]:p.kind==='blue'?teams[0]:'#90aa71')
  }

  // Both sides of the playfield meet a turquoise lagoon. Outside its
  // scalloped shelf the same water shader continues under the cliff islands.
  const edge:Vec[]=[]
  for(const [x,z,dx,dz,n] of [[0,0,1,0,w],[w,0,0,1,h],[w,h,-1,0,w],[0,h,0,-1,h]]) {
    for(let i=0;i<n;i++) {
      const d=.69+.23*sin(i*.78)+.27*random()
      edge.push({x:x+dx*i+dz*d,z:z+dz*i-dx*d})
    }
  }
  function water(mask=false) {
    path(edge,true)
    c.rect(-margin-1,-margin-1,w+margin*2+2,h+margin*2+2)
    if(!mask) {
      line('#44886677',.68)
      line('#e5d99f',.28)
    }
    c.fillStyle=mask?'#0000009c':'#218d99'
    c.fill('evenodd')
    if(!mask)line('#b7f3d4',.096)
    if(duel&&mask)fill('#0000009c',pools)
    if(arena.river.length) {
      path(arena.river)
      const width=arena.riverWidth
      if(mask)line('#0000009c',width)
      else {
        line('#25695151',width+1.5)
        line('#8ba873',width+.69)
        line('#e1cb93',width+.35)
        line('#c7f4d9',width+.10)
        line('#6ad6c9',width)
        // Preserve the exact water mask. Meandering submerged shelves give
        // each bank its own depth and let the sun catch intermittent shoals.
        const current = sampler(811)
        const shoals = [new Path2D(),new Path2D(),new Path2D()]
        const stones = new Path2D()
        const sand = new Path2D()
        let run = 0
        for(let i=1;i<arena.river.length;i++) {
          const p=arena.river[i-1], q=arena.river[i], length=dist(p,q), d=dir(p,q)
          const n={x:-d.z,z:d.x}
          const slices=Math.ceil(length*2.5)
          for(let k=0;k<=slices;k++) {
            const u=k*length/slices, t=run+u
            const x=p.x+d.x*u, z=p.z+d.z*u
            const offset=.28*sin(.92*t)+.14*sin(2.5*t+.4)
            for(let j=0;j<3;j++) {
              const f=offset*(.44+.31*j)+.14*j*sin(.64*t+j)
              if(k===0)shoals[j].moveTo(x+n.x*f,z+n.z*f)
              else shoals[j].lineTo(x+n.x*f,z+n.z*f)
            }
            if(current()<.38) {
              const sign = current()<.5 ? -1 : 1
              const r = (width*.5-.31+current()*.58)*sign
              const a = x+n.x*r, b=z+n.z*r
              const size = .085+current()*.21
              const s=current()<.5?stones:sand
              s.moveTo(a+d.x*size,b+d.z*size)
              s.ellipse(a,b,size,size*.61,Math.atan2(d.z,d.x),0,tau)
            }
          }
          run+=length
        }
        line('#35b8afad',width-.79,shoals[0])
        line('#23999db8',width-1.94,shoals[1])
        line('#177b90af',width-3.71,shoals[2])
        fill('#f3edba87',sand)
        fill('#28776368',stones)
      }
    }
  }
  water()
  // Fractured slabs disappear into the channel under the two brass edges.
  // Paint below the same water mask so flowing light crosses the whole ford.
  if (arena.river.length) {
    const worn=sampler(918)
    for (const [lane,road] of Object.entries(arena.roads)) {
      const ford=road.find(p=>arena.river.some(q=>q.x===p.x&&q.z===p.z))
      if (!ford) continue
      c.save()
      c.translate(ford.x,ford.z)
      c.rotate(-PI/4)
      const width=lane==='mid'?2.62:2.32
      for (const side of [-1,1]) {
        c.save()
        c.scale(side,1)
        for(let j=0;j<3;j++) {
          const count=j===1?5:4, step=width*2/count
          const depth=2.96-j*.9
          for(let i=0;i<count;i++) {
            if (j===2&&(i===0||i===count-1))continue
            const y=i*step-width+.048, end=y+step-.088
            const x=depth-.69-.19*worn(), toe=depth-.05*worn()
            c.beginPath()
            c.moveTo(x+.12,y)
            c.lineTo(toe-.08,y+.02)
            c.lineTo(toe,y+.18*worn())
            c.lineTo(toe-.024,end-.09)
            c.lineTo(toe-.16,end)
            c.lineTo(x+.13,end-.026)
            c.lineTo(x-.09*worn(),end-.14)
            c.lineTo(x,y+.23*worn())
            c.closePath()
            c.globalAlpha=(.83-.22*j)*(.73+.27*worn())
            fill('#8bbeb0')
            c.beginPath()
            c.moveTo(x+.05,end-.2)
            c.lineTo(x+.056,y+.17)
            c.lineTo(x+.21,y+.08)
            c.lineTo(toe-.1,y+.076)
            line('#f2dfb699',.057)
          }
        }
        c.restore()
      }
      c.restore()
    }
  }
  for(const p of arena.camps) {
    if(p.kind!=='tyrant'&&p.kind!=='overlord')continue
    c.save()
    c.translate(p.x,p.z)
    disk(0,.16,4.68,'#15444b9c')
    disk(0,0,3.73,'#267d8b')
    wash(0,0,3.67,'#104e69eb')
    const accent=p.kind==='tyrant'?'#ffd572':'#af9ada'
    for(let j=0;j<5;j++) {
      c.rotate(tau/5)
      c.beginPath()
      c.moveTo(0,.61)
      c.bezierCurveTo(1.08,1.13,.16,2.04,-1.41,1.77)
      line(accent+'94',.094)
      line('#e2fbe7b5',.041)
    }
    arc(3.62,'#8ce6cf',.1)
    for(let i=0;i<12;i++) {
      c.rotate(PI/6)
      arc(3.18,'#548f8e',.44,.056,.463)
      arc(3.18,'#aed3b8',.32,.056,.463)
      arc(3.18,'#efd385',.085,.077,.442)
      diamond(0,2.83,.18,ivory)
    }
    c.restore()
  }

  // Short cast washes point away from the key light. Ground the lanterns
  // even when units and buildings are the only live shadow casters.
  function pedestal(x:number,z:number,r:number){
    wash(x+.38,z-.31,1.41*r,'#174f52a3',.88)
    wash(x,z,r,'#15483cde')
  }
  const {gates,banners,braziers}=fixtures(arena)
  for(const {p} of gates)pedestal(p[0],p[2],duel?2.68:3.48)
  for(const {x,z} of banners)pedestal(x,z,.55)
  for(const {x,z} of braziers)pedestal(x,z,.75)

  // Baked occlusion holds scenery to the ground even with shadows disabled.
  for(const {x,z,r} of islands) {
    if(x-r*1.5< -margin+.5||z-r*1.5< -margin+.5||x+r*1.5>w+margin-.5||z+r*1.5>h+margin-.5)continue
    wash(x+.46,z-.36,r*1.42,'#166578c4',.94)
    c.beginPath()
    c.arc(x,z,r*1.06,.76,2.52)
    line('#b9ffe281',.07)
    c.beginPath()
    c.arc(x+.06,z,r*1.19,.97,1.97)
    line('#dcfff56f',.054)
  }
  for(const {x,z,r} of arena.rocks) {
    wash(x+.78,z-.54,r*1.38,'#174f52a3',.91)
    wash(x,z,r*1.34,'#15483cde')
  }
  for(const {x,z,r} of arena.brush) {
    wash(x,z,r*1.17,'#23683ee9')
    disk(x,z,r*.96,'#24674299')
  }
  c.globalCompositeOperation='destination-out'
  water(true)
  return canvas
}
