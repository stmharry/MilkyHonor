import type {Arena,Vec,Circle} from '../../sim/types.ts'
import {add,dir,dist,dot} from '../../sim/math.ts'
import {sampler,tau} from './garden.ts'

type Paint=string|CanvasGradient
const {cos,sin,PI}=Math
const gold='#dfb660',ivory='#fff0bf', bronze='#89734d'
const banks=['#b3db87','#bada95','#9ac986','#81bd7c','#79bb81','#68ab7d']
const marbles=['#d8d5b7','#c8cbb2','#d1ceb6','#dedac1','#c6c8ae','#d4d6b9']
export const margin=12

// All coordinates in metres. The alpha channel carries the water mask for
// the two moving layers of reflected light, so the surface stays at y = 0.
export function paving(arena:Arena,islands:Circle[]) {
  const random=sampler(9913)
  const pick=(palette:string[])=>palette[Math.floor(random()*palette.length)]
  const {width:w,height:h}=arena, duel=arena.mode==='duel'
  const canvas=document.createElement('canvas')
  const density=duel?32:23
  canvas.width=(w+2*margin)*density
  canvas.height=(h+2*margin)*density
  const c=canvas.getContext('2d')!
  c.scale(density,density)
  c.translate(margin,margin)
  c.lineCap='round'
  c.lineJoin='round'
  function fill(paint:Paint) {
    c.fillStyle=paint
    c.fill()
  }
  function line(paint:Paint,size:number) {
    c.strokeStyle=paint
    c.lineWidth=size
    c.stroke()
  }
  function disk(x:number,z:number,r:number,paint:Paint,scale=1) {
    c.beginPath()
    c.ellipse(x,z,r,r*scale,0,0,tau)
    fill(paint)
  }
  function wash(x:number,z:number,r:number,color:string,scale=1) {
    c.save()
    c.translate(x,z)
    c.scale(1,scale)
    const g=c.createRadialGradient(0,0,0,0,0,r)
    g.addColorStop(0,color)
    g.addColorStop(.58,color)
    g.addColorStop(1,color.slice(0,7)+'00')
    disk(0,0,r,g)
    c.restore()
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
  c.fillStyle='#8fc685'
  c.fillRect(-margin,-margin,w+2*margin,h+2*margin)
  for(let i=0;i<w*h*.061;i++) {
    wash(random()*w,random()*h,2+random()*6,pick(banks)+'88',.69)
  }
  for(let i=0;i<w*h*.66;i++) {
    const x=random()*w,z=random()*h,s=.15+random()*.58
    const color=pick(banks)+'65'
    disk(x,z,s,color,.48)
    for(let j=0;j<4;j++) {
      const a=x+s*(random()*4-2),b=z+s*(random()*3-1.5)
      c.beginPath()
      c.moveTo(a,b)
      c.lineTo(a+.06,b-.03)
      c.lineTo(a+.04+s*.24,b-s*.21)
      fill(j%2?'#eff59575':'#46896259')
    }
    if(i%15===0) {
      for(let j=0;j<5;j++) disk(x+random()*.7,z+random()*.46,.027+.041*random(),'#fffcc4eb')
    }
  }

  function slab(points:Vec[],color:string) {
    // Clip individual corners and expose a light bevel on the sunny side.
    const edge:Vec[]=[]
    points.forEach((p,i)=>{
      const r=.035+random()*.104
      edge.push(add(p,dir(p,points[(i+3)%4]),r),add(p,dir(p,points[(i+1)%4]),r))
    })
    path(edge,true)
    fill(color)
    line('#798f768c',.052)
    path(edge.slice(0,4))
    line('#fff3d3a8',.041)
    path(edge.slice(4))
    line('#8a896c82',.051)
    if(random()<.26) {
      const a=edge[0],m=add(a,dir(a,points[2]),.22)
      path([a,m,add(m,dir(points[1],points[2]),.17)])
      line('#788d7855',.026)
    }
  }

  function road(route:Vec[],width:number) {
    path(route)
    line('#5384654d',width+1.37)
    line('#aabd81',width+.84)
    line('#6f956f',width+.21)
    line('#9aab88',width)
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
      const a=route[i-1],b=route[i],n=Math.max(2,Math.round(dist(a,b)/1.7))
      function corner(t:number,u:number) {
        const p=add(a,frames[i-1],u),q=add(b,frames[i],u)
        return {x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t}
      }
      for(let row=0;row<5;row++) {
        const l=lanes[row],r=lanes[row+1], border=row===0||row===4
        let start=0
        const count=n+(row%2)
        for(let k=1;k<=count;k++) {
          const end=k===count?1:(k-(row%2)*.5+(random()-.5)*.25)/n
          slab([corner(start,l),corner(end,l),corner(end,r),corner(start,r)],border?pick(['#b8bc94','#c3c4a0','#aeb597']):pick(marbles))
          if(border) {
            const t=(r+l)*.5
            path([corner(start+.012,t),corner(end-.012,t)])
            line('#887a52aa',.088)
            line('#f9d986',.037)
          } else if(row===2 && k%3===1) {
            const center=corner((start+end)*.5,0)
            c.save()
            c.translate(center.x,center.z)
            c.rotate(Math.atan2(b.z-a.z,b.x-a.x))
            for(let j=0;j<4;j++) {
              c.rotate(PI/2)
              c.beginPath()
              c.moveTo(0,.1)
              c.quadraticCurveTo(.22,.24,0,.51)
              c.quadraticCurveTo(-.22,.24,0,.1)
              line('#8a8a656e',.047)
            }
            diamond(0,0,.089,'#b5a36a')
            c.restore()
          }
          start=end
        }
      }
      // Little tongues of moss and a paired leaf scroll crossing the joints.
      for(const side of [-1,1]) for(let k=0;k<n;k++) {
        const t=random(),p=corner(t,side*width*.5)
        wash(p.x,p.z,.41+random()*.81,'#6c9f559c')
        if(random()>.47)continue
        c.save()
        c.translate(p.x,p.z)
        c.rotate(Math.atan2(b.z-a.z,b.x-a.x))
        c.scale(1,-side)
        c.beginPath()
        c.moveTo(-.15,-.2)
        c.bezierCurveTo(-.31,.48,.74,.51,.52,1.17)
        line('#60874a',.047)
        for(let j=0;j<7;j++) {
          const y=j*.155
          c.beginPath()
          c.ellipse(.24-.36*cos(y*PI)+(j%2?.069:-.069),y,.081,.162,j%2?-.83:.83,0,tau)
          fill(j%2?'#8db652':'#619854')
        }
        c.restore()
      }
    }
  }
  for(const route of Object.values(arena.roads)) road(route,duel?7.4:6.64)

  // Inlaid rosettes. Each petal has a brass border, a pale edge and an
  // enamel heart. The fountain's two outer courses are individual stones.
  function rosette(p:Vec,r:number,accent:string,plaza=false) {
    c.save()
    c.translate(p.x,p.z)
    c.scale(r,r)
    disk(0,0,1.02,'#718d76')
    for(let i=0;i<20;i++) {
      c.rotate(tau/20)
      c.beginPath()
      c.arc(0,0,1,0,tau/20)
      c.arc(0,0,.76,tau/20,0,true)
      c.closePath()
      fill(pick(marbles))
      line('#8c957d',.013)
      if(plaza) {
        arc(.9,ivory,.028,.025,.28)
        c.rotate(PI/20)
        diamond(.87,0,.046,bronze)
        diamond(.87,0,.03,gold)
        c.rotate(-PI/20)
      }
    }
    disk(0,0,.77,plaza?'#c7d1ba':'#b7bfaa')
    for(const radius of [.98,.77,.68,.31]) {
      arc(radius,bronze,.037)
      arc(radius,gold,.023)
      arc(radius+.009,ivory,.008)
    }
    if(plaza) arc(.724,accent,.05)
    for(let j=0;j<8;j++) {
      c.rotate(PI/4)
      c.beginPath()
      c.moveTo(0,.23)
      c.bezierCurveTo(.18,.34,.13,.48,0,.645)
      c.bezierCurveTo(-.13,.48,-.18,.34,0,.23)
      fill(plaza?ivory:'#e8dfbc')
      line('#ad945d',.016)
      diamond(0,.46,.063,accent)
      diamond(0,.46,.026,ivory)
    }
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
  if(duel) rosette({x:w/2,z:h/2},3.27,'#89a891')
  arena.bases.forEach((p,i)=>rosette(p,duel?3.42:4.65,teams[i],true))
  for(const p of arena.camps) {
    if(['overlord','tyrant','sprite'].includes(p.kind))continue
    wash(p.x,p.z,4.77,'#dfcf96dc')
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
    c.fillStyle=mask?'#0000009c':'#42bbbe'
    c.fill('evenodd')
    if(!mask)line('#b7f3d4',.096)
    if(arena.river.length) {
      path(arena.river)
      const width=arena.riverWidth
      if(mask)line('#0000009c',width)
      else {
        line('#376f6263',width+.74)
        line('#e6d59d',width+.36)
        line('#baf3dc',width+.105)
        line('#66d3c5',width)
        line('#43bfbb',width-.77)
        line('#36aeb6',width-2.03)
        line('#329eae',width-4)
      }
    }
  }
  water()
  for(const p of arena.camps) {
    if(p.kind!=='tyrant'&&p.kind!=='overlord')continue
    c.save()
    c.translate(p.x,p.z)
    wash(0,0,4.03,'#186483e6')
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
