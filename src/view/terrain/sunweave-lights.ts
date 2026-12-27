import * as THREE from 'three'
import type { Arena } from '../../sim/types.ts'

// One turned silk lantern, including its brass collars and lower tassel. The
// same anchors drive the paper and the bloom so they drift together.
export function festivalLights(arena: Arena, clock: { value: number }, tier: { value: number }) {
  const lamps: number[] = []
  function lantern(x: number, y: number, z: number, height: number) {
    lamps.push(x, y + 0.48 * height, z, height)
  }

  const float = `
    uniform float festivalTime;
    attribute vec4 anchor;
    vec3 center() {
      float phase = anchor.x * 2.1 + anchor.z * 1.5;
      float bob = sin(festivalTime * 1.72 + phase);
      return anchor.xyz + anchor.w * vec3(.046 * sin(festivalTime + phase), .073 * bob, 0.);
    }`
  function finish(root: THREE.Group) {
    const uniforms = { festivalTime: clock, detailTier: tier }
    const profile = [
      [0.046, -0.72, 0xc33c1d], [0.019, -0.48, 0xff9139],
      [0.15, -0.47, 0x682e22], [0.17, -0.4, 0xfca22c],
      [0.37, -0.24, 0xff8118],
      [0.425, 0.07, 0xffbd36], [0.36, 0.24, 0xff9020],
      [0.19, 0.39, 0xff8514],
      [0.16, 0.47, 0x772816], [0, 0.49, 0xffb934],
    ]
    const shell = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 8)
    const silk = new THREE.InstancedBufferGeometry()
    silk.setIndex(shell.index)
    silk.setAttribute('position', shell.attributes.position)
    silk.setAttribute('uv', shell.attributes.uv)
    const colors = []
    for (let i = 0; i < shell.attributes.position.count; i++) {
      const [, y, tint] = profile[i % profile.length]
      const c = new THREE.Color(tint).multiplyScalar(Math.abs(y) < 0.35 ? 1.49 : 1)
      colors.push(c.r, c.g, c.b)
    }
    silk.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    silk.setAttribute('anchor', new THREE.InstancedBufferAttribute(new Float32Array(lamps), 4))
    silk.instanceCount = lamps.length / 4
    const paper = new THREE.Mesh(silk, new THREE.ShaderMaterial({
      uniforms, vertexColors: true,
      vertexShader: float + `
        varying vec3 light;
        varying float rib;
        void main() {
          light = color;
          rib = uv.x * 8.;
          vec3 p = center() + position * anchor.w;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        varying vec3 light;
        varying float rib;
        void main() {
          float fold = abs(fract(rib) - .5);
          gl_FragColor = vec4(light * (1. - .34 * smoothstep(.35, .5, fold)), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    paper.frustumCulled = false

    // A negative scale selects the horizontal, hollow jewel setting. Keep
    // the gameplay timer and plus sign inside its dark, unlit center.
    const glow = new THREE.InstancedBufferGeometry()
    const plane = new THREE.PlaneGeometry(2, 2)
    glow.setAttribute('position', plane.attributes.position)
    glow.setIndex(plane.index)
    const anchors = lamps.slice()
    for (const p of arena.runes) anchors.push(p.x, 0.086, p.z, -2.15)
    glow.setAttribute('anchor', new THREE.InstancedBufferAttribute(new Float32Array(anchors), 4))
    glow.instanceCount = anchors.length / 4
    const halos = new THREE.Mesh(glow, new THREE.ShaderMaterial({
      uniforms, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: float + `
        varying vec2 disk;
        varying float jade;
        varying float pulse;
        void main() {
          jade = step(anchor.w, 0.);
          disk = position.xy;
          pulse = .91 + .09 * sin(festivalTime * 2. + anchor.x);
          vec4 view;
          if (anchor.w < 0.) {
            vec3 p = anchor.xyz + position.xzy * anchor.w * vec3(-1., 0., 1.);
            view = modelViewMatrix * vec4(p, 1.);
          } else {
            view = modelViewMatrix * vec4(center(), 1.);
            view.xyz += vec3(position.xy * 1.36, .44) * anchor.w;
          }
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform float detailTier;
        varying vec2 disk;
        varying float jade;
        varying float pulse;
        void main() {
          float r = length(disk);
          float d = abs(r - .703);
          float band = .084 * (1. - smoothstep(.0, .17, d)) + .15 * (1. - smoothstep(.0, .032, d));
          float a = max(0., 1. - r);
          gl_FragColor = vec4(mix(vec3(1., .37, .056), vec3(.18, 1., .8), jade),
            mix(a*a*.39, band, jade) * pulse * (1. - .15 * detailTier));
        }`,
    }))
    halos.frustumCulled = false
    root.add(paper, halos)
  }
  return { lantern, finish }
}
