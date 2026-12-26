import type {Mode,PickConfig,Session,HeroId,Lang,Look,Rune} from '../sim/types.ts'
export interface Member extends PickConfig { key:string; connected:boolean; ready:boolean }
export interface Room { code:string; mode:Mode; host:string; members:Member[]; phase:'lobby'|'match'|'finished'; banned:HeroId[] }
export interface RoomEvents {
  status(message:'connecting'|'open'|'retrying'|'closed'):void
  room(room:Room,key:string):void
  /** Fires once on first authoritative frame. Resume should update that session. */
  play(session:Session):void
  error(code:string):void
}
export interface RoomClient {
  connect(url:string):void
  create(mode:Mode,pick:PickConfig):void
  join(code:string,pick:PickConfig):void
  pick(pick:PickConfig):void
  ban(hero:HeroId):void
  ready(ready:boolean):void
  start():void
  leave():void
  dispose():void
}
export interface LobbyOptions {
  lang:Lang; hero:HeroId; name:string; portrait:(id:HeroId)=>string
  prep:(id:HeroId,mode:Mode,done:()=>void)=>void
  loadout:(id:HeroId,mode:Mode)=>Look & {build:string[];runes:Rune[]}
  exit:()=>void
  play:(session:Session)=>void
  toast:(text:string)=>void
}
