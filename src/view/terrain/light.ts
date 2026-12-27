import type * as THREE from 'three'

// The plate stores sRGB paint and an inverted, partially transparent water
// mask. Work in linear light before Lambert lighting, live shadows and ACES.
// All coordinates are in metres, including the lagoon beyond the clamped map.
const uniforms = /* glsl */ `
  uniform float waterTime;
  uniform float gardenTier;
  uniform sampler2D reflections;
  uniform vec2 extent;

  // A tiny, stationary fleck in the stone or a longer stroke in the lawn.
  float fleck(vec2 cell) {
    vec3 p = fract(vec3(cell.xyx) * vec3(.1031, .1030, .0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z) - .5;
  }
`

const surface = /* glsl */ `
  #include <map_fragment>
  vec2 garden = vMapUv * extent;
  vec2 dxGarden = dFdx(garden), dyGarden = dFdy(garden);
  vec3 paint = diffuseColor.rgb;
  float river = clamp((1. - diffuseColor.a) * 1.64, 0., 1.);
  float lightBand = dot(garden, vec2(.39, .26)) + waterTime * .094;
  float sun = smoothstep(-1., 1., sin(lightBand + .87 * sin(garden.y * .57)));
  vec3 daylight = mix(vec3(.74, .84, .92), vec3(1.12, 1.055, .99), sun);

  // The painted occlusion underneath rocks, tufts and masonry remains on
  // battery. Cool the recesses without brightening the mortar or losing ink.
  float contact = 1. - smoothstep(.09, .39, dot(paint, vec3(.26, .62, .12)));
  vec3 land = paint * mix(vec3(1.), vec3(.78, .9, .96), contact);
  if (gardenTier < 1.5 && river < 1.) {
    float lawn = smoothstep(.025, .22, paint.g - paint.r);
    vec2 stroke = mix(vec2(.19, .32), vec2(.38, .16), lawn);
    float grain = textureGrad(reflections, garden * stroke, dxGarden * stroke, dyGarden * stroke).r - .14;
    land *= 1. + grain * mix(.074, .14, lawn);
    if (gardenTier < .5) {
      // Fade subpixel grain when the TV camera pulls back.
      float detail = 1. - smoothstep(.055, .125, max(abs(dxGarden.x), abs(dyGarden.y)));
      vec2 cell = garden * mix(vec2(9., 12.), vec2(11., 5.), lawn);
      cell.x += cell.y * .41;
      land *= 1. + fleck(floor(cell)) * detail * mix(.065, .105, lawn);
    }
  }

  if (river > .001) {
    // Shallows follow the painted shelves. Leave gilded camp markings and
    // dark contact washes intact even where the river crosses a boss pit.
    float shelf = smoothstep(.26, .65, paint.g);
    vec3 jade = mix(vec3(.008, .138, .19), vec3(.097, .67, .55), shelf);
    float aqua = smoothstep(.035, .20, paint.g - paint.r);
    vec3 pool = mix(paint, jade, aqua * .79);
    float t = waterTime * .052;
    vec2 scaleA = vec2(.12, .163);
    vec2 scaleB = vec2(-.164, .22);
    // Supply gradients from outside the shoreline branch for stable mip
    // selection on quads that straddle dry land and water.
    float a = textureGrad(reflections, garden * scaleA + vec2(t, -.61*t),
                          dxGarden * scaleA, dyGarden * scaleA).r;
    float b = 0.;
    float foam = 1. - river;
    if (gardenTier < 1.5) {
      b = textureGrad(reflections, garden * scaleB + vec2(.73*t, t),
                      dxGarden * scaleB, dyGarden * scaleB).r;
      // The alpha step locates dry shores. A green-channel drop also
      // catches submerged cliff feet where the water mask is continuous.
      vec2 reach = (.16 + .105 * a) / extent;
      vec4 leftBank = textureLod(map, vMapUv - reach, 0.);
      vec4 rightBank = textureLod(map, vMapUv + reach, 0.);
      float bank = max(leftBank.a, rightBank.a);
      float rock = min(leftBank.g, rightBank.g);
      if (gardenTier < .5) {
        vec2 crossReach = vec2(reach.x, -reach.y);
        vec4 nearBank = textureLod(map, vMapUv + crossReach, 0.);
        vec4 farBank = textureLod(map, vMapUv - crossReach, 0.);
        bank = max(bank, max(nearBank.a, farBank.a));
        rock = min(rock, min(nearBank.g, farBank.g));
      }
      float shore = smoothstep(.42, .96, bank);
      float rocks = smoothstep(.07, .18, paint.g - rock) * (1. - smoothstep(.22, .37, rock));
      foam = max(foam, max(shore, rocks) * smoothstep(.13, .79, a + b));
    }
    float caustic = a * .64 + b * .48 + a * b;
    pool *= .94 + .21 * caustic;
    pool += vec3(.044, .166, .139) * caustic;
    pool = mix(pool, vec3(.69, .97, .89), .65 * foam);
    float sparkle = smoothstep(1.04, 1.52, a + b) * (.29 + .71 * sun);
    pool += vec3(1.45, 1.26, .86) * sparkle;
    land = mix(land, pool, river);
  }
  diffuseColor = vec4(land * daylight, 1.);
`

/** Reuse the floor's two cached textures and one material at every tier. */
export function gardenSurface(
  material: THREE.MeshLambertMaterial,
  clock: { value: number },
  ripple: THREE.Texture,
  extent: THREE.Vector2,
  tier: { value: number },
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = clock
    shader.uniforms.gardenTier = tier
    shader.uniforms.reflections = { value: ripple }
    shader.uniforms.extent = { value: extent }
    shader.fragmentShader = uniforms + shader.fragmentShader.replace('#include <map_fragment>', surface)
  }
}
