import * as THREE from 'three'
import type { Circle, Unit } from '../../sim/types.ts'

// One texel per sheaf. A whole clump bends from the same root, including its
// tips and seed heads, irrespective of which LOD or shadow pass draws it.
const width = 128

export class Brush {
  private patches: (Circle & { start: number; end: number })[] = []
  private roots: number[] = []

  patch({ x, z, r }: Circle) {
    const start = this.roots.length / 2
    const patch = { x, z, r, start, end: start }
    this.patches.push(patch)
    return (x: number, z: number) => {
      this.roots.push(x, z)
      // Motion 0..1 belongs to ordinary wind. Each pair of whole numbers
      // above that reserves the interval [base, base + 1] for one sheaf.
      patch.end++
      return 2 * patch.end
    }
  }

  finish() {
    const roots = new Float32Array(this.roots)
    this.roots.length = 0
    const height = Math.max(1, Math.ceil(roots.length / (2 * width)))
    const data = new Uint8Array(width * height * 4)
    const texture = new THREE.DataTexture(data, width, height)
    texture.needsUpdate = true
    let occupied = false
    const update = (units?: readonly Unit[]) => {
      // Rebuild from current sight alone. In particular, clear the last
      // occupied frame immediately if a unit dies or vanishes into fog.
      if (occupied) data.fill(0)
      let active = false
      if (units) {
        for (let i = 0; i < units.length; i++) {
          const u = units[i]
          if (u.hp <= 0 || u.kind === 'tower' || u.kind === 'crystal') continue
          const reach = Math.min(1.65, u.r + 0.7)
          for (let j = 0; j < this.patches.length; j++) {
            const patch = this.patches[j]
            const x = patch.x - u.x,
              z = patch.z - u.z
            if (x * x + z * z > (patch.r + reach) ** 2) continue
            for (let k = patch.start; k < patch.end; k++) {
              const dx = roots[k * 2] - u.x,
                dz = roots[k * 2 + 1] - u.z
              const d2 = dx * dx + dz * dz
              if (d2 >= reach * reach) continue
              const d = Math.sqrt(d2)
              const t = Math.min(1, (1 - d / reach) * 1.5)
              const strength = Math.round(255 * t * t * (3 - 2 * t))
              const p = k * 4
              if (strength <= data[p + 2]) continue
              const scale = 127 / Math.max(d, 0.15)
              data[p] = Math.round(128 + dx * scale)
              data[p + 1] = Math.round(128 + dz * scale)
              data[p + 2] = strength
              active = true
            }
          }
        }
      }
      if (active || occupied) texture.needsUpdate = true
      occupied = active
    }
    return { texture, update }
  }
}

export function gardenMaterials(clock: { value: number }, texture: THREE.DataTexture) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.81,
  })
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  const bends = { value: texture }
  const move = (shader: Parameters<THREE.Material['onBeforeCompile']>[0]) => {
    shader.uniforms.gardenTime = clock
    shader.uniforms.gardenBends = bends
    shader.vertexShader =
      `uniform float gardenTime;
      uniform highp sampler2D gardenBends;
      attribute float motion;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        if (motion > 0.) {
          float weight = motion;
          float phase = .31 * position.x - .17 * position.z - 1.34 * gardenTime;
          float gust = smoothstep(.18, 1., sin(phase));
          float flutter = sin(dot(position.xz, vec2(2.6, 1.3)) - 3.15 * gardenTime + gust);
          if (motion >= 2.) {
            int id = int(motion * .5) - 1;
            weight -= float(2 * (id + 1));
            vec3 bend = texelFetch(gardenBends, ivec2(id % ${width}, id / ${width}), 0).rgb;
            vec2 away = (bend.rg * 255. - 128.) / 127.;
            transformed.xz += away * (.62 * weight * bend.b);
            transformed.y *= 1. - .66 * weight * bend.b;
            weight *= 1. - .8 * bend.b;
          }
          transformed.xz += weight * (vec2(.84, -.54) * (.046 + .18 * gust)
                            + vec2(.036, .049) * flutter);
        }`,
      )
  }
  depth.customProgramCacheKey = () => 'garden-depth-v2'
  depth.onBeforeCompile = move
  material.customProgramCacheKey = () => 'garden-standard-v2'
  material.onBeforeCompile = (shader) => {
    move(shader)
    shader.vertexShader =
      'varying vec2 fall;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        fall = vec2(-motion, position.x);
        #include <project_vertex>`,
      )
    shader.fragmentShader =
      'uniform float gardenTime; varying vec2 fall;\n' +
      shader.fragmentShader
        .replace(
          '#include <metalnessmap_fragment>',
          `
          #include <metalnessmap_fragment>
          // Pick out amber trims and lacquer in the shared stone batch.
          // Keep moving leaves and fabric matte, including golden ginkgo.
          if (fall.x == 0.) {
            vec3 paint = diffuseColor.rgb;
            float gilt = smoothstep(.18,.45,paint.r - paint.g) * smoothstep(.07,.26,paint.g - paint.b);
            float jade = smoothstep(.04,.15,min(paint.g,paint.b) - paint.r);
            float red = smoothstep(.14,.4,paint.r - 2.5 * paint.g);
            roughnessFactor = mix(roughnessFactor, .47, max(jade, red));
            roughnessFactor = mix(roughnessFactor, .39, gilt);
            metalnessFactor = mix(metalnessFactor, .55, gilt);
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
          if (fall.x > 0.) {
            // Long threads accelerate into a pale, churning impact.
            float bend = .042 * sin(fall.x * 1.68 + gardenTime * 1.46 + fall.y * 2.79);
            float strand = fall.y + bend;
            float fallPhase = 3.28 * sqrt(fall.x) - gardenTime * 4.68;
            float thread = sin(strand*15.3 + sin(strand*4.6) + .28*fallPhase);
            float wave = sin(fallPhase + sin(strand*4.36)*1.95);
            float foam = smoothstep(.52,1.28,.52*wave + .49*thread + .3*sin(strand*26. - fallPhase));
            outgoingLight = mix(outgoingLight, vec3(.85,1.,1.), .075 + .18*thread*thread + .41*foam);
          }
          #include <opaque_fragment>`,
        )
  }
  // Both terrain owners release the shared surface material exactly once.
  material.addEventListener('dispose', () => {
    depth.dispose()
    texture.dispose()
  })
  return { material, depth }
}
