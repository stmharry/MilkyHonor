import type {Vec} from './types.ts'
export const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
export const sub=(a:Vec,b:Vec):Vec=>({x:a.x-b.x,z:a.z-b.z})
export const add=(a:Vec,b:Vec,k=1):Vec=>({x:a.x+b.x*k,z:a.z+b.z*k})
export const dot=(a:Vec,b:Vec)=>a.x*b.x+a.z*b.z
export const len=(a:Vec)=>Math.hypot(a.x,a.z)
export const dist=(a:Vec,b:Vec)=>Math.hypot(a.x-b.x,a.z-b.z)
export const dir=(a:Vec,b:Vec)=>norm(sub(b,a))
export const norm=(a:Vec):Vec=>{const d=len(a)||1;return {x:a.x/d,z:a.z/d}}
export const pos=(a:Vec):Vec=>({x:a.x,z:a.z})
export const toward=(a:Vec,b:Vec,r:number)=>add(a,dir(a,b),Math.min(r,dist(a,b)))
export const rotate=(a:Vec,theta:number)=>({x:a.x*Math.cos(theta)-a.z*Math.sin(theta),z:a.x*Math.sin(theta)+a.z*Math.cos(theta)})
export const nearest=<T extends Vec>(a:Vec,all:T[])=>all.reduce<T|undefined>((n,b)=>!n||dist(a,b)<dist(a,n)?b:n,undefined)
