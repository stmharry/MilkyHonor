import * as T from 'three'

// Linear HDR radiance for reflections only. The gallery camera faces the
// actor from +Z. Leave a dark band between the windows and the warm floor
// so curved metal has a readable edge even as the actor turns.
function studioSky(key: T.Vector3) {
  const width = 256,
    height = 128
  const pixels = new Uint16Array(width * height * 4)
  const { smoothstep } = T.MathUtils
  const { toHalfFloat } = T.DataUtils
  for (let row = 0; row < height; row++) {
    const elevation = Math.PI * ((row + 0.5) / height - 0.5)
    const y = Math.sin(elevation),
      radius = Math.cos(elevation)
    const floor = smoothstep(-y, 0.38, 0.86)
    const sky = smoothstep(y, -0.13, 0.44)
    for (let col = 0; col < width; col++) {
      const angle = 2 * Math.PI * ((col + 0.5) / width - 0.5)
      const x = radius * Math.cos(angle),
        z = radius * Math.sin(angle)
      const sun = Math.max(0, x * key.x + y * key.y + z * key.z)
      const glow = 5 * sun ** 60 + 0.8 * sun ** 7
      // Rectangular overhead diffuser, offset toward the front of the stage.
      const edge = Math.max(Math.abs(x + 0.12) * 1.95, Math.abs(z - 0.27) * 3.7)
      const box = 3.4 * smoothstep(y - edge, -0.18, 0.15)
      const horizon = 1 - smoothstep(Math.abs(y - 0.15 - x * 0.07), 0.045, 0.24)
      const fill = horizon * (1.3 + x * 0.8)
      const i = (row * width + col) * 4
      pixels[i] = toHalfFloat(0.065 + 0.39 * floor + 0.45 * sky + glow + box + 0.72 * fill)
      pixels[i + 1] = toHalfFloat(0.055 + 0.31 * floor + 0.52 * sky + 0.82 * glow + 0.97 * box + 0.91 * fill)
      pixels[i + 2] = toHalfFloat(0.05 + 0.24 * floor + 0.65 * sky + 0.55 * glow + 0.9 * box + 1.15 * fill)
      pixels[i + 3] = toHalfFloat(1)
    }
  }
  const map = new T.DataTexture(pixels, width, height, T.RGBAFormat, T.HalfFloatType)
  map.mapping = T.EquirectangularReflectionMapping
  map.colorSpace = T.LinearSRGBColorSpace
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

function reflections(renderer: T.WebGLRenderer, key: T.Vector3) {
  const { extensions, debug } = renderer
  if (!extensions.has('EXT_color_buffer_float') && !extensions.has('EXT_color_buffer_half_float')) return

  const target = renderer.getRenderTarget()
  const face = renderer.getActiveCubeFace()
  const mip = renderer.getActiveMipmapLevel()
  const xr = renderer.xr.enabled
  const { checkShaderErrors, onShaderError } = debug
  const filter = new T.PMREMGenerator(renderer)
  const sky = studioSky(key)
  let failed = false
  try {
    // Three reports link failures by callback and can still return a target.
    debug.checkShaderErrors = true
    debug.onShaderError = (gl, program, vertex, fragment) => {
      failed = true
      if (onShaderError) onShaderError(gl, program, vertex, fragment)
      else
        console.error(
          'Studio PMREM shader failed',
          gl.getProgramInfoLog(program),
          gl.getShaderInfoLog(vertex),
          gl.getShaderInfoLog(fragment),
        )
    }
    const atlas = filter.fromEquirectangular(sky)
    if (failed) {
      atlas.dispose()
      return
    }
    atlas.texture.name = 'Showcase reflections'
    return atlas
  } catch (error) {
    // A throw during a cube face draw bypasses CubeCamera's restoration.
    // The filter owns the source cube, but not its partially drawn output.
    const partial = renderer.getRenderTarget()
    renderer.xr.enabled = xr
    renderer.setRenderTarget(target, face, mip)
    if (partial !== target && partial?.texture.isPMREMTexture) partial.dispose()
    console.warn('Showcase reflections unavailable', error)
  } finally {
    debug.checkShaderErrors = checkShaderErrors
    debug.onShaderError = onShaderError
    filter.dispose()
    sky.dispose()
  }
}

/** Install once per showcase context. The shared surface keeps its own exposure. */
export function lightStudio(scene: T.Scene, renderer: T.WebGLRenderer): () => void {
  const key = new T.DirectionalLight(0xffefd6, 1.58)
  key.position.set(-8, 14, 6)
  const fill = new T.DirectionalLight(0xc9e4ff, 0.34)
  fill.position.set(8, 2, 4)
  const rim = new T.DirectionalLight(0xfff4df, 0.86)
  rim.position.set(5, 4, -7)
  const previous = scene.environment
  const intensity = scene.environmentIntensity
  const atlas = reflections(renderer, key.position.clone().normalize())
  const bounce = new T.HemisphereLight(atlas ? 0xb4c7e3 : 0xe7f4ff, 0xffdfc5, atlas ? 0.76 : 1.34)
  scene.add(key, fill, rim, bounce)
  if (atlas) {
    scene.environment = atlas.texture
    scene.environmentIntensity = 0.31
  }

  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    scene.remove(key, fill, rim, bounce)
    if (atlas && scene.environment === atlas.texture) {
      scene.environment = previous
      scene.environmentIntensity = intensity
    }
    atlas?.dispose()
  }
}
