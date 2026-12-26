import type {Lang,Words} from './sim/types.ts'
export const tr=(l:Lang,w:Words)=>w[l==='tw'?0:l==='en'?1:2]
export const tx=(l:Lang,tw:string,en:string,cn=tw)=>tr(l,[tw,en,cn])
