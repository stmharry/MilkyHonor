import type { Group } from 'three'
import type { HeroId } from '../sim/types.ts'
import type { Pose } from './hero.ts'

export type OtherRole = Exclude<HeroId,'frog'|'powder'>
export interface Actor {
  root: Group
  detail(compact:boolean):void
  useBattleGeometry():void
  animate(dt:number, pose:Pose):void
}
