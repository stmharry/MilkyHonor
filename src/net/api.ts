import type {MasteryLevel} from '../career.ts'
import type {Difficulty,Mode,PickConfig,Session,HeroId,Lang,Look,Rune,Team,Lane} from '../sim/types.ts'
import type {CheckBuild} from '../build.ts'
import type {QueueCommand,QueueMode,QueueReply,QueueEntry} from './queue-types.ts'
export type PartyDifficulty = Difficulty
export interface PartyRules {difficulty: PartyDifficulty; draft:boolean}
export type RoomSetup = Pick<PickConfig, 'lane' | 'spell'> & {mode: Mode; difficulty: Difficulty}
export interface DraftSlot {team:Team; lane:Lane; key?:string; hero?:HeroId; mastery?:MasteryLevel}
export interface DraftState {
  stage:'ban'|'pick'|'locked'; turn:number; team:Team; key?:string; lane?:Lane
  remainingMs:number; slots:DraftSlot[]
}
/** Transfer an occupied socket from matchmaking or results without persisting a token. */
export interface PartyReturn {
  client:RoomClient; url:string; code:string; name:string; mode:Mode
  matched?:{room:Room;key:string;choices?:Pick<QueueEntry,'primary'|'secondary'|'allowBots'>}
}
export interface Member extends PickConfig { mastery?:MasteryLevel; concealed?:boolean; key:string; connected:boolean; ready:boolean; pending?:boolean }
// Only the viewer's own team receives these reusable picks. Hands are in LANES order.
export interface AramView {hands:HeroId[]; bench:HeroId[]; dice:number}
export interface Room {
  aram?:AramView; code:string; mode:Mode; host:string; members:Member[]; phase:'lobby'|'match'|'finished'
  banned:HeroId[]; round?:number; rules?:PartyRules; draft?:DraftState
  queue?:QueueMode; matchId?:string; draftRemainingMs?:number; regroup?:true; resultKey?:string
}
export interface RoomEvents {
  /** Set only when play() mounts an arena and calls session.loaded after painting. */
  waitForScene?: boolean
  status(message:'connecting'|'open'|'retrying'|'closed'):void
  queue?(message:QueueReply):void
  room(room:Room,key:string):void
  /** Fires once on first authoritative frame. Resume should update that session. */
  play(session:Session):void
  error(code:string):void
}
export interface RoomClient {
  connect(url:string):void
  queue?(command:QueueCommand):void
  adopt?(events:RoomEvents,room:Room,key:string):void
  create(mode:Mode,pick:PickConfig,difficulty?:Difficulty):void
  battlefield(mode:Mode):void
  join(code:string,pick:PickConfig):void
  pick(pick:PickConfig):void
  aram(current:HeroId, hero?:HeroId):void
  ban(hero:HeroId):void
  configure(rules:PartyRules):void
  choose(turn:number,hero:HeroId,pick?:PickConfig):void
  swap():void
  rematch(events:RoomEvents):void
  ready(ready:boolean):void
  start():void
  leave():void
  dispose():void
}
// A hand-off from the join form is transient. Only a successful connection
// may save a player name and server, and new remote addresses need confirmation.
export type LobbyEntry = { name?: string; address: string | null }

export interface LobbyOptions {
  friendInvite?: { code: string; mode: Mode }
  invitePage?: URL
  entry?: LobbyEntry
  setup?: RoomSetup
  battlefields: (entry: LobbyEntry) => void
  checkBuild?: CheckBuild
  playing?:(active:boolean)=>void
  returning?:PartyReturn
  matched?:(mode:QueueMode,id:string)=>void
  lang:Lang; hero:HeroId; name:string; portrait:(id:HeroId)=>string
  voice?:(id:HeroId)=>void
  prep:(id:HeroId,mode:Mode,done:()=>void,lane?:Lane)=>void
  quickLook?:(id:HeroId,done:()=>void)=>void
  closeLook?:()=>void
  loadout:(id:HeroId,mode:Mode,lane?:Lane)=>Look & {build:string[];runes:Rune[]}
  exit:()=>void
  play:(session:Session)=>void
  toast:(text:string)=>void
}
