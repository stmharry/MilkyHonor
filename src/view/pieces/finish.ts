import type { MeshStandardMaterial } from 'three'

// Packed linear roughness, metalness and light emitted through the pigment.
// The same channel layout works on skinned and instanced surfaces.
export const finishes = {
  down: [183, 0, 0],
  porcelain: [94, 5, 0],
  stone: [159, 0, 0],
  lacquer: [82, 29, 0],
  bronze: [105, 163, 0],
  gilt: [72, 187, 0],
  cabochon: [56, 37, 82],
  crystal: [47, 24, 211],
  fire: [66, 0, 255],
} as const

export type Finish = keyof typeof finishes

export function applyPieceFinish(material: MeshStandardMaterial) {
  const light = { value: 1 }
  const base = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-piece-finish'
  material.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer)
    shader.uniforms.coreLight = light
    shader.vertexShader =
      'attribute vec3 finish; varying vec3 vFinish;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvFinish = finish;')
    shader.fragmentShader =
      'varying vec3 vFinish; uniform float coreLight;\n' +
      shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 pigment = diffuseColor.rgb;
          float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          float rim = edge * edge;
          // A thin edge of reflected sky around the cut. The center keeps
          // its team colour even in the shadow of a passing orbiting gem.
          totalEmissiveRadiance += vFinish.z * (pigment * coreLight +
            rim * (0.32 * pigment + vec3(0.09, 0.12, 0.15)));
          totalEmissiveRadiance += vFinish.y * pigment * (0.115 + 0.26 * rim);
          `,
        )
        .replace(
          '#include <tonemapping_fragment>',
          `#include <tonemapping_fragment>
          // Retain the red and blue planes through the ACES shoulder.
          float peak = max(max(pigment.r, pigment.g), max(0.12, pigment.b));
          gl_FragColor.rgb *= mix(vec3(1.0), pigment / peak, 0.36 * vFinish.z);
          `,
        )
    // Use one coverage mask across all overlapping petals, walls and gems.
    // A single-sample context needs a screen-door fallback to the MSAA mask.
    if (material.alphaToCoverage && !renderer.getContextAttributes?.()?.antialias) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
        if (opacity < 1.0) {
          if (mod(floor(gl_FragCoord.x) + 2.0 * floor(gl_FragCoord.y), 3.0) > 0.5) discard;
          diffuseColor.a = 1.0;
        }`,
      )
    }
  }
  return light
}
