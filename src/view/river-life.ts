import * as T from 'three'
import type { Arena, Frame, Vec } from '../sim/types.ts'
import { sampler, tau } from './terrain/garden.ts'

// The opaque river plate is at y=0. Paint just above it and below the kerbs,
// lily pads and gameplay rings. In fish space +x points towards the nose.
const vertexShader = /* glsl */ `
  attribute vec4 pose;
  attribute vec4 markings;
  varying vec2 local;
  varying vec4 koi;
  void main() {
    local = position.xy * vec2(1.05, .64);
    koi = markings;
    vec2 p = pose.xy + mat2(pose.zw, -pose.w, pose.z) * local;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, .012, p.y, 1.);
  }`

const fragmentShader = /* glsl */ `
  varying vec2 local;
  varying vec4 koi;

  float oval(vec2 p, vec2 radius) {
    vec2 q = p / radius;
    return 1. - dot(q, q);
  }
  void main() {
    float x = local.x;
    float swing = max(0., .38 - x);
    float y = local.y - (.105 + .048 * koi.y) * swing * swing * sin(koi.x + 3.7 * x);
    float flank = abs(y);
    float gill = x - .28;
    float width = .19 + .081 * x - .18 * pow(max(0., -x), 1.3);
    float trunk = min(width - flank, .64 - x - 3.2 * y * y);
    trunk = min(trunk, x + .55);

    // Paired silk fins and a divided, trailing caudal fan.
    vec2 fin = vec2(gill + .74 * flank, flank - .204);
    float fins = oval(fin, vec2(.126, .16));
    float tail = min(-x - .46, .94 + x - .95 * abs(flank - .206));
    tail = min(tail, -.49 * x - .18 - flank);
    float body = smoothstep(-.029, .018, trunk);
    float silk = smoothstep(-.028, .018, max(fins * .071, tail));
    float shade = max(0., oval(vec2(x - .12, y + .084), vec2(.84, .32)));
    float shadow = .34 * shade * shade;

    // A vermilion cap and broken saddles on ivory, or gold over dark teal.
    float saddle = cos(11. * x + koi.z + 3.8 * y) + .56 * sin(18. * y + 6. * x);
    float patchMask = smoothstep(.28, .51, saddle) + smoothstep(.32, .41, x - 1.6*y*y);
    float gold = step(.65, koi.w);
    vec3 lacquer = mix(vec3(.94,.135,.029), vec3(.98,.46,.046), gold);
    vec3 scales = mix(vec3(.89,.85,.68), vec3(.028,.19,.21), gold);
    scales = mix(scales, lacquer, min(1., patchMask));
    scales *= .71 + .29 * smoothstep(.0,.126,trunk);
    scales += vec3(.16,.14,.081) * smoothstep(.89,1.,cos(30.*x - flank*13.))
            * smoothstep(.0,.08,trunk);
    scales *= 1. - .35 * (1. - smoothstep(.0,.03,abs(gill + 1.6*y*y)));
    float eye = length(vec2(x - .46, flank - .124));
    scales = mix(vec3(.01,.043,.05), scales, smoothstep(.018,.053,eye));
    vec3 veil = mix(vec3(.91,.66,.38), vec3(.81,.91,.78), .5 + .5 * sin(47.*flank + x*6.));
    float opacity = mix(.55 * silk, .83, body);
    vec3 fish = mix(veil, scales, body);
    fish = mix(fish, vec3(.041,.44,.45), .13 + .10 * koi.y);
    vec3 rgb = mix(vec3(.008,.059,.067), fish, clamp(opacity * 2., 0., 1.));
    gl_FragColor = vec4(rgb, opacity + shadow * (1. - opacity));
    #include <colorspace_fragment>
  }`

// Swim small circuits along the actual channel. Leave space at the bosses,
// turns and fords for a burst of speed without crossing dry land.
function shoal(arena: Arena) {
  const random = sampler(891)
  const fish = []
  function margin(p: Vec) {
    if (arena.camps.some((c) => (c.kind === 'tyrant' || c.kind === 'overlord') && c.x === p.x && c.z === p.z))
      return 5.5
    if (Object.values(arena.roads).some((road) => road.some((q) => q.x === p.x && q.z === p.z))) return 5
    return 2.2
  }
  for (let i = 1; i < arena.river.length; i++) {
    const a = arena.river[i - 1],
      b = arena.river[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const dx = (b.x - a.x) / length,
      dz = (b.z - a.z) / length
    const start = margin(a),
      end = length - margin(b)
    const reach = (end - start) / 2
    if (reach < 0.85) continue
    const phase = random() * tau
    for (let j = 0; j < (reach > 2.6 ? 2 : 1); j++) {
      fish.push({
        x: a.x + dx * (start + reach),
        z: a.z + dz * (start + reach),
        dx,
        dz,
        reach,
        span: 0.74 + random() * 0.41,
        phase: phase + j * 1.15,
        speed: (0.75 + 0.33 * random()) / reach,
        scale: j ? 0.68 : 0.82 + 0.16 * random(),
        pattern: random(),
        startled: -Infinity,
        fleeX: 0,
        fleeZ: 0,
      })
    }
  }
  return fish
}

export function riverLife(scene: T.Scene, arena: Arena) {
  const fish = shoal(arena)
  const geometry = new T.InstancedBufferGeometry()
  const pose = new T.InstancedBufferAttribute(new Float32Array(4 * fish.length), 4).setUsage(T.DynamicDrawUsage)
  const markings = new T.InstancedBufferAttribute(new Float32Array(4 * fish.length), 4).setUsage(
    T.DynamicDrawUsage,
  )
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geometry.setIndex([0, 2, 1, 0, 3, 2])
  geometry.setAttribute('pose', pose)
  geometry.setAttribute('markings', markings)
  geometry.instanceCount = 0
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'River koi'
  mesh.frustumCulled = false
  mesh.renderOrder = -2
  scene.add(mesh)
  return {
    update(time: number, frame: Frame | undefined, focus: Vec, tier: number, reset: boolean) {
      let count = 0
      for (const k of fish) {
        if (reset) k.startled = -Infinity
        if (tier === 2 && k.scale < 0.7) continue
        const angle = time * k.speed + k.phase
        const along = k.reach * Math.sin(angle),
          across = k.span * Math.cos(angle)
        const x = k.x + k.dx * along - k.dz * across,
          z = k.z + k.dz * along + k.dx * across
        // Retain only the fish's escape impulse. Never track an actor after
        // a visibility change or consult a hidden movement destination.
        if (frame && time - k.startled > 2.6) {
          let closest = 2.25 ** 2
          for (const u of frame.units) {
            if (!u.moving || u.hp <= 0 || u.x < 0 || u.z < 0) continue
            const dx = x - u.x,
              dz = z - u.z,
              d = dx * dx + dz * dz
            if (d >= closest) continue
            closest = d
            const size = 1.32 / Math.sqrt(d || 1)
            k.fleeX = (d ? dx : k.dx) * size
            k.fleeZ = (d ? dz : k.dz) * size
            k.startled = time
          }
        }
        if ((x - focus.x) ** 2 + (z - focus.z) ** 2 > 48 ** 2) continue
        const age = time - k.startled
        const t = age < 0.35 ? age / 0.35 : Math.max(0, 1 - (age - 0.35) / 1.9)
        const dart = t * t * (3 - 2 * t)
        const burst = (6 * t * (1 - t)) / (age < 0.35 ? 0.35 : -1.9)
        const forward = k.speed * k.reach * Math.cos(angle),
          lateral = -k.speed * k.span * Math.sin(angle)
        const vx = k.dx * forward - k.dz * lateral + k.fleeX * burst
        const vz = k.dz * forward + k.dx * lateral + k.fleeZ * burst
        const scale = k.scale / (Math.hypot(vx, vz) || 1)
        pose.setXYZW(count, x + k.fleeX * dart, z + k.fleeZ * dart, vx * scale, vz * scale)
        markings.setXYZW(count, time * 6.3 + k.phase + 8 * dart, dart, k.phase, k.pattern)
        count++
      }
      geometry.instanceCount = count
      // Leave the zero-instance batch in the opening pass so the shader
      // compiles even when the camera starts in the far sanctuary.
      if (count) pose.needsUpdate = markings.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
