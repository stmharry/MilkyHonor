import * as THREE from 'three'
import type { Arena } from '../../sim/types.ts'
import { sampler, tau } from './garden.ts'
import { instanceWindow, slope, Strip, veiled, veiledFace, type Block, type Deck } from './strips.ts'

type Scalar = { value: number }
const { sin, cos } = Math

// Each wisp is a sheared volume. In the orthographic field camera the length
// of the chord through it is proportional to the dot product at entry. Use
// that for soft extinction instead of stacking planes or marching a ray.
function vapour(clock: Scalar, tier: Scalar) {
  return new THREE.ShaderMaterial({
    name: 'Sunweave • pearl mist',
    uniforms: { seaTime: clock, seaTier: tier },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float seaTime, seaTier;
      attribute vec4 bank;
      attribute vec4 radii;
      varying vec3 samplePoint;
      varying vec4 wash;
      void main() {
        // Orient only the entry hemisphere towards the eye in unscaled,
        // unsheared space. Its pole is the longest chord through the puff.
        vec3 eye = vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
        eye.z += .24 * eye.x;
        eye = normalize(eye / radii.xyz);
        vec3 east = normalize(cross(eye, vec3(0., 0., 1.)));
        vec3 local = mat3(east, eye, cross(east, eye)) * position;
        vec3 p = local * radii.xyz;
        p.z -= .24 * p.x;
        vec3 rest = bank.xyz + p;
        float phase = .31 * rest.x - .17 * rest.z - 1.34 * seaTime;
        float gust = smoothstep(.18, 1., sin(phase));
        float high = smoothstep(-10., -3., bank.y);
        float roll = sin(.14 * seaTime + bank.w);
        float drift = (.61 + high) * roll + .17 * gust;
        p += bank.xyz + vec3(drift, .16 * gust, -.54 * drift);
        if (seaTier < 2.) {
          p.y += .13 * sin(.83 * rest.x + 1.31 * rest.z + bank.w - .23 * seaTime);
        }
        vec3 n = local / radii.xyz;
        n.x += .24 * n.z;
        float sun = dot(normalize(n), normalize(vec3(-23., 37., 15.)));
        wash = vec4(position.y, sun, high, radii.w);
        samplePoint = p - vec3(.27, .0, -.15) * seaTime;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float seaTier;
      varying vec3 samplePoint;
      varying vec4 wash;
      void main() {
        float fold = 0.;
        if (seaTier < 2.) {
          vec3 p = samplePoint;
          fold = .08 * sin(1.6*p.x + 2.3*p.z + sin(3.*p.y)) +
                 .05 * sin(3.1*p.x - 1.9*p.z + p.y);
        }
        float thickness = max(0., wash.x + fold * .46);
        float density = wash.w * smoothstep(.02, .66, thickness);
        float light = smoothstep(-.13, 1.02, wash.y + fold);
        vec3 shadow = mix(vec3(.072, .254, .435), vec3(.18, .403, .61), wash.z);
        vec3 milk = mix(vec3(.52, .87, 1.13), vec3(1.54, 1.37, 1.02), wash.z);
        vec3 glow = mix(shadow, milk, light);
        glow += vec3(.39, .27, .13) * light * (1. - smoothstep(.22, .78, thickness));
        gl_FragColor = vec4(glow, density);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

// Overlapping fluted buttresses, with a broken shoulder, moss ledges and
// a sloping crown. The foot continues down through the bottom sheet of mist.
function jadeCliffs() {
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
  stone.name = 'Sunweave • jade limestone'
  stone.customProgramCacheKey = () => 'sunweave-limestone-1'
  stone.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying float rockHeight;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nrockHeight = position.y;',
      )
    shader.fragmentShader =
      'varying float rockHeight;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float veil = 1. - smoothstep(-10.6, -3.2, rockHeight);
        outgoingLight = mix(outgoingLight, vec3(.28, .67, .78), .09 + .88 * veil);
        #include <opaque_fragment>`,
      )
  }
  return stone
}

export function cloudSeaScenery(root: THREE.Group, arena: Arena, clock: Scalar, tier: Scalar, deck: Deck) {
  const { width: w, height: h } = arena
  const random = sampler(90163)
  const shell = new THREE.SphereGeometry(1, 12, 4, 0, tau, 0, Math.PI / 2)
  const mist = vapour(clock, tier)
  const stone = jadeCliffs()
  const tint = new THREE.Color()
  const ridges: Strip[] = []
  const clouds: ReturnType<typeof instanceWindow>[] = []
  const point = new THREE.Vector3()

  // Keep the two long sides and the gate approaches independently cullable.
  function section() {
    const banks: { bank: number[]; box: THREE.Box3; veil: number }[] = []
    const cliffs: { corners: number[]; veil: number; crag: number }[] = []
    let crags = 0
    const vertices: number[] = [],
      colors: number[] = []

    function cloud(x: number, y: number, z: number, s: number) {
      const seed = random() * tau
      function curl(u: number, rise: number, d: number, a: number, b: number, c: number, opacity: number) {
        const bank = [
          x + u * s,
          y + rise * s,
          z + (d - 0.24 * u) * s,
          seed + u * 0.14,
          a * s,
          b * s,
          c * s,
          opacity,
        ]
        // Include the shear, full gust, roll, and vertical drift in vapour().
        const drift = 0.78 + THREE.MathUtils.smoothstep(bank[1], -10, -3)
        point.set(bank[4] + drift, bank[5] + 0.3, Math.hypot(bank[6], 0.24 * bank[4]) + 0.54 * drift)
        const box = new THREE.Box3()
        box.max.fromArray(bank).add(point)
        box.min.fromArray(bank).sub(point)
        // A puff leaning over the parapet stays, wherever the wind takes it.
        const { min, max } = box
        const [, level, depth] = bank
        const lap = Math.hypot(bank[6], 0.24 * bank[4], bank[5] * slope) + 0.54 * drift + 0.3 * slope
        const veil = veiled(
          deck,
          max.y,
          [min.x, max.x],
          [depth - level * slope - lap, depth - level * slope + lap],
          [depth + level * slope - lap, depth + level * slope + lap],
        )
        banks.push({ bank, box, veil })
      }
      // A low sail behind the rounded billows, trailing into two long
      // fingers. Vary the spacing along an S to leave air between crests.
      curl(0.7, -0.28, 0, 5.6, 1.07, 2.19, 0.65)
      curl(3.6, -0.11, -0.49, 4.35, 0.44, 0.69, 0.48)
      curl(-2.8, -0.08, 0.88, 3.59, 0.51, 0.82, 0.54)
      for (let i = -3; i <= 3; i++) {
        const u = i * 1.31 + random() * 0.43
        const r = (1.97 - 0.31 * Math.abs(i)) * (0.77 + 0.45 * random())
        const d = sin(u * 0.93 + seed) * 0.92
        curl(u, r * 0.37, d, 1.34 * r, 0.93 * r, 1.12 * r, 0.86)
        curl(u + 0.72 * r, r * 0.18, d + (i % 2 ? 1 : -1) * r, 0.79 * r, 0.63 * r, 0.67 * r, 0.74)
      }
    }

    function crag(x: number, z: number, top: number, r: number, lean: number) {
      const phase = random() * tau
      const count = 18
      const crag = crags++
      const face = (...corners: number[]) => cliffs.push({ corners, veil: 0, crag })
      const start = vertices.length / 3
      const rise = top + 11.3
      const depth = 0.59 + random() * 0.31
      // Normalised height, girth and albedo. Skew the ledges across the
      // grain so the steep and sheltered sides break at different levels.
      const levels = [
        [0, 1.49, 0x528c92],
        [0.38, 1.03, 0x22646c],
        [0.58, 0.8, 0x235357],
        [0.63, 0.83, 0x45746a],
        [0.66, 0.71, 0x74a16c],
        [0.86, 0.59, 0x235659],
        [0.946, 0.54, 0x3e7867],
        [0.98, 0.48, 0x6d9f61],
        [1, 0.32, 0xa7be7c],
      ]
      for (let j = 0; j < levels.length; j++) {
        const [t, width, color] = levels[j]
        for (let i = 0; i < count; i++) {
          const a = (i * tau) / count
          const ridge = 0.14 * cos(3 * a + phase) + 0.12 * sin(7 * a - phase) + 0.09 * sin(5 * a + t * 4)
          const radius = r * width * (1 + ridge)
          const slope = 0.13 * cos(a + phase) + 0.055 * sin(3 * a + phase)
          const y = -11.3 + rise * t + r * slope * Math.min(1, t * 4) * (2 - t)
          vertices.push(x + lean * t * t + radius * cos(a), y, z + radius * depth * sin(a))
          tint.setHex(color).multiplyScalar(1 + 1.14 * ridge)
          colors.push(tint.r, tint.g, tint.b)
          if (!j) continue
          const left = start + (j - 1) * count + i,
            right = start + (j - 1) * count + ((i + 1) % count)
          face(left, left + count, right)
          face(right, left + count, right + count)
        }
      }
      const cap = vertices.length / 3
      vertices.push(x + lean, top + 0.1 * r, z)
      tint.setHex(0x92b777)
      colors.push(tint.r, tint.g, tint.b)
      for (let i = 0; i < count; i++) face(cap, cap - count + ((i + 1) % count), cap - count + i)
    }

    function ridge(x: number, z: number, top: number, r: number) {
      const hand = random() < 0.5 ? -1 : 1
      crag(x, z, top, r, hand * r * 0.39)
      crag(x - hand * r * 0.88, z + 0.34 * r, top - 1.48, r * 0.71, hand * r * 0.14)
      crag(x + hand * r * 1.07, z - 0.16 * r, top - 2.31, r * 0.55, hand * r * 0.27)
      crag(x - hand * r * 0.02, z - 0.51 * r, top - 1.26, r * 0.52, -hand * r * 0.19)
    }

    function finish() {
      const rock = new THREE.BufferGeometry()
      rock.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      rock.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      rock.setIndex(cliffs.flatMap((f) => f.corners))
      rock.computeVertexNormals()
      // Each camera misses the faces behind the deck. Bracket the shared
      // ones with the two sides, so either view is still a single range.
      for (const f of cliffs) {
        const [i, j, k] = f.corners
        f.veil = veiledFace(deck, vertices, 3 * i, 3 * j, 3 * k)
      }
      const order = [3, 1, 0, 2]
      cliffs.sort((a, b) => order.indexOf(a.veil) - order.indexOf(b.veil) || a.crag - b.crag)
      rock.setIndex(cliffs.flatMap((f) => f.corners))
      const blocks: Block[] = []
      cliffs.forEach(({ corners, veil, crag }, i) => {
        const last = cliffs[i - 1]
        if (last?.veil !== veil || last.crag !== crag)
          blocks.push({ start: 3 * i, end: 3 * i, extra: false, bounds: new THREE.Box3(), veil })
        const block = blocks[blocks.length - 1]
        block.end += 3
        for (const c of corners) block.bounds.expandByPoint(point.fromArray(vertices, 3 * c))
      })
      for (const { bounds } of blocks) bounds.expandByScalar(0.001)
      const peaks = new Strip(rock, blocks, stone)
      peaks.mesh.name = 'Karst ridges'
      root.add(peaks.mesh)
      ridges.push(peaks)

      // Paint the deepest curls first. Stable order keeps neighbouring
      // lobes from swapping as the camera pans across the viaduct.
      banks.sort((a, b) => a.bank[1] - b.bank[1])
      const hull = new THREE.InstancedBufferGeometry()
      hull.setIndex(shell.index)
      hull.setAttribute('position', shell.attributes.position)
      const data = new THREE.InstancedInterleavedBuffer(new Float32Array(banks.flatMap((b) => b.bank)), 8)
      hull.setAttribute('bank', new THREE.InterleavedBufferAttribute(data, 4, 0))
      hull.setAttribute('radii', new THREE.InterleavedBufferAttribute(data, 4, 4))
      hull.instanceCount = banks.length
      const box = new THREE.Box3()
      for (const bank of banks) box.union(bank.box)
      hull.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
      const wisps = new THREE.Mesh(hull, mist)
      wisps.name = 'Wind-swept cloud banks'
      wisps.renderOrder = -1
      root.add(wisps)
      clouds.push(
        instanceWindow(
          hull,
          data,
          banks.map((b) => b.box),
          undefined,
          { veils: Uint8Array.from(banks, (b) => b.veil) },
        ),
      )
    }
    return { cloud, ridge, finish }
  }

  for (const side of [-1, 1]) {
    const edge = side < 0 ? 0 : h
    const out = (distance: number) => edge + side * distance
    for (let j = 0; j < 3; j++) {
      const { cloud, ridge, finish } = section()
      const x = (w * (j + 0.5)) / 3
      // The 50° sightline reaches 8 m *under* the deck at the mist
      // plane. Stagger the low banks through the arches, framing the sun.
      const sweep = sin(j * 2.7 + side)
      cloud(x - 9 + sweep, -9.1, out(-4.6), 1.42)
      cloud(x + 5, -8.7, out(-2.9 + sweep), 1.22)
      cloud(x - 3 - sweep, -6.51, out(1.2), 1.13)
      cloud(x + 13, -6.9, out(3.5 - sweep), 1.51)
      ridge(x - 12.1 + sweep, out(0.46), -4.31 - 0.74 * sweep, 1.62)
      ridge(x + 11.2, out(0.15 + sweep), -5.3, 1.19)
      // Beyond the rail leave diagonal breaks through to the deep wash.
      cloud(x - 10, -7.5, out(10), 2.03)
      cloud(x + 7, -8.3, out(15.3), 2.15)
      cloud(x - 2, -5.6, out(19), 1.37)
      ridge(x - 4 + random() * 5, out(10 + random() * 3), -2.18, 2.89)
      ridge(x + 9, out(19 + random() * 4), -4.7, 3.33)
      cloud(x + 4, -8.53, out(28), 2.47)
      finish()
    }

    const end = side < 0 ? 0 : w
    const beyond = (distance: number) => end + side * distance
    const { cloud, ridge, finish } = section()
    ridge(beyond(10), h * 0.42, -3.84, 2.08)
    ridge(beyond(17), h * 0.72, -2.2, 3.21)
    ridge(beyond(21), h * 0.13, -4.8, 3.78)
    for (let j = -1; j <= 4; j++) {
      const z = (h * j) / 4
      cloud(beyond(11 + 3 * sin(j)), -7.4, z, 1.74)
      cloud(beyond(23), -8.1, z - 5, 2.16)
    }
    finish()
  }
  shell.dispose()
  return {
    ridges,
    trim(frustum?: THREE.Frustum, view?: number) {
      for (let i = 0; i < clouds.length; i++) clouds[i](frustum, undefined, view)
    },
  }
}
