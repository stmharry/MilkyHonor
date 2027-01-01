import {partyCode, roomCode} from '../src/room-code.ts'
import {DIFFICULTIES, HERO_IDS, LANES, LOOK_SLOTS, MODES, RUNES, SPELLS} from '../src/sim/types.ts'
import {validLook} from '../src/sim/looks.ts'
import type {Input, PickConfig, Vec} from '../src/sim/types.ts'
import {REROLLS, stages} from '../src/sim/augments.ts'
import {allowSignal} from '../src/sim/signals.ts'
import {isStickerId} from '../src/sim/stickers.ts'
import {replacements} from '../src/sim/items.ts'
import {VERSION, type Command} from '../src/net/protocol.ts'
import {playerName, queueMode, validMatchId} from '../src/net/wire.ts'

type ObjectValue = Record<string,unknown>
const record = (v:unknown):v is ObjectValue => !!v && typeof v === 'object' && !Array.isArray(v)
const only = (v:ObjectValue,...keys:string[]) => Object.keys(v).every(k=>keys.includes(k))
const member = (list:readonly string[],x:unknown) => typeof x === 'string' && list.includes(x)
const integer = (x:unknown,max:number) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max
const positive = (x:unknown) => typeof x === 'number' && Number.isSafeInteger(x) && x > 0
const coordinate = (n:unknown) => typeof n === 'number' && Math.abs(n) <= 256
const point = (p:unknown):p is Vec => record(p) && only(p,'x','z') && coordinate(p.x) && coordinate(p.z)
const preference = (v:unknown) => v === 'fill' || member(LANES,v)

function pick(p:unknown,items:ReadonlySet<string>):p is PickConfig {
  return record(p) && only(p,'name','team','lane','hero','spell','bot','build','runes',...LOOK_SLOTS) &&
    playerName(p.name) &&
    integer(p.team,1) && member(LANES,p.lane) && member(HERO_IDS,p.hero) && member(SPELLS,p.spell) &&
    (p.bot === undefined || p.bot === false) &&
    (p.build === undefined || (Array.isArray(p.build) && p.build.length <= 6 && p.build.every(x=>items.has(x)))) &&
    (p.runes === undefined || (Array.isArray(p.runes) && p.runes.length <= 3 && p.runes.every(x=>member(RUNES,x)))) &&
    validLook(p)
}

function action(a:unknown,items:ReadonlySet<string>) {
  if (!record(a) || (a.target !== undefined && !integer(a.target,0x7fffffff)) ||
      (a.aim !== undefined && !point(a.aim))) return false
  switch (a.type) {
    case 'augment': return only(a,'type','level','slot','roll') && integer(a.slot,2) &&
      (a.roll === undefined || integer(a.roll,REROLLS)) && stages.some(s=>s.level===a.level)
    case 'reroll': return only(a,'type','level','roll') && integer(a.roll,REROLLS-1) && stages.some(s=>s.level===a.level)
    case 'skill': return only(a,'type','slot','target','aim') && integer(a.slot,2)
    case 'spell': case 'active': case 'attack': case 'last': case 'push':
      return only(a,'type','target','aim')
    case 'lock': return only(a,'type','target') && integer(a.target,0x7fffffff)
    case 'heal': case 'recall': case 'stop': return only(a,'type')
    case 'buy': return only(a,'type','item') && typeof a.item === 'string' && (a.item === 'cappa' || items.has(a.item))
    case 'sell': return only(a,'type','index') && integer(a.index,5)
    case 'swap': return only(a,'type','index','item','from') && integer(a.index,5) &&
      typeof a.from === 'string' && items.has(a.from) && typeof a.item === 'string' &&
      a.item !== a.from && member(replacements,a.item) && items.has(a.item)
    default: return false
  }
}

function input(i:unknown,items:ReadonlySet<string>):i is Input {
  if (!record(i)) return false
  if ('signal' in i) return only(i,'signal') && allowSignal(i.signal)
  if ('sticker' in i) return only(i,'sticker') && isStickerId(i.sticker)
  if ('autoEmote' in i) return only(i,'autoEmote') && typeof i.autoEmote === 'boolean'
  if (!only(i,'move','go','action') || !Object.keys(i).length) return false
  if (i.move !== undefined && (!point(i.move) || Math.hypot(i.move.x,i.move.z)>1.00001 || i.go !== undefined)) return false
  if (i.go !== undefined && !point(i.go)) return false
  return i.action === undefined || action(i.action,items)
}

// Both JSON controls and decoded binary commands enter here. Reject unknown fields at every depth
// so adding a future engine option cannot grant it to network callers.
export function validate(v:unknown, items:ReadonlySet<string>):v is Command & {v:number} {
  if (!record(v) || v.v !== VERSION) return false
  const keys = (...fields:string[]) => only(v,'type','v',...fields)
  switch (v.type) {
    case 'queue:join': case 'queue:party':
      return keys('mode','pick','primary','secondary','allowBots','guestKey',...(v.type === 'queue:party' ? ['code','regroup'] : [])) &&
        (v.regroup === undefined || (v.code === undefined && validMatchId(v.regroup))) &&
        (v.guestKey === undefined || (v.mode === 'aram' && typeof v.guestKey === 'string' && /^[0-9a-f]{32}$/.test(v.guestKey))) &&
        (v.code === undefined || partyCode(v.code)) && queueMode(v.mode) && typeof v.allowBots === 'boolean' &&
        preference(v.primary) && preference(v.secondary) && (v.primary !== v.secondary || v.primary === 'fill') &&
        pick(v.pick,items) && !('bot' in v.pick)
    case 'queue:ready': return keys('matchId','accept') && validMatchId(v.matchId) && typeof v.accept === 'boolean'
    case 'queue:start': case 'queue:cancel': case 'queue:resume': return keys()
    case 'spectate': return keys('code','delay') && (v.code === undefined || roomCode(v.code)) &&
      (v.delay === undefined || v.delay === 10 || v.delay === 0)
    case 'create': return keys('mode','pick','difficulty') && member(MODES,v.mode) && pick(v.pick,items) &&
      (v.difficulty === undefined || member(DIFFICULTIES,v.difficulty))
    case 'battlefield': return keys('mode') && member(MODES,v.mode)
    case 'join': return keys('code','pick') && roomCode(v.code) && pick(v.pick,items)
    case 'resume': return keys('code','token') && roomCode(v.code) && typeof v.token === 'string' && /^[\w-]{32}$/.test(v.token)
    case 'pick': return keys('pick') && pick(v.pick,items)
    case 'aram': return keys('current','hero') && member(HERO_IDS,v.current) &&
      (v.hero === undefined || member(HERO_IDS,v.hero))
    case 'ban': return keys('hero') && member(HERO_IDS,v.hero)
    case 'rules': return keys('rules') && record(v.rules) && only(v.rules,'draft','difficulty') &&
      typeof v.rules.draft === 'boolean' && member(DIFFICULTIES,v.rules.difficulty)
    case 'draft': return keys('hero','turn','pick') && member(HERO_IDS,v.hero) && integer(v.turn,11) &&
      (v.pick === undefined || (pick(v.pick,items) && v.pick.bot===undefined && v.pick.hero === v.hero))
    case 'boost': return keys('enabled') && typeof v.enabled === 'boolean'
    case 'ping': return keys('nonce') && integer(v.nonce,Number.MAX_SAFE_INTEGER)
    case 'ready': return keys('ready','warmup') && typeof v.ready === 'boolean' &&
      (v.warmup === undefined || v.warmup === true)
    case 'start': return keys('warmup') && (v.warmup === undefined || v.warmup === true)
    case 'loaded': return keys('round') && positive(v.round)
    case 'kick': case 'transfer': return keys('key') && typeof v.key === 'string' && /^[\w-]{12}$/.test(v.key)
    case 'surrender': return keys('round','yes','vote') && positive(v.round) && typeof v.yes === 'boolean' &&
      (v.vote === undefined ? v.yes : positive(v.vote))
    case 'like': return keys('round','target') && positive(v.round) && positive(v.target)
    case 'shuffle': case 'nudge':
    case 'swap': case 'rematch': case 'leave': return keys()
    case 'input': return keys('seq','input') && Number.isSafeInteger(v.seq) && (v.seq as number)>0 && input(v.input,items)
    default: return false
  }
}
