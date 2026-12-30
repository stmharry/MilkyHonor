import * as T from 'three'
import { daylight } from '../surface.ts'
import { Strip } from './strips.ts'

const shadowLayer = 1
type Scenery = {
  strips: Strip[]
  ridges?: Strip[]
  floor: number
  frustum: T.Frustum
  separateDepth: boolean
}

// The cached sun view has a border of 1/8 of the live view on each edge.
// As aimSun snaps in light space, panning is an integer crop with a single
// depth offset. The result goes through exactly the same PCF test as actors.
export class TerrainShadows {
  private readonly still = new T.Scene()
  private readonly live = new T.Group()
  private readonly moving: Strip[] = []
  private readonly rigid: Strip[] = []
  private readonly camera = new T.OrthographicCamera()
  private readonly clip = new T.Matrix4()
  private readonly frustum = new T.Frustum()
  private readonly shift = new T.Vector3()
  private readonly depth = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false })
  private readonly peaks = new T.MeshDepthMaterial({ side: T.BackSide, colorWrite: false })
  private readonly copy = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false })
  private readonly screen = new T.BufferGeometry()
  private readonly target = new T.WebGLRenderTarget(1, 1, {
    format: T.RedFormat,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  private valid = false
  private invalidate = () => {
    this.valid = false
  }

  constructor(
    private gl: T.WebGLRenderer,
    private scenery: Scenery,
    private root: T.Group,
    private sun: T.DirectionalLight,
  ) {
    const map = this.target.depthTexture!
    map.name = 'Terrain sun depth'
    map.minFilter = map.magFilter = T.NearestFilter
    const shift = { value: this.shift }
    this.copy.customProgramCacheKey = () => 'terrain-depth-crop-v1'
    this.copy.onBeforeCompile = (shader) => {
      shader.uniforms.cachedSun = { value: map }
      shader.uniforms.crop = shift
      shader.vertexShader = 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }'
      shader.fragmentShader = `
        uniform highp sampler2D cachedSun;
        uniform highp vec3 crop;
        void main() {
          float d = texelFetch(cachedSun, ivec2(gl_FragCoord.xy) + ivec2(crop.xy), 0).r;
          gl_FragDepth = d == 1. ? 1. : clamp(d + crop.z, 0., 1.);
          gl_FragColor = vec4(1.);
        }`
    }
    // A shadow-only triangle merges the two depths without changing any
    // receiver, the shared canvas, or the WebGL renderer's internal state.
    this.screen.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    const fill = new T.Mesh(this.screen, this.copy)
    fill.name = 'Terrain shadow crop'
    fill.customDepthMaterial = this.copy
    fill.castShadow = true
    fill.frustumCulled = false
    fill.layers.set(shadowLayer)
    this.live.add(fill)
    scenery.separateDepth = true
    for (const strip of scenery.strips) {
      const { moving, rigid } = strip.shadows(this.depth)
      if (moving) {
        this.moving.push(moving)
        moving.mesh.layers.set(shadowLayer)
        this.live.add(moving.mesh)
      }
      if (rigid) {
        this.rigid.push(rigid)
        this.still.add(rigid.mesh)
      }
    }
    // ARAM's rigid cliffs use the normal front-side surface, hence a
    // back-side depth pass. Animated silk stays with the live casters.
    for (const { mesh, blocks } of scenery.ridges ?? []) {
      const rock = new T.BufferGeometry()
      rock.setIndex(mesh.geometry.index)
      rock.setAttribute('position', mesh.geometry.attributes.position)
      const cliff = new Strip(rock, blocks, this.peaks)
      this.rigid.push(cliff)
      this.still.add(cliff.mesh)
      mesh.castShadow = false
    }
    sun.shadow.camera.layers.enable(shadowLayer)
    root.add(this.live)
    gl.domElement.addEventListener('webglcontextlost', this.invalidate)
  }

  // A cold Battery match has no sun pass to compile these programs. Draw
  // depth into two 1px targets during loading. The crop reads the first
  // target, so it must never be bound for writing during the second draw.
  warm() {
    const { gl, camera } = this
    const staged = new T.Scene()
    const seen = new Set<T.Material>()
    this.root.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh) || !mesh.castShadow) return
      const depth = mesh.customDepthMaterial
      if (!depth || seen.has(depth)) return
      seen.add(depth)
      const proxy = new T.Mesh(mesh.geometry, depth)
      proxy.frustumCulled = false
      staged.add(proxy)
    })
    // Three keys even custom depth programs by the active lights. Static
    // strips use an unlit scene, while moving casters use the field lights
    // without fog. Keep the actual field and its sun target untouched.
    daylight(staged).castShadow = true
    const scratch = new T.WebGLRenderTarget(1, 1)
    const previous = gl.getRenderTarget()
    const map = gl.shadowMap
    const { enabled, type, autoUpdate, needsUpdate } = map
    try {
      gl.setRenderTarget(this.target)
      gl.render(this.still, camera)
      gl.setRenderTarget(scratch)
      map.enabled = true
      map.type = T.PCFShadowMap
      map.autoUpdate = map.needsUpdate = false
      gl.render(staged, camera)
    } finally {
      map.enabled = enabled
      map.type = type
      map.autoUpdate = autoUpdate
      map.needsUpdate = needsUpdate
      gl.setRenderTarget(previous)
      scratch.dispose()
    }
  }

  update(size: number) {
    const { sun, camera, shift, gl, target, scenery } = this
    for (let i = 0; i < this.moving.length; i++) this.moving[i].trim(scenery.frustum, false, scenery.floor)
    const view = sun.shadow.camera
    const margin = size / 8
    const extent = size + 2 * margin
    const w = view.right * 1.25,
      h = view.top * 1.25
    if (
      this.valid &&
      extent === target.width &&
      camera.right === w &&
      camera.top === h &&
      camera.far === view.far
    ) {
      shift.copy(sun.position).applyMatrix4(camera.matrixWorldInverse)
      shift.x = margin + Math.round((shift.x * size) / (2 * view.right))
      shift.y = margin + Math.round((shift.y * size) / (2 * view.top))
      shift.z /= camera.far - camera.near
      if (shift.x >= 0 && shift.y >= 0 && shift.x <= 2 * margin && shift.y <= 2 * margin) return
    }
    this.valid = false
    camera.position.copy(sun.position)
    camera.lookAt(sun.target.position)
    camera.near = view.near
    camera.far = view.far
    camera.left = -w
    camera.right = w
    camera.bottom = -h
    camera.top = h
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    for (let i = 0; i < this.rigid.length; i++) this.rigid[i].trim(this.frustum, false)
    target.setSize(extent, extent)
    const previous = gl.getRenderTarget()
    try {
      gl.setRenderTarget(target)
      gl.render(this.still, camera)
      shift.set(margin, margin, 0)
      this.valid = true
    } finally {
      gl.setRenderTarget(previous)
    }
  }

  dispose() {
    this.gl.domElement.removeEventListener('webglcontextlost', this.invalidate)
    this.live.removeFromParent()
    for (const strip of this.moving) strip.mesh.geometry.dispose()
    for (const strip of this.rigid) strip.mesh.geometry.dispose()
    this.screen.dispose()
    this.depth.dispose()
    this.peaks.dispose()
    this.copy.dispose()
    this.target.dispose()
  }
}
