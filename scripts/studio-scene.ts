import * as T from 'three'
import { outfits } from '../src/meta/cosmetics.ts'
import { HERO_IDS, SKINS, type HeroId } from '../src/sim/types.ts'
import { makeActor, type Pose, type Actor } from '../src/art/index.ts'

const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
const scene = new T.Scene()
const sun = new T.DirectionalLight(0xffeed2, 2.04)
sun.position.set(-5, 8, 6)
const rim = new T.DirectionalLight(0xfff4d8, 1.16)
rim.position.set(4, 5, -6)
scene.add(sun, rim, new T.HemisphereLight(0xf4fbff, 0xffceae, 1.28))
const bitmap = (w: number, h: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')!
}
const pose = (id: HeroId, active: boolean): Pose => {
  if (active) {
    if (id === 'sigma') return { halt: 1 }
    if (id === 'rooster' || id === 'rabbit') return { stance: 'glide', air: 0.65, punch: 0.55 }
    if (id === 'little') return { speed: 5, air: 0.34, punch: 0.9 }
    if (id === 'mai') return { slot: 0, castAge: 0.2, speed: 4, punch: 0.8 }
    if (id === 'soy') return { slot: 1, castAge: 0.2, speed: 5, swing: 0.9 }
    if (id === 'egg') return { slam: 0.69, swing: 0.5 }
    return { punch: 0.85, speed: 2 }
  }
  return { stance: id === 'frog' ? 'ponder' : id === 'powder' ? 'proud' : 'walk' }
}
function render(actor: Actor, yaw: number, elevation: number, scale: number, cy: number, fit = false) {
  actor.root.rotation.y = yaw
  const camera = new T.OrthographicCamera(-scale / 2, scale / 2, scale / 2, -scale / 2, 0.1, 45)
  const theta = (elevation * Math.PI) / 180
  camera.position.set(0, cy + Math.sin(theta) * 12, Math.cos(theta) * 12)
  camera.lookAt(0, cy, 0)
  if (fit) {
    camera.updateMatrixWorld()
    actor.root.updateMatrixWorld(true)
    const box = new T.Box3(),
      p = new T.Vector3()
    actor.root.traverse((node) => {
      if (!(node instanceof T.Mesh)) return
      for (let i = 0; i < node.geometry.attributes.position.count; i++) {
        node.getVertexPosition(i, p)
        box.expandByPoint(p.applyMatrix4(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse))
      }
    })
    const size = box.getSize(p)
    const radius = Math.max(size.x, size.y) * 0.586
    const center = box.getCenter(p)
    camera.left = center.x - radius
    camera.right = center.x + radius
    camera.top = center.y + radius
    camera.bottom = center.y - radius
    camera.updateProjectionMatrix()
  }
  renderer.render(scene, camera)
  return renderer.domElement
}
function backdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  gradient.addColorStop(0, '#b5dadd')
  gradient.addColorStop(0.72, '#f5f5e7')
  gradient.addColorStop(1, '#bdd6d0')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)
}
function plate(id: HeroId) {
  const size = 300,
    ctx = bitmap(size * 6, size + 52)
  const actor = makeActor(id)
  scene.add(actor.root)
  const still = id === 'frog' ? 28 : id === 'cat' ? 12 : id === 'sigma' ? 6 : 40
  for (let i = 0; i < still; i++) actor.animate(1 / 30, pose(id, false))
  renderer.setSize(420, 420, false)
  const box = new T.Box3().setFromObject(actor.root, true),
    dims = box.getSize(new T.Vector3())
  const span = Math.max(dims.x, dims.y, dims.z) * 1.21
  const body = box.getCenter(new T.Vector3()).y
  const zoom =
    (
      {
        veil: 0.42,
        sigma: 0.877,
        frog: 0.64,
        powder: 0.72,
        cat: 1.147,
        dog: 0.77,
        mai: 0.733,
        bean: 1.06,
        rooster: 0.78,
        rabbit: 0.72,
        bottle: 0.81,
        mouse: 0.79,
        soy: 1.092,
        little: 1.06,
      } as Partial<Record<HeroId, number>>
    )[id] ?? 0.94
  const cy =
    (
      {
        veil: 0.89,
        sigma: 0.663,
        cat: 0.49,
        bean: 0.53,
        dog: 0.65,
        mai: 0.694,
        rooster: 0.64,
        rabbit: 0.58,
        bottle: 0.56,
        mouse: 0.58,
        tea: 0.58,
        fish: 0.61,
        soy: 0.501,
        little: 0.57,
      } as Partial<Record<HeroId, number>>
    )[id] ?? 0.71
  const faceCtx = bitmap(192, 192)
  const angle: Partial<Record<HeroId, number>> = { soy: 0.06, little: 0.14, cat: 0.3, sigma: -0.19 }
  const portrait = render(actor, angle[id] ?? -0.16, id === 'sigma' ? -1 : 7, actor.height * zoom, actor.height * cy)
  faceCtx.drawImage(portrait, 0, 0, 192, 192)
  const face = faceCtx.canvas.toDataURL('image/webp', 0.96)
  ctx.fillStyle = '#112e39'
  ctx.fillRect(0, 0, size * 6, size + 52)
  backdrop(ctx, size * 6, size)
  const views = ['Front', 'Three-quarter', 'Profile', 'Back', 'Action', 'Battle · 50°']
  views.forEach((label, i) => {
    const x = i * size
    if (i === 4) for (let j = 0; j < 12; j++) actor.animate(1 / 30, pose(id, true))
    if (i === 5) {
      actor.detail(true)
      for (let j = 0; j < 40; j++) actor.animate(1 / 30, { ...pose(id, false), battle: true })
    }
    ctx.drawImage(
      render(
        actor,
        [0, -0.68, Math.PI / 2, Math.PI, -0.62, 0.25][i],
        i === 5 ? 50 : 6,
        span * (i === 4 ? 1.28 : 1),
        body,
        true,
      ),
      x,
      0,
      size,
      size,
    )
    ctx.fillStyle = '#f9df9e'
    ctx.font = 'bold 17px sans-serif'
    ctx.fillText(i === 0 ? id.toUpperCase() + '  /  ' + label : label, x + 15, size + 32)
    ctx.fillStyle = '#27425633'
    ctx.fillRect(x, 0, 1, size + 52)
  })
  actor.dispose()
  return { plate: ctx.canvas.toDataURL(), face }
}
function lineup() {
  const w = 2250,
    h = 760,
    ctx = bitmap(w, h)
  renderer.setSize(430, 430, false)
  backdrop(ctx, w, h)
  const rows: HeroId[][] = [
    ['frog', 'powder', 'sigma', 'veil', 'dog', 'egg', 'fish', 'cat', 'mai'],
    ['mouse', 'rooster', 'rabbit', 'bean', 'soy', 'little', 'tea', 'trickster', 'bottle'],
  ]
  rows.forEach((row, i) =>
    row.forEach((id, index) => {
      const actor = makeActor(id)
      scene.add(actor.root)
      for (let j = 0; j < (id === 'frog' ? 28 : 40); j++) actor.animate(1 / 30, pose(id, false))
      const x = ((index + 0.5) * w) / row.length,
        y = 355 + 354 * i
      const d = 362
      const center = y - actor.height * 48
      ctx.fillStyle = '#133c4233'
      ctx.beginPath()
      ctx.ellipse(x, y, 72, 12, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.drawImage(render(actor, -0.13, 6, d / 96, actor.height / 2), x - d / 2, center - d / 2, d, d)
      ctx.font = 'bold 18px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#123443'
      ctx.fillText(id.toUpperCase(), x, y + 32)
      actor.dispose()
    }),
  )
  return ctx.canvas.toDataURL()
}
function fittings(id: HeroId) {
  const size = 300
  const ctx = bitmap(size * 4, size * 3)
  backdrop(ctx, size * 4, size * 3)
  const samples: Pose[] = [{speed:5.5}, {slot:0,castAge:0.13,punch:0.8}, {slot:1,castAge:0.17,speed:5,swing:0.8}, {slot:2,castAge:0.32,charge:0.8}]
  for (let i = 0; i < 12; i++) {
    const actor = makeActor(id, outfits[i % outfits.length].look)
    scene.add(actor.root)
    for (let j=0;j<40;j++) actor.animate(1/30, samples[i-8] ?? {})
    ctx.drawImage(render(actor, i===7?0:i%3===0?0.32:-0.32, 8, 2, 1, true), i%4*size,Math.floor(i/4)*size,size,size)
    actor.dispose()
  }
  return ctx.canvas.toDataURL()
}
function dyes(id: HeroId) {
  const size = 210, ctx = bitmap(size * SKINS.length, size * 2)
  backdrop(ctx, size * SKINS.length, size * 2)
  SKINS.forEach((skin, i) => {
    const actor = makeActor(id, { skin })
    scene.add(actor.root)
    for (const compact of [false, true]) {
      actor.detail(compact)
      for (let j = 0; j < 30; j++) actor.animate(1 / 30, { ...pose(id, compact), battle: compact })
      ctx.drawImage(render(actor, compact ? 0.35 : 0, 7, 2, 1, true), i * size, compact ? size : 0, size, size)
    }
    actor.dispose()
  })
  return ctx.canvas.toDataURL()
}
Object.assign(window, { family: { plate, lineup, fittings, dyes, ids: HERO_IDS } })
