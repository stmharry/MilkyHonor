import * as T from 'three'
import { makeActor, type Actor, type Pose } from '../art/index.ts'
import type { HeroId, Look } from '../sim/types.ts'
import { daylight, release, shadowTexture, type Surface } from './surface.ts'
const tau = Math.PI * 2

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
  private pointer?: { id: number; x: number; start: number }
  private time = 0
  private strike = -10
  private dirty = true
  private onScreen = false
  private anchor: HTMLElement
  private observer: ResizeObserver
  private heroGroup = new T.Group()
  constructor(
    private surface: Surface,
    anchor: HTMLElement,
  ) {
    this.anchor = anchor
    daylight(this.scene, true)
    this.scene.add(this.dais.root, this.heroGroup)
    this.observer = new ResizeObserver(() => this.reframe())
    this.observer.observe(anchor)
    anchor.addEventListener('pointerdown', (e) => {
      this.pointer = { id: e.pointerId, x: e.clientX, start: e.clientX }
      this.throwSpeed = 0
      anchor.setPointerCapture(e.pointerId)
    })
    anchor.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointer?.id) return
      const delta = ((e.clientX - this.pointer.x) * 4) / anchor.clientWidth
      this.yaw += delta
      this.throwSpeed = delta * 26
      this.pointer.x = e.clientX
    })
    anchor.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId !== this.pointer?.id) return
      if (Math.abs(e.clientX - this.pointer.start) < 6) this.salute()
      this.pointer = undefined
    })
  }
  salute() {
    this.strike = this.time
  }
  rotate(radians: number) {
    this.throwSpeed = 0
    this.yaw += radians
  }
  show(id: HeroId, look: Look = {}) {
    this.onScreen = true
    this.dirty = true
    const stamp = [id, look.skin ?? 'classic', look.head, look.face, look.back].join('|')
    if (stamp === this.stamp) return
    const keepAngle = this.id === id && document.body.dataset.page === 'wardrobe'
    this.stamp = stamp
    this.actor?.dispose()
    this.id = id
    const actor = (this.actor = makeActor(id, look))
    this.heroGroup.add(actor.root)
    if (!keepAngle) this.yaw = id === 'sigma' ? -0.22 : 0.18
    this.throwSpeed = 0
    this.strike = -10
    for (let i = 0; i < 28; i++) actor.animate(1 / 30, this.pose())
    actor.root.updateMatrixWorld(true)
    const size = new T.Box3().setFromObject(actor.root, true).getSize(new T.Vector3())
    const factor = Math.min(2.7 / actor.height, 3.18 / Math.max(size.x, size.z * 0.94))
    // Curved tails extend past the idle figure’s right shoulder.
    actor.root.position.x =
      (
        { fish: -0.32, veil: -0.24, rooster: -0.12, dog: -0.12, mouse: 0.11 } as Partial<
          Record<HeroId, number>
        >
      )[id] ?? 0
    actor.root.scale.setScalar(factor)
  }
  hide() {
    this.onScreen = false
  }
  reframe() {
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
      // On portrait Home and Wardrobe the anchor contains the entire stage. The rim spans
      // 4.26 units and the tilted base projects ~1.84 units below the feet.
      // Draft and landscape still anchor the feet at the bottom.
      const page = document.body.dataset.page
      const fullStage = h > w && (page === 'home' || page === 'wardrobe')
      const px = fullStage ? Math.min(r.height / 5.1, r.width / 4.4) : Math.min(r.height / 2.7, r.width / 3.2)
      // A narrower pedestal leaves the flanking controls clear without
      // shrinking the figure or changing the camera angle on wide screens.
      this.dais.root.scale.setScalar(Number(getComputedStyle(this.anchor).getPropertyValue('--rim-scale')) || 1)
      const feet = fullStage ? r.top + r.height / 2 + 0.52 * px : r.bottom
      const row = feet - h * 0.5
      const col = r.left + r.width * 0.5 - w * 0.5
      const c = this.camera
      c.left = (-w * 0.5 - col) / px
      c.right = (w * 0.5 - col) / px
      c.top = (h * 0.5 + row) / px
      c.bottom = (-h * 0.5 + row) / px
      c.position.set(0, 2.83, 13)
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
    this.heroGroup.position.y = (pose.air ?? 0) * 0.33
    this.actor.animate(dt, pose)
    this.surface.gl.render(this.scene, this.camera)
  }
  dispose() {
    this.observer.disconnect()
    this.actor?.dispose()
    this.dais.dispose()
  }
}
