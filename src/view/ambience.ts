import * as T from 'three'
import type { Arena, Frame, Vec } from '../sim/types.ts'
import { riverLife } from './river-life.ts'
import { wildlife } from './wildlife.ts'
import { fixtures } from './terrain/courts.ts'
import { offset, sampler, tau } from './terrain/garden.ts'

const leaf = 0,
  blossom = 1,
  pollen = 2,
  mist = 3,
  pool = 4,
  halo = 5

// World anchors, phase and size are immutable. Each quality level is a
// prefix of the next, including a sample from every fountain and waterfall.
function scatter(arena: Arena) {
  const random = sampler(5137)
  const anchors: number[] = [],
    motion: number[] = [],
    counts: number[] = []
  const { width, height, mode } = arena
  // Match the impact rows in makeTerrain and garden.falls.
  const falls = mode === 'duel' ? [0.39, 0.76] : [0.19, 0.5, 0.81]
  const sprayWidth = mode === 'duel' ? 4.1 : 5.62
  function add(kind: number, x: number, y: number, z: number, radius: number) {
    anchors.push(x, y, z, kind)
    motion.push(random(), 0.78 + 0.44 * random(), radius, random())
  }
  // Sunweave's hanging lanterns carry their own moving light batch.
  // Project the court lamps onto stone, keeping the glow at wick height.
  if (mode !== 'aram') {
    const { gates, braziers } = fixtures(arena)
    for (const { x, z, blue } of braziers) {
      const phase = random()
      anchors.push(x, 0.082, z, pool, x, 1.17, z, halo)
      motion.push(phase, 1, 2.34, +blue, phase, 1, 1.21, +blue)
    }
    for (const { p, angle } of gates) {
      for (const side of [-1, 1]) {
        const [x, , z] = offset(offset(p, angle, -0.49), angle + Math.PI / 2, 2.85 * side)
        // The hanging lanterns sit over the lip. For a gate pool drift.yzw
        // holds the gate-relative lamp offset and radius of the landing.
        const phase = random()
        anchors.push(x, 0.435, z, pool, x, 2.52, z, halo)
        motion.push(phase, x - p[0], z - p[2], mode === 'duel' ? 2.29 : 2.98, phase, 1, 1.35, 0)
      }
    }
  }
  for (let tier = 2; tier >= 0; tier--) {
    const step = tier === 0 ? 9 : 12
    for (let x = -4; x < width + 4; x += step) {
      for (let z = -4; z < height + 4; z += step) {
        add(leaf, x + step * random(), 0.14, z + step * random(), 0.215 + 0.13 * random())
        if (random() < 0.6)
          add(blossom, x + step * random(), 0.24, z + step * random(), 0.14 + 0.082 * random())
      }
    }
    arena.bases.forEach(({ x, z }, team) => {
      const angle = (team ? 0 : Math.PI) - (mode === 'classic' ? Math.PI / 4 : 0)
      const radius = mode === 'classic' ? 4.65 : 3.42
      for (let i = 0; i < 3; i++) {
        const a = angle + (i + random() - 1.5) * 0.8,
          r = radius * (0.78 + 0.16 * random())
        add(pollen, x + r * Math.cos(a), 0.23, z + r * Math.sin(a), 0.09 + 0.064 * random())
      }
    })
    if (mode === 'aram') {
      // Sunweave has a gorge below the parapets instead of a lagoon.
      for (const side of [-1, 1])
        for (let i = 0; i < 12; i++) {
          const z = (side < 0 ? 0 : height) + side * (2 + random() * 6)
          add(mist, ((i + random()) * width) / 12, -3.1, z, 1.8 + random() * 1.8)
        }
    } else {
      // Low veils collect at the foot of the karst, beyond the lanes.
      for (const side of [-1, 1]) {
        const edge = side < 0 ? -8.67 : 8.67
        for (let x = -8; x < width + 10; x += 11)
          add(mist, x + 4 * random(), 0.63 + random(), edge + (side < 0 ? 0 : height), 4 + 1.64 * random())
        for (let z = 0; z < height + 10; z += 9)
          add(mist, edge + (side < 0 ? 0 : width), 0.32 + random(), z + 2 * random(), 3.8 + 1.74 * random())
      }
      for (const fraction of falls)
        for (let i = 0; i < 5; i++) {
          const x = width * fraction + sprayWidth * ((i + random()) / 5 - 0.5)
          add(mist, x, 0.26, -4.05 + random() * 0.67, 0.73 + 0.73 * random())
        }
      for (const camp of arena.camps) {
        if (camp.kind !== 'overlord' && camp.kind !== 'tyrant') continue
        for (let i = 0; i < 6; i++) {
          const a = (tau * (i + random())) / 6,
            r = 3.2 + random() * 1.1
          add(mist, camp.x + r * Math.cos(a), 0.14, camp.z + r * Math.sin(a), 0.94 + 0.76 * random())
        }
      }
    }
    counts[tier] = anchors.length / 4
  }
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geometry.setAttribute('anchor', new T.InstancedBufferAttribute(new Float32Array(anchors), 4))
  geometry.setAttribute('drift', new T.InstancedBufferAttribute(new Float32Array(motion), 4))
  geometry.instanceCount = counts[0]
  return { geometry, counts }
}

const vertexShader = `
  attribute vec4 anchor;
  attribute vec4 drift;
  uniform vec2 focus;
  uniform float clock;
  varying vec2 local;
  varying vec3 paint;
  varying vec3 landing;
  void main() {
    vec3 p = anchor.xyz;
    float kind = anchor.w;
    vec2 delta = p.xz - focus;
    float distance2 = dot(delta, delta);
    // Skip motion on distant quads. Camera motion never moves the emitters.
    if (distance2 > 2304.) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    float wind = .31 * p.x - .17 * p.z - 1.34 * clock;
    float gust = smoothstep(.18, 1., sin(wind));
    float speed = kind < 1.5 ? .115 : (kind < 2.5 ? .29 : .21);
    float life = fract(clock * drift.y * speed + drift.x);
    float phase = 6.283185 * drift.w + clock * drift.y;
    float fade = 1. - smoothstep(1024., 2304., distance2);
    local = position.xy;
    landing = vec3(0.);
    vec2 quad = local * drift.z;
    if (kind > 3.5) {
      float flame = 6.283185 * drift.x + clock * 4.56;
      fade *= .89 + .07 * sin(flame) + .04 * cos(flame * 2.18) + .07 * gust;
      paint = vec3(kind, fade, drift.w);
      if (kind < 4.5) {
        if (drift.w > 1.) {
          quad = local * 2.48;
          landing = vec3(drift.yz + vec2(quad.x, -quad.y), drift.w);
          paint.z = 0.;
        }
        p.xz += vec2(quad.x, -quad.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      } else {
        vec4 view = modelViewMatrix * vec4(p, 1.);
        view.xyz += vec3(quad, .29);
        gl_Position = projectionMatrix * view;
      }
      return;
    }
    fade *= smoothstep(0., .16, life) * (1. - smoothstep(.72, 1., life));
    vec2 breeze = vec2(1., -.55);
    if (kind < 1.5) {
      p.xz += breeze * (5.2 * (life - .5) + .51 * gust);
      p.xz += vec2(.36 * sin(phase * 1.9), .52 * cos(phase * 1.44));
      p.y += 4.6 * (1. - life) + .19 * cos(phase * 2.1) + .23 * gust;
      float spin = phase * 1.12 + .84 * sin(phase * 2.) + gust;
      float s = sin(spin), c = cos(spin);
      quad.x *= .67 + .33 * cos(phase * 3.6);
      quad = mat2(c, s, -s, c) * quad;
      fade *= .87 * (.46 + .54 * smoothstep(4., 54., distance2));
    } else if (kind < 2.5) {
      p.xz += .19 * vec2(cos(phase), sin(phase)) + breeze * life * .48;
      p.y += life * 1.52;
      fade *= .62;
    } else {
      p.y += life * drift.z * .47;
      p.xz += (breeze * (life - .5 + .14 * gust) + vec2(0., .16 * cos(phase))) * drift.z;
      quad *= vec2(1.58, .58) * (.75 + .47 * life);
      fade *= .19;
    }
    paint = vec3(kind, fade, drift.w);
    vec4 view = modelViewMatrix * vec4(p, 1.);
    view.xy += quad;
    gl_Position = projectionMatrix * view;
  }
`

const fragmentShader = `
  varying vec2 local;
  varying vec3 paint;
  varying vec3 landing;
  void main() {
    float a = paint.y;
    vec2 q = abs(local);
    float disk = max(0., 1. - dot(q,q));
    vec3 rgb;
    if (paint.x < .5) {
      // Twin rounded lobes, a cleft at the crown and a slender petiole.
      float h = local.y + .42;
      float fan = min(h * .89 - q.x, 1.24 - h - .71 * q.x*q.x);
      fan = min(fan, 1. - h + 1.7 * q.x);
      float stem = min(.053 - q.x, -h);
      a *= smoothstep(-.08,.04,max(fan,stem));
      float light = clamp(.53*h+.28*paint.z,0.,1.);
      rgb = mix(vec3(.66,.16,.009),vec3(1.,.71,.083),light);
      rgb *= .89 + .11 * cos(26. * q.x / max(h, .1));
      rgb += vec3(.13,.11,.045) * smoothstep(.99,1.22,h+.71*q.x*q.x);
    } else if (paint.x < 1.5) {
      // Blush at the stem, with a turned lip split in two at its tip.
      float x = local.x - .14 * local.y * local.y;
      float petal = min(.75 - local.y*local.y - 2.4*x*x, .52 - local.y + 1.64*abs(x));
      a *= smoothstep(-.095,.11,petal);
      rgb = mix(vec3(.92,.21,.25),vec3(1.,.88,.76),smoothstep(-.81,.6,local.y-.46*x));
    } else if (paint.x < 2.5) {
      a *= disk * disk;
      rgb = mix(vec3(.96,.59,.19), vec3(1.,.89,.54), disk);
    } else if (paint.x < 3.5) {
      float wisps = sin(7. * local.x + 3. * local.y + 6. * paint.z);
      a *= disk * disk * (.82 + .18 * wisps);
      rgb = mix(vec3(.47,.78,.79),vec3(.89,.97,.87), disk);
    } else {
      if (landing.z > 0.) a *= 1. - smoothstep(landing.z - .19, landing.z, length(landing.xy));
      float r = dot(q,q);
      float warmth = disk * disk / (1. + 3.5*r);
      a *= warmth * (paint.x < 4.5 ? .57 : .37);
      rgb = mix(vec3(1.,.45,.059), vec3(1.,.84,.29), warmth);
      rgb = mix(rgb, vec3(.32,.85,.98), .74 * paint.z);
    }
    gl_FragColor = vec4(rgb, min(1.,a));
    #include <colorspace_fragment>
  }
`

export function ambience(scene: T.Scene, arena: Arena) {
  const { geometry, counts } = scatter(arena)
  const clock = { value: 0 }
  const focus = { x: arena.width / 2, z: arena.height / 2 }
  const center = new T.Vector2(focus.x, focus.z)
  const wings = wildlife(scene, arena)
  const koi = arena.mode === 'classic' ? riverLife(scene, arena) : undefined
  let level = 0
  const material = new T.ShaderMaterial({
    uniforms: { clock, focus: { value: center } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Cloudrise wind and spray'
  mesh.frustumCulled = false
  scene.add(mesh)
  return {
    warm: wings.warm,
    setFocus(p: Vec, tier: number) {
      focus.x = p.x
      focus.z = p.z
      center.set(p.x, p.z)
      level = tier
      geometry.instanceCount = counts[tier] ?? counts[0]
    },
    update(time: number, frame?: Frame) {
      const reset = !frame || time < clock.value || time - clock.value > 0.25
      wings.update(time, frame, focus, level, reset)
      koi?.update(time, frame, focus, level, reset)
      clock.value = time
    },
    dispose() {
      wings.dispose()
      koi?.dispose()
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
