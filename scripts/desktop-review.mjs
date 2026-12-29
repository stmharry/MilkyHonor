// Build a local contact sheet from full-size, unmodified screenshots.
// The output lives with the captures, outside the client and offline cache.
import assert from 'node:assert/strict'
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const base = resolve(process.env.REVIEW || 'test-results/2.1.0')
const sizes = { laptop: [1280, 800], desktop: [1440, 900], mac: [1512, 982], fhd: [1920, 1080] }
const languages = { tw: '繁體中文', en: 'English' }
const groups = {
  Home: {
    home: 'Hero stage',
    'home-sigma': 'Sigma',
    'home-little': 'Little Frog',
    'home-classic': 'Classic canyon',
    'home-duel': 'Duel',
    'home-aram': 'ARAM',
    'home-roster': 'Hero collection',
    'home-skills': 'Skill descriptions',
    'home-spell': 'Summoner spells',
    'home-settings': 'Sound',
    'home-settings-display': 'Display',
    'home-settings-controls': 'Controls',
    'home-help': 'Guide',
  },
  Profile: {
    'prep-rank': 'Rank and match history',
    'prep-prep': 'Armory',
    'prep-runes': 'Arcana',
    'prep-wardrobe': 'Wardrobe',
    'prep-tryon': 'Try on accessories',
  },
  Draft: {
    'draft-ban': 'Ban',
    'draft-pick': 'Pick',
    'draft-filter': 'Farm lane',
    'draft-ready': 'Lineup',
    'draft-aram': 'ARAM bench',
  },
  Lobby: {
    'lobby-enter': 'Join by code',
    'lobby-teams': 'Team and hero selection',
    'lobby-ban': 'Bans',
    'lobby-qr': 'Invitation',
    'lobby-duel': 'Duel room',
    'lobby-bridge': 'ARAM room',
    'lobby-aram': 'Rerolls and reserves',
    'lobby-rematch': 'Rematch',
  },
  Match: {
    'battle-hud': 'Classic HUD',
    'battle-shop': 'Shop · suggested build',
    'battle-vamp': 'Shop · vamp filter',
    'battle-order': 'Shop · preorder',
    'battle-score': 'Scoreboard',
    'battle-skills': 'Skill guide',
    'battle-settings': 'Sound',
    'battle-settings-display': 'Display',
    'battle-settings-controls': 'Controls',
    'battle-leave': 'Leave confirmation',
    'battle-recap': 'Damage recap',
    'battle-result': 'Results · radar',
    'battle-teams': 'Results · teams',
  },
  Duel: {
    'duel-hud': 'One lane HUD',
    'duel-pings': 'Team signals',
    'duel-emotes': 'Emotes',
    'duel-score': 'Scoreboard',
    'duel-orders': 'Shop · two orders',
    'duel-swap': 'Shop · full inventory',
    'duel-result': 'Duel report',
  },
  ARAM: {
    'bridge-hand': 'Augment cards',
    'bridge-folded': 'Folded hand',
    'bridge-shop': 'Hat shop',
    'bridge-hats': 'Hat stack and active items',
    'bridge-score': 'Ten builds',
    'bridge-tv': 'TV loadouts',
  },
  Spectator: {
    'tv-desk': 'Waiting room',
    'tv-live': 'Live',
    'tv-delay': 'Ten second delay',
    'tv-report': 'Match report',
    'tv-standings': 'MVP standings',
    'tv-wins': 'Win rate',
    'tv-damage': 'Damage',
    'tv-kills': 'Kills',
    'tv-feats': 'Multikills',
    'tv-history': 'Session history',
    'tv-archive': 'Archived report',
  },
}
const controller = {
  home: 'Home',
  'home-classic': 'Classic canyon',
  'home-aram': 'ARAM',
  'home-duel': 'Duel',
  'home-pad': 'Button map',
  'home-pad-test': 'Input monitor',
  'prep-wardrobe': 'Wardrobe',
  'prep-prep': 'Armory',
  'draft-pick': 'Hero pick',
  'draft-aram': 'ARAM draft',
  'lobby-teams': 'Team selection',
  'lobby-aram': 'Reroll',
  'battle-hud': 'Classic HUD',
  'battle-shop': 'Shop · suggested build',
  'battle-vamp': 'Shop · vamp filter',
  'battle-order': 'Shop · preorder',
  'battle-score': 'Scoreboard',
  'battle-result': 'Results',
  'bridge-hand': 'Augment cards',
  'bridge-hats': 'Hat stack',
}
const selected = process.env.CAPTURE?.split(',')
const entries = []
for (const [category, screens] of Object.entries({ ...groups, 'Joy-Con': controller })) {
  const directory = screens === controller ? 'controller' : 'desktop'
  for (const [screen, title] of Object.entries(screens)) {
    if (!selected || selected.includes(screen)) entries.push({ category, directory, screen, title })
  }
}

assert(entries.length, 'No matching desktop screens')

function verifyLayout(screen, width, report) {
  const area = (selector) => {
    const part = report.landmarks[selector]
    assert(part, 'Missing ' + selector)
    const [left, top, w, h] = part.rect
    return { left, top, w, h, right: left + w, bottom: top + h, scroll: part.scroll }
  }
  if (['home-duel', 'home-aram', 'home-classic'].includes(screen)) {
    assert(area('.hub-maps').bottom < area('.hub-options').top, 'Map overlaps configuration')
    assert(area('.hub-options').bottom < area('.hub-actions').top, 'Configuration overlaps launch controls')
    assert(area('.hub-actions').scroll.every((n) => n <= 1), 'Launch controls do not fit')
    assert(area('.hub-actions .launch').scroll.every((n) => n <= 1), 'Launch label clipped')
    assert(area('.hub-options .ui-segmented').right <= area('.hub-actions').left + 1, 'Play modes cover launch')
    assert(area('.hub-options [data-play-mode][aria-pressed=true]').h >= 43.88, 'Play mode target')
  }
  if (screen === 'battle-teams') {
    const table = area('.mh-result .board')
    const last = area('.mh-result .board tbody:last-child tr:last-child')
    assert(table.scroll[0] <= 1 && table.scroll[1] <= 1, 'Team table scrolls')
    assert(last.bottom <= table.bottom + 1, 'Last player clipped')
  }
  if (['battle-score', 'duel-score', 'bridge-score'].includes(screen)) {
    const board = area('.mh-board')
    assert(board.h > 100 && board.scroll.every((n) => n <= 1), 'Scoreboard does not fit')
  }
  if (
    ['battle-shop', 'battle-order', 'battle-vamp', 'bridge-shop', 'duel-swap', 'duel-orders'].includes(screen)
  ) {
    const panel = area('.mh-dialog')
    const nav = area('.mh-market nav')
    const shelf = area('.mh-shelf')
    const detail = area('.mh-market section')
    assert(panel.left < width / 20 && panel.w >= width * 0.68, 'Shop placement')
    assert(nav.right <= shelf.left + 1 && shelf.right <= detail.left + 1, 'Three shop panes')
    assert(area('.mh-attributes').scroll[0] <= 1, 'Desktop filter strip scrolls')
    assert(shelf.scroll[0] <= 1, 'Catalog too wide')
  }
  if (['battle-hud', 'duel-hud', 'bridge-hand', 'bridge-hats'].includes(screen)) {
    const score = area('.mh-score')
    const offers = area('.mh-quick')
    const stick = area('.mc-stick')
    assert(Math.abs(score.left + score.w / 2 - width / 2) < 1, 'Scoreboard center')
    assert(offers.bottom < stick.top, 'Quick buy overlaps joystick')
    if (screen === 'bridge-hand') {
      const hand = area('.ma-options')
      assert(hand.left >= stick.right && hand.right <= area('.mc-fan').left + 1, 'Card clearance')
      assert(hand.bottom <= area('.mc-belt').top, 'Cards obscure utilities')
    }
  }
  if (screen === 'home' || screen === 'home-sigma' || screen === 'home-little') {
    const stage = area('#spot')
    const carousel = area('.hero-carousel')
    const cards = area('.playbook')
    const copy = area('.hero-copy')
    const active = area('.hero-reel > button[data-step="0"][aria-pressed=true]')
    const center = (box) => box.left + box.w / 2
    assert(stage.h > 0 && copy.top >= stage.bottom - 1, 'Hero intro covers drag area')
    assert(Math.abs(center(stage) - center(carousel)) <= 1, 'Carousel alignment')
    assert(Math.abs(center(active) - center(carousel)) <= 1, 'Active portrait alignment')
    assert(carousel.top >= copy.bottom - 1, 'Hero controls cover carousel')
    assert(Math.max(carousel.right, copy.right) <= cards.left + 1, 'Entry cards cover hero controls')
    assert(cards.w >= width * 0.28 - 1 && cards.w <= width * 0.30 + 1, 'Entry card width')
    const tools = area('#menu .tools')
    const utility = area('.utility')
    assert(tools.left >= area('.home-head > .brand').right + 12, 'Shortcuts cover logo')
    assert(tools.right < utility.left && Math.abs(tools.top + tools.h / 2 - utility.top - utility.h / 2) <= 1,
      'Shortcuts must sit beside the utility controls')
    assert(cards.top > Math.max(tools.bottom, utility.bottom), 'Cards cover the header')
    assert(area('.entry-battle').bottom < area('.entry-rank').top, 'Battle must sit above Ranked')
    assert(area('.entry-rank').bottom < area('.entry-party').top, 'Ranked must sit above Join Room and Watch')
  }
}

const failures = []
let frames = 0
for (const { directory, screen } of entries) {
  for (const lang of Object.keys(languages)) {
    for (const [view, [width, height]] of Object.entries(sizes)) {
      for (const version of ['before', 'after']) {
        const file = join(base, version, directory, lang, view, screen)
        try {
          const report = JSON.parse(readFileSync(file + '.json', 'utf8'))
          const fd = openSync(file + '.png', 'r')
          const header = Buffer.alloc(24)
          try {
            readSync(fd, header)
          } finally {
            closeSync(fd)
          }
          assert.equal(header.readUint32BE(0), 0x89504e47)
          assert.equal(header.readUint32BE(16), width)
          assert.equal(header.readUint32BE(20), height)
          if (version === 'after') {
            verifyLayout(screen, width, report)
            assert(report.wide <= 1 && report.tall <= 1, 'Page overflow')
            for (const b of report.buttons) {
              if (!b.disabled) assert(Math.min(b.w, b.h) >= 43.88, 'Small target ' + b.label)
            }
          }
          frames++
        } catch (error) {
          failures.push([file, error.message])
        }
      }
    }
  }
}
if (failures.length) {
  console.error(failures.slice(0, 10))
  throw Error(failures.length + ' missing or invalid captures')
}

const data = JSON.stringify({ entries, languages, sizes })
// file:// can block local font requests. Keep the Chinese labels readable
// on bare Linux review machines using the game's existing Han subset.
const font = readFileSync('public/fonts/Cloudrise.woff2').toString('base64')
const license = readFileSync('public/fonts/noto-sans-tc-OFL.txt', 'utf8')
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Honor of Naiwa · Desktop review</title>
<!-- Cloudrise, derived from Noto Sans TC and SC
${license} -->
<style>
@font-face{font-family:Cloudrise;src:url(data:font/woff2;base64,${font}) format('woff2');unicode-range:U+4E00-9FFF}
*{box-sizing:border-box}
:root{color-scheme:dark;background:#071720;color:#ecf7f6;font:15px/1.45 system-ui,Cloudrise,sans-serif}
body{margin:0}
main{max-width:1820px;margin:auto;padding:clamp(12px,2vw,32px)}
header,nav,section,footer,.steps{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
h1,h2,p{margin:0}
h1{font-size:clamp(19px,2vw,28px);line-height:1.15}
h2{font-weight:600;font-size:17px}
.eyebrow{color:#9adbcc;font-size:12px;font-weight:700;letter-spacing:.15em;text-transform:uppercase}
nav{margin:20px 0 14px;padding-block:14px;justify-content:flex-start;border-block:1px solid #284853}
label{display:grid;gap:5px;min-width:0;font-size:13px;color:#a5c6ce}
select,button,a{border:1px solid #395863;border-radius:7px;background:#112f3b;color:#f2fbf8;padding:.54em .8em;font:inherit;font-weight:620;font-size:14px;cursor:pointer;text-decoration:none;min-height:42px}
button:hover,a:hover,select:hover{background:#1c4553}
:focus-visible{outline:3px solid #ffcf74;outline-offset:3px}
select{width:100%;min-width:125px}
#screen-label{flex:1;min-width:min(270px,100%)}
#count{color:#a9c4c9;font-variant-numeric:tabular-nums}
.steps{gap:6px}
section{margin-block:16px}
section span{color:#96b4be;font-size:13px}
figure{position:relative;margin:0 auto;overflow:hidden;background:#06111a;max-height:75dvh;max-width:100%;aspect-ratio:var(--ratio);width:min(100%,calc(75dvh * var(--ratio)));box-shadow:0 0 0 1px #375561;isolation:isolate}
img{display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:contain;user-select:none;pointer-events:none}
#new{clip-path:inset(0 0 0 var(--cut))}
figure::before{content:"";position:absolute;z-index:2;top:0;bottom:0;left:var(--cut);background:#fff7d6;width:2px;box-shadow:0 0 12px #041623aa;pointer-events:none}
figure::after{content:"↔";display:grid;place-items:center;width:32px;aspect-ratio:1;position:absolute;left:var(--cut);top:50%;transform:translate(-50%,-50%);pointer-events:none;z-index:2;background:#ffdda3;border-radius:50%;color:#142b32;font-weight:900;font-size:18px}
figure[data-edge]::after,figure[data-edge]::before{display:none}
figure input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize;touch-action:pan-y}
figure:focus-within{outline:2px solid #fac56a;outline-offset:4px}
footer{margin-top:16px}
footer button[aria-pressed=true]{background:#f9d28d;color:#0b2630}
footer a{background:none;color:#a0dcdb}
aside{margin-top:14px;color:#9ebdc4;font-size:13px}
@media(max-width:800px){
 nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
 #screen-label{grid-column:1/-1;order:3;min-width:0}
 select{min-width:0;min-height:44px;padding-inline:6px}
 aside{font-size:12px}.steps{gap:4px}footer,header{justify-content:center}
 footer button,footer a{font-size:12px;min-height:44px}
}
@media(max-width:490px){nav{grid-template-columns:repeat(2,minmax(0,1fr))}nav label:first-child{grid-column:1/-1}}
</style>
<main>
<header>
<div><p class="eyebrow">奶蛙榮耀 · Honor of Naiwa</p><h1>Desktop review</h1></div>
<div class="steps"><button id="prev">← Previous</button><button id="next">Next →</button></div>
</header>
<nav aria-label="Capture">
<label>Section<select id="category"></select></label>
<label id="screen-label">Screen<select id="screen"></select></label>
<label>Viewport<select id="view"></select></label>
<label>Game language<select id="lang"></select></label>
</nav>
<section aria-live="polite"><h2 id="title"></h2><span id="count"></span></section>
<figure id="scene">
<img id="old" alt="Before the change" draggable="false">
<img id="new" alt="After the change" draggable="false">
<input type="range" id="split" value="50" min="0" max="100" aria-label="Amount of previous version visible">
</figure>
<footer>
<a id="old-file" target="_blank" rel="noopener">Open before ↗</a>
<div class="steps">
<button data-cut="100">Before</button><button data-cut="50">Split view</button><button data-cut="0">After</button>
</div>
<a id="new-file" target="_blank" rel="noopener">Open after ↗</a>
</footer>
<aside>Drag the divider to compare. Use ← and → to change screens, or B, S and A to switch views.
Captures use separate test matches. Clocks, teams and sample invites vary. Room codes and QR links are inactive.</aside>
</main>
<script>
const {entries,languages,sizes}=${data}
const $=id=>document.getElementById(id)
const fill=(element,data)=>element.replaceChildren(...Object.entries(data).map(([key,text])=>new Option(text,key)))
const categories=[...new Set(entries.map(e=>e.category))]
fill($('category'),Object.fromEntries(categories.map(t=>[t,t])))
fill($('lang'),languages)
fill($('view'),Object.fromEntries(Object.entries(sizes).map(([k,s])=>[k,s.join(' × ')])))
const params=new URLSearchParams(location.hash.slice(1))
for(const id of ['lang','view'])if([...$(id).options].some(o=>o.value===params.get(id)))$(id).value=params.get(id)
let index=0
function select(i){
 index=(i+entries.length)%entries.length
 const e=entries[index], lang=$('lang').value, view=$('view').value
 if($('category').value!==e.category||!$('screen').options.length){
  $('category').value=e.category
 }
 fill($('screen'),Object.fromEntries(entries.flatMap((t,j)=>t.category===e.category?[[j,t.title]]:[])))
 $('screen').value=index
 $('title').textContent=e.category+' / '+e.title
 $('count').textContent=(index+1)+' of '+entries.length+' screens · '+${frames / 2}+' pairs'
 $('scene').style.setProperty('--ratio',sizes[view][0]/sizes[view][1])
 const part=[e.directory,lang,view,e.screen+'.png'].join('/')
 for(const [id,dir] of [['old','before'],['new','after']]){
  $(id).src=dir+'/'+part
  $(id+'-file').href=dir+'/'+part
 }
 location.replace('#'+new URLSearchParams({screen:e.screen,group:e.category,lang,view}))
}
function split(percent){
 $('split').value=percent
 $('scene').style.setProperty('--cut',percent+'%')
 $('scene').toggleAttribute('data-edge',!percent||percent===100)
 document.querySelectorAll('[data-cut]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.cut)===percent))
}
$('category').onchange=()=>select(entries.findIndex(e=>e.category===$('category').value))
$('screen').onchange=()=>select(Number($('screen').value))
$('lang').onchange=$('view').onchange=()=>select(index)
$('prev').onclick=()=>select(index-1)
$('next').onclick=()=>select(index+1)
$('split').oninput=e=>split(Number(e.currentTarget.value))
document.querySelectorAll('[data-cut]').forEach(b=>b.onclick=()=>split(Number(b.dataset.cut)))
window.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey||e.target.matches('select,input'))return
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){select(index+(e.key==='ArrowRight'?1:-1));e.preventDefault()}
 const positions={a:0,b:100,s:50}
 if(e.key.toLowerCase() in positions) split(positions[e.key.toLowerCase()])
})
select(Math.max(0,entries.findIndex(e=>e.screen===params.get('screen')&&e.category===params.get('group'))))
split(50)
</script>
</html>`
const dest = join(base, 'Desktop-Review.html')
writeFileSync(dest, page)
console.log(frames, 'frames verified across', entries.length, 'screen states in', dest)
