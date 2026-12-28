import * as T from 'three'
import { makeActor, type Actor, type Pose } from '../art/index.ts'
import type { HeroId, Look } from '../sim/types.ts'
import { daylight, release, shadowTexture, type Surface } from './surface.ts'
const tau = Math.PI * 2
// Keep the hero near the gallery's 2.7 world units for the skin shader.
const stageHeight = 3.2
const cameraY = 2.83,
  cameraZ = 13
const tilt = Math.atan2(cameraY, cameraZ)
const up = Math.cos(tilt),
  depth = Math.sin(tilt)
// Curved tails extend past the right shoulder in the original gallery.
const galleryX: Partial<Record<HeroId, number>> = {
  fish: -0.32,
  veil: -0.24,
  rooster: -0.12,
  dog: -0.12,
  mouse: 0.11,
}
const homeYaw: Partial<Record<HeroId, number>> = {
  dog: 0.39,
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
    directions.push(new T.Vector3(x, 1, z), new T.Vector3(x, -1, z), new T.Vector3(x * depth, up, z * depth))
  }
}

// Keep the outside points of each joint, including the moving ears, paws and
// tail. Only these vertices need skinning on the CPU while turning the model.
function outline(root: T.Group) {
  const point = new T.Vector3(),
    bounds = new T.Box3()
  const parts: { mesh: T.Mesh; indices: number[] }[] = []
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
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
    parts.push({ mesh, indices: [...new Set(tips.filter(Number.isFinite))] })
  })
  return () => {
    root.updateMatrixWorld(true)
    bounds.makeEmpty()
    for (const { mesh, indices } of parts) {
      for (const i of indices) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
        point.y = up * point.y - depth * point.z
        bounds.expandByPoint(point)
      }
    }
    return bounds
  }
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
  const texture = mosaic(),
    shade = shadowTexture()
  const gold = new T.MeshStandardMaterial({ color: 0xf0b954, metalness: 0.42, roughness: 0.37 })
  const ivory = new T.MeshStandardMaterial({ color: 0xffefd5, roughness: 0.76 })
  const lake = new T.MeshStandardMaterial({ color: 0x176370, roughness: 0.42, metalness: 0.2 })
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
  const shadow = new T.Mesh(
    new T.PlaneGeometry(2.85, 1.41),
    new T.MeshBasicMaterial({ map: shade, transparent: true, opacity: 0.67, depthWrite: false }),
  )
  shadow.position.set(0.13, 0.006, 0.03)
  shadow.rotation.x = -Math.PI / 2
  root.add(shadow)
  return {
    root,
    dispose() {
      release(root)
      texture.dispose()
      shade.dispose()
    },
  }
}

/** UI reserves a viewport rectangle for the actor. No separate GL context per portrait. */
export class Showcase {
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 45)
  private dais = podium()
  private actor?: Actor
  private id: HeroId = 'frog'
  private stamp = ''
  private yaw = 0.22
  private throwSpeed = 0
  private pointer?: { id: number; x: number; start: number; y: number; turned: boolean }
  private listeners = new AbortController()
  private time = 0
  private strike = -10
  private dirty = true
  private onScreen = false
  private anchor: HTMLElement
  private observer: ResizeObserver
  private heroGroup = new T.Group()
  private silhouette?: ReturnType<typeof outline>
  private idle = new T.Box3()
  private homeWidth = 0
  private topMargin = 0
  private feet = 0
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')
  private entry = 0
  private direction = 0
  private endFade?: () => void
  constructor(
    private surface: Surface,
    anchor: HTMLElement,
  ) {
    this.anchor = anchor
    daylight(this.scene, true)
    this.scene.add(this.dais.root, this.heroGroup)
    this.observer = new ResizeObserver(() => this.reframe())
    this.observer.observe(anchor)
    const { signal } = this.listeners
    const cancel = () => {
      if (!this.pointer) return
      const { id } = this.pointer
      this.pointer = undefined
      this.throwSpeed = 0
      if (anchor.hasPointerCapture(id)) anchor.releasePointerCapture(id)
    }
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('resize', cancel, { signal })
    window.addEventListener('pointerdown', cancel, { capture: true, signal })
    anchor.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary || e.button !== 0) return
        this.pointer = { id: e.pointerId, x: e.clientX, start: e.clientX, y: e.clientY, turned: false }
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
        if (
          !this.pointer.turned &&
          Math.hypot(e.clientX - this.pointer.start, e.clientY - this.pointer.y) < 6
        )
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
  salute() {
    this.strike = this.time
  }
  rotate(radians: number) {
    this.throwSpeed = 0
    this.yaw += radians
  }
  // Keep only the outgoing frame for the dissolve. The previous rig can be
  // released immediately, even while a player rapidly cycles the roster.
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
    const stamp = [id, look.skin ?? 'classic', look.head, look.face, look.back].join('|')
    if (stamp === this.stamp) return
    const page = document.body.dataset.page
    const keepAngle = this.id === id && page === 'wardrobe'
    this.direction = page === 'home' && this.id !== id && !this.reduced.matches ? Math.sign(direction) : 0
    this.dissolve()
    this.entry = this.time
    this.silhouette = undefined
    this.stamp = stamp
    this.actor?.dispose()
    this.id = id
    const actor = (this.actor = makeActor(id, look))
    if (!keepAngle) this.yaw = page === 'home' ? (homeYaw[id] ?? 0.18) : id === 'sigma' ? -0.22 : 0.18
    this.throwSpeed = 0
    this.strike = -10
    for (let i = 0; i < 28; i++) actor.animate(1 / 30, this.pose())
    actor.root.updateMatrixWorld(true)
    const size = new T.Box3().setFromObject(actor.root, true).getSize(new T.Vector3())
    const factor = Math.min(2.7 / actor.height, 3.18 / Math.max(size.x, size.z * 0.94))
    actor.root.scale.setScalar(factor)
    this.heroGroup.add(actor.root)
  }
  // Use fractions of the Home stage height for the fit. Size the mosaic
  // from the idle silhouette and keep it fixed throughout a turn.
  private homeStage(width: number) {
    this.homeWidth = width
    if (!this.silhouette) {
      this.heroGroup.rotation.y = this.yaw
      this.silhouette = outline(this.heroGroup)
      this.idle.copy(this.silhouette())
    }
    const aspect = (this.idle.max.x - this.idle.min.x) / this.idle.max.y
    const paws = this.id === 'cat' ? 1.16 : this.id === 'dog' || this.id === 'mai' ? 1.05 : 0.7
    const diameter = Math.max(paws, Math.min(aspect * 1.15, 1))
    const rim = Math.min(width * 0.96, diameter) / 4.26
    const base = diameter / 4.26
    // A shallow plinth keeps the same footprint under a taller figure on phones.
    const upright = this.surface.height > this.surface.width
    const drop = base * (upright ? 0.18 : 0.24)
    const run = base * (upright ? 0.84 : 1)
    this.topMargin = upright ? 0.028 : 0.06
    this.dais.root.scale.set(rim, drop, run).multiplyScalar(stageHeight)
    // Project the last gold lip and tapered base below the feet. Raise
    // width-limited figures just enough to balance the space above them.
    const floor = (upright ? 0.992 : 0.98) - (1.64 * up * drop + 1.1 * depth * run)
    this.feet = Math.min(floor, 0.48 + (width * 0.445) / aspect)
    return this.feet
  }
  private fitHome(air: number) {
    const group = this.heroGroup
    group.scale.setScalar(1)
    group.position.set(0, 0, 0)
    const { min, max } = this.silhouette!()
    const width = this.homeWidth
    const lift = air * 0.1
    // Cat's front paws flare out near the rim. Leave an extra margin
    // for the frogs' stretching fists at the peak of a salute.
    const reach = this.id === 'frog' || this.id === 'powder' ? air * 0.1 : 0
    const edge = width * (this.id === 'cat' ? 0.415 : this.id === 'bean' ? 0.482 : 0.455 - reach)
    // Keep the idle scale until a turn or salute needs the extra margin.
    // Limit lateral correction so the feet stay on the mosaic.
    const scale = Math.min(
      (this.feet - this.topMargin) / this.idle.max.y,
      (width * (this.id === 'bean' ? 0.954 : 0.89)) / (this.idle.max.x - this.idle.min.x),
      (this.feet - Math.min(this.topMargin, 0.03) - lift) / max.y,
      (2 * edge) / (max.x - min.x),
      (edge + width * 0.14) / Math.max(max.x, -min.x),
    )
    const center = -(this.idle.min.x + this.idle.max.x) * 0.5 * scale
    const x = T.MathUtils.clamp(center, -edge - min.x * scale, edge - max.x * scale)
    const t = (this.time - this.entry) / 0.24
    if (t >= 1 || this.reduced.matches) this.direction = 0
    const slide = this.direction ? (1 - t) ** 3 : 0
    const zoom = 1 - slide * 0.11
    group.scale.setScalar(scale * zoom * stageHeight)
    const offset = this.direction * slide * Math.min(width, 1) * 0.065
    group.position.set(x * zoom + offset, lift, 0).multiplyScalar(stageHeight)
  }
  hide() {
    this.endFade?.()
    this.onScreen = false
    this.direction = 0
  }
  reframe() {
    this.endFade?.()
    this.dirty = true
  }
  private pose(): Pose {
    const elapsed = this.time - this.strike
    const punch = elapsed > 0.42 ? 0 : Math.sin((elapsed / 0.42) * Math.PI)
    const id = this.id
    return {
      stance: punch
        ? 'walk'
        : id === 'frog' || id === 'sigma'
          ? 'ponder'
          : id === 'powder'
            ? 'proud'
            : 'walk',
      halt: id === 'sigma' ? punch : 0,
      punch: id === 'sigma' ? 0 : punch,
      swing: punch * 0.5,
      air: punch * 0.35,
      look: 0.09 * Math.sin(this.time * 0.84),
      mouth: punch,
    }
  }
  draw(dt: number) {
    if (!this.actor || !this.onScreen) return
    const { width: w, height: h } = this.surface
    if (this.dirty) {
      const r = this.anchor.getBoundingClientRect()
      if (!r.width || !r.height) return
      const page = document.body.dataset.page
      this.heroGroup.scale.setScalar(1)
      this.heroGroup.position.set(0, 0, 0)
      let px: number, feet: number
      if (page === 'home') {
        this.actor.root.position.x = 0
        px = r.height / stageHeight
        feet = r.top + r.height * this.homeStage(r.width / r.height)
      } else {
        this.homeWidth = this.direction = 0
        this.actor.root.position.x = galleryX[this.id] ?? 0
        // Portrait Wardrobe includes the entire plinth. Draft and landscape
        // still anchor the feet at the bottom of the drag target.
        const fullStage = h > w && page === 'wardrobe'
        px = fullStage ? Math.min(r.height / 5.1, r.width / 4.4) : Math.min(r.height / 2.7, r.width / 3.2)
        this.dais.root.scale.setScalar(
          Number(getComputedStyle(this.anchor).getPropertyValue('--rim-scale')) || 1,
        )
        feet = fullStage ? r.top + r.height / 2 + 0.52 * px : r.bottom
      }
      const row = feet - h * 0.5
      const col = r.left + r.width * 0.5 - w * 0.5
      const c = this.camera
      c.left = (-w * 0.5 - col) / px
      c.right = (w * 0.5 - col) / px
      c.top = (h * 0.5 + row) / px
      c.bottom = (-h * 0.5 + row) / px
      c.position.set(0, cameraY, cameraZ)
      c.lookAt(0, 0, 0)
      c.updateProjectionMatrix()
      this.dirty = false
    }
    this.time += dt
    if (!this.pointer) {
      this.yaw += dt * this.throwSpeed
      this.throwSpeed *= Math.exp(-dt * 6)
    }
    this.heroGroup.rotation.y = this.yaw + 0.057 * Math.sin(this.time * 0.62)
    const pose = this.pose()
    this.actor.animate(dt, pose)
    if (this.homeWidth) this.fitHome(pose.air ?? 0)
    else this.heroGroup.position.y = (pose.air ?? 0) * 0.33
    this.surface.gl.render(this.scene, this.camera)
  }
  dispose() {
    this.endFade?.()
    this.listeners.abort()
    this.observer.disconnect()
    this.silhouette = undefined
    this.actor?.dispose()
    this.dais.dispose()
  }
}
