import type { Accessory, Skin } from '../sim/types.ts'

// Counter-rotate the motifs inside the 225° CSS droplet. Background layers
// share its rounded clip and sit beneath the inset rim at every picker size.
function motif(paths:string) {
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g transform="rotate(135 24 24)">${paths}</g></svg>`
  return `url('data:image/svg+xml,${encodeURIComponent(svg)}')`
}

type Swatch=[paint:string, finish?:string]
function tea(light:string,dark:string):Swatch {
  return [light,`radial-gradient(circle at 65% 65%,white 3%,transparent 22%),linear-gradient(315deg,${light} 24%,${dark} 88%)`]
}

const swatches:Record<Skin,Swatch>={
  classic:['#ffe6ab'],mint:['#53efb2'],peach:['#ff8774'],sky:['#66baff'],lilac:['#c29aff'],
  roast:tea('#c67b42','#612c1a'),sesame:tea('#655f71','#191724'),
  matcha:tea('#bada45','#39691d'),berry:tea('#ffa9bf','#e5235c'),
  gold:['#ffc833','linear-gradient(280deg,#b55809 5%,#ffc53d 27%,#fffbd2 40%,#ffdb59 47%,#b35d08 59%,#ffcb39 73%,#fff6a2)'],
  porcelain:['#effbff',motif(`
    <path fill="none" stroke="#1644a1" stroke-width="4" d="M4 6Q24 14 44 6M-2 33Q24 43 50 33M0 40Q24 49 48 40"/>
    <path fill="none" stroke="#1452bd" stroke-width="4" stroke-linecap="round" d="M0 28C17 37 15 11 28 16S27 37 23 26"/>
    <path fill="#397bdd" d="M17 22Q4 24 6 13Q15 13 17 22M34 30Q37 17 47 19Q46 30 34 30"/>`)],
  cow:['#fff9e8',motif(`
    <path fill="#231e2c" d="M-3 1H27C33 13 21 9 19 18S8 29-3 24ZM51 9C33 5 27 20 36 24S38 37 51 36ZM6 45C7 34 18 36 22 29S35 31 32 39L30 52H8Z"/>`)],
  cyber:['#10132d','linear-gradient(160deg,#dbffff 7%,#0ff 20%,#105087 34%,#0b0c22 43% 58%,#7c187d 71%,#ff39d2 81%,#ffb4f9)'],
  starlight:['#43247b',motif(`
    <path fill="#ffe390" d="M17 9L20 19 29 22 20 25 17 35 14 25 5 22 14 19ZM32 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/>
    <path fill="#bffaff" d="M34 22l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/><circle fill="white" cx="21" cy="40" r="2"/>`)+
    ',linear-gradient(135deg,#100f49 18%,#43247b 56%,#a359ff)'],
  ink:['#fff4d7',motif(`
    <circle fill="#da3c23" cx="31" cy="14" r="5"/>
    <path fill="#434751" opacity=".44" d="M-2 13L9 19 16 14 30 32 41 23 49 28V47H-2Z"/>
    <path fill="#1b212a" d="M0 27L5 30 14 22 26 37 36 30 49 39V51H0Z"/>`)+
    ',linear-gradient(315deg,#fff9e6 35%,#acaca6 62%,#292931)']
}
export function tint(skin:Skin) {
  const [paint,finish]=swatches[skin]
  return `<i class="dye" aria-hidden="true" style="--paint:${paint}${finish?`;background-image:${finish}`:''}"></i>`
}

// Tiny shop illustrations echo the accessories' in-world shapes and colors.
const pins:Record<Accessory|'none',string>={
  none:'<circle cx="24" cy="24" r="17"/><path d="M12 36 36 12"/>',
  frame:'<path d="M7 6H41V42H7Z" stroke="#ef984c" stroke-width="6"/><path d="M6 5H42V41H6Z"/><path fill="#28d7aa" d="M17 6L24 1 31 6 24 11ZM17 41L24 36 31 41 24 46Z"/>',
  exam:'<path fill="#ffefa4" d="M3 36 10 10H37L45 36Z"/><path fill="#fffbee" d="M4 36 11 10H37L31 36Z"/><path stroke="#ec4b4b" d="M11 20L14 17 13 26 M18 30L28 27 M19 17Q23 14 21 24Q16 29 19 17ZM26 17Q30 14 28 24Q23 29 26 17Z"/>',
  shades:'<path fill="#152438" d="M2 15H46L43 29Q33 39 27 28L24 20 21 28Q15 39 5 29Z"/><path stroke="#84e2ff" d="M10 24L14 20M31 24L35 20"/>',
  boba:'<path stroke="#ff8d86" stroke-width="5" d="M26 21L33 4"/><path fill="#ecac78" d="M10 16H38L33 43H15Z"/><path stroke="#fff5d6" stroke-width="6" d="M9 15H39"/><path stroke="#311e3e" stroke-width="6" d="M20 36h.2M28 36h.2M25 29h.2"/>',
  chain:'<path stroke="#ed9a2d" stroke-width="7" d="M4 11Q24 43 44 11"/><path stroke-dasharray="3 4" d="M4 10Q24 42 44 10"/><path fill="#24b797" d="M16 32L24 23 32 32 24 42Z"/>',
  sticker:'<circle fill="#ee444c" cx="24" cy="24" r="18"/><path d="M17 31L31 17"/><circle cx="17" cy="18" r="3"/><circle cx="31" cy="30" r="3"/>',
  pacifier:'<rect x="3" y="10" width="42" height="19" rx="10" fill="#ff798d"/><circle cx="24" cy="32" r="10" stroke="#54f6d7" stroke-width="5"/><circle cx="24" cy="19" r="9" fill="#10c6ab"/>',
  crown:`
    <path fill="#ffc13e" d="M4 13L15 21 24 6 33 21 44 13 39 39H9Z"/>
    <path fill="#da7020" stroke="none" d="M6 17L15 31 24 16 33 31 42 17 39 37H9Z"/>
    <path fill="#e43856" d="M24 17L30 25 24 33 18 25Z"/>
    <path d="M9 33H16M32 33H39M4 12h.1M24 6h.1M44 12h.1" stroke-width="5"/>`,
  shower:`
    <path fill="#ffb6d2" stroke="#ffe7ec" d="M7 34Q-1 28 6 20Q4 11 14 11Q19 2 27 8Q35 5 38 15Q47 17 43 27Q48 34 40 37Z"/>
    <path fill="#ee578a" stroke="none" d="M6 26Q32 34 39 16Q49 31 38 36L8 33Z"/>
    <path fill="#ffd849" stroke="#dc6637" stroke-width="2" d="M15 19A6 6 0 1 1 26 19L36 17Q36 29 25 29Q15 29 17 22L11 20Z"/>
    <circle cx="19" cy="16" r="1.5" fill="#201936" stroke="none"/>
    <path fill="#fff9e5" stroke="#ffe7ec" d="M6 34Q24 30 42 34V39Q37 44 33 39Q28 44 24 39Q19 44 15 39Q11 44 6 39Z"/>`,
  chef:`
    <path fill="#fffdf2" stroke="#d2eeff" d="M11 42L10 27C-2 23 1 8 14 11C18 1 30 1 34 11C47 8 50 23 38 27L37 42Z"/>
    <path fill="#bad6ee" stroke="none" d="M10 24Q36 31 43 14Q47 25 38 27L37 40H32V32L11 33Z"/>
    <path stroke="#83abd3" d="M11 30Q24 28 37 30M16 21L18 28M32 21L30 28"/>
    <path stroke="#f05448" d="M12 37H36"/>`,
  sprout:`
    <path stroke="#bbeb61" stroke-width="5" d="M22 43Q29 21 15 20"/>
    <path fill="#6fd842" stroke="#d6ff8b" d="M23 29Q5 31 3 11Q23 11 23 29ZM24 23Q23 5 44 5Q45 25 24 23Z"/>
    <path stroke="#21894b" d="M12 20L22 29M25 23L35 14"/>
    <path fill="#ffe7a2" stroke="none" d="M38 28l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>`,
  pixel:`
    <path fill="#100e20" stroke="#51efff" stroke-linejoin="miter" d="M2 14H46V22H43V30H39V34H30V30H26V22H22V30H18V34H9V30H5V22H2Z"/>
    <path fill="white" stroke="none" d="M8 18H12V22H16V26H12V22H8ZM29 18H33V22H37V26H33V22H29Z"/>
    <path stroke="#ff63cd" stroke-linecap="butt" d="M9 34H18V30H22M30 34H39V30H43"/>`,
  monocle:`
    <path stroke="#ffba3a" d="M31 30Q44 27 41 42"/>
    <path stroke-dasharray="1 6" stroke-width="5" d="M31 30Q44 27 41 42"/>
    <circle cx="20" cy="21" r="16" fill="#ffb629"/>
    <circle cx="20" cy="21" r="12" stroke="#a15b1e" stroke-width="2" fill="#54b7dd"/>
    <path fill="#c6f4ff" stroke="none" d="M9 23A11 11 0 0 1 26 12L11 28Z"/>
    <path stroke="white" d="M16 26L26 16"/>
    <path fill="#11cfab" stroke-width="2" d="M41 36L45 41 41 46 37 41Z"/>`,
  bandage:`
    <g transform="rotate(-35 24 24)">
      <rect x="1" y="14" width="46" height="20" rx="10" fill="#ec9a65"/>
      <rect x="15" y="16" width="18" height="16" rx="3" fill="#fff1cc"/>
      <path stroke="#ab513d" d="M8 20h.1M8 28h.1M12 24h.1M40 20h.1M40 28h.1M36 24h.1"/>
      <path stroke="#ed4056" stroke-width="4" stroke-linecap="butt" d="M24 18V30M18 24H30"/>
    </g>`,
  straw:`
    <g transform="rotate(35 24 24)">
      <path fill="#ff6674" d="M17 5H31V41L17 46Z"/>
      <path stroke="none" fill="#fff9df" d="M17 15L31 9V16L17 22ZM17 30L31 24V31L17 37Z"/>
      <path stroke="#bc295b" opacity=".5" d="M28 8V40"/>
      <ellipse cx="24" cy="5" rx="7" ry="3" fill="#602044"/>
    </g>`,
  wings:`
    <path fill="#faffff" stroke="#c1eaff" d="M20 39Q12 39 13 33Q5 32 8 25Q1 23 3 9Q27 15 20 39ZM28 39Q36 39 35 33Q43 32 40 25Q47 23 45 9Q21 15 28 39Z"/>
    <path stroke="#7db9e5" d="M7 21L15 26M11 30L17 32M41 21L33 26M37 30L31 32"/>
    <path fill="#46d7f4" stroke="#ffcc51" d="M24 24L30 31 24 39 18 31Z"/>`,
  bowtie:`
    <path fill="#f2354b" stroke="#ffb49b" d="M24 20Q4 4 4 14Q1 24 4 34Q4 44 24 28Q44 44 44 34Q47 24 44 14Q44 4 24 20Z"/>
    <path fill="#a50d3b" stroke="none" d="M6 20L20 24 8 30 17 29 6 36ZM42 20L28 24 40 30 31 29 42 36Z"/>
    <rect x="18" y="16" width="12" height="16" rx="4" fill="#e91d3e" stroke="#ff9083"/>
    <path fill="#ffeb85" stroke="none" d="M24 20L28 24 24 28 20 24Z"/>`,
  cape:`
    <path fill="#352069" stroke="#56f0ff" d="M14 7H34Q38 31 45 36L31 38 24 45 17 38 3 36Q10 31 14 7Z"/>
    <path stroke="#ff56d9" d="M34 7Q38 31 45 36L31 38 24 45"/>
    <path stroke="#51faff" stroke-width="4" d="M16 17L24 23M14 25L24 33"/>
    <path stroke="#ff56d9" stroke-width="4" d="M32 17L24 23M34 25L24 33"/>
    <path stroke="#ff7cde" stroke-width="5" d="M14 6Q24 13 34 6"/>`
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
