import type * as THREE from 'three'

// A single, opaque receiver keeps the illusion of a submerged bed without
// sorting transparent water against shadows, actors or the targeting reticle.
const uniforms = /* glsl */ `
  uniform float waterTime;
  uniform float gardenTier;
  uniform sampler2D reflections;
  uniform vec2 extent;
  varying vec2 gardenPoint;

  // Burgundy team enamel lacks the green of bronze. Ivory and limestone
  // lack its red/green separation. Keep their specular response dielectric.
  float gilding(vec3 rgb) {
    return smoothstep(.095, .25, rgb.r - rgb.g) * smoothstep(.06, .19, rgb.g - rgb.b);
  }
  float relief(vec3 rgb) {
    return dot(rgb, vec3(.26, .62, .12)) + .16 * gilding(rgb);
  }
`

const surface = /* glsl */ `
  #include <map_fragment>
  vec2 p = gardenPoint;
  vec3 paint = diffuseColor.rgb;
  float wet = clamp((1. - diffuseColor.a) * (255. / 156.), 0., 1.);
  float metal = gilding(paint) * (1. - wet);
  float grass = smoothstep(.028, .165, paint.g - paint.r);
  float contact = 1. - smoothstep(.07, .36, dot(paint, vec3(.26, .62, .12)));
  float gardenRoughness = mix(.64, .94, grass);
  vec2 gardenSlope = vec2(0.);
  vec3 land = paint * mix(vec3(1.), vec3(.76, .89, .94), contact);

  // Broad banks of cool shadow with a soft penumbra. Sample in world
  // space so they pass over the road, gardens and open sea together.
  vec2 wind = vec2(.31, -.17);
  float phase = dot(p, wind) - 1.34 * waterTime;
  float gust = smoothstep(.18, 1., sin(phase));
  float cloud = .28;
  if (gardenTier < 1.5) {
    vec2 sky = p - wind * (.91 * waterTime);
    float veil = texture2D(reflections, sky * .021).b;
    cloud = smoothstep(.19, .76, veil + .105 * sin(dot(sky, vec2(.16, .23))));
  }
  vec3 daylight = mix(vec3(1.025, 1., .975), vec3(.72, .81, .9), cloud);

  // UV grows northward while the arena's z grows southward. Sample along
  // world axes, not screen axes, to keep the cut edge lit from either spawn.
  vec2 dx = dFdx(p), dy = dFdy(p);
  float footprint = max(length(dx), length(dy));
  float detail = 1. - smoothstep(.062, .15, footprint);
  if (gardenTier < 1.5 && wet < 1.) {
    vec2 stepUV = vec2(.059, -.059) / extent;
    vec2 u = vec2(stepUV.x, 0.), v = vec2(0., stepUV.y);
    vec3 west = textureLod(map, vMapUv - u, 0.).rgb;
    vec3 east = textureLod(map, vMapUv + u, 0.).rgb;
    vec3 north = textureLod(map, vMapUv - v, 0.).rgb;
    vec3 south = textureLod(map, vMapUv + v, 0.).rgb;
    vec2 bevel = vec2(relief(west) - relief(east), relief(north) - relief(south));
    #ifdef CLASSIC_PAVING
      // Reuse the four bevel taps for the thin gold lines in the smaller
      // plate. Fade out on distant paving, lawns and the moving waterline.
      vec3 cut = paint - .25 * (west + east + north + south);
      float focus = .36 * detail * (1. - grass) * (1. - wet);
      land = max(vec3(0.), land + focus * clamp(cut, vec3(-.14), vec3(.14)));
    #endif
    gardenSlope = clamp(bevel, vec2(-.39), vec2(.39)) * detail * mix(.91, .37, grass);
    gardenRoughness += .11 * length(bevel);
    if (gardenTier < .5) {
      vec2 grainScale = vec2(.37, .59);
      vec3 grain = textureGrad(reflections, p * grainScale, dx * grainScale, dy * grainScale).rgb;
      float silk = (grain.g - .5) * detail;
      gardenSlope += vec2(.037, .058) * silk;
      gardenRoughness += .08 * silk;
      land *= 1. + silk * mix(.046, .104, grass);
    }
  }
  gardenRoughness = mix(gardenRoughness, .36 + .09 * contact, metal);
  land *= 1. + metal * vec3(.19, .08, .015);

  if (wet > .001) {
    // Project each signed swell onto its own travelling wave normal.
    // Derivatives come from outside the wet branch for bank-straddling quads.
    mat2 swell = mat2(.052, .086, .078, -.083);
    mat2 chop = mat2(.098, .071, -.061, .144);
    vec2 drift = wind * waterTime;
    // Refract each train across a lower-frequency swell. The crest,
    // its glint and the lens underneath all share the same curved phase.
    vec2 bow = .21 * sin(mat2(.65, 1.27, .77, -.64) * p + waterTime * vec2(.94, -.78));
    vec3 a = textureGrad(reflections, swell * (p + bow - drift * .83), swell * dx, swell * dy).rgb;
    vec2 slope = vec2(.91, -.39) * (a.g - .5);
    float crest = a.r;
    float foam = 1. - wet;
    vec3 bed = paint;
    if (gardenTier < 1.5) {
      vec2 crossUV = chop * (p - bow - drift * .53) + vec2(.047, -.076) * a.b;
      vec3 b = textureGrad(reflections, crossUV, chop * dx, chop * dy).rgb;
      slope += vec2(.31, .67) * (b.g - .5);
      crest = a.r * (.58 + .51 * b.b) + b.r * (.47 + .42 * a.b);
      // A shallow lens shifts the stones and the submerged ford only.
      // The wet mask itself and all dry masonry stay fixed.
      vec2 lens = slope * vec2(.21, -.21) / extent;
      vec4 below = textureLod(map, vMapUv + lens, 0.);
      bed = mix(bed, below.rgb, .87 * (1. - smoothstep(.42, .92, below.a)));
      vec2 reach = (.127 + .185 * a.b + .095 * b.r) / extent;
      vec4 left = textureLod(map, vMapUv - reach, 0.);
      vec4 right = textureLod(map, vMapUv + reach, 0.);
      float bank = max(left.a, right.a);
      float rock = min(left.g, right.g);
      if (gardenTier < .5) {
        vec2 across = vec2(reach.x, -reach.y);
        vec4 nearBank = textureLod(map, vMapUv + across, 0.);
        vec4 farBank = textureLod(map, vMapUv - across, 0.);
        bank = max(bank, max(nearBank.a, farBank.a));
        rock = min(rock, min(nearBank.g, farBank.g));
      }
      float cliff = smoothstep(.08, .27, paint.g - rock) * (1. - smoothstep(.11, .25, rock));
      float bankEdge = max(smoothstep(.43, .93, bank), cliff);
      foam = max(foam, bankEdge * smoothstep(.18, .79, crest + .44 * b.b));
    }
    float shelf = smoothstep(.17, .61, bed.g);
    float waterDye = smoothstep(.024, .146, bed.g - bed.r);
    vec3 tint = mix(vec3(.007, .135, .185), vec3(.108, .61, .46), shelf);
    vec3 pool = mix(bed, tint, waterDye * (.31 - .13 * shelf));
    pool *= .94 + .13 * a.b + (.1 + .18 * shelf) * crest;
    pool += vec3(.027, .077, .072) * crest;
    pool = mix(pool, vec3(.64, .92, .83), .61 * foam);
    float glint = smoothstep(.73, 1.18, crest + .1 * gust);
    pool += vec3(.99, .94, .73) * glint * (.88 - .54 * cloud);
    land = mix(land, pool, wet);
    gardenSlope = mix(gardenSlope, slope * (.31 + .13 * gust), wet);
    gardenRoughness = mix(gardenRoughness, .33 + .12 * foam - .046 * glint, wet);
  }
  diffuseColor = vec4(land * daylight, 1.);
`

const finish = /* glsl */ `
  #include <normal_fragment_maps>
  normal = normalize(normal + mat3(viewMatrix) * vec3(gardenSlope.x, 0., gardenSlope.y));
  roughnessFactor = gardenRoughness;
  metalnessFactor = .72 * metal;
`

/** Reuse the floor's two cached textures and one material at every tier. */
export function gardenSurface(
  material: THREE.MeshStandardMaterial,
  clock: { value: number },
  ripple: THREE.Texture,
  extent: THREE.Vector2,
  tier: { value: number },
): void {
  const reflectionMap = { value: ripple },
    dimensions = { value: extent }
  const base = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-garden-marble-water-v1'
  material.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer)
    shader.uniforms.waterTime = clock
    shader.uniforms.gardenTier = tier
    shader.uniforms.reflections = reflectionMap
    shader.uniforms.extent = dimensions
    shader.vertexShader =
      'varying vec2 gardenPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n gardenPoint = (modelMatrix * vec4(transformed, 1.)).xz;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + uniforms)
      .replace('#include <map_fragment>', surface)
      .replace('#include <normal_fragment_maps>', finish)
  }
}
