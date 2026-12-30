import * as T from 'three'
import { inBrush, visible } from '../sim/maps.ts'
import type { Arena, Frame, Unit } from '../sim/types.ts'
import { shadowSize, type RenderTier } from './quality.ts'

// Project the whole view onto two axes of the sun, rather than sizing a
// fixed square around the player. Round the target in LIGHT space, so the
// shadow texels stay on the same stones through a smooth camera pan.
const key = new T.Vector3(-23, 37, 15).normalize()
const east = new T.Vector3(key.z, 0, -key.x).normalize()
const north = new T.Vector3().crossVectors(key, east)
const snap = (n: number, width: number, pixels: number) => (Math.round((n * pixels) / width) * width) / pixels

export function aimSun(
  sun: T.DirectionalLight,
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  tier: RenderTier,
  detail = false,
  phone = false,
) {
  const size = shadowSize(tier, detail, phone)
  const target = sun.target.position.set(x, 0, z)
  if (size) {
    // The visible floor fixes the footprint. Leave room for the elevated
    // shoulders of nearby trees and for the filter at the receiver edges.
    const w = Math.ceil(Math.abs(east.x) * halfX + Math.abs(east.z) * halfZ + 1)
    const h = Math.ceil(Math.abs(north.x) * halfX + Math.abs(north.z) * halfZ + 2.5)
    const u = target.dot(east),
      v = target.dot(north)
    target.addScaledVector(east, snap(u, 2 * w, size) - u)
    target.addScaledVector(north, snap(v, 2 * h, size) - v)
    const c = sun.shadow.camera
    const reach = Math.max(52, Math.ceil(Math.abs(key.x) * halfX + Math.abs(key.z) * halfZ + 24))
    if (w !== c.right || h !== c.top || c.far !== 2 * reach) {
      c.left = -w
      c.right = w
      c.bottom = -h
      c.top = h
      c.near = 0.5
      c.far = 2 * reach
      c.updateProjectionMatrix()
    }
    sun.position.copy(target).addScaledVector(key, reach)
    // Bias is in world metres for normalBias and normalized depth for bias.
    // Tie it to the texel size, including a distant spectator camera.
    const texel = (2 * Math.max(w, h)) / size
    sun.shadow.radius = detail ? 2.05 * (size / 2048) : 1.14
    sun.shadow.normalBias = Math.min(0.055, 0.73 * texel)
    sun.shadow.bias = (-0.25 * texel) / c.far
  } else sun.position.copy(target).addScaledVector(key, 52)
}

// A painted studio sky, not a screenshot of the field. The wide break in
// the clouds and two small bright banks reflect along the edges of brass
// and glazed tile. Three convolves this small HDR map for each roughness.
export function highSky() {
  const w = 128,
    h = 64
  const pixels = new Uint16Array(w * h * 4)
  const sea = new T.Color(0x416265),
    horizon = new T.Color(0xfff2d7),
    zenith = new T.Color(0x639ad1)
  const sky = new T.Color()
  for (let y = 0; y < h; y++) {
    const phi = Math.PI * ((y + 0.5) / h - 0.5)
    const dy = Math.sin(phi)
    for (let x = 0; x < w; x++) {
      const theta = 2 * Math.PI * ((x + 0.5) / w - 0.5)
      const dx = Math.cos(theta) * Math.cos(phi),
        dz = Math.sin(theta) * Math.cos(phi)
      const light = Math.max(0, dx * key.x + dy * key.y + dz * key.z)
      const cloud = Math.max(0, 1 - Math.abs(dy - 0.26 - 0.075 * Math.sin(4 * theta)) * 5.6)
      const sun = 3.7 * light ** 62 + 0.64 * light ** 8
      sky.copy(horizon).lerp(dy < 0 ? sea : zenith, Math.min(1, Math.abs(dy) ** 0.58))
      sky.r += sun + 0.44 * cloud
      sky.g += 0.88 * sun + 0.53 * cloud
      sky.b += 0.63 * sun + 0.68 * cloud
      const i = 4 * (x + y * w)
      pixels[i] = T.DataUtils.toHalfFloat(sky.r)
      pixels[i + 1] = T.DataUtils.toHalfFloat(sky.g)
      pixels[i + 2] = T.DataUtils.toHalfFloat(sky.b)
      pixels[i + 3] = T.DataUtils.toHalfFloat(1)
    }
  }
  const texture = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.HalfFloatType)
  texture.mapping = T.EquirectangularReflectionMapping
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  texture.name = 'Jade valley skylight'
  return texture
}

// Only public buffs, attacks and opponents that the player can actually
// see may break the brush treatment. Never ask a hidden observer for sight.
export function inCover(arena: Arena, f: Frame, u: Unit, side: 0 | 1 | 'full') {
  return (
    u.hp > 0 &&
    u.team !== 2 &&
    (u.team === side || side === 'full') &&
    f.time - u.lastAttackAt >= 1 &&
    (u.buffs.reveal?.until ?? 0) <= f.time &&
    inBrush(arena, u) >= 0 &&
    !visible(arena, f, u.team === 0 ? 1 : 0, u)
  )
}

export type Coat = { value: number }
/** One permanent shader variant for sun and cover. The gallery keeps its
 * original colour response. Every body has its own concealment uniform. */
export function enamelBody(root: T.Object3D): Coat {
  const cover = { value: 0 }
  root.traverse((m) => {
    if (!(m instanceof T.SkinnedMesh) || !(m.material instanceof T.MeshStandardMaterial)) return
    const mat = m.material
    const base = mat.onBeforeCompile
    const key = mat.customProgramCacheKey()
    mat.customProgramCacheKey = () => key + '-field'
    mat.transparent = true
    mat.forceSinglePass = true
    mat.onBeforeCompile = function (shader, renderer) {
      base.call(this, shader, renderer)
      shader.uniforms.leafShade = cover
      shader.vertexShader =
        'varying vec3 glazePoint;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
        glazePoint=transformed;
        #include <project_vertex>`,
        )
      shader.fragmentShader =
        'uniform float leafShade;\nvarying vec3 glazePoint;\n' +
        shader.fragmentShader
          .replace(
            '#include <opaque_fragment>',
            `
          vec3 enamel=diffuseColor.rgb;
          float lightness=max(max(enamel.r,enamel.g),enamel.b);
          float milkyRim=pow(max(0.,1.-abs(dot(normalize(vViewPosition),normal))),2.6);
          float litRim=smoothstep(-.45,.66,dot(normal,normalize(vec3(.63,.77,.08))));
          float coat=smoothstep(.08,.67,lightness);
          vec3 shimmer=vec3(1.,.84,.49);
          // A broad key is tied to the camera, like a softbox on a stage.
          // It reveals the sculpt from either spawn. Keep the world's sun
          // for the actual cast and contact shadows.
          float form=smoothstep(-.52,.88,dot(normal,normalize(vec3(-.6,.74,.41))));
          float glint=pow(max(0.,dot(normal,normalize(vec3(-.39,.58,.76)))),33.);
          vec3 milkyGlaze=mix(vec3(.72,.58,.5),vec3(1.51,1.4,1.28),form);
          outgoingLight *= mix(vec3(1.),milkyGlaze,coat);
          outgoingLight += milkyRim*coat*(.06+.62*litRim)*shimmer;
          outgoingLight += .126*enamel*vec3(1.13,.85,.65)*form;
          outgoingLight += .25*glint*shimmer*coat;
          if (leafShade>.0){
            float leaf=sin(dot(glazePoint,vec3(9.,6.,-7.)))+sin(dot(glazePoint,vec3(6.,-11.,11.)));
            float fleck=smoothstep(.42,1.75,leaf);
            vec3 shade=outgoingLight*mix(vec3(.39,.68,.6),vec3(.67,.88,.75),fleck);
            shade += vec3(.02,.14,.105)*milkyRim*coat;
            outgoingLight=mix(outgoingLight,shade,leafShade);
            diffuseColor.a*=1.-leafShade*.28;
          }
          #include <opaque_fragment>`,
          )
          .replace(
            '#include <tonemapping_fragment>',
            `
          #include <tonemapping_fragment>
          // Keep yellow fur gold through the ACES highlight shoulder, and
          // leave dark eyes and white bellies neutral.
          float chroma=lightness-min(min(enamel.r,enamel.g),enamel.b);
          float saturation=smoothstep(.16,.69,chroma);
          vec3 body=max(vec3(0.),enamel/max(.11,lightness));
          vec3 colored=gl_FragColor.rgb;
          vec3 deepen=colored*(.62+.38*body);
          float amber = smoothstep(.22,.65,enamel.r-enamel.b)*smoothstep(.12,.47,enamel.g-enamel.b);
          deepen = max(vec3(0.),deepen-vec3(0.,.01,.095)*amber);
          deepen.r += amber*(.079+.11*form);
          deepen.g += amber*(.005+.055*form);
          gl_FragColor.rgb=mix(colored,deepen,saturation*(1.-leafShade*.88));
          gl_FragColor.rgb+=.07*glint*coat*shimmer;`,
          )
    }
  })
  return cover
}
