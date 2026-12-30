import * as THREE from 'three'
import type { Arena } from '../../sim/types.ts'
import { instanceWindow, lands, type Deck } from './strips.ts'

// The attachment point stays fixed at the top collar. Rotate the silk,
// tassel, depth silhouette and light source about it in the same gust.
const swing = /* glsl */ `
  uniform float festivalTime;
  attribute vec4 anchor;
  float gust() {
    float wave = .31 * anchor.x - .17 * anchor.z - 1.34 * festivalTime;
    return smoothstep(.18, 1., sin(wave));
  }
  float phase() {
    return anchor.x * 2.1 + anchor.z * 1.5;
  }
  float flame() {
    return .98 + .056 * sin(3.64 * festivalTime + phase()) +
      .035 * sin(6.1 * festivalTime - phase()) + .085 * gust();
  }
  mat3 tilt() {
    // Keep the widest part of the silk inside the two shrine posts.
    float angle = .089 * gust() + .035 * sin(1.91 * festivalTime + phase());
    float s = sin(angle), c = cos(angle);
    vec3 downwind = normalize(vec3(.31, 0., -.17));
    vec3 up = vec3(0., 1., 0.);
    vec3 axis = cross(downwind, up);
    mat3 basis = mat3(downwind, up, axis);
    return basis * mat3(c, s, 0., -s, c, 0., 0., 0., 1.) * transpose(basis);
  }
  vec3 hanging(vec3 p, mat3 turn) {
    vec3 pin = vec3(0., .49, 0.);
    return anchor.xyz + (pin + turn * (p - pin)) * anchor.w;
  }
`

function lanternShell(lamps: number[], clock: { value: number }, deck: Deck) {
  // Radius, height, pigment, backlit silk. Closely spaced rings turn the
  // brass lips under and over the pleated body.
  const profile = [
    [0.055, -0.75, 0x9f2315, 0],
    [0.022, -0.56, 0xe83e16, 0],
    [0.06, -0.53, 0xfaa33b, 0],
    [0.025, -0.48, 0x7b2414, 0],
    [0.16, -0.47, 0x682715, 0],
    [0.19, -0.43, 0xf1a731, 0],
    [0.19, -0.39, 0x843514, 0],
    [0.23, -0.37, 0xe2510c, 0.7],
    [0.327, -0.26, 0xff8110, 1],
    [0.374, -0.12, 0xffa51b, 1],
    [0.385, 0.03, 0xffbc32, 1],
    [0.367, 0.19, 0xff9211, 1],
    [0.32, 0.29, 0xf5690b, 1],
    [0.2, 0.38, 0xcd3909, 0.6],
    [0.205, 0.39, 0x76261a, 0],
    [0.205, 0.435, 0xf2a934, 0],
    [0.16, 0.47, 0x76281b, 0],
    [0, 0.49, 0xe79121, 0],
  ]
  const shell = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    12,
  )
  const silk = new THREE.InstancedBufferGeometry()
  silk.setIndex(shell.index)
  for (const name of ['position', 'uv', 'normal']) silk.setAttribute(name, shell.attributes[name])
  const colors: number[] = [],
    emission: number[] = []
  for (let i = 0; i < shell.attributes.position.count; i++) {
    const [, , tint, light] = profile[i % profile.length]
    const c = new THREE.Color(tint)
    colors.push(c.r, c.g, c.b)
    emission.push(light)
  }
  silk.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  silk.setAttribute('transmissionGain', new THREE.Float32BufferAttribute(emission, 1))
  const anchor = new THREE.InstancedBufferAttribute(new Float32Array(lamps), 4)
  silk.setAttribute('anchor', anchor)
  silk.instanceCount = lamps.length / 4
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.32 })
  // Match the back faces Three selects for the paper during a PCF pass,
  // including when the first depth draw happens on the loading stage.
  const depth = new THREE.MeshDepthMaterial({ side: THREE.BackSide })
  material.customProgramCacheKey = () => 'sunweave-silk-v1'
  depth.customProgramCacheKey = () => 'sunweave-silk-depth-v1'
  const pose = 'vec3 transformed = hanging(position, lanternTilt);'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.festivalTime = clock
    shader.vertexShader =
      swing +
      `
      attribute float transmissionGain;
      varying vec2 weave;
    ` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          'mat3 lanternTilt = tilt(); vec3 objectNormal = lanternTilt * normal;',
        )
        .replace('#include <begin_vertex>', pose + '\n weave = vec2(uv.x * 8., transmissionGain * flame());')
    shader.fragmentShader =
      'varying vec2 weave;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        float seam = smoothstep(.38, .5, abs(fract(weave.x) - .5));
        vec3 silkGlow = diffuseColor.rgb * vec3(2.16, 1.56, .75);
        totalEmissiveRadiance += silkGlow * weave.y * (1. - .76 * seam);
        diffuseColor.rgb *= 1. - .43 * seam * weave.y;
      `,
      )
  }
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.festivalTime = clock
    shader.vertexShader =
      swing + shader.vertexShader.replace('#include <begin_vertex>', 'mat3 lanternTilt = tilt();' + pose)
  }
  const paper = new THREE.Mesh(silk, material)
  paper.castShadow = paper.receiveShadow = true
  paper.customDepthMaterial = depth
  material.addEventListener('dispose', () => depth.dispose())
  paper.frustumCulled = false
  // The lowest tassel swings through at most 0.124 radians about the
  // collar. Keep the full arc and the bridge-facing shadow in this pass.
  const bounds: THREE.Box3[] = []
  for (let i = 0; i < lamps.length; i += 4) {
    const x = lamps[i],
      y = lamps[i + 1],
      z = lamps[i + 2],
      s = lamps[i + 3]
    bounds.push(
      new THREE.Box3(
        new THREE.Vector3(x - 0.56 * s, y - 0.82 * s, z - 0.56 * s),
        new THREE.Vector3(x + 0.56 * s, y + 0.56 * s, z + 0.56 * s),
      ),
    )
  }
  return {
    paper,
    trim: instanceWindow(silk, anchor, bounds, undefined, { grounded: bounds.map((b) => lands(deck, b)) }),
  }
}

export function festivalLights(arena: Arena, clock: { value: number }, tier: { value: number }) {
  const lamps: number[] = []
  function lantern(x: number, y: number, z: number, height: number) {
    lamps.push(x, y + 0.48 * height, z, height)
  }

  function finish(root: THREE.Group, deck: Deck) {
    const glow = new THREE.InstancedBufferGeometry()
    const plane = new THREE.PlaneGeometry(2, 2)
    glow.setAttribute('position', plane.attributes.position)
    glow.setIndex(plane.index)
    // All additive light shares one batch. Use the actual lantern calls
    // for the pools, excluding distant pavilions down in the gorge.
    const anchors: number[] = [],
      effects: number[] = []
    for (let i = 0; i < lamps.length; i += 4) {
      const x = lamps[i],
        y = lamps[i + 1],
        z = lamps[i + 2],
        size = lamps[i + 3]
      const near = x >= -7.1 && x <= arena.width + 7.1 && z >= -2 && z <= arena.height + 2
      for (const effect of near ? [0, 1, 3, 4, 5] : [0]) {
        anchors.push(x, y, z, size)
        effects.push(effect)
      }
    }
    for (const p of arena.runes) {
      anchors.push(p.x, 0.086, p.z, 2.15)
      effects.push(2)
    }
    glow.setAttribute('anchor', new THREE.InstancedBufferAttribute(new Float32Array(anchors), 4))
    glow.setAttribute('effect', new THREE.InstancedBufferAttribute(new Float32Array(effects), 1))
    glow.instanceCount = effects.length
    const halos = new THREE.Mesh(
      glow,
      new THREE.ShaderMaterial({
        uniforms: {
          festivalTime: clock,
          detailTier: tier,
          deckSize: { value: new THREE.Vector2(arena.width, arena.height) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader:
          swing +
          `
        uniform float detailTier;
        uniform vec2 deckSize;
        attribute float effect;
        varying vec2 disk;
        varying float kind, pulse;
        void main() {
          kind = effect;
          disk = position.xy;
          pulse = flame();
          vec3 lamp = hanging(vec3(0.), tilt());
          vec4 view;
          if (effect == 0.) {
            view = modelViewMatrix * vec4(lamp, 1.);
            view.xyz += vec3(disk * 1.58, .34) * anchor.w;
          } else if (effect == 1.) {
            // Clip to the deck and the two paved gate aprons. Remap the
            // falloff after clipping so spill never floats over open sky.
            float reach = 1.62 + 2.36 * min(anchor.w, 1.18);
            vec2 q = lamp.xz + vec2(disk.x, -disk.y) * reach;
            q = clamp(q, vec2(-7.08, 0.), deckSize + vec2(7.08, 0.));
            disk = (q - lamp.xz) / reach;
            view = modelViewMatrix * vec4(q.x, .014, q.y, 1.);
          } else if (effect == 2.) {
            // Keep the pickup timer and health glyph clear in the middle.
            vec3 p = anchor.xyz + position.xzy * anchor.w * vec3(1., 0., -1.);
            view = modelViewMatrix * vec4(p, 1.);
            pulse = .91 + .09 * sin(festivalTime * 2. + anchor.x);
          } else {
            if (detailTier > 1.5) {
              gl_Position = vec4(2., 2., 2., 1.);
              return;
            }
            float seed = phase() + effect * 2.4;
            float age = fract(festivalTime * (.19 + .03 * sin(seed)) + seed * .57);
            vec3 drift = vec3(.75, .0, -.41) * age * (1. + gust());
            drift += vec3(sin(seed + 3. * age), 1.32 * age - .18, cos(seed + age * 2.)) * .84;
            view = modelViewMatrix * vec4(lamp + drift * anchor.w, 1.);
            view.xy += disk * (.096 + .028 * sin(seed)) * anchor.w;
            pulse *= sin(age * 3.14159);
          }
          gl_Position = projectionMatrix * view;
        }`,
        fragmentShader: `
        varying vec2 disk;
        varying float kind, pulse;
        void main() {
          float r = length(disk);
          float soft = max(0., 1. - r * r);
          vec3 amber = vec3(1., .385, .046);
          float strength;
          if (kind < .5) {
            strength = .33 * soft * soft * soft * soft;
          } else if (kind < 1.5) {
            strength = .167 * soft * soft / (1. + 1.7 * r * r);
          } else if (kind < 2.5) {
            float d = abs(r - .703);
            strength = .084 * (1. - smoothstep(.0, .17, d)) + .15 * (1. - smoothstep(.0, .032, d));
            amber = vec3(.18, 1., .8);
          } else {
            strength = .22 * soft * soft + .64 * (1. - smoothstep(.05, .49, r));
            amber = vec3(1., .61, .13);
          }
          gl_FragColor = vec4(amber, strength * pulse);
        }`,
      }),
    )
    halos.frustumCulled = false
    const { paper, trim } = lanternShell(lamps, clock, deck)
    // The tiny additive quads extend well past the shells. Keep all of them.
    root.add(paper, halos)
    return trim
  }
  return { lantern, finish }
}
