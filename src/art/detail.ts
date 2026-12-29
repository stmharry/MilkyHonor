import * as T from 'three'
import { MeshBuilder } from './mesh.ts'
import { refineShowcase } from './showcase-geometry.ts'

export type Levels={full:T.BufferGeometry; compact:T.BufferGeometry}

// Keep the most recent rest surfaces for a turn back through the carousel.
// A dye or costume is never part of this cache. Leased actors hold their own
// buffer views, so eviction is safe even during a transition or a preview.
const gallery = new Map<T.BufferGeometry, { shape: T.BufferGeometry; bytes: number }>()
const galleryBudget = 18 * 1024 * 1024
let retained = 0
export function clearShowcaseGeometry() {
  gallery.clear()
  retained = 0
}

export function showcaseGeometry(source: T.BufferGeometry) {
  let entry = gallery.get(source)
  if (entry) gallery.delete(source)
  else {
    const shape = refineShowcase(source)
    let bytes = shape.index!.array.byteLength
    for (const a of Object.values(shape.attributes)) bytes += a.array.byteLength
    for (const channel of Object.values(shape.morphAttributes)) {
      for (const a of channel ?? []) bytes += a.array.byteLength
    }
    entry = { shape, bytes }
    retained += bytes
  }
  gallery.set(source, entry)
  while (retained > galleryBudget && gallery.size > 1) {
    const oldest = gallery.keys().next().value!
    retained -= gallery.get(oldest)!.bytes
    gallery.delete(oldest)
  }
  return entry.shape
}

/** A reduced triangle list for the same painted and skinned vertices.
 * Leave custom silhouettes, caps and neck seams intact. Only round surfaces
 * whose construction is known to the builder can have a lower detail level. */
export class DetailBuilder extends MeshBuilder {
  // Joint creation and motion registration still run for every rig. On a
  // hit skip surface sampling, primitive expansion and vertex binding.
  constructor(readonly cached?:Levels){super()}
  private sections:{start:number,end:number,base:number,rows:number,sides:number,sphere:boolean}[]=[]
  override lathe(...args:Parameters<MeshBuilder['lathe']>){
    if(!this.cached)super.lathe(...args)
  }
  override append(...args:Parameters<MeshBuilder['append']>){
    if(!this.cached)super.append(...args)
  }
  override rings(...args:Parameters<MeshBuilder['rings']>){
    if(this.cached)return
    const [rows,sides]=args,start=this.indices.length,base=this.positions.length/3
    super.rings(...args)
    if(sides>=12)this.sections.push({start,end:this.indices.length,base,rows,sides,sphere:false})
  }
  override oval(...args:Parameters<MeshBuilder['oval']>){
    if(this.cached)return
    const sides=args[4]??12,start=this.indices.length,base=this.positions.length/3
    super.oval(...args)
    if(sides>=10)this.sections.push({start,end:this.indices.length,base,rows:Math.max(4,sides>>1),sides,sphere:true})
  }
  levels(geometry:T.BufferGeometry){
    const source=geometry.index!.array
    const far:number[]=[]
    let cursor=0
    for(const {start,end,base,rows,sides,sphere} of this.sections){
      for(;cursor<start;cursor++)far.push(source[cursor])
      if(sphere){
        // Keep the equator when the original sphere has one. Its duplicate
        // last column and pole triangles follow Three's SphereGeometry.
        const width=sides+1
        const height=Math.max(4,Math.ceil(rows/4)*2)
        for(let j=0;j<height;j++){
          const v=base+Math.round(rows*j/height)*width
          const w=base+Math.round(rows*(j+1)/height)*width
          for(let i=0;i<sides;i+=2){
            const x=Math.min(i+2,sides)
            if(j)far.push(v+x,v+i,w+x)
            if(j+1<height)far.push(v+i,w+i,w+x)
          }
        }
      }else{
        // Keep each hand-sculpted cross section, including the colour
        // bands and abrupt changes of radius on the rim of a shield.
        for(let j=0;j<rows;j++)for(let i=0;i<sides;i+=2){
          const a=base+j*sides+i,b=base+j*sides+(i+2<sides?i+2:0)
          far.push(a,b,a+sides, b,b+sides,a+sides)
        }
      }
      cursor=end
    }
    for(;cursor<source.length;cursor++)far.push(source[cursor])
    const Index=source instanceof Uint32Array?Uint32Array:Uint16Array
    const combined=new Index(source.length+far.length)
    combined.set(source);combined.set(far,source.length)
    geometry.setIndex(new T.BufferAttribute(combined,1))
    geometry.setDrawRange(0,source.length)
    // Two CPU views of one immutable set of vertices and triangle lists.
    const compact=new T.BufferGeometry()
    compact.attributes=geometry.attributes
    compact.index=geometry.index
    compact.boundingSphere=geometry.boundingSphere
    compact.setDrawRange(source.length,far.length)
    return {full:geometry,compact}
  }
}
