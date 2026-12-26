import type {Frame, HeroId, Input, Mode, PickConfig} from '../sim/types.ts'
import type {Room} from './api.ts'
import type {Delay,Timeline} from '../broadcast/types.ts'

export const VERSION = 1
export type Command =
  | {type:'spectate';code?:string;delay?:Delay}
  | {type:'create'; mode:Mode; pick:PickConfig}
  | {type:'join'; code:string; pick:PickConfig}
  | {type:'resume'; code:string; token:string}
  | {type:'pick'; pick:PickConfig}
  | {type:'ban'; hero:HeroId}
  | {type:'ready'; ready:boolean}
  | {type:'start'|'leave'}
  | {type:'input'; input:Input}

export type Failure = 'invalid'|'version'|'not-found'|'full'|'started'|'taken'|'banned'|'host'|'not-ready'|'rate'|'expired'|'offline'
export type BroadcastReply =
  | {type:'watch';delay:Delay;auto:boolean;room?:Room}
  | {type:'broadcast';code:string;frame:Frame;timeline:Timeline}
  | {type:'broadcast-delta';code:string;delta:Delta;add?:Timeline}
export type Reply =
  | BroadcastReply
  | {type:'room'; room:Room; key:string; token?:string}
  | {type:'error'; code:Failure}
  | {type:'frame'; frame:Frame; id:number}
  | {type:'delta'; delta:Delta}
  | {type:'alive'}

// A collection lists the currently visible IDs in display order. A number
// retains a row, a tuple patches its fields, a whole row replaces it. Omission
// forgets an entity, including an opponent who has walked into fog.
export const collections = ['units','roster','walls','zones','shots','events'] as const
type Collection = typeof collections[number]
export type Change<T extends {id:number}> = T | number | [number, Partial<T>]
export type Delta = Omit<Frame, Collection> & {base:number} & {
  [K in Collection]:Change<Frame[K][number]>[]
}

function apply<T extends {id:number}>(previous:T[], changes:Change<T>[]):T[] {
  const byId = new Map(previous.map(row=>[row.id,row]))
  return changes.map(change=>{
    if (typeof change === 'object' && !Array.isArray(change)) return change
    const row = byId.get(typeof change === 'number' ? change : change[0])
    if (!row) throw new Error('Unknown entity')
    return typeof change === 'number' ? row : {...row,...change[1]}
  })
}

export function expand(previous:Frame, delta:Delta):Frame {
  const {base,units,roster,walls,zones,shots,events,...rest} = delta
  if (base !== previous.tick) throw new Error('Missing baseline')
  return {
    ...rest,
    units: apply(previous.units,units), roster: apply(previous.roster,roster),
    walls: apply(previous.walls,walls), zones: apply(previous.zones,zones),
    shots: apply(previous.shots,shots), events: apply(previous.events,events),
  }
}
