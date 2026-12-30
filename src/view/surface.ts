import * as T from 'three'
import { clearActorCache } from '../art/index.ts'
import { highSky } from './sunlight.ts'
import { densePhone, RenderBudget, sceneRatio, shadowSize, type RenderTier } from './quality.ts'
import type { TerrainShadows } from './terrain/shadows.ts'

export type Quality = 'auto' | 'detail' | 'battery'

/** One WebGL context shared by the gallery, the wardrobe and the battlefield. */
export class Surface {
  readonly gl: T.WebGLRenderer
  private sky?: T.WebGLRenderTarget
  private lightProbe() {
    const raw = highSky()
    const filter = new T.PMREMGenerator(this.gl)
    try {
      const atlas = filter.fromEquirectangular(raw)
      atlas.texture.name = 'Jade valley reflection atlas'
      return atlas
    } finally {
      filter.dispose()
      raw.dispose()
    }
  }
  get environment() {
    return (this.sky ??= this.lightProbe()).texture
  }
  private setting: Quality = 'auto'
  private budget?: RenderBudget = new RenderBudget()
  private ratio = 0
  private fields = 0
  private measure = true
  private invalidate = () => {
    this.measure = true
  }
  private observer = new ResizeObserver(this.invalidate)
  private listeners = new AbortController()
  // Clients sharing this WebGL context must release their textures, programs
  // and event handlers before the renderer is torn down on page exit.
  get lifetime() {
    return this.listeners.signal
  }
  low = false
  phone = false
  revision = 0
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
    // A target loses its contents on context loss. Regenerate it the
    // next time a battlefield needs reflections.
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        this.sky?.dispose()
        this.sky = undefined
      },
      { signal },
    )
    const refresh = () => { this.revision++ }
    canvas.addEventListener('webglcontextrestored', refresh, { signal })
    window.addEventListener('pageshow', refresh, { signal })
    document.addEventListener('visibilitychange', refresh, { signal })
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
    if (this.listeners.signal.aborted) return
    this.listeners.abort()
    this.sky?.dispose()
    this.sky = undefined
    clearActorCache()
    this.observer.disconnect()
    this.gl.dispose()
    // r188 keeps the renderer-owned depth and filtering programs after
    // dispose(). This is the end of this canvas's lifetime, never a match
    // switch or a bfcache pause. Release their actual WebGL handles too.
    const programs = this.gl.info.programs
    if (programs?.length) {
      this.gl.getContext().useProgram(null)
      while (programs.length) programs.pop()!.destroy()
    }
  }
  get battery() {
    return this.setting === 'battery'
  }
  get detail() {
    return this.setting === 'detail'
  }
  get adaptive() {
    return this.setting === 'auto'
  }
  get tier(): RenderTier {
    return this.low ? 2 : (this.budget?.tier ?? 0)
  }
  // A replay may acquire the field before its predecessor is disposed. Only
  // the final release hands the transparent Retina canvas back to the studio.
  enterBattle() {
    if (++this.fields !== 1) return
    this.gl.setClearColor(0x0c3741, 1)
    this.size()
  }
  leaveBattle() {
    if (--this.fields !== 0) return
    this.gl.setClearColor(0, 0)
    this.size()
  }
  quality(q: Quality) {
    this.revision++
    this.setting = q
    this.low = q === 'battery'
    this.budget = q === 'auto' ? new RenderBudget() : undefined
    this.size()
  }
  sample(dt: number, workMs: number, cap: 30 | 60 = 60) {
    if (!this.budget) return
    this.budget.sample(dt, workMs, cap)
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
    this.phone = densePhone(w, h, devicePixelRatio)
    const battle = this.fields > 0
    // Preserve Auto's pacing history for a rematch without applying the
    // previous fight's downshift to the transparent gallery.
    const tier = !battle && this.adaptive ? 0 : this.tier
    const d = sceneRatio(w, h, devicePixelRatio, tier, this.detail, battle)
    if (this.width === w && this.height === h && Math.abs(this.ratio - d) < 0.01) return false
    this.width = w
    this.height = h
    this.ratio = d
    this.revision++
    this.gl.setDrawingBufferSize(w, h, d)
    return true
  }
}

/** The gallery, broadcast and player share one renderer. Keep lighting state local to this draw. */
export class BattleShadows {
  private reusable = false
  private readonly center = new T.Vector3()
  private right = 0
  private top = 0
  private readonly casters: number[] = []
  private count = 0

  invalidate() {
    this.reusable = false
  }

  // Compare exactly the bodies submitted this frame. Replacing a hero with
  // another while leaving the count unchanged must also erase the old shadow.
  caster(id: number) {
    if (this.casters[this.count] !== id) {
      this.invalidate()
      this.casters[this.count] = id
    }
    this.count++
  }

  // Submit all field variants together so WebGL can link them in parallel
  // while the private upload stage builds the first roster. compileAsync
  // captures the lighting state synchronously, then polls readiness.
  prepare(gl: T.WebGLRenderer, sun: T.DirectionalLight, scene: T.Scene, camera: T.Camera) {
    const { enabled, type } = gl.shadowMap
    const { toneMapping } = gl
    const { castShadow } = sun
    gl.shadowMap.enabled = sun.castShadow = true
    gl.shadowMap.type = T.PCFShadowMap
    gl.toneMapping = T.ACESFilmicToneMapping
    try {
      return gl.compileAsync(scene, camera)
    } finally {
      sun.castShadow = castShadow
      gl.shadowMap.enabled = enabled
      gl.shadowMap.type = type
      gl.toneMapping = toneMapping
    }
  }

  render(
    surface: Surface,
    sun: T.DirectionalLight,
    scene: T.Scene,
    camera: T.Camera,
    staging = false,
    landscape?: Pick<TerrainShadows, 'update'>,
  ) {
    const { gl, tier } = surface
    const shadow = sun.shadow
    // Keep one PCF light signature for every tier. A disabled pass keeps the
    // last target, writes nothing and projects every receiver outside the
    // shadow frustum, skipping even the filter samples. Three restores the
    // matrix on the next depth pass and resizes the target if needed.
    const size = staging ? 16 : shadowSize(tier, surface.detail, surface.phone)
    // Keep the previous sampling matrix paired with its texture for one
    // frame only. Half a metre in a frame is a fast peek, well inside the
    // one-metre border around the snapped view. Zoom and cuts draw now.
    const view = shadow.camera
    const reuse =
      this.reusable &&
      surface.adaptive &&
      !staging &&
      this.count === this.casters.length &&
      shadow.map?.width === size &&
      this.right === view.right &&
      this.top === view.top &&
      this.center.distanceToSquared(sun.target.position) < 0.25
    this.casters.length = this.count
    this.count = 0
    this.reusable = false
    if (size) {
      shadow.mapSize.set(size, size)
      if (!reuse) landscape?.update(size)
    } else {
      // A Battery start has no previous map. Give the sampler an owned
      // 1px target so Three's global fallback cannot outlive this surface.
      // The first real sun pass will resize it in place.
      if (!shadow.map) {
        const depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType)
        depthTexture.compareFunction = T.LessEqualCompare
        depthTexture.minFilter = depthTexture.magFilter = T.LinearFilter
        const target = new T.WebGLRenderTarget(1, 1, { depthTexture })
        gl.initRenderTarget(target)
        shadow.map = target
      }
      shadow.matrix.set(0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 1)
    }
    sun.castShadow = true
    const map = gl.shadowMap
    const { enabled, type, autoUpdate, needsUpdate } = map
    map.enabled = true
    // r188 implements the soft PCF kernel here, with radius set on the sun.
    map.type = T.PCFShadowMap
    map.autoUpdate = false
    map.needsUpdate = size > 0 && !reuse
    const { toneMapping, toneMappingExposure } = gl
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 0.91
    try {
      // Compile includes off-axis meshes. Rendering also binds skinning
      // textures, VAOs, instanced poses and the custom depth programs.
      if (staging) gl.compile(scene, camera)
      gl.render(scene, camera)
      if (size && !reuse && !staging && surface.adaptive) {
        this.center.copy(sun.target.position)
        this.right = view.right
        this.top = view.top
        this.reusable = true
      }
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
  const sun = stage ? new T.DirectionalLight(0xffefd5, 2.06) : new T.DirectionalLight(0xffebcb, 2.69)
  sun.position.set(-8, 15, 6)
  const rim = stage ? new T.DirectionalLight(0xfff3d8, 1.18) : new T.DirectionalLight(0xfff0c7, 1.03)
  rim.position.set(4, 4, -6)
  const sky = stage
    ? new T.HemisphereLight(0xf3fbff, 0xffdec3, 1.31)
    : new T.HemisphereLight(0xc7e6ff, 0xdbba9b, 1.12)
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
