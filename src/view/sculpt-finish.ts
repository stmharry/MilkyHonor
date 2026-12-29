import type { MeshStandardMaterial, Texture } from 'three'

// Project the map around the flanks and over the crown as well as on the
// face. Blend slopes in view space, never tangent normals from unlike frames.
// The coordinates and weights stay in bind space as the animal moves.
const shared = `
  varying vec3 clayWeights;
  varying vec4 clayPoint;
  uniform float clayMix;
`
const surface = `
  float bakedAO;
  {
  vec3 w = clayWeights / max(dot(clayWeights, vec3(1.)), .0001);
  vec3 p = clayPoint.xyz;
  float detail = clayMix * (1. - studioEye);
  vec3 slope = tbn * vec3(texture2D(normalMap,p.xy).xy*2.-1.,0.) * w.z
    + getTangentFrame(-vViewPosition,normal,p.zy)
      * vec3(texture2D(normalMap,p.zy).xy*2.-1.,0.) * w.x
    + getTangentFrame(-vViewPosition,normal,p.xz)
      * vec3(texture2D(normalMap,p.xz).xy*2.-1.,0.) * w.y;
  vec2 finishRG = texture2D(roughnessMap,p.xy).rg * w.z
    + texture2D(roughnessMap,p.zy).rg * w.x
    + texture2D(roughnessMap,p.xz).rg * w.y;
  // Enamel and gold still catch the softbox. Concentrate grain on cloth,
  // fur and creases instead of carving it into the eye highlights.
  normal = normalize(normal + slope * detail * mix(.15,.83,smoothstep(.29,.76,roughnessFactor)));
  roughnessFactor *= 1. + (finishRG.g - .9) * detail;
  float cavity = (1. - .32 * (1. - clayPoint.w)) * finishRG.r;
  bakedAO = mix(1., cavity, detail);
  }
`

export function finishSculpt(
  material: MeshStandardMaterial,
  normal: Texture,
  response: Texture,
  height: number,
  blend: { value: number },
) {
  const base = material.onBeforeCompile
  material.normalMap = normal
  material.roughnessMap = material.aoMap = response
  material.defines = { ...material.defines, MH_SCULPTED: 1 }
  material.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer)
    shader.uniforms.clayMix = blend
    shader.uniforms.clayDensity = { value: 3 / height }
    shader.vertexShader =
      shared +
      `
      attribute vec3 originalPoint, originalNormal;
      attribute float visibility;
      uniform float clayDensity;
    ` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
        #include <beginnormal_vertex>
        objectNormal = mix(originalNormal,normal,clayMix);
      `,
        )
        .replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        transformed = mix(originalPoint,position,clayMix);
        clayPoint = vec4(vNormalMapUv, position.z * clayDensity, visibility);
        clayWeights = normal*normal;
        clayWeights *= clayWeights;
      `,
        )
    shader.fragmentShader =
      shared +
      shader.fragmentShader.replace('#include <normal_fragment_maps>', surface).replace(
        '#include <aomap_fragment>',
        `
        reflectedLight.indirectDiffuse *= bakedAO;
        reflectedLight.indirectSpecular *= bakedAO;
        reflectedLight.directDiffuse *= mix(1.,bakedAO,.31);
      `,
      )
  }
  material.needsUpdate = true
}
