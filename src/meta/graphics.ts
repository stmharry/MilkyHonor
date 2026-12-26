import type { Accessory, Skin } from '../sim/types.ts'

const swatches:Record<Skin,string>={
  classic:'#ffe6ab',mint:'#53efb2',peach:'#ff8774',sky:'#66baff',lilac:'#c29aff'
}
export const tint=(skin:Skin)=>`<i class="dye" style="--paint:${swatches[skin]}"></i>`

// Tiny shop illustrations echo the accessories' in-world shapes and colors.
const pins:Record<Accessory|'none',string>={
  none:'<circle cx="24" cy="24" r="17"/><path d="M12 36 36 12"/>',
  frame:'<path d="M7 6H41V42H7Z" stroke="#ef984c" stroke-width="6"/><path d="M6 5H42V41H6Z"/><path fill="#28d7aa" d="M17 6L24 1 31 6 24 11ZM17 41L24 36 31 41 24 46Z"/>',
  exam:'<path fill="#ffefa4" d="M3 36 10 10H37L45 36Z"/><path fill="#fffbee" d="M4 36 11 10H37L31 36Z"/><path stroke="#ec4b4b" d="M11 20L14 17 13 26 M18 30L28 27 M19 17Q23 14 21 24Q16 29 19 17ZM26 17Q30 14 28 24Q23 29 26 17Z"/>',
  shades:'<path fill="#152438" d="M2 15H46L43 29Q33 39 27 28L24 20 21 28Q15 39 5 29Z"/><path stroke="#84e2ff" d="M10 24L14 20M31 24L35 20"/>',
  boba:'<path stroke="#ff8d86" stroke-width="5" d="M26 21L33 4"/><path fill="#ecac78" d="M10 16H38L33 43H15Z"/><path stroke="#fff5d6" stroke-width="6" d="M9 15H39"/><path stroke="#311e3e" stroke-width="6" d="M20 36h.2M28 36h.2M25 29h.2"/>',
  chain:'<path stroke="#ed9a2d" stroke-width="7" d="M4 11Q24 43 44 11"/><path stroke-dasharray="3 4" d="M4 10Q24 42 44 10"/><path fill="#24b797" d="M16 32L24 23 32 32 24 42Z"/>',
  sticker:'<circle fill="#ee444c" cx="24" cy="24" r="18"/><path d="M17 31L31 17"/><circle cx="17" cy="18" r="3"/><circle cx="31" cy="30" r="3"/>',
  pacifier:'<rect x="3" y="10" width="42" height="19" rx="10" fill="#ff798d"/><circle cx="24" cy="32" r="10" stroke="#54f6d7" stroke-width="5"/><circle cx="24" cy="19" r="9" fill="#10c6ab"/>'
}
export const pin=(id:Accessory|'none')=>`<svg viewBox="0 0 48 48" fill="none" stroke="#ffefa8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pins[id]}</svg>`

export function crest(tier:number) {
  const color=['#ec975d','#c9dfff','#ffce4e','#6feed1','#5fbbff','#ce91ff','#ffe991'][tier]
  const wing=`<path d="M88 52L4 17 24 51 53 60 21 56 43 77 64 78 46 84 78 99Z" fill="${color}" stroke="#fff2c6" stroke-width="2"/>
    <path d="M87 61L4 17 28 42 57 55 24 51 55 61 22 56 55 72 78 77 46 84 79 88Z" fill="#461c39" opacity=".45"/>`
  return `<svg class="crest" viewBox="0 0 220 140" aria-hidden="true">
    <circle cx="110" cy="70" r="66" fill="none" stroke="${color}" stroke-opacity=".5" stroke-dasharray="2 5"/>
    ${wing}<g transform="translate(220 0) scale(-1 1)">${wing}</g>
    <path fill="#172636" stroke="#ffe79f" stroke-width="3" d="M110 9L160 35 154 91 110 128 66 91 60 35Z"/>
    <path fill="${color}" d="M110 14L155 37 149 89 110 121 71 89 65 37Z"/>
    <path fill="#061d35" opacity=".45" d="M110 121L149 89 155 37 110 101 65 37 71 89Z"/>
    <path fill="#173344" d="M110 25L144 47 138 82 110 107 82 82 76 47Z"/>
    <path fill="${color}" d="M110 33L136 64 110 98 84 64Z"/>
    <path fill="#fff5d6" d="M110 33L104 61 84 64ZM110 43L115 59 131 64 115 69 110 85 105 69 89 64 105 59Z"/>
    <path fill="#1e183e" opacity=".4" d="M136 64L110 98 119 70Z"/>
  </svg>`
}

export function radar(labels:string[],values:number[],axes:number[]) {
  const point=(i:number,r:number)=>[170+Math.sin(i*Math.PI/3)*r,118-Math.cos(i*Math.PI/3)*r]
  const polygon=(r:number,shape?:number[])=>labels.map((_,i)=>point(i,r*(shape?.[i]??1)).join(',')).join(' ')
  const grid=[20,40,60,80].map(r=>`<polygon points="${polygon(r)}"/>`).join('')
  const spokes=labels.map((_,i)=>`<path d="M170 118L${point(i,80)}"/>`).join('')
  const titles=labels.map((name,i)=>{
    const [cx,y]=point(i,103)
    // Keep both side label rows clear of a fully filled polygon.
    const x=cx+(i===1||i===2?20:i===4||i===5?-20:0)
    const value=i===5?values[i].toFixed(1):values[i]+(i===2?'%':'')
    return `<text x="${x}" y="${y-1}">${name}<tspan x="${x}" dy="16" fill="#fff5d6" font-weight="700">${value}</tspan></text>`
  }).join('')
  return `<svg class="radar" viewBox="0 -3 340 247" role="img" aria-label="${labels.map((name,i)=>name+' '+(i===5?values[i].toFixed(1):values[i])+(i===2?'%':'')).join(', ')}">
    <g fill="none" stroke="#91c6ce" stroke-opacity=".4">${grid}${spokes}</g>
    <polygon points="${polygon(80,axes)}" fill="#36e3c5" fill-opacity=".32" stroke="#36e3c5" stroke-width="2.5"/>
    ${axes.map((v,i)=>`<circle cx="${point(i,80*v)[0]}" cy="${point(i,80*v)[1]}" r="3.8" fill="#ffe8ab"/>`).join('')}
    <g text-anchor="middle" font-size="15" fill="#a8dcd9">${titles}</g>
  </svg>`
}
