import * as T from 'three'
import { MeshBuilder } from './mesh.ts'
import { refineShowcase } from './showcase-geometry.ts'

export type Levels={full:T.BufferGeometry; compact:T.BufferGeometry; readonly battle:T.BufferGeometry}

// Use evenly spaced intervals or name the exact source rows/columns that
// carry a seam, iris, colour break or sharp change of profile.
type Samples = number | readonly number[]
type BattleGrid = { rows?: Samples; sides?: Samples }
type Section = {
  start:number; end:number; base:number; rows:number; sides:number; sphere:boolean; battle?:BattleGrid
}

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

function samples(size:number, intervals:Samples, closed=false) {
  if(typeof intervals!=='number')return intervals
  return Array.from({length:intervals+(closed?0:1)},(_,i)=>Math.round(i*size/intervals))
}

// Only resample grids whose construction is known. Copy every other
// primitive verbatim. The compact list remains the original tool preview.
function triangles(geometry:T.BufferGeometry, sections:Section[], battle:boolean) {
  const source=geometry.index!.array, result:number[]=[]
  let cursor=0
  for(const {start,end,base,rows,sides,sphere,battle:grid} of sections){
    const shape=battle?grid:undefined
    if(sphere ? !battle&&sides<10 : !shape&&sides<12)continue
    for(;cursor<start;cursor++)result.push(source[cursor])
    if(sphere){
      // The duplicate last column and pole triangles follow SphereGeometry.
      // Small freckles need just the equator. Retain two rings for toes.
      const width=sides+1
      const height=battle ? (sides<=8?2:sides===10?3:4) : Math.max(4,Math.ceil(rows/4)*2)
      const columns=battle ? Math.min(8,sides/2) : sides/2
      for(let j=0;j<height;j++){
        const v=base+Math.round(rows*j/height)*width
        const w=base+Math.round(rows*(j+1)/height)*width
        for(let k=0;k<columns;k++){
          const i=Math.round(k*sides/columns), x=Math.min(sides,Math.round((k+1)*sides/columns))
          if(j)result.push(v+x,v+i,w+x)
          if(j+1<height)result.push(v+i,w+i,w+x)
        }
      }
    }else{
      const profile=samples(rows,shape?.rows??rows)
      const rim=samples(sides,shape?.sides??sides/2,true)
      // Read back the actual quad corners. Dog and Rooster weld their
      // leg/torso seams after building the full and compact lists.
      const point=(j:number,i:number)=>j===rows
        ? source[start+6*((j-1)*sides+i)+2] : source[start+6*(j*sides+i)]
      for(let j=1;j<profile.length;j++){
        let a=point(profile[j-1],rim[0]), d=point(profile[j],rim[0])
        for(let i=1;i<=rim.length;i++){
          const col=rim[i%rim.length]
          const b=point(profile[j-1],col), c=point(profile[j],col)
          result.push(a,b,d, b,c,d)
          a=b;d=c
        }
      }
    }
    cursor=end
  }
  const count=Math.min(geometry.drawRange.count,source.length)
  for(;cursor<count;cursor++)result.push(source[cursor])
  return result
}

// Keep the source normals, material bands, signed marks and joint blends.
// Upload just the referenced vertices, in first-use order, and one draw.
function battleGeometry(source:T.BufferGeometry, sections:Section[]) {
  const geometry=new T.BufferGeometry()
  const index=triangles(source,sections,true)
  const slots=new Int32Array(source.attributes.position.count).fill(-1)
  const vertices:number[]=[]
  for(let i=0;i<index.length;i++){
    const id=index[i]
    if(slots[id]===-1)slots[id]=vertices.push(id)-1
    index[i]=slots[id]
  }
  geometry.setIndex(index)
  for(const [name,a] of Object.entries(source.attributes)){
    const data=new (a.array.constructor as T.TypedArrayConstructor)(vertices.length*a.itemSize)
    const attr=new T.BufferAttribute(data,a.itemSize,a.normalized)
    for(let i=0;i<vertices.length;i++)attr.copyAt(i,a as T.BufferAttribute,vertices[i])
    geometry.setAttribute(name,attr)
  }
  geometry.boundingSphere=source.boundingSphere
  return geometry
}

export class DetailBuilder extends MeshBuilder {
  // Joint creation and motion registration still run for every rig. On a
  // hit skip surface sampling, primitive expansion and vertex binding.
  constructor(readonly cached?:Levels){super()}
  private sections:Section[]=[]
  override lathe(...args:[...Parameters<MeshBuilder['lathe']>, battle?:BattleGrid]){
    if(this.cached)return
    const [profile,color,sides,samples,battle]=args
    super.lathe(profile,color,sides,samples)
    if(battle)this.sections.at(-1)!.battle=battle
  }
  override append(...args:Parameters<MeshBuilder['append']>){
    if(!this.cached)super.append(...args)
  }
  override rings(...args:[...Parameters<MeshBuilder['rings']>, battle?:BattleGrid]){
    if(this.cached)return
    const [rows,sides,point,color,battle]=args,start=this.indices.length,base=this.positions.length/3
    super.rings(rows,sides,point,color)
    this.sections.push({start,end:this.indices.length,base,rows,sides,sphere:false,battle})
  }
  override oval(...args:Parameters<MeshBuilder['oval']>){
    if(this.cached)return
    const sides=args[4]??12,start=this.indices.length,base=this.positions.length/3
    super.oval(...args)
    this.sections.push({start,end:this.indices.length,base,rows:Math.max(4,sides>>1),sides,sphere:true})
  }
  levels(geometry:T.BufferGeometry){
    const source=geometry.index!.array
    const sections=this.sections
    const far=triangles(geometry,sections,false)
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
    // Only the first battle lease needs the packed template. A gallery
    // visit never builds it and always sees the unmodified full range.
    let field:T.BufferGeometry|undefined
    return {full:geometry,compact,get battle(){return field??=battleGeometry(geometry,sections)}}
  }
}
