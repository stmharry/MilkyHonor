import * as T from 'three'
import { makeActor, type Actor, type Pose } from '../art/index.ts'
import { studioPrograms } from './studio-programs.ts'
import type { HeroId, Look, Recall, Signature, Skin } from '../sim/types.ts'
import type { Pedestal } from './pedestal.ts'
import { release, type Surface } from './surface.ts'
import { lightStudio } from './studio.ts'
import { StudioContact } from './studio-contact.ts'
import type { Sculpture } from './sculpt.ts'
const tau = Math.PI * 2
// Keep the hero near the gallery's 2.7 world units for the skin shader.
const stageHeight = 3.2
const homeLift = 0.1
const homeAir = 0.13
const cameraY = 2.83,
  cameraZ = 13
// A slightly lower lens keeps the forward ears and far paws in a shorter
// depth range on Home. The wardrobe and draft keep their own viewpoint.
const homeCameraY = 1.44
const tilt = Math.atan2(homeCameraY, cameraZ)
const up = Math.cos(tilt),
  depth = Math.sin(tilt)
const homeYaw: Partial<Record<HeroId, number>> = {
  dog: 0.53,
  mai: 0.28,
  sigma: 0.93,
  bean: 0.62,
  cat: -0.24,
  mouse: -0.42,
  fish: 0.63,
  rooster: 0.44,
  little: -0.42,
}
// Sample around the horizon and up the camera's incline, including
// diagonals for joints that rotate out of their standing pose.
const directions: T.Vector3[] = []
for (let i = 0; i < 16; i++) {
  const x = Math.cos((i * tau) / 16),
    z = Math.sin((i * tau) / 16)
  directions.push(new T.Vector3(x, 0, z))
  if (i % 2 === 0) {
    directions.push(
      new T.Vector3(x, 1, z),
      new T.Vector3(x, -1, z),
      new T.Vector3(x * depth, up, z * depth),
      new T.Vector3(x * depth, -up, z * depth),
    )
  }
}

// Keep the outside points of each joint, including the moving ears, paws and
// tail. Skin just these vertices when sampling the mounted hero and look.
// New paint gets independent GPU handles over the same immutable rest
// positions. Reuse the outline when a player tries the next coating.
const outlineIndices = new WeakMap<T.TypedArray, number[]>()
function outline(root: T.Group) {
  const point = new T.Vector3()
  const parts: { mesh: T.Mesh; indices: number[] }[] = []
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const key = mesh.geometry.attributes.position.array
    const cached = outlineIndices.get(key)
    if (cached) {
      parts.push({ mesh, indices: cached })
      return
    }
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes
    const scores: number[] = [],
      tips: number[] = []
    for (let i = 0; i < position.count; i++) {
      let joint = 0
      if (skinIndex) {
        let k = 0
        for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j
        joint = skinIndex.getComponent(i, k)
      }
      point.fromBufferAttribute(position, i)
      for (let d = 0; d < directions.length; d++) {
        const slot = joint * directions.length + d
        const score = point.dot(directions[d])
        if (scores[slot] === undefined || score > scores[slot]) {
          scores[slot] = score
          tips[slot] = i
        }
      }
    }
    const indices = [...new Set(tips.filter(Number.isFinite))]
    outlineIndices.set(key, indices)
    parts.push({ mesh, indices })
  })
  return parts
}

// Sample the rig before its first paint. Rotation about Y sweeps each point
// through ±radius horizontally and, with the Home lens, ±depth * radius up.
function turnEnvelope(actor: Actor, pose: (punch: number) => Pose) {
  const parts = outline(actor.root)
  const point = new T.Vector3()
  const bounds = new T.Box3()
  const points: number[] = []
  function sample(dt: number, punch: number, look: number) {
    actor.animate(dt, { ...pose(punch), look })
    actor.root.updateMatrixWorld(true)
    for (const { mesh, indices } of parts) {
      for (const i of indices) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
        bounds.expandByPoint(point)
        points.push(point.x, point.y, point.z, punch)
      }
    }
  }
  // Cover the long idle cycles, both head turns and the extended limbs
  // during a salute. Settle back into the gallery stance before rendering.
  for (let i = 0; i < 16; i++) sample(0.36, 0, i % 2 ? 0.09 : -0.09)
  for (const look of [-0.09, 0.09]) {
    for (const punch of [0.5, 0.87, 1, 0.7, 0.3]) sample(0.07, punch, look)
    sample(0.87, 0, 0)
  }

  // Balance long tails and reaching paws around a fixed turntable axis.
  // Limit the offset so the feet stay near the center of the mosaic.
  const pivot = bounds.getCenter(new T.Vector3())
  pivot.y = 0
  // Refine the turntable center to balance the longest diagonal, too.
  for (let i = 0; i < 10; i++) {
    let x = 0,
      z = 0,
      far = 0
    for (let k = 0; k < points.length; k += 4) {
      const dx = points[k] - pivot.x,
        dz = points[k + 2] - pivot.z
      const d = dx * dx + dz * dz
      if (d > far) {
        far = d
        x = dx
        z = dz
      }
    }
    let low = far
    for (let k = 0; k < points.length; k += 4)
      low = Math.min(low, (points[k] - pivot.x) * x + (points[k + 2] - pivot.z) * z)
    const t = (far + low) / (2 * far)
    if (t < 0.001) break
    pivot.x += x * t
    pivot.z += z * t
  }
  pivot.clampLength(0, bounds.max.y * 0.22)
  let radius = 0,
    idle = 0,
    salute = 0,
    below = 0
  for (let i = 0; i < points.length; i += 4) {
    const x = points[i] - pivot.x,
      z = points[i + 2] - pivot.z
    const r = Math.sqrt(x * x + z * z)
    const y = points[i + 1] * up
    radius = Math.max(radius, r)
    below = Math.max(below, depth * r - y)
    if (points[i + 3]) salute = Math.max(salute, y + depth * r)
    else idle = Math.max(idle, y + depth * r)
  }
  // Rigid corners on the frame and hats swing farther than soft limbs
  // between pose samples. Preserve that clearance through a full turn.
  if (actor.accessories.length) {
    radius *= actor.accessories.some((piece) => piece.name === 'frame') ? 1.065 : 1.025
    idle *= 1.016
    salute *= 1.016
  }
  return { pivot, radius, idle, salute, below }
}

function mosaic() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')!
  c.translate(512, 512)
  const wash = c.createRadialGradient(-150, -240, 2, 0, 0, 550)
  wash.addColorStop(0, '#fffcea')
  wash.addColorStop(1, '#d7d1bd')
  c.fillStyle = wash
  c.fillRect(-512, -512, 1024, 1024)
  const arc = (r: number, w: number, color: string) => {
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.strokeStyle = color
    c.lineWidth = w
    c.stroke()
  }
  arc(465, 72, '#227b7b')
  arc(465, 60, '#14545c')
  arc(500, 12, '#edb662')
  arc(423, 9, '#c08339')
  arc(407, 4, '#b68a4b')
  arc(306, 5, '#ad935a')
  arc(294, 2, '#bea05a')
  arc(160, 4, '#d0b57d')
  for (let i = 0; i < 24; i++) {
    c.beginPath()
    c.moveTo(0, 300)
    c.lineTo(0, 405)
    c.strokeStyle = '#af976b'
    c.lineWidth = 2
    c.stroke()
    c.beginPath()
    c.moveTo(0, 446)
    c.lineTo(38, 467)
    c.lineTo(0, 485)
    c.lineTo(-38, 467)
    c.closePath()
    c.fillStyle = i % 3 === 0 ? '#fff2ac' : '#cf994d'
    c.fill()
    c.beginPath()
    c.moveTo(0, 453)
    c.lineTo(23, 466)
    c.lineTo(0, 479)
    c.lineTo(-23, 466)
    c.closePath()
    c.fillStyle = i % 3 === 0 ? '#41e4dc' : '#307478'
    c.fill()
    if (i % 3 === 0) {
      c.beginPath()
      c.moveTo(0, 70)
      c.quadraticCurveTo(95, 195, 0, 392)
      c.quadraticCurveTo(-95, 195, 0, 70)
      c.fillStyle = '#d2b37759'
      c.fill()
      c.lineWidth = 6
      c.strokeStyle = '#c09956'
      c.stroke()
      c.beginPath()
      c.moveTo(0, 168)
      c.lineTo(21, 228)
      c.lineTo(0, 317)
      c.lineTo(-21, 228)
      c.closePath()
      c.fillStyle = '#f8efd6'
      c.fill()
    }
    c.rotate(tau / 24)
  }
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function podium() {
  const root = new T.Group()
  const texture = mosaic()
  const gold = new T.MeshStandardMaterial({
    color: 0xf0b954,
    metalness: 0.42,
    roughness: 0.37,
  })
  const ivory = new T.MeshStandardMaterial({
    color: 0xffefd5,
    roughness: 0.76,
  })
  const lake = new T.MeshStandardMaterial({
    color: 0x176370,
    roughness: 0.42,
    metalness: 0.2,
  })
  function layer(r1: number, r2: number, h: number, y: number, m: T.Material) {
    const mesh = new T.Mesh(new T.CylinderGeometry(r1, r2, h, 96, 1, true), m)
    mesh.position.y = y - h / 2
    root.add(mesh)
  }
  layer(2.07, 2.13, 0.07, 0, gold)
  layer(2.13, 2.11, 0.1, -0.07, ivory)
  layer(2.11, 2.02, 0.06, -0.17, gold)
  layer(2.02, 1.95, 0.23, -0.23, lake)
  layer(1.95, 2.05, 0.07, -0.46, gold)
  layer(2.05, 1.76, 0.21, -0.53, ivory)
  layer(1.76, 1.53, 0.18, -0.74, gold)
  layer(1.53, 1.1, 0.72, -0.92, lake)
  const tile = new T.Mesh(new T.CircleGeometry(2.074, 96), new T.MeshBasicMaterial({ map: texture }))
  tile.rotation.x = -Math.PI / 2
  root.add(tile)
  for (let i = 0; i < 20; i++) {
    const a = (tau * i) / 20
    const b = new T.Mesh(new T.OctahedronGeometry(0.12), gold)
    b.position.set(Math.sin(a) * 2, -0.348, Math.cos(a) * 2)
    b.scale.set(1.7, 1.1, 0.67)
    b.rotation.y = a
    root.add(b)
  }
  return {
    root,
    tile,
    dispose() {
      release(root)
      texture.dispose()
    },
  }
}

/** UI reserves a viewport rectangle for the actor. No separate GL context per portrait. */
export class Showcase {
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 45)
  private dais = podium()
  private clearLights?: () => void
  private contact?: StudioContact
  private actor?: Actor
  private outgoing?: Actor
  private programs?: ReturnType<typeof studioPrograms>
  private spellsReady = false
  private request?: AbortController
  private sculpture?: Sculpture
  private id: HeroId = 'frog'
  private stamp = ''
  private skin: Skin = 'classic'
  private pedestal?: Pedestal
  private loadingEffects = false
  private cue?: 'recall' | 'signature'
  private signature?: Signature
  private recall: Recall = 'classic'
  private yaw = 0.22
  private throwSpeed = 0
  private pointer?: {
    owner: HTMLElement
    id: number
    x: number
    start: number
    y: number
    turned: boolean
  }
  private listeners = new AbortController()
  private time = 0
  private strike = -10
  private dirty = true
  private onScreen = false
  private anchor: HTMLElement
  private drawer?: {
    host: HTMLElement
    origin: Comment
    events: AbortController
  }
  private observer: ResizeObserver
  private heroGroup = new T.Group()
  private envelope?: ReturnType<typeof turnEnvelope>
  private homeWidth = 0
  private homeScale = 1
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')
  private entry = 0
  private direction = 0
  private endFade?: () => void
  constructor(
    private surface: Surface,
    anchor: HTMLElement,
  ) {
    this.anchor = anchor
    this.scene.add(this.dais.root, this.heroGroup)
    this.observer = new ResizeObserver(() => this.reframe())
    this.observer.observe(anchor)
    const { signal } = this.listeners
    surface.lifetime.addEventListener('abort', () => this.dispose(), {
      signal,
    })
    surface.gl.domElement.addEventListener(
      'webglcontextlost',
      () => {
        // Detach Three's old GPU disposal listeners before the renderer
        // recreates its context. Keep the rig, pose, leases and CPU arrays
        // in place so the next draw can upload the same outfit and tile.
        this.clearLights?.()
        this.clearLights = undefined
        this.releasePreviewPrograms()
        this.sculpture?.resetTextures()
        this.scene.traverse((node) => {
          if (!(node instanceof T.Mesh)) return
          if (node instanceof T.SkinnedMesh) node.skeleton.dispose()
          if (node instanceof T.InstancedMesh) node.dispose()
          node.geometry.dispose()
          for (const material of [node.material].flat()) {
            if (material instanceof T.MeshBasicMaterial) material.map?.dispose()
            material.dispose()
          }
        })
        this.reframe()
      },
      { signal },
    )
    this.bindTurntable(anchor, signal)
  }
  private bindTurntable(anchor: HTMLElement, signal: AbortSignal) {
    const cancel = () => {
      if (this.pointer?.owner !== anchor) return
      const { id } = this.pointer
      this.pointer = undefined
      this.throwSpeed = 0
      if (anchor.hasPointerCapture(id)) anchor.releasePointerCapture(id)
    }
    signal.addEventListener('abort', cancel, { once: true })
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('resize', cancel, { signal })
    window.addEventListener('pointerdown', cancel, { capture: true, signal })
    anchor.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary || e.button !== 0) return
        this.pointer = {
          owner: anchor,
          id: e.pointerId,
          x: e.clientX,
          start: e.clientX,
          y: e.clientY,
          turned: false,
        }
        this.throwSpeed = 0
        anchor.setPointerCapture(e.pointerId)
      },
      { signal },
    )
    anchor.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== this.pointer?.id) return
        if (!this.pointer.turned) {
          const dx = Math.abs(e.clientX - this.pointer.start)
          const dy = Math.abs(e.clientY - this.pointer.y)
          if (Math.max(dx, dy) < 6) return
          if (dy > dx) return cancel()
          this.pointer.turned = true
        }
        const delta = ((e.clientX - this.pointer.x) * 4) / Math.max(1, anchor.clientWidth)
        this.yaw += delta
        this.throwSpeed = delta * 26
        this.pointer.x = e.clientX
      },
      { signal },
    )
    anchor.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== this.pointer?.id) return
        if (!this.pointer.turned && Math.hypot(e.clientX - this.pointer.start, e.clientY - this.pointer.y) < 6)
          this.salute()
        this.pointer = undefined
      },
      { signal },
    )
    for (const event of ['pointercancel', 'lostpointercapture'] as const)
      anchor.addEventListener(
        event,
        (e) => {
          if (e.pointerId === this.pointer?.id) cancel()
        },
        { signal },
      )
  }
  // The lobby is entirely DOM until the local player opens Looks. Borrow
  // the existing canvas inside the modal so the live preview is in the top
  // layer too. No second GL context or per-frame GPU readback.
  showLook(host: HTMLElement, id: HeroId, look: Look) {
    if (this.drawer?.host !== host) {
      this.closeLook()
      const canvas = this.surface.gl.domElement
      const origin = document.createComment('gallery')
      const events = new AbortController()
      canvas.before(origin)
      host.append(canvas)
      this.drawer = { host, origin, events }
      this.observer.observe(host)
      this.bindTurntable(host, events.signal)
    }
    this.show(id, look)
  }
  closeLook() {
    if (!this.drawer) return
    this.hide()
    this.surface.gl.clear()
  }
  salute() {
    this.strike = this.time
  }
  previewVFX() {
    if (!this.signature) return
    this.cue = 'signature'
    this.preview()
  }
  previewRecall() {
    this.cue = 'recall'
    this.preview()
  }
  private preview() {
    if (!this.onScreen || document.body.dataset.page !== 'wardrobe') return
    if (!this.pedestal) {
      if (this.loadingEffects) return
      this.loadingEffects = true
      // Load the brushes only when the Wardrobe first opens. Retain a tap
      // made before the module arrives, using the most recent selection.
      void import('./pedestal.ts').then(
        ({ Pedestal }) => {
          this.loadingEffects = false
          if (this.listeners.signal.aborted || document.body.dataset.page !== 'wardrobe') return
          this.pedestal = new Pedestal(this.scene)
          this.preview()
        },
        () => {
          this.loadingEffects = false
        },
      )
      return
    }
    if (!this.cue) return
    const signature = this.cue === 'signature' ? this.signature : undefined
    if (signature && !this.reduced.matches) this.salute()
    this.pedestal.play(this.time, this.recall, signature)
    this.cue = undefined
  }
  private stopPreview() {
    this.cue = undefined
    this.pedestal?.stop()
  }
  rotate(radians: number) {
    this.throwSpeed = 0
    this.yaw += radians
  }
  // The dissolve retains only a frame, so the previous rig can be released
  // as soon as its replacement paints, even on a rapid swipe.
  private dissolve() {
    this.endFade?.()
    if (!this.direction || !this.actor || !this.homeWidth) return
    const gl = this.surface.gl
    const r = this.anchor.getBoundingClientRect()
    const layer = document.createElement('canvas')
    layer.width = Math.round(r.width)
    layer.height = Math.round(r.height)
    const ctx = layer.getContext('2d')
    if (!ctx || !layer.width || !layer.height || gl.getContext().isContextLost()) return
    const canvas = gl.domElement
    const sx = canvas.width / this.surface.width
    const sy = canvas.height / this.surface.height
    // The browser invalidates the default framebuffer after compositing.
    gl.render(this.scene, this.camera)
    ctx.drawImage(canvas, r.x * sx, r.y * sy, r.width * sx, r.height * sy, 0, 0, layer.width, layer.height)
    layer.style.cssText = `pointer-events:none;position:fixed;left:${r.x}px;top:${r.y}px`
    layer.setAttribute('aria-hidden', 'true')
    canvas.after(layer)
    const fade = layer.animate({ opacity: [1, 0] }, { duration: 210, easing: 'ease-out' })
    const reveal = canvas.animate({ opacity: [0.1, 1] }, { duration: 180, easing: 'ease-out' })
    fade.onfinish = this.endFade = () => {
      fade.onfinish = null
      fade.cancel()
      reveal.cancel()
      layer.remove()
      this.endFade = undefined
    }
  }
  /** A positive direction brings the next Home hero in from the right. */
  show(id: HeroId, look: Look = {}, direction = 0) {
    this.onScreen = true
    this.dirty = true
    const page = document.body.dataset.page
    const seatedCape = page === 'home' && look.back === 'cape' && id === 'mai'
    const skin = look.skin ?? 'classic'
    const stamp = [id, look.signature, look.head, look.face, look.back, page === 'home'].join('|')
    const recall = look.recall ?? 'classic'
    if (page !== 'wardrobe' || recall !== this.recall || stamp !== this.stamp || skin !== this.skin)
      this.stopPreview()
    this.signature = look.signature
    this.recall = recall
    if (page === 'wardrobe') this.preview()
    if (stamp === this.stamp && (skin === this.skin || this.actor?.recoat?.(skin))) {
      this.skin = skin
      return
    }
    this.skin = skin
    const keepAngle = this.actor && this.id === id && (page === 'wardrobe' || this.drawer)
    this.direction = page === 'home' && this.id !== id && !this.reduced.matches ? Math.sign(direction) : 0
    this.dissolve()
    this.entry = this.time
    this.envelope = undefined
    this.stamp = stamp
    if (this.id === id) this.sculpture?.undress()
    else this.leaveSculpt()
    // Keep the last drawn outfit through the next paint. In a fast swipe
    // intermediate actors can still release their geometry immediately.
    if (this.actor && !this.outgoing) {
      this.actor.root.removeFromParent()
      this.outgoing = this.actor
    } else this.actor?.dispose()
    this.id = id
    const actor = (this.actor = makeActor(id, look, 'showcase'))
    // Only Mai sits on Home. Milky Dog keeps all four paws on the tile.
    if (seatedCape) {
      const cape = actor.accessories.find((piece) => piece.name === 'cape')!
      cape.scale.set(1, 0.6, 0.83)
    }
    if (!keepAngle)
      this.yaw = page === 'home' || id === 'dog' ? (homeYaw[id] ?? 0.18) : id === 'sigma' ? -0.22 : 0.18
    this.throwSpeed = 0
    this.strike = -10
    for (let i = 0; i < 28; i++) actor.animate(1 / 30, this.pose(0, page === 'home'))
    actor.root.updateMatrixWorld(true)
    const box = new T.Box3()
    const point = new T.Vector3()
    for (const { mesh, indices } of outline(actor.root)) {
      for (const i of indices)
        box.expandByPoint(mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld))
    }
    const size = box.getSize(point)
    const factor = Math.min(2.7 / actor.height, 3.18 / Math.max(size.x, size.z * 0.94))
    actor.root.scale.setScalar(factor)
    this.heroGroup.add(actor.root)
    this.contact ??= new StudioContact(this.scene)
    this.contact.set(actor)
    // A new outfit on a resident sculpture can reuse its maps immediately.
    this.sculpture?.dress(actor, true)
  }
  private releasePreviewPrograms() {
    this.outgoing?.dispose()
    this.outgoing = undefined
    this.programs?.dispose()
    this.programs = undefined
    this.spellsReady = false
  }
  private leaveSculpt() {
    this.request?.abort()
    this.request = undefined
    this.sculpture?.dispose()
    this.sculpture = undefined
  }
  private async requestSculpt() {
    const controller = (this.request = new AbortController())
    const { signal } = controller
    const id = this.id
    const timeout = setTimeout(() => controller.abort(), 15_000)
    try {
      const { loadSculpt } = await import('./sculpt.ts')
      if (signal.aborted) return
      const sculpture = await loadSculpt(id, signal)
      if (!sculpture) return
      if (signal.aborted || !this.actor) {
        sculpture.dispose()
        return
      }
      this.sculpture = sculpture
      sculpture.dress(this.actor, this.reduced.matches)
    } catch {
      // Optional detail may be unavailable offline or during a release.
      // Keep the first render intact. Do not retry on every animation tick.
      if (!signal.aborted) {
        this.sculpture?.dispose()
        this.sculpture = undefined
      }
    } finally {
      clearTimeout(timeout)
    }
  }
  // Fit once in rest space. Resizing reuses the same center and reach,
  // even in the middle of a spin or salute.
  private turnBounds() {
    const actor = this.actor!
    if (!this.envelope) {
      this.heroGroup.rotation.y = 0
      actor.root.position.set(0, 0, 0)
      this.heroGroup.updateMatrixWorld(true)
      this.envelope = turnEnvelope(actor, (punch) => this.pose(punch))
      actor.root.position.copy(this.envelope.pivot).negate()
    }
    return this.envelope
  }
  private homeStage(width: number) {
    this.homeWidth = width
    const { radius, idle, salute, below } = this.turnBounds()
    const paws = this.id === 'cat' ? 1.16 : this.id === 'dog' || this.id === 'mai' ? 1.05 : 0.7
    const diameter = Math.max(paws, Math.min((2 * radius) / idle, 1))
    const rim = Math.min(width * 0.96, diameter) / 4.26

    // A shallow plinth keeps the same footprint under a taller figure on phones.
    const upright = this.surface.height > this.surface.width
    const drop = rim * (upright ? 0.15 : 0.32)
    const run = rim
    this.dais.root.scale.set(rim, drop, run).multiplyScalar(stageHeight)
    // The gold lip can project below the tapered base on a shallow plinth.
    const pedestal = Math.max(1.64 * up * drop + 1.1 * depth * run, 0.53 * up * drop + 2.05 * depth * run)
    const top = upright ? 0.016 : 0.04
    const bottom = 0.993
    const room = bottom - top
    const lift = homeAir * homeLift
    // Fit both the tapered base and the lowest possible toe or tail.
    const scale = Math.min(
      (width * 0.477) / radius,
      (room - pedestal) / idle,
      (room - pedestal - lift) / salute,
      room / (idle + below),
      (room - lift) / (salute + below),
    )
    this.homeScale = scale * stageHeight
    this.heroGroup.scale.setScalar(this.homeScale)
    // Center width-limited figures together with their pedestal.
    const headroom = Math.max(idle * scale, salute * scale + lift)
    const footroom = Math.max(pedestal, below * scale)
    return (top + headroom + bottom - footroom) / 2
  }
  private slideHome() {
    const t = (this.time - this.entry) / 0.24
    if (t >= 1 || this.reduced.matches) this.direction = 0
    const slide = this.direction ? (1 - t) ** 3 : 0
    this.heroGroup.scale.setScalar(this.homeScale * (1 - slide * 0.11))
    this.heroGroup.position.x = this.direction * slide * Math.min(this.homeWidth, 1) * 0.065 * stageHeight
  }
  hide() {
    if (this.drawer) {
      this.drawer.events.abort()
      this.observer.unobserve(this.drawer.host)
      this.drawer.origin.replaceWith(this.surface.gl.domElement)
      this.drawer = undefined
    }
    this.endFade?.()
    this.stopPreview()
    this.onScreen = false
    this.direction = 0
    this.stamp = ''
    this.envelope = undefined
    this.homeWidth = 0
    this.leaveSculpt()
    // Only the shader owners survive a route change. The next gallery
    // still creates fresh lighting, contact geometry and actor resources.
    this.outgoing?.dispose()
    this.outgoing = undefined
    this.actor?.dispose()
    this.actor = undefined
    this.contact?.dispose()
    this.contact = undefined
    this.clearLights?.()
    this.clearLights = undefined
  }
  reframe() {
    this.endFade?.()
    this.dirty = true
  }
  private pose(punch = 0, home = this.homeWidth > 0): Pose {
    const id = this.id
    // A short salute keeps paws and wings within the turning radius.
    const reach = home ? 0.36 : 1
    return {
      turntable: home,
      stance: punch ? 'walk' : id === 'frog' || id === 'sigma' ? 'ponder' : id === 'powder' ? 'proud' : 'walk',
      halt: id === 'sigma' ? punch : 0,
      punch: id === 'sigma' ? 0 : punch * reach,
      swing: punch * (home ? (id === 'sigma' ? 0 : 0.26) : 0.5),
      air: punch * (home ? homeAir : 0.35),
      look: 0.09 * Math.sin(this.time * 0.84),
      mouth: punch,
    }
  }
  prepare() {
    if (!this.actor || !this.onScreen) return
    this.clearLights ??= lightStudio(this.scene, this.surface.gl)
    this.programs ??= studioPrograms(this.surface.gl, this.camera, this.scene)
    return this.programs.ready
  }
  draw(dt: number) {
    if (!this.actor || !this.onScreen) return
    const { width: w, height: h } = this.surface
    if (this.dirty) {
      const target = this.drawer?.host ?? this.anchor
      const r = target.getBoundingClientRect()
      if (!r.width || !r.height) return
      const page = document.body.dataset.page
      this.heroGroup.scale.setScalar(1)
      this.heroGroup.position.set(0, 0, 0)
      let px: number, feet: number
      if (page === 'home') {
        px = r.height / stageHeight
        feet = r.top + r.height * this.homeStage(r.width / r.height)
      } else {
        this.homeWidth = this.direction = 0
        const { radius } = this.turnBounds()
        // Portrait Wardrobe includes the entire plinth. Draft and landscape
        // still anchor the feet at the bottom of the drag target.
        const fullStage = this.drawer || (h > w && page === 'wardrobe')
        px = Math.min(
          r.height / (fullStage ? 5.1 : 2.7),
          r.width / (fullStage ? 4.4 : 3.2),
          (r.width * 0.477) / radius,
        )
        this.dais.root.scale.setScalar(Number(getComputedStyle(target).getPropertyValue('--rim-scale')) || 1)
        feet = fullStage ? r.top + r.height / 2 + 0.52 * px : r.bottom
      }
      const row = feet - (this.drawer ? r.top + r.height * 0.5 : h * 0.5)
      const col = this.drawer ? 0 : r.left + r.width * 0.5 - w * 0.5
      const c = this.camera
      c.left = (-w * 0.5 - col) / px
      c.right = (w * 0.5 - col) / px
      c.top = (h * 0.5 + row) / px
      c.bottom = (-h * 0.5 + row) / px
      c.position.set(0, page === 'home' ? homeCameraY : cameraY, cameraZ)
      c.lookAt(0, 0, 0)
      c.updateProjectionMatrix()
      this.dirty = false
    }
    if (!this.clearLights) void this.prepare()
    if (!this.spellsReady && this.pedestal && document.body.dataset.page === 'wardrobe') {
      this.surface.gl.compile(this.pedestal.root, this.camera, this.scene)
      this.spellsReady = true
    }
    this.time += dt
    if (!this.pointer) {
      this.yaw += dt * this.throwSpeed
      this.throwSpeed *= Math.exp(-dt * 6)
    }
    this.heroGroup.rotation.y = this.yaw + 0.057 * Math.sin(this.time * 0.62)
    const elapsed = this.time - this.strike
    const pose = this.pose(elapsed > 0.42 ? 0 : Math.sin((elapsed / 0.42) * Math.PI))
    this.actor.animate(dt, pose)
    this.sculpture?.step(dt)
    if (this.direction) this.slideHome()
    this.heroGroup.position.y = (pose.air ?? 0) * (this.homeWidth ? homeLift * stageHeight : 0.33)
    this.contact?.draw()
    this.pedestal?.draw(this.time, this.reduced.matches)
    this.surface.gl.render(this.scene, this.camera)
    this.outgoing?.dispose()
    this.outgoing = undefined
    if (!this.request && /^https?:$/.test(location.protocol)) void this.requestSculpt()
  }
  dispose() {
    if (this.listeners.signal.aborted) return
    this.hide()
    this.releasePreviewPrograms()
    this.listeners.abort()
    this.observer.disconnect()
    this.pedestal?.dispose()
    this.dais.dispose()
  }
}
