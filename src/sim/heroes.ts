import type {Hero,HeroId} from './types.ts'
import type {Kit} from './kit.ts'
import {fighters} from './fighters.ts'
import {shooters} from './shooters.ts'
import {mages} from './mages.ts'
export const kits={...fighters,...shooters,...mages} as Record<HeroId,Kit>
export const heroes=Object.fromEntries(Object.values(kits).map(k=>[k.hero.id,k.hero])) as Record<HeroId,Hero>
