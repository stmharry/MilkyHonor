import type { Augment, Offer } from './augments.ts'
import type { StickerId } from './stickers.ts'

/** Wire-safe match vocabulary. Metres on the XZ plane, +Z south, seconds. */
export const HERO_IDS = ['frog','powder','bean','sigma','dog','cat','mouse','rabbit','rooster','fish','soy','tea','little','egg','veil','bottle','trickster','mai'] as const
export type HeroId = typeof HERO_IDS[number]
export const LANES = ['clash','mid','farm','jungle','roam'] as const
export type Lane = typeof LANES[number]
export type Road = 'clash'|'mid'|'farm'
export const SPELLS = ['flash','smite','execute','heal','cleanse','weaken'] as const
export type Spell = typeof SPELLS[number]
export type Team = 0|1 // blue, red
export type Side = Team|2 // wild
export const MODES = ['classic','aram','duel'] as const
export type Mode = typeof MODES[number]
export const DIFFICULTIES = ['novice','easy','normal','hard'] as const
export type Difficulty = typeof DIFFICULTIES[number]
export type Lang = 'tw'|'en'|'cn'
export type Words = [tw:string,en:string,cn:string]
export type Vec = { x:number; z:number }
export type Circle = Vec & { r:number }
export type Wall = Circle & { id:number; until:number; side:Side }
export type Camp = 'red'|'blue'|'sprite'|'tyrant'|'overlord'|'boar'|'wisp'
export type Kind = 'hero'|'clone'|'tower'|'crystal'|'melee'|'ranged'|'siege'|'super'|'vanguard'|Camp
export interface Arena {
  mode: Mode
  width:number; height:number  // 0..width, 0..height
  bases: [Vec,Vec] // fountain
  roads: Partial<Record<Road,Vec[]>> // from BLUE crystal to RED crystal
  structures: (Vec & {kind:'tower'|'crystal';team:Team;lane:Road;tier:number})[] // tier 1 outer, 3 inner, 4 crystal
  brush: Circle[]; rocks: Circle[] // circular colliders
  camps: (Vec & {kind:Camp})[]
  runes: Vec[]
  river:Vec[]; riverWidth:number
}
export const SLOTS = ['head','face','back'] as const
export const SLOT_ITEMS = {
  head: ['exam','boba','crown','shower','chef','sprout'],
  face: ['shades','pacifier','pixel','monocle','bandage','straw'],
  back: ['frame','chain','sticker','wings','bowtie','cape'],
} as const
export const ACCESSORIES = [...SLOT_ITEMS.head, ...SLOT_ITEMS.face, ...SLOT_ITEMS.back] as const
export const SKINS = [
  'classic','mint','peach','sky','lilac','roast','sesame','matcha','berry',
  'gold','porcelain','cow','cyber','starlight','ink','firstLight','silverMist',
] as const
// The signature layers over a coating and leaves all three accessory sockets free.
export const SIGNATURES = {
  frog:'pondSovereign', dog:'starCourier', sigma:'gildedTitan',
  mai:'frostByte', cat:'moonPhantom', veil:'celestialOracle',
} as const satisfies Partial<Record<HeroId,string>>
export const RECALLS = ['classic','starGate','goldenLotus','neonVortex','seasonGlory'] as const
export const LOOK_SLOTS = ['skin','signature','recall',...SLOTS] as const
export type Signature=typeof SIGNATURES[keyof typeof SIGNATURES]
export type Recall=typeof RECALLS[number]
export type AccessorySlot=typeof SLOTS[number]
export type Accessory=typeof ACCESSORIES[number]
export type Skin=typeof SKINS[number]
export interface Look {
  skin?:Skin
  signature?:Signature
  recall?:Recall
  head?:typeof SLOT_ITEMS.head[number]
  face?:typeof SLOT_ITEMS.face[number]
  back?:typeof SLOT_ITEMS.back[number]
}
export const RUNES = ['force','magic','health','speed','haste','guard'] as const
export type Rune = typeof RUNES[number]
export interface PickConfig extends Look {
  hero: HeroId; lane: Lane; team:Team; spell:Spell; name:string
  bot?:boolean; build?:string[]; runes?: Rune[] // max 3 entries, repetitions ok
}
export interface Options {mode:Mode; players:PickConfig[]; opponent?:HeroId; seed?:number; banned?:HeroId[]; pool?:HeroId[]; ranked?:boolean; difficulty?:Difficulty}
export type Slot=0|1|2
export type AimType = 'line'|'cone'|'area'|'dash'|'self'|'lock'
export interface Skill {
  name:Words; desc:Words; aim:AimType; range:number; radius:number // half-width for lines, half-angle radians cones
  cd:number; cost:number
}
export type ClassId = 'fighter'|'tank'|'assassin'|'marksman'|'mage'|'support'
export interface Hero {
  id:HeroId; name:Words; title:Words; lanes:Lane[]; role:ClassId; color:string
  hp:number; ad:number; armor:number; mr:number; range:number; speed:number; interval:number; magic?:boolean
  passive: {name:Words; desc:Words}; skills:[Skill,Skill,Skill]
}
export interface Stats {
  hp:number; mp:number; ad:number; ap:number; armor:number; mr:number; range:number; speed:number
  interval:number; crit:number; critDamage:number; haste:number; flatCdr:number; lifesteal:number; spellVamp:number
  penetration:number; magicPen:number; percentPen:number; percentMagicPen:number; tenacity:number; regen:number
}
export const SCORE_HIGHLIGHTS = { first: 1, ace: 2, legendary: 4 } as const
export interface Score {
  kills:number; deaths:number; assists:number; damage:number; taken:number; towers:number; earned:number; healed:number; lastHits:number
  highlights?:number // Public kill milestones retained through respawn.
}
export type Status = 'slow'|'stun'|'root'|'airborne'|'taunt'|'immune'|'invulnerable'|'untargetable'|'stealth'|'reveal'|'haste'|'frenzy'|'reduction'|'shred'|'weaken'|'revive'|'stasis'|'red'|'blue'|'tyrant'|'burn'|'poison'|'empower'|'silence'
  |'grievous'|'sunbow'|'shadow'|'fiery'|'bloodrage'|'sprint'|'twilight'|'ramp'|'polar'|'banner'
  |'drinker'|'fang'|'nectar'|'cheer'|'fear'|'armorShred'
export interface Buff { until:number; value:number; source:number }
export type DamageCause = 'basic'|'skill'|'tower'|'minion'|'jungle'|'item'|'spell'
export interface DamageRow {source:number; hero?:HeroId; kind:Kind; via:DamageCause; amount:number; slot?:Slot}
export interface DeathRecap {at:number;total:number;rows:DamageRow[]}
export interface Unit extends Circle,Look {
  /** Local training target. Never assigned to a room seat. */
  readonly dummy?:true
  id:number; kind:Kind; team:Side; hero?:HeroId; lane:Lane; name:string; bot:boolean
  dir:Vec; moving:boolean; spawn:Vec; tier:number; stats:Stats
  // Fixed at seat creation. Temporary bot control never changes these factors.
  readonly statScale?: readonly [healthAndPower: number, defenses: number]
  recap?:DeathRecap
  // Only bridge heroes carry a deck. Hats and choices survive every respawn.
  hats?:number; augments?:Augment[]; offer?:Offer; rerolls?:number
  // Counts and the Duality split are public. Trigger timers stay in state.
  augmentStacks?:Partial<Record<Augment,number>>
  dualityAttacks?:number
  adaptiveStat?:'ad'|'ap'
  hp:number; mp:number; shield:number; shieldUntil:number; deadUntil:number
  level:number; xp:number; gold:number; items:string[]; build:string[]; runes:Rune[]; score:Score
  spell:Spell; cd:[number,number,number]; spellCd:number; healCd:number; activeCd:number; attackCd:number // remaining seconds
  recallUntil:number; lastHitAt:number; lastAttackAt:number; lastCastAt:number; lastSlot:Slot
  target:number; owner:number; expires:number; buffs: Partial<Record<Status,Buff>> // absolute seconds
  state:Record<string,number> // per-unit mechanic counters. Only hero streak is public to rivals.
}
export type ActionType='attack'|'last'|'push'|'skill'|'spell'|'heal'|'recall'|'buy'|'sell'|'swap'|'active'|'lock'|'stop'|'augment'|'reroll'
export interface Action {type:ActionType;slot?:Slot;level?:number;roll?:number;aim?:Vec;target?:number;item?:string;index?:number;from?:string}
export type SignalId = 'gather'|'retreat'|'tyrant'|'overlord'|'missing'|'beacon'|'shoes'|'red'|'treat'|'wait'|'nice'|'ult'
  |'ultimate'|'summoner'|'enemySpell'
export type Signal = { id:SignalId; at?:Vec; target?:number }
export type SignalOrder = { id:'gather'|'retreat'|'tyrant'|'overlord'; at:Vec; until:number; source:number }
export interface Input {
  signal?:Signal // standalone, never cancels an ongoing action
  sticker?:StickerId
  autoEmote?:boolean
  move?:Vec // normalized continuous stick until superseded, 0,0 stops
  go?:Vec // click destination
  action?:Action // single edge
}
export interface Zone extends Circle {
  id:number; team:Side; source:number; tag:string; start:number; until:number; hidden?:boolean
}
export interface Shot extends Vec { id:number; source:number; target:number; team:Side; tag:string; end:Vec; speed:number }
export type EventType='cast'|'attack'|'hit'|'heal'|'shield'|'kill'|'tower'|'objective'|'respawn'|'buy'|'recall'|'spell'|'effect'|'end'|'wave'|'rune'|'signal'|'sticker'
export interface GameEvent extends Vec {
  id:number; time:number; type:EventType; source:number; target:number; team:Side
  solo?:boolean; ambush?:boolean; steal?:boolean; shutdown?:number; rivalry?:boolean; flawless?:boolean
  bounty?:number // claimed shutdown bonus, before personal income modifiers
  tag?:string; amount?:number; to?:Vec; radius?:number; slot?:Slot; crit?:boolean; streak?:number; multi?:number; ace?:boolean; first?:boolean
}
export interface Frame {
  mode:Mode; time:number; tick:number; winner:Team|null; units:Unit[]; walls:Wall[]; zones:Zone[]; shots:Shot[]
  events:GameEvent[] // last ~2s, dedup by id
  kills:[number,number]; runes:number[] // arena rune ready at
  vanguard:[number,number]; tyrant:[number,number] // absolute deadlines
  roster:Unit[] // full scoreboards, hidden opponents have x,z=-1 and no private state
}
export interface Session {
  readonly queued?:Action
  readonly teamPlay?: import('../net/team-play.ts').TeamPlay
  readonly honors?: import('../net/team-play.ts').MatchHonors
  readonly practice?: import('./practice.ts').PracticeControl
  setBoost?(enabled:boolean):void
  /** After the first paint, wait for the room's shared opening tick. */
  loaded?:()=>Promise<void>
  /** A signed-in player on a private host that cannot credit the account. */
  readonly externalRoom?:boolean
  /** Only an authenticated host can resolve teammate actions for this match. */
  readonly resultKey?:string
  /** Public crests for the pre-match lineup, indexed by unit ID. */
  readonly mastery?:ReadonlyMap<number,import('../career.ts').MasteryLevel>
  readonly rttMs?:number
  /** Transport dropped and this seat is waiting for a fresh baseline. */
  readonly reconnecting?:boolean
  takeParty?:()=>import('../net/api.ts').PartyReturn | undefined
  /** Receive confirmed event cues before multiple updates can collapse into one draw. */
  onSnapshot?: (frame:Frame,self:Unit)=>void
  readonly feedback?: import('../net/feedback.ts').Feedback
  readonly disconnected?: boolean
  readonly sampleRemote?: (unit:Unit,out:Vec)=>boolean
  id:number; frame:Frame; arena:Arena
  input(cmd:Input):void; advance(dt:number):void; dispose():void
}
