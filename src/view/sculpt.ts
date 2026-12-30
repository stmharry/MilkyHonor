// Loaded only after the gallery has painted a complete procedural frame.
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { sculptManifest } from '../art/sculpt-manifest.ts'
import type { Actor } from '../art/index.ts'
import type { HeroId } from '../sim/types.ts'
import { finishSculpt } from './sculpt-finish.ts'

type Body = T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>

// A first visit can beat installation. Hand only the most recent six
// verified files to the same-origin controller when it claims this page.
const early = new Map<string, ArrayBuffer>()
function remember(worker: ServiceWorkerContainer, url: string, bytes: ArrayBuffer) {
  const waiting = early.size > 0
  early.delete(url)
  early.set(url, bytes.slice(0))
  if (early.size > 6) early.delete(early.keys().next().value!)
  if (waiting) return
  function flush() {
    clearTimeout(timer)
    worker.removeEventListener('controllerchange', flush)
    for (const [url, bytes] of early) {
      try {
        worker.controller?.postMessage({ type: 'sculpt', url, bytes }, [bytes])
      } catch {
        /* The cache is optional. */
      }
    }
    early.clear()
  }
  const timer = setTimeout(flush, 45_000)
  if (worker.controller) flush()
  else worker.addEventListener('controllerchange', flush, { once: true })
}

async function download(id: HeroId, signal: AbortSignal) {
  const url = new URL('./models/showcase/' + id + '.glb', document.baseURI).href
  const meta = sculptManifest[id]
  let worker: ServiceWorkerContainer | undefined
  try {
    if (globalThis.isSecureContext) worker = navigator.serviceWorker
    if (worker?.controller && !navigator.onLine && !(await caches.match(url))) return
  } catch {
    /* Private windows may deny CacheStorage. */
  }
  const installing = worker && !worker.controller
  // The Web Crypto API is unavailable on ordinary LAN HTTP. There the
  // browser verifies the same digest through fetch's integrity option.
  const digest = crypto.subtle
  const integrity = digest
    ? undefined
    : 'sha256-' + btoa(meta.sha256.replace(/../g, (h) => String.fromCharCode(parseInt(h, 16))))
  const response = await fetch(url, {
    signal,
    mode: 'same-origin',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-cache',
    integrity,
  })
  if (response.status !== 200 || response.redirected) return
  const bytes = await response.arrayBuffer()
  if (signal.aborted || bytes.byteLength !== meta.bytes) return
  if (digest) {
    const hash = new Uint8Array(await digest.digest('SHA-256', bytes))
    if (Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('') !== meta.sha256) return
  }
  if (installing && worker) remember(worker, url, bytes)
  return bytes
}

// Retain the source addressing for toe contacts, face morphs, pattern masks
// and dye channels. Meshopt reorders the triangles and can omit samples on
// flat surfaces. Unused vertices remain valid CPU landmarks for the animator.
function surface(baked: Body, live: Body) {
  const source = live.geometry
  const { position, normal, uv, _sample: sample } = baked.geometry.attributes
  const index = baked.geometry.index!
  const count = source.attributes.position.count
  const rig = live.skeleton
  if (
    baked.userData.sourceCount !== count ||
    rig.bones.length !== baked.skeleton.bones.length ||
    rig.bones.some(
      (bone, i) =>
        bone.name !== baked.skeleton.bones[i].userData.name ||
        rig.boneInverses[i].elements.some(
          (v, k) => Math.abs(v - baked.skeleton.boneInverses[i].elements[k]) > 1e-5,
        ),
    )
  )
    throw Error('Gallery bind mismatch')

  const xyz = source.attributes.position.clone()
  const n = source.attributes.normal.clone()
  const coords = new T.BufferAttribute(new Float32Array(count * 2), 2)
  const visibility = new Uint8Array(count)
  const Indices = count > 65535 ? Uint32Array : Uint16Array
  const slots = new Indices(position.count)
  for (let i = 0; i < slots.length; i++) {
    const s = sample.getX(i) + 256 * sample.getY(i) + 65536 * sample.getZ(i)
    if (s >= count) throw Error('Gallery landmark outside bind pose')
    slots[i] = s
    xyz.setXYZ(s, position.getX(i), position.getY(i), position.getZ(i))
    n.setXYZ(s, normal.getX(i), normal.getY(i), normal.getZ(i))
    coords.setXY(s, uv.getX(i), uv.getY(i))
    visibility[s] = sample.getW(i)
  }
  const triangles = new Indices(index.count)
  for (let j = 0; j < triangles.length; j++) triangles[j] = slots[index.getX(j)]

  // BufferAttribute identities are GPU disposal keys. Share only the CPU
  // arrays with the actor's lease, never a live WebGL buffer.
  const view = (a: T.BufferAttribute | T.InterleavedBufferAttribute) =>
    new T.BufferAttribute(a.array, a.itemSize, a.normalized)
  const result = new T.BufferGeometry()
  for (const [name, value] of Object.entries(source.attributes)) {
    const key = name === 'position' ? 'originalPoint' : name === 'normal' ? 'originalNormal' : name
    result.setAttribute(key, view(value))
  }
  result.setAttribute('position', xyz)
  result.setAttribute('normal', n)
  result.setAttribute('uv', coords)
  result.setAttribute('visibility', new T.BufferAttribute(visibility, 1, true))
  result.setIndex(new T.BufferAttribute(triangles, 1))
  result.morphTargetsRelative = source.morphTargetsRelative
  for (const key of ['position', 'normal'] as const) {
    const targets = source.morphAttributes[key]
    if (targets) result.morphAttributes[key] = targets.map(view)
  }
  result.userData.sculpted = true
  result.userData.coatBounds = source.userData.coatBounds
  return result
}

export class Sculpture {
  private geometry?: T.BufferGeometry
  private readonly blend = { value: 0 }
  private target?: Actor
  private elapsed = 0
  constructor(private readonly body: Body) {}
  dress(actor: Actor, instant: boolean) {
    const live = actor.root.getObjectByProperty('isSkinnedMesh', true) as Body
    const { normalMap, roughnessMap } = this.body.material
    const geometry = surface(this.body, live)
    finishSculpt(live.material, normalMap!, roughnessMap!, this.body.userData.height, this.blend)
    live.geometry = this.geometry = geometry
    // The sculpture owns fresh buffer keys. Retire the first-draw lease
    // now, while its buffers still belong to the current WebGL context.
    actor.releasePreviewBody?.()
    this.target = actor
    this.step(instant ? 0.2 : 0)
  }
  step(dt: number) {
    if (!this.target) return
    this.elapsed = Math.min(0.2, this.elapsed + dt)
    const t = this.elapsed * 5
    this.blend.value = t * t * (3 - 2 * t)
    if (t === 1) {
      this.target.root.userData.sculpted = true
      this.target = undefined
    }
  }
  undress() {
    this.target = undefined
    this.geometry?.dispose()
    this.geometry = undefined
  }
  resetTextures() {
    for (const map of new Set([this.body.material.normalMap, this.body.material.roughnessMap])) {
      map?.dispose()
      if (map) map.needsUpdate = true
    }
  }
  dispose() {
    this.undress()
    this.body.material.normalMap?.dispose()
    this.body.material.roughnessMap?.dispose()
    this.body.geometry.dispose()
    this.body.material.dispose()
    this.body.skeleton.dispose()
  }
}

export async function loadSculpt(id: HeroId, signal: AbortSignal) {
  if (!MeshoptDecoder.supported) return
  const [bytes] = await Promise.all([download(id, signal), MeshoptDecoder.ready])
  if (!bytes || signal.aborted) return
  // A model is self-contained. Only object URLs created by the parser may
  // reach the image loader. HTMLImageElement uses img-src with the site CSP.
  const manager = new T.LoadingManager()
  manager.setURLModifier((path) => {
    if (!path.startsWith('blob:')) throw Error('External gallery resource')
    return path
  })
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  loader.register((parser) => {
    parser.textureLoader = new T.TextureLoader(manager)
    return { name: 'GalleryImages' }
  })
  const { scene } = await loader.parseAsync(bytes, '')
  const mesh = scene.getObjectByProperty('isSkinnedMesh', true) as Body
  if (!mesh) return
  const statue = new Sculpture(mesh)
  if (
    signal.aborted ||
    mesh.userData.hero !== id ||
    !mesh.material.normalMap ||
    !mesh.material.roughnessMap
  ) {
    statue.dispose()
    return
  }
  return statue
}
