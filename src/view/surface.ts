import * as T from 'three'
import { RenderBudget, sceneRatio, shadowSize, type RenderTier } from './quality.ts'

export type Quality = 'auto' | 'detail' | 'battery'

/** One WebGL context shared by the gallery, the wardrobe and the battlefield. */
export class Surface {
  readonly gl: T.WebGLRenderer
  private setting: Quality = 'auto'
  private budget?: RenderBudget = new RenderBudget()
  private ratio = 0
  private measure = true
  private invalidate = () => {
    this.measure = true
  }
  private observer = new ResizeObserver(this.invalidate)
  private listeners = new AbortController()
  low = false
  width = 0
  height = 0
  constructor(canvas: HTMLCanvasElement) {
    this.gl = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.gl.setClearColor(0x000000, 0)
    const { signal } = this.listeners
    this.observer.observe(canvas)
    window.addEventListener('resize', this.invalidate, { signal })
    window.addEventListener('orientationchange', this.invalidate, { signal })
    window.visualViewport?.addEventListener('resize', this.invalidate, { signal })
    window.addEventListener(
      'pagehide',
      (event) => {
        if (!event.persisted) this.dispose()
      },
      { signal },
    )
    this.size()
  }
  dispose() {
    this.listeners.abort()
    this.observer.disconnect()
    this.gl.dispose()
  }
  get detail() {
    return this.setting === 'detail'
  }
  get tier(): RenderTier {
    return this.low ? 2 : (this.budget?.tier ?? 0)
  }
  get compact() {
    return this.low || (!this.detail && Math.min(this.width, this.height) <= 540)
  }
  quality(q: Quality) {
    this.setting = q
    this.low = q === 'battery'
    this.budget = q === 'auto' ? new RenderBudget() : undefined
    this.size()
  }
  sample(dt: number, workMs: number) {
    if (!this.budget) return
    this.budget.sample(dt, workMs)
    this.low = this.budget.tier === 2
  }
  size() {
    // Called on every frame for adaptive quality. Only read layout after a
    // resize, including when iOS expands the canvas after standalone launch.
    let w = this.width,
      h = this.height
    if (this.measure) {
      w = Math.max(innerWidth, this.gl.domElement.clientWidth)
      h = Math.max(innerHeight, this.gl.domElement.clientHeight)
      this.measure = false
    }
    const d = sceneRatio(w, h, devicePixelRatio, this.tier, this.detail)
    if (this.width === w && this.height === h && Math.abs(this.ratio - d) < 0.01) return false
    this.width = w
    this.height = h
    this.ratio = d
    this.gl.setDrawingBufferSize(w, h, d)
    return true
  }
}

/** The gallery, broadcast and player share one renderer. Keep lighting state local to this draw. */
export class BattleShadows {
  private skip = false
  render(surface: Surface, sun: T.DirectionalLight, scene: T.Scene, camera: T.Camera, changed: boolean) {
    const { gl, low, compact, detail, tier } = surface
    const shadow = sun.shadow
    const size = shadowSize(tier, compact)
    if (low ? shadow.map !== null : shadow.mapSize.width !== size) {
      shadow.dispose()
      shadow.map = null
      if (size) shadow.mapSize.set(size, size)
      changed = true
    }
    const refresh = !low && (detail || changed || !this.skip)
    this.skip = refresh && !detail
    sun.castShadow = !low
    const map = gl.shadowMap
    const { enabled, type, autoUpdate, needsUpdate } = map
    map.enabled = !low
    map.type = T.PCFShadowMap
    map.autoUpdate = false
    map.needsUpdate = refresh
    const { toneMapping, toneMappingExposure } = gl
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 0.97
    try {
      gl.render(scene, camera)
    } finally {
      gl.toneMapping = toneMapping
      gl.toneMappingExposure = toneMappingExposure
      map.enabled = enabled
      map.type = type
      map.autoUpdate = autoUpdate
      map.needsUpdate = needsUpdate
    }
  }
}

export function daylight(scene: T.Scene, stage = false) {
  // Balance the warm key with skylight so horizontal limestone stays near
  // neutral. The cooler rim separates silhouettes from the shaded banks.
  const sun = stage ? new T.DirectionalLight(0xffefd5, 2.06) : new T.DirectionalLight(0xffebcb, 2.52)
  sun.position.set(-8, 15, 6)
  const rim = stage ? new T.DirectionalLight(0xfff3d8, 1.18) : new T.DirectionalLight(0xddf7ff, 0.7)
  rim.position.set(4, 4, -6)
  const sky = stage
    ? new T.HemisphereLight(0xf3fbff, 0xffdec3, 1.31)
    : new T.HemisphereLight(0xd8f3ff, 0xc9b9ab, 1.47)
  scene.add(sun, rim, sky)
  return sun
}
export function shadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 64)
  for (const [a, b] of [
    [0, 0.82],
    [0.48, 0.65],
    [0.77, 0.26],
    [1, 0],
  ])
    g.addColorStop(a, 'rgba(14,32,40,' + b + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  return t
}
export function release(root: T.Object3D) {
  const geo = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>()
  root.traverse((node) => {
    if (node instanceof T.Mesh || node instanceof T.Points || node instanceof T.Line) {
      geo.add(node.geometry)
      for (const m of [node.material].flat()) materials.add(m)
    }
  })
  for (const g of geo) g.dispose()
  for (const m of materials) m.dispose()
  root.removeFromParent()
  root.clear()
}
