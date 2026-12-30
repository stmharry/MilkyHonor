import { REROLLS } from './augments.ts'
import { bridgeStats, hatStats, bridgeHaste } from './bridge-stats.ts'
import { income } from './boost.ts'
import {difficultyScaling} from './rules.ts'
import {heroes} from './heroes.ts'
import {copyLook,validLook} from './looks.ts'
import {lanePresets} from './items/lane.ts'
import {equip, recommended} from './items.ts'
import {syncVampGear} from './items/vamp.ts'
import {clamp,dir,pos} from './math.ts'
import {HERO_IDS,LANES,type Arena,type Difficulty,type Frame,type HeroId,type Kind,type Lane,type Options,type PickConfig,type Side,type Stats,type Team,type Unit,type Vec,type Words} from './types.ts'

export const STEP=.05
export const building=(u:Unit)=>u.kind==='tower'||u.kind==='crystal'
// Reach bonuses never turn a drawn sword back into a projectile.
export const rangedAttack=(u:Unit)=>u.stats.range>3&&!u.augments?.includes('drawSword')
export const attackReach=(u:Unit,v:Unit)=>u.stats.range+v.r-(building(v)?(u.buffs.sunbow?.value??0):0)
export const acquisitionRange=(u:Unit)=>Math.max(9,u.stats.range+1.8)
export const champion=(u:Unit)=>u.kind==='hero'||u.kind==='clone'
export const waveUnit=(u:Unit)=>u.team!==2&&!building(u)&&!champion(u)
export const boss=(u:Unit)=>u.kind==='tyrant'||u.kind==='overlord'
export const enemy=(team:Team):Team=>team===0?1:0
export const alive=(u:Unit)=>u.hp>0
export const heroNames:Record<Exclude<Kind,'hero'|'clone'>,Words>={
  tower:['望風塔','Watchtower','望风塔'],crystal:['晨光水晶','Dawn Crystal','晨光水晶'],
  melee:['小衛兵','Guard','小卫兵'],ranged:['擲杯手','Slinger','掷杯手'],siege:['推車兵','Siege cart','推车兵'],
  super:['大塊頭','Heavy','大块头'],vanguard:['主宰先鋒','Vanguard','主宰先锋'],
  red:['脾氣暴躁的紅爸爸','Red Hot Papa','脾气暴躁的红爸爸'],
  blue:['冰鎮冷氣藍爸爸','Icebox Papa','冰镇冷气蓝爸爸'],
  sprite:['摸魚河蟹','Slacker Crab','摸鱼河蟹'],tyrant:['起床氣暴君','Cranky Tyrant','起床气暴君'],
  overlord:['加班主宰','Overtime Overlord','加班主宰'],boar:['野生奶豬','Milk Boar','野生奶猪'],wisp:['雲中奶精','Cream Wisp','云中奶精']
}
export const dummyName:Words=['訓練木樁','Target Dummy','训练木桩']
export const nameOf=(u:Unit):Words=>u.dummy?dummyName:u.hero?heroes[u.hero].name:heroNames[u.kind as keyof typeof heroNames]

export function lineup(opts:Options,random:()=>number):PickConfig[] {
  const picks=opts.players.map(p=>({...p}))
  const pool=(opts.pool??HERO_IDS).filter(id=>!opts.banned?.includes(id))
  if(!pool.length) throw Error('No heroes available')
  // A solo Duel may explicitly mirror the player. Keep the usual one draw per bot.
  const opponent=opts.mode==='duel'&&picks.length===1&&!picks[0].bot&&opts.opponent&&pool.includes(opts.opponent)
    ?[opts.opponent]:undefined
  for(const team of [0,1] as const) {
    const side=picks.filter(p=>p.team===team)
    const slots:Lane[]=opts.mode==='duel'?['mid']:[...LANES]
    if(side.length>slots.length) throw Error('Team full')
    for(const p of side) {
      if(!pool.includes(p.hero)) throw Error('Unavailable hero')
      const i=slots.indexOf(p.lane)
      if(i<0 && opts.mode==='classic') throw Error('Lane taken')
      // In a brawl each lane ID identifies a spawn slot, not a route.
      const [slot]=slots.splice(Math.max(0,i),1)
      if(opts.mode==='aram') p.lane=slot
      if(opts.mode==='duel') p.lane='mid'
    }
    for(const lane of slots) {
      const unused=pool.filter(id=>!picks.some(p=>p.team===team&&p.hero===id))
      const fitting=opts.mode==='aram'?unused:opts.mode==='duel'?unused.filter(id=>!picks.some(p=>p.hero===id)):unused.filter(id=>heroes[id].lanes.includes(lane))
      const choices=opponent??(fitting.length?fitting:unused.length?unused:pool)
      const hero=choices[Math.floor(random()*choices.length)]
      picks.push({name:heroes[hero].name[0],team,lane,hero,bot:true,
        spell:opts.mode==='aram'?(heroes[hero].lanes.includes('roam')?'heal':heroes[hero].range<4?'execute':'flash'):lane==='jungle'?'smite':lane==='roam'?'heal':heroes[hero].range<4?'execute':'flash'})
    }
  }
  return picks
}

function baseStats():Stats {
  return {hp:1000,mp:400,ad:75,ap:0,armor:25,mr:25,range:2,speed:5,interval:1,
    crit:0,critDamage:1.85,haste:0,flatCdr:0,lifesteal:0,spellVamp:0,penetration:0,magicPen:0,
    percentPen:0,percentMagicPen:0,tenacity:0,regen:3}
}

export function refresh(u:Unit,refill=false) {
  if(!u.hero || u.dummy)return
  const h=heroes[u.hero],n=u.level-1
  const s:Stats={...baseStats(),hp:Math.round(h.hp*(1+.07*n)),ad:Math.round(h.ad*(1+.05*n)),mp:400+n*20,armor:h.armor+3*n,mr:h.mr+2*n,
    speed:h.speed,range:h.range,interval:h.interval/(1+n*.016),regen:4+n*.6}
  for(const r of u.runes.slice(0,3)){
    if(r==='guard'){s.armor+=4;s.mr+=4}
    if(r==='force')s.ad+=5
    if(r==='magic')s.ap+=8
    if(r==='haste')s.haste+=8
    if(r==='speed')s.speed+=.12
    if(r==='health')s.hp+=65
  }
  for(const key of ['shadow','twilight','sprint'] as const) {
    if(u.buffs[key]&&!u.items.includes(key))delete u.buffs[key]
  }
  if(u.buffs.ramp&&!u.items.includes('axe'))delete u.buffs.ramp
  if(u.hats!==undefined) hatStats(u,s)
  equip(u,s)
  if(u.hats!==undefined) bridgeStats(u,s)
  if(u.statScale) {
    const [power,defense]=u.statScale
    s.hp*=power
    s.ad*=power
    s.ap*=power
    s.armor*=defense
    s.mr*=defense
  }
  if(u.hats!==undefined) bridgeHaste(u,s)
  if(refill){u.hp=s.hp;u.mp=s.mp}
  else if(u.hp>0){
    // Changing equipment must not generate a heal by cycling max-health items.
    if(s.hp!==u.stats.hp) u.hp=clamp(u.hp/u.stats.hp,0,1)*s.hp
    if(s.mp!==u.stats.mp) u.mp=clamp(u.mp/Math.max(1,u.stats.mp),0,1)*s.mp
  }
  u.stats=s
  syncVampGear(u)
}

export function award(u:Unit,gold:number,xp=0) {
  if(u.kind!=='hero')return
  income(u,gold)
  u.xp+=xp
  while(u.level<15&&u.xp>=115+45*u.level){
    u.xp-=115+45*u.level
    u.level++
    refresh(u)
  }
}
export function unit(id:number,kind:Kind,team:Side,p:Vec,lane:Lane='mid'):Unit{
  return {...pos(p),id,kind,team,lane,name:kind==='hero'||kind==='clone'?'':heroNames[kind][0],
    r:.65,bot:false,dir:{x:team===1?-1:1,z:0},moving:false,spawn:pos(p),tier:0,stats:baseStats(),
    hp:1000,mp:0,shield:0,shieldUntil:0,deadUntil:0,level:1,xp:0,gold:0,items:[],build:[],runes:[],
    score:{kills:0,deaths:0,assists:0,damage:0,taken:0,towers:0,earned:0,healed:0,lastHits:0},
    spell:'flash',cd:[0,0,0],spellCd:0,healCd:0,activeCd:0,attackCd:0,recallUntil:0,lastHitAt:-100,
    lastAttackAt:-100,lastCastAt:-100,lastSlot:0,target:0,owner:0,expires:0,buffs:{},state:{}}
}
export function addPlayer(id:number,p:PickConfig,arena:Arena,difficulty:Difficulty='normal') {
  if(!validLook(p))throw Error('Invalid player look')
  const spawn=pos(arena.bases[p.team])
  if(arena.mode!=='duel'){
    const angle=LANES.indexOf(p.lane)*Math.PI*.4
    spawn.x+=Math.cos(angle)*1.8
    spawn.z+=Math.sin(angle)*1.8
  }
  const scale=difficultyScaling(difficulty)
  const power=p.bot?scale.ai:scale.human, defense=p.bot?scale.aiDefense:1
  const hero=unit(id,'hero',p.team,spawn,p.lane)
  const u:Unit=power===1&&defense===1?hero:{...hero,statScale:[power,defense]}
  u.dir=dir(spawn,arena.bases[enemy(p.team)])
  u.hero=p.hero;u.bot=!!p.bot;u.spell=p.spell;u.name=p.name||heroes[p.hero].name[0]
  u.build=p.build?.length?[...p.build]:p.bot?recommended(p.hero,arena.mode):lanePresets(p.hero,arena.mode,p.lane)[0].build
  u.runes=p.runes?.slice(0,3)??[]
  Object.assign(u,copyLook(p))
  if(arena.mode==='aram'){u.level=3;u.hats=0;u.augments=[];u.rerolls=REROLLS}
  award(u,arena.mode==='aram'?1050:400)
  refresh(u,true)
  return u
}
// radius, max health, basic power, reach, step speed, attack period, armor
const wildlife:Record<Exclude<Kind,'hero'|'clone'>,number[]>={
  tower:[1.4,3250,195,9.4,0,1,38],crystal:[2,4650,214,8.3,0,1,35],
  melee:[.43,420,46,1.05,3.7,1.12,14],ranged:[.38,284,57,5.2,3.65,1.15,6],
  siege:[.7,745,75,6.6,3.56,1.35,21],super:[.77,1375,110,2,3.7,1.05,38],
  vanguard:[1,1800,153,4,3.6,1.2,35],
  boar:[.86,920,62,1.65,3.8,1.2,16],wisp:[.6,710,55,4,3.45,1.13,9],
  blue:[1.1,1560,82,3,3.7,1.22,20],red:[1.12,1650,84,2.4,3.7,1.19,21],
  sprite:[.67,860,0,0,3.3,1,10],tyrant:[1.64,4750,144,3,3.4,1.3,32],overlord:[1.7,6200,161,3,3.2,1.32,36]
}
export function settle(u:Unit,f:Frame) {
  if(champion(u))return
  const [r,hp,ad,range,speed,interval,armor]=wildlife[u.kind as keyof typeof wildlife]
  const duel=f.mode==='duel'
  const aram=f.mode==='aram'
  const growth=Math.min(1.8,f.time/(aram?275:450))
  const scale=building(u)?(duel?.7:aram?1.2+u.tier*.075:.92+u.tier*.055):u.team===2?1+growth:1+growth*(duel?1:1.45)
  u.r=r
  u.hp=Math.round(hp*scale)
  Object.assign(u.stats,{hp:u.hp,mp:0,ad:Math.round(ad*(building(u)?1:1+growth*.84)),armor,mr:armor,speed,interval,range,regen:0})
}
export function canSiege(f:Frame,u:Unit){
  if(u.kind==='tower')return !f.units.some(v=>v.team===u.team&&v.kind==='tower'&&v.lane===u.lane&&v.tier<u.tier&&alive(v))
  if(u.kind==='crystal')return (f.mode!=='classic'?['mid']:['mid','clash','farm']).some(l=>!f.units.some(v=>v.team===u.team&&v.kind==='tower'&&v.lane===l&&alive(v)))
  return true
}
export function discount(f:Frame,side:Side){return f.roster.some(u=>u.team===side&&u.hero==='mouse')}
export function pickRole(id:HeroId):Lane{return heroes[id].lanes[0]}
