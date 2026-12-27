// Build an offline comparison from pairs or triples of map-review output directories.
// This intentionally links the full captures instead of publishing or duplicating them.
import assert from 'node:assert/strict'
import { closeSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

const inputs = process.argv.slice(2)
const triple = inputs[0] === '--three'
if (triple) inputs.shift()
const [output, ...dirs] = inputs
const width = triple ? 3 : 2
assert(
  output && dirs.length && !(dirs.length % width),
  'Usage: node scripts/map-comparison.mjs [--three] OUTPUT FIRST [MIDDLE] LAST [FIRST [MIDDLE] LAST ...]',
)
const root = resolve(output)
const pairs = []
const read = (dir) => JSON.parse(readFileSync(join(dir, 'tour.json'), 'utf8'))
const key = (row) => [row.size, row.quality, row.mode, row.name].join('/')
function capture(dir, row) {
  for (const part of [row.size, row.quality, row.mode, row.name]) assert.match(part, /^[a-z0-9-]+$/)
  const file = resolve(dir, row.size, row.quality, row.mode + '-' + row.name + '.png')
  const fd = openSync(file, 'r')
  const head = Buffer.alloc(24)
  try {
    assert.equal(readSync(fd, head, 0, head.length, 0), head.length, file)
    assert.equal(head.toString('hex', 0, 8), '89504e470d0a1a0a', file)
  } finally {
    closeSync(fd)
  }
  const path = relative(root, file).split(sep).map(encodeURIComponent).join('/')
  return {
    path,
    w: head.readUInt32BE(16),
    h: head.readUInt32BE(20),
    calls: Math.max(...row.draws.map((d) => d.calls)),
    triangles: Math.max(...row.draws.map((d) => d.triangles)),
  }
}
for (let i = 0; i < dirs.length; i += width) {
  const shots = dirs.slice(i, i + width).map((dir) => {
    const { version, engine, rows } = read(dir)
    const index = new Map(rows.map((row) => [key(row), row]))
    assert.equal(index.size, rows.length, 'Duplicate camera stop')
    return { dir, version, engine, index }
  })
  const first = shots[0]
  for (const shot of shots) {
    assert.equal(shot.engine, first.engine, 'Match the browser versions')
    assert.equal(shot.index.size, first.index.size, 'Unmatched camera stops')
  }
  for (const [name, a] of first.index) {
    const images = shots.map(({ dir, version, index }) => {
      const b = index.get(name)
      assert(b, 'Missing ' + name)
      assert.deepEqual([a.x, a.z], [b.x, b.z], name)
      if (a.span && b.span) assert.equal(a.span, b.span, name)
      return { ...capture(dir, b), version }
    })
    for (const b of images) assert.deepEqual([images[0].w, images[0].h], [b.w, b.h], name)
    pairs.push({
      engine: first.engine,
      mode: a.mode,
      name: a.name,
      q: a.quality,
      first: images[0],
      last: images.at(-1),
      images,
    })
  }
}
assert(pairs.length)
mkdirSync(root, { recursive: true })
const out = join(root, 'Map-Review.html')
const font = readFileSync(new URL('../public/fonts/Cloudrise.woff2', import.meta.url)).toString('base64')
const license = ['tc', 'sc']
  .map((code) =>
    readFileSync(new URL('../public/fonts/noto-sans-' + code + '-OFL.txt', import.meta.url), 'utf8'),
  )
  .join('\n')
writeFileSync(
  out,
  `<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>奶蛙榮耀 · 戰場對照</title>
<!-- ${license.replaceAll('-->', '-- >')} -->
<style>
@font-face{font-family:Cloudrise;src:url(data:font/woff2;base64,${font}) format('woff2')}
.moves{display:flex;align-items:center;gap:4px;margin-inline:auto}#prev,#next{min-width:44px}section{overflow:auto;padding:3px}section.full figure{max-width:none;width:var(--original)!important}
*{box-sizing:border-box}body{margin:0;background:#091923;color:#fff6dd;font:15px/1.4 system-ui,Cloudrise,sans-serif;color-scheme:dark}main{max-width:1560px;padding:20px clamp(12px,2.5vw,40px);margin:auto}
header,nav,.readout,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header{justify-content:space-between;margin-bottom:16px}
h1{font-size:clamp(18px,2vw,27px);margin:0;letter-spacing:.04em}small,#counter,footer{color:#afc9d1;font-variant-numeric:tabular-nums}
button,select{padding:9px 14px;border:1px solid #45656b;background:#112e3a;color:inherit;border-radius:8px;min-height:44px;font:inherit;cursor:pointer}
button:hover,select:hover{background:#245062}button[aria-pressed=true]{color:#071d22;background:#8ee4cd;border-color:#c8fff2}
:focus-visible{outline:3px solid #ffda83;outline-offset:3px}#map{flex:1;max-width:100%;min-width:170px}#counter{min-width:64px;text-align:center}
figure{margin:12px auto;position:relative;overflow:hidden;isolation:isolate;max-width:100%;background:#07121a;--cut:50%;border-radius:10px;box-shadow:0 0 0 1px #406575}
figure img{width:100%;height:100%;position:absolute;inset:0;pointer-events:none}#first{clip-path:inset(0 calc(100% - var(--cut)) 0 0)}
figure:after{content:"";position:absolute;inset:0 auto 0 var(--cut);width:2px;background:#ffe8ab;pointer-events:none;transform:translateX(-1px);box-shadow:0 0 4px #07121a}
figure.single:after{display:none}input{position:absolute;inset:0;appearance:none;opacity:0;cursor:ew-resize;width:100%;height:100%;margin:0;touch-action:pan-y}figure:focus-within{outline:3px solid #ffda83}
.readout{justify-content:space-between;font-variant-numeric:tabular-nums}.readout span:first-child{color:#ffd88b}.readout span:last-child{color:#8ee4cd}
#triptych:not([hidden]){display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:15px 0}
#triptych button{padding:6px;min-width:0;font-variant-numeric:tabular-nums;font-size:13px}
#triptych img{display:block;width:100%;height:auto;border-radius:4px;margin-bottom:6px}
@media(max-width:740px){#triptych:not([hidden]){grid-template-columns:1fr}}
@media (min-width:651px) and (max-height:520px){#triptych{grid-column:1/-1}}
footer{margin-top:12px}footer small{margin-inline-start:auto}#error{color:#ff9c88}
@media(max-width:650px){body{font-size:13px}main{padding-top:10px}button,select{padding:6px 9px}header{margin-bottom:8px}#engine,#size{flex:1;min-width:136px;padding-inline:5px}#map{min-width:min(100%,200px)}.readout{gap:2px}}
@media (min-width:651px) and (max-height:520px){body{font-size:13px}main{padding-block:4px;display:grid;grid-template-columns:106px 1fr;gap:3px 8px}header{margin:0}header h1{display:none}section,footer,.readout{grid-column:1 / -1}figure{margin:0 auto;width:min(100%,var(--original),calc(var(--ratio) * (100dvh - 154px)))!important}button,select{padding:6px 8px}footer{margin-top:0}footer small{display:none}#locale{width:100%}#counter{min-width:46px}}
</style>
<main>
<header><h1 id="title"></h1><select id="locale" aria-label="Language"><option value="tw">繁體中文</option><option value="en">English</option><option value="cn">简体中文</option></select></header>
<nav>
<select id="engine" aria-label="Browser"></select><select id="size" aria-label="Viewport"></select><select id="map" aria-label="Scene"></select>
<div class="moves"><button id="prev" aria-label="Previous">‹</button><span id="counter"></span><button id="next" aria-label="Next">›</button></div>
</nav>
<section><figure><img id="last" alt="After"><img id="first" alt="Before"><input type="range" min="0" max="100" value="50" aria-label="Before / after"></figure></section>
<div id="error" role="alert"></div><div class="readout" aria-live="polite"><span id="old"></span><span id="current"></span></div>
<footer><button id="b"></button><button id="s"></button><button id="a"></button><button id="zoom" aria-pressed="false">1:1</button><small id="help"></small></footer>
<div id="triptych" hidden></div>
</main>
<script>
const rows=${JSON.stringify(pairs).replaceAll('<', '\\u003c')};
const text={
tw:['奶蛙榮耀 · 戰場對照','舊版','對照','新版','拖曳分隔線，按 ← → 切換場景','次提交','三角形','峽谷茶園','單中大橋','單挑場','無法讀取截圖，請保留原始截圖目錄。'],
en:['Honor of Milky · Map review','Before','Split','After','Drag the divider or use ← → to change scene','draws','triangles','Tea gardens','Sunweave','Causeway','Capture missing. Keep the original screenshot directories.'],
cn:['奶蛙荣耀 · 战场对照','旧版','对照','新版','拖动分隔线，按 ← → 切换场景','次提交','三角形','峡谷茶园','单中大桥','单挑场','无法读取截图，请保留原始截图目录。']
}
const titles={
 mid:['中路','Mid lane','中路'],river:['過河','River crossing','过河'],tyrant:['起床氣暴君','Tyrant','起床气暴君'],overlord:['加班主宰','Overlord','加班主宰'],
 blue:['藍爸爸','Blue camp','蓝爸爸'],red:['紅爸爸','Red camp','红爸爸'],base:['基地','Base','基地'],falls:['飛泉','Waterfall','飞泉'],passage:['戰爭迷霧','Fog of war','战争迷雾'],teamfight:['河道團戰','River fight','河道团战'],
 sun:['日輪','Sun disc','日轮'],gate:['大門','Pavilion gate','大门'],shrine:['治療神壇','Healing shrine','治疗神坛'],tower:['防禦塔','Lotus tower','防御塔'],gorge:['雲海','Cloud sea','云海'],hats:['帽子團戰','Hat fight','帽子团战'],crowns:['五百頂帽子','500 hats','五百顶帽子'],
 rally:['回復符','Heal rune','回复符'],sanctuary:['泉水','Sanctuary','泉水'],lagoon:['水岸','Lagoon','水岸'],echo:['分身','Echo','分身'],siege:['攻城','Siege','攻城'],pit:['暴君','Tyrant pit','暴君'],'river-siege':['河道攻城','River siege','河道攻城']
}
const el=id=>document.getElementById(id)
const locale=el('locale'),engine=el('engine'),size=el('size'),map=el('map'),fig=document.querySelector('figure'),slider=document.querySelector('input')
const group=r=>r.first.w+' × '+r.first.h+(r.q==='auto'?'':' · '+r.q)
const data=r=>r.mode+'-'+r.name
const options=(select,list)=>{const saved=select.value;select.replaceChildren(...list.map(([k,v])=>new Option(v,k)));if(list.some(([k])=>k===saved))select.value=saved}
const pick=(select,values)=>options(select,[...new Set(values)].map(v=>[v,v]))
options(engine,[...new Set(rows.map(r=>r.engine))].map(v=>[v,v.split('.')[0]]))
let items=[], base=0
function refresh(){
  const t=text[locale.value]
  document.documentElement.lang={tw:'zh-Hant',en:'en',cn:'zh-Hans'}[locale.value]
  document.title=el('title').textContent=t[0];el('help').textContent=t[4]
  ;['b','s','a'].forEach((k,i)=>{el(k).textContent=t[i+1]+'  ·  '+k.toUpperCase()})
  const available=rows.filter(r=>r.engine===engine.value)
  pick(size,available.map(group))
  items=available.filter(r=>group(r)===size.value)
  options(map,items.map(r=>[data(r),t[{classic:7,aram:8,duel:9}[r.mode]]+' · '+(titles[r.name]?.[{tw:0,en:1,cn:2}[locale.value]]||r.name)]))
  show()
}
function show(){
  const r=items[map.selectedIndex],t=text[locale.value]
  r.first=r.images[base]
  el('counter').textContent=map.selectedIndex+1+' / '+items.length
  el('error').textContent=''
  fig.style.setProperty('--ratio',r.first.w/r.first.h)
  fig.style.setProperty('--original',r.first.w+'px')
  fig.style.aspectRatio=r.first.w+'/'+r.first.h
  fig.style.width='min(100%, '+r.first.w+'px, '+(r.first.w/r.first.h*73)+'vh)'
  for(const k of ['first','last']){
    const img=el(k)
    img.onerror=()=>el('error').textContent=t[10]
    img.src=r[k].path
  }
  const details=(v,d)=>'v'+v+' · '+d.calls+' '+t[5]+' · '+d.triangles.toLocaleString()+' '+t[6]
  el('old').textContent=details(r.first.version,r.first)
  el('current').textContent=details(r.last.version,r.last)
  if(r.images.length===3){
    const group=el('triptych')
    group.hidden=false
    group.replaceChildren(...r.images.map((d,i)=>{
      const button=document.createElement('button')
      const image=new Image()
      image.alt='v'+d.version
      image.onerror=()=>el('error').textContent=t[10]
      image.src=d.path
      button.append(image,details(d.version,d))
      button.onclick=()=>selectBaseline(i)
      button.setAttribute('aria-pressed',i===base)
      return button
    }))
  }
}
function selectBaseline(i){
  if(i<2){base=i;show();split(50)}
  else split(0)
}
function move(delta){map.selectedIndex=(map.selectedIndex+delta+items.length)%items.length;show()}
function split(value){
  slider.value=value;fig.style.setProperty('--cut',value+'%')
  fig.classList.toggle('single',value==0||value==100)
  for(const k of ['b','s','a'])el(k).setAttribute('aria-pressed',String(k===(value==0?'a':value==100?'b':'s')))
}
for(const select of [locale,engine,size])select.onchange=refresh
map.onchange=show;el('prev').onclick=()=>move(-1);el('next').onclick=()=>move(1)
el('zoom').onclick=()=>{
  const panel=fig.parentElement
  const full=panel.classList.toggle('full')
  el('zoom').setAttribute('aria-pressed',String(full))
  panel.scrollLeft=(panel.scrollWidth-panel.clientWidth)/2
}
slider.oninput=()=>split(slider.value)
for(const [k,v] of Object.entries({b:100,s:50,a:0}))el(k).onclick=()=>split(v)
document.onkeydown=e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLSelectElement)return
  const k=e.key.toLowerCase()
  if(rows[0].images.length===3 && ['1','2','3'].includes(k))selectBaseline(Number(k)-1)
  if(['b','s','a'].includes(k))el(k).click()
  if(e.target!==slider&&(k==='arrowleft'||k==='arrowright')){e.preventDefault();move(k==='arrowleft'?-1:1)}
}
refresh();split(50)
</script></html>`,
)
console.log(pairs.length, triple ? 'matched camera triples in' : 'matched camera pairs in', out)
