import type {Arena,Frame,HeroId,Input,Lang,Mode,Team,Unit,Vec,AimType} from './sim/types.ts'
import type { Feedback } from './net/feedback.ts'
export type Aim={kind:AimType; center:Vec; range:number; radius:number; cancel?:boolean; focus?:number}
export interface Bridge {
  readonly queued?:import('./sim/types.ts').Action
  readonly teamPlay?:import('./net/team-play.ts').TeamPlay
  readonly practice?: import('./sim/practice.ts').PracticeControl
  tip?(step:'move'|'aim'|'buy'):void
  setBoost?(enabled:boolean):void
  readonly rttMs?:number
  readonly reconnecting?:boolean
  readonly feedback?: Feedback
  lang:Lang; arena:Arena; mode:Mode; team:Team; id:number; online:boolean
  viewport:Readonly<{width:number;height:number}>
  frame():Frame; me():Unit; send(input:Input):void
  ping?(signal: import('./sim/types.ts').Signal):void
  world(clientX:number,clientY:number):Vec // viewport pixel -> world metres
  screen(p:Vec,y?:number):{x:number;y:number}
  vector(dx:number,dy:number):Vec // screen stick delta to world unit vector
  aim(value:Aim|null):void; peek(p:Vec|null):void; focus():Vec
  portrait(id:HeroId):string
  menu():void; blocked():boolean; modal(open:boolean, shop?:boolean):void; shopOpen():boolean
  sound(id:string):void; toast(message:string):void
}
