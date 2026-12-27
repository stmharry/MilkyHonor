import * as T from 'three'
import { BattleShadows, daylight, type Surface } from './surface.ts'

/**
 * A private rigging stage, never part of Battle.scene. A framebuffer target
 * normally selects a different color transform in Three, so warm the actual
 * display variants with a zero-area viewport and no colour/depth clear.
 * The little studio light has its own depth target and never writes to the
 * field's shadow map. No frame coordinates or names enter this scene.
 */
export class UploadStage {
  readonly scene = new T.Scene()
  private readonly camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.01, 110)
  private readonly sunlight = daylight(this.scene)
  private readonly pass = new BattleShadows()
  private readonly viewport = new T.Vector4()
  private readonly scissor = new T.Vector4()
  private readonly models = new T.Group()

  constructor(
    private surface: Surface,
    source: T.Scene,
  ) {
    this.scene.environment = source.environment
    this.scene.environmentIntensity = source.environmentIntensity
    this.scene.fog = source.fog
    this.scene.add(this.sunlight.target, this.models)
    this.camera.position.set(0, 9, 12)
    this.camera.lookAt(0, 1, 0)
    const c = this.sunlight.shadow.camera
    c.top = c.right = 10
    c.bottom = c.left = -10
    c.updateProjectionMatrix()
  }

  draw(...models: T.Object3D[]) {
    const { gl } = this.surface
    const clear = gl.autoClear,
      clip = gl.getScissorTest()
    gl.getViewport(this.viewport)
    gl.getScissor(this.scissor)
    try {
      for (const model of models) {
        if (model.parent) throw new Error('Only unattached prototypes can use the upload stage')
        this.models.add(model)
      }
      gl.autoClear = false
      gl.setViewport(0, 0, 0, 0)
      gl.setScissor(0, 0, 0, 0)
      gl.setScissorTest(true)
      this.pass.render(this.surface, this.sunlight, this.scene, this.camera, true)
    } finally {
      this.models.clear()
      gl.setScissorTest(clip)
      gl.setScissor(this.scissor)
      gl.setViewport(this.viewport)
      gl.autoClear = clear
    }
  }

  dispose() {
    this.sunlight.shadow.dispose()
    this.scene.clear()
  }
}
