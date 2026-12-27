import type * as THREE from 'three'
import type { Arena } from '../../sim/types.ts'
import { FOUNTAIN_RADIUS } from '../../sim/rules.ts'
import { sampler, tau } from './garden.ts'
import { veining } from './marble.ts'

const { cos, sin, PI } = Math
const ink = '#294e50', jade = '#358f84', brass = '#ac7231', gold = '#f1bb61', cream = '#ffe3a2'
const team = ['#368ebc', '#c85543']

// A single cached plate carries both the paint and the carving. Read the
// shoulders of each cut in world units, independent of camera side and DPR.
const carving = /* glsl */ `
  uniform vec2 bridgeExtent;
  uniform float lacquerTime, lacquerTier;

  float bridgeHeight(vec3 tint) {
    // The dark mortar sits below stone, the warm raised leaf above it.
    return dot(tint, vec3(.49, .43, .08)) + .52 * max(0., tint.r - tint.g);
  }
`

export function enamel(
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial,
  arena: Arena,
  clock: { value: number },
  tier: { value: number },
) {
  const extent = { value: [arena.width, arena.height] }
  material.customProgramCacheKey = () => 'sunweave-carved-marble-v1'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bridgeExtent = extent
    shader.uniforms.lacquerTime = clock
    shader.uniforms.lacquerTier = tier
    shader.fragmentShader = carving + shader.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 deck = vec2(vMapUv.x, 1. - vMapUv.y) * bridgeExtent;
        vec3 paint = diffuseColor.rgb;
        float gilt = smoothstep(.125, .25, paint.r - paint.g) * smoothstep(.055, .15, paint.g - paint.b);
        float glaze = smoothstep(.04, .17, paint.g - paint.r);

        // Broad, cool shadows travel with the valley wind. Keep the static
        // contact wash and the moving directional shadows legible together.
        vec2 sky = deck - vec2(.31, -.17) * (.78 * lacquerTime);
        float billow = sin(dot(sky, vec2(.31, -.17)) + .84 * sin(sky.y * .59 + sky.x * .12));
        float shade = smoothstep(-.16, 1.22, billow + .54 * sin(sky.x * .19 + sky.y * .37));
        diffuseColor.rgb *= mix(vec3(1.), vec3(.73, .81, .93), shade);
      `)
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        roughnessFactor = mix(.68 - .16 * glaze, .38, gilt);
        metalnessFactor = .59 * gilt;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        if (lacquerTier < 1.5) {
          vec2 stepUV = .052 / bridgeExtent;
          vec2 slope = vec2(
            bridgeHeight(texture2D(map, vMapUv + vec2(stepUV.x, 0.)).rgb)
              - bridgeHeight(texture2D(map, vMapUv - vec2(stepUV.x, 0.)).rgb),
            bridgeHeight(texture2D(map, vMapUv - vec2(0., stepUV.y)).rgb)
              - bridgeHeight(texture2D(map, vMapUv + vec2(0., stepUV.y)).rgb)
          );
          // A shallow convex lens under the central gold mount.
          vec2 boss = deck - .5 * bridgeExtent;
          slope -= boss * .44 * (1. - smoothstep(.24, .38, length(boss)));
          float fade = 1. - smoothstep(.065, .15, max(fwidth(deck.x), fwidth(deck.y)));
          vec3 relief = vec3(slope.x, 0., slope.y) * (.62 * fade);
          normal = normalize(normal - mat3(viewMatrix) * relief);
        }
      `)
  }
}

// Paint directly in arena coordinates. Keep the entire walkable surface at
// y=0, including the metalwork and the recessed sockets under the pickups.
export function inlay(arena: Arena, density: number) {
  const { width: w, height: h } = arena
  const canvas = document.createElement('canvas')
  canvas.width = w * density
  canvas.height = h * density
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.scale(density, density)
  c.lineCap = c.lineJoin = 'round'
  const random = sampler(812)
  const mid = h / 2

  function fill(color: string | CanvasGradient) {
    c.fillStyle = color
    c.fill()
  }
  function line(color: string, thickness: number, path?: Path2D) {
    c.strokeStyle = color
    c.lineWidth = thickness
    if (path) c.stroke(path)
    else c.stroke()
  }
  function circle(x: number, z: number, r: number, color: string | CanvasGradient) {
    c.beginPath()
    c.arc(x, z, r, 0, tau)
    fill(color)
  }
  const washes = new Map<string, CanvasGradient>()
  function wash(x: number, z: number, r: number, tint: string, aspect = 1) {
    let g = washes.get(tint)
    if (!g) {
      g = c.createRadialGradient(0, 0, 0.43, 0, 0, 1)
      g.addColorStop(0, tint)
      g.addColorStop(1, tint.slice(0, 7) + '00')
      washes.set(tint, g)
    }
    c.save()
    c.translate(x, z)
    c.scale(r, r * aspect)
    circle(0, 0, 1, g)
    c.restore()
  }
  function ring(r: number, color: string, size: number, a = 0, b = tau) {
    c.beginPath()
    c.arc(0, 0, r, a, b)
    line(color, size)
  }
  function lozenge(x: number, z: number, a: number, b: number, color: string) {
    c.beginPath()
    c.moveTo(x - a, z)
    c.lineTo(x, z - b)
    c.lineTo(x + a, z)
    c.lineTo(x, z + b)
    c.closePath()
    fill(color)
  }

  // The joint along each shoulder bows out to form the shrine alcoves.
  // Use the same path to clip two different courses of masonry.
  function shoulder(side: number) {
    const edge = mid + 4.05 * side
    c.beginPath()
    c.moveTo(0, edge)
    for (const { x, z } of arena.runes) {
      if (side * (z - mid) < 0) continue
      c.lineTo(x - 4.7, edge)
      c.bezierCurveTo(x - 2.65, edge, x - 2.88, z + side * 2.83, x, z + side * 2.83)
      c.bezierCurveTo(x + 2.88, z + side * 2.83, x + 2.65, edge, x + 4.7, edge)
    }
    c.lineTo(w, edge)
  }

  const mineral = sampler(114)
  function stonework(lane: boolean) {
    const veins = veining(mineral)
    const tile = lane ? 2.5 : 1.86
    const row = lane ? 1.65 : 1.27
    const palette = lane
      ? ['#d1c4a9', '#cabd9f', '#dacfb7', '#cfc7ac', '#d5c8af']
      : ['#88a99d', '#90ad9d', '#9db6a7', '#82a298', '#9ab4a3']
    c.fillStyle = lane ? '#897b61' : '#4e7068'
    c.fillRect(0, 0, w, h)
    for (let j = -Math.ceil(mid / row); j <= Math.ceil(mid / row); j++) {
      const z = mid + (j - 0.5) * row
      for (let x = -tile + (j % 2) * tile * 0.5; x < w;) {
        const dx = tile * (0.78 + random() * 0.44)
        const r = 0.05 + random() * 0.12
        c.beginPath()
        c.moveTo(x, z + r)
        c.lineTo(x + r, z)
        c.lineTo(x + dx - r, z)
        c.lineTo(x + dx, z + r)
        c.lineTo(x + dx, z + row - r)
        c.lineTo(x + dx - r, z + row)
        c.lineTo(x + r, z + row)
        c.lineTo(x, z + row - r)
        c.closePath()
        fill(palette[Math.floor(random() * palette.length)])
        line('#41574c33', 0.135)
        line('#39494177', 0.049)
        // Trace across the long axis inside the chamfers. Batch all
        // three layers of calcite once per course of masonry.
        if (mineral() < 0.56) {
          const left = x + 0.07, right = x + dx - 0.07
          const top = z + r, bottom = z + row - r
          veins.trace([
            { x: left, z: top }, { x: left, z: bottom },
            { x: right, z: bottom }, { x: right, z: top },
          ])
        }
        c.beginPath()
        c.moveTo(x + 0.065, z + r)
        c.lineTo(x + 0.065, z + row - r)
        c.lineTo(x + r, z + row - 0.065)
        c.lineTo(x + dx - r, z + row - 0.065)
        line('#fff9de91', 0.057)
        if (random() < 0.27) {
          c.beginPath()
          c.moveTo(x + r, z)
          c.lineTo(x + r + 0.23, z + 0.21)
          c.lineTo(x + r + 0.43, z + 0.18)
          line('#68705a43', 0.038)
        }
        x += dx
      }
    }
    line('#65827718', 0.19, veins.seam)
    line('#fffee240', 0.057, veins.seam)
    line('#fff6d633', 0.038, veins.hairline)
  }
  stonework(false)
  for (const side of [-1, 1]) {
    shoulder(side)
    line('#26463d39', 1.55)
    line(ink, 1.07)
    line(brass, 0.96)
    line(cream, 0.88)
    line(ink, 0.76)
    line(jade, 0.61)
    line('#74c5a4', 0.42)
  }
  c.save()
  for (const side of [-1, 1]) {
    shoulder(side)
    c.lineTo(w, mid - side * h)
    c.lineTo(0, mid - side * h)
    c.clip()
  }
  stonework(true)
  c.restore()
  for (const side of [-1, 1]) {
    shoulder(side)
    line('#514c32', 0.26)
    line(brass, 0.2)
    line(gold, 0.137)
    line(cream, 0.056)
    // At the outer rail, a continuous strip of slate and gilt brackets.
    const z = mid + side * (mid - 0.52)
    c.fillStyle = ink
    c.fillRect(0, z - 0.41, w, 0.82)
    for (let i = 0; i < w; i += 2) {
      c.fillStyle = '#709989'
      c.fillRect(i + 0.04, z - 0.35, 1.92, 0.7)
      lozenge(i + 1, z, 0.55, 0.23, gold)
      lozenge(i + 1, z, 0.38, 0.13, ink)
    }
  }
  for (const side of [-1, 1]) {
    c.beginPath()
    c.moveTo(0, mid + side * 0.66)
    c.lineTo(w, mid + side * 0.66)
    line('#74533398', 0.144)
    line(gold, 0.082)
    line(cream, 0.039)
    for (let i = 0; i < w; i += 4) {
      lozenge(i + 1, mid + side * 0.66, 0.57, 0.19, brass)
      lozenge(i + 1, mid + side * 0.66, 0.43, 0.12, gold)
    }
  }

  // A split ginkgo leaf with a brass midrib, repeated at several scales.
  function fan(color: string | CanvasGradient, edge: string) {
    c.beginPath()
    c.moveTo(0, 0)
    c.quadraticCurveTo(-0.17, -0.45, -0.51, -0.8)
    c.quadraticCurveTo(-0.26, -1.07, -0.06, -0.99)
    c.lineTo(0, -0.81)
    c.lineTo(0.06, -0.99)
    c.quadraticCurveTo(0.26, -1.07, 0.51, -0.8)
    c.quadraticCurveTo(0.17, -0.45, 0, 0)
    fill(color)
    line(edge, 0.035)
    c.beginPath()
    for (const side of [-1, 1]) {
      c.moveTo(0, 0.14)
      c.quadraticCurveTo(0, -0.47, side * 0.25, -0.84)
    }
    line(edge, 0.026)
  }

  function setting(x: number, z: number, r: number, color: string, count: number) {
    wash(x, z, r * 1.16, '#5d604782')
    c.save()
    c.translate(x, z)
    c.scale(r, r)
    circle(0, 0, 1, ink)
    ring(0.958, brass, 0.055)
    ring(0.968, cream, 0.023)
    ring(0.873, color, 0.13)
    for (let i = 0; i < count; i++) {
      c.rotate(tau / count)
      ring(0.874, '#0a423752', 0.077, 0.067, tau / count - 0.067)
      ring(0.874, cream, 0.021, 0.067, tau / count - 0.067)
      lozenge(0.865, -0.012, 0.114, 0.081, '#322c2096')
      lozenge(0.875, 0, 0.102, 0.076, brass)
      lozenge(0.875, 0, 0.082, 0.057, gold)
      lozenge(0.875, 0, 0.052, 0.033, cream)
    }
    circle(0, 0, 0.79, '#e0d8b9')
    ring(0.77, brass, 0.034)
    ring(0.739, cream, 0.024)
    c.restore()
  }

  for (const p of arena.structures) {
    const r = p.kind === 'tower' ? 2.08 : 2.87
    setting(p.x, p.z, r, team[p.team], 8)
    circle(p.x, p.z, r * 0.62, '#96866c')
  }
  arena.bases.forEach(({ x, z }, i) => {
    c.save()
    c.translate(x, z)
    ring(FOUNTAIN_RADIUS, ink, 0.45)
    ring(FOUNTAIN_RADIUS, gold, 0.36)
    ring(FOUNTAIN_RADIUS, team[i], 0.23)
    for (let j = 0; j < 12; j++) {
      c.rotate(tau / 12)
      lozenge(FOUNTAIN_RADIUS, 0, 0.3, 0.22, cream)
      lozenge(FOUNTAIN_RADIUS, 0, 0.2, 0.12, brass)
      c.save()
      c.translate(0, -2.4)
      c.scale(1.4, 1.34)
      fan('#bbaa8144', '#a08b6059')
      c.restore()
    }
    c.restore()
  })
  for (const { x, z } of arena.runes) {
    wash(x + 0.19, z - 0.24, 2.76, '#20433e9a', 0.98)
    setting(x, z, 2.16, '#266861', 12)
    c.save()
    c.translate(x, z)
    for (let j = 0; j < 8; j++) {
      c.rotate(PI / 4)
      lozenge(1.07, 0, 0.38, 0.24, '#618e7a')
      lozenge(1.07, 0, 0.27, 0.15, '#9cdcc0')
    }
    circle(0, 0, 0.86, ink)
    ring(0.8, gold, 0.076)
    circle(0, 0, 0.67, '#6eaa93')
    c.restore()
  }

  // Sun boss with raised rays and folded, split ginkgo leaves. Paint the
  // shadow first so the relief survives low resolution and battery mode.
  const radius = 5.22
  setting(w / 2, mid, radius, '#378f7d', 16)
  c.save()
  c.translate(w / 2, mid)
  const jadePool = c.createRadialGradient(-0.73, 1.3, 0.1, 0, 0, 4)
  jadePool.addColorStop(0, '#77b997')
  jadePool.addColorStop(0.76, '#347e70')
  jadePool.addColorStop(1, '#1d514e')
  circle(0, 0, 3.79, jadePool)
  const leaf = c.createLinearGradient(-0.49, -0.78, 0.49, -0.81)
  leaf.addColorStop(0, '#b17c36')
  leaf.addColorStop(0.33, '#efbe65')
  leaf.addColorStop(0.51, '#ffe3a4')
  leaf.addColorStop(0.63, '#d7a254')
  leaf.addColorStop(1, '#f8d486')
  for (let j = 0; j < 10; j++) {
    c.rotate(tau / 10)
    lozenge(2.46, 0, 1.29, 0.24, ink)
    lozenge(2.42, 0, 1.19, 0.17, '#83ccaa')
    lozenge(2.42, 0, 0.86, 0.071, cream)
    c.save()
    c.translate(0.08, -1.15)
    c.scale(1.7, 2.38)
    fan('#64542994', '#5f634c')
    c.translate(-0.04, 0.048)
    fan(leaf, '#ffe4a4')
    c.beginPath()
    for (const dir of [-1, 1]) {
      c.moveTo(0, 0)
      c.quadraticCurveTo(dir * 0.07, -0.55, dir * 0.38, -0.87)
      c.moveTo(0, -0.25)
      c.quadraticCurveTo(dir * 0.04, -0.71, dir * 0.14, -0.96)
    }
    line('#a874318c', 0.024)
    c.restore()
  }
  // The inset sun has eight gilt petals with two differently cut faces.
  // Leave a deep green interval between them at gameplay scale.
  circle(0.07, -0.07, 1.59, '#423724')
  circle(0, 0, 1.51, '#b57d39')
  ring(1.43, '#ffe7aa', 0.097)
  circle(0, 0, 1.35, ink)
  circle(0, 0, 1.22, '#367e6d')
  for (let j = 0; j < 8; j++) {
    c.rotate(PI / 4)
    lozenge(0.72, 0, 0.54, 0.29, brass)
    lozenge(0.72, 0, 0.47, 0.24, gold)
    c.beginPath()
    c.moveTo(0.27, 0)
    c.lineTo(1.19, 0)
    c.lineTo(0.72, 0.24)
    fill(cream)
  }
  circle(0, 0, 0.42, ink)
  const sun = c.createRadialGradient(-0.12, 0.12, 0.035, 0, 0, 0.36)
  sun.addColorStop(0, '#fff0bd')
  sun.addColorStop(0.7, '#f2c064')
  sun.addColorStop(1, '#c4883e')
  circle(0, 0, 0.355, sun)
  c.restore()

  // Baked contact shade and leaf litter survive battery mode.
  for (let i = 0; i < 94; i++) {
    wash(random() * w, random() * h, 1.4 + 4 * random(), i % 2 ? '#fff3ae19' : '#316c8017', 0.76)
  }
  for (const { x, z, r } of arena.rocks) {
    wash(x + 0.63, z - 0.46, r * 1.46, '#24465762')
    wash(x, z, r * 1.39, '#254947dc')
    circle(x + 0.29, z - 0.25, r + 0.06, '#2038338c')
    for (let i = 0; i < 28; i++) {
      const a = random() * tau, d = r + random() ** 2 * 2.87
      const size = 0.09 + random() * 0.18
      c.save()
      c.translate(x + cos(a) * d, z + sin(a) * d)
      c.rotate(a)
      c.scale(size, size)
      fan(i % 3 ? '#e19c47' : '#dc7050', '#ffcd6a')
      c.restore()
    }
  }
  for (const { x, z, r } of arena.brush) {
    wash(x, z, r * 1.18, '#185439d1')
    circle(x, z, r, '#396e42b8')
  }
  for (const side of [-1, 1]) {
    const edge = mid + side * mid
    const shade = c.createLinearGradient(0, edge, 0, edge - side * 2.8)
    shade.addColorStop(0, '#173b46aa')
    shade.addColorStop(0.4, '#1f404839')
    shade.addColorStop(1, '#22404900')
    c.fillStyle = shade
    c.fillRect(0, edge, w, -side * 2.8)
    for (let x = 0; x <= w; x += 4) wash(x + 0.36, edge, 0.92, '#11353889', 1.57)
    wash(w / 2 + side * w / 2, mid, 3.75, '#28435457', 1.85)
  }
  return canvas
}
