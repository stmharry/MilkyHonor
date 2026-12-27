import * as T from 'three'
import type { Arena, Vec } from '../sim/types.ts'
import { sampler, tau } from './terrain/garden.ts'

const leaf = 0,
  mote = 1,
  glint = 2,
  mist = 3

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
  for (let tier = 2; tier >= 0; tier--) {
    const step = tier === 0 ? 9 : 12
    for (let x = -4; x < width + 4; x += step) {
      for (let z = -4; z < height + 4; z += step) {
        add(leaf, x + step * random(), 0.14, z + step * random(), 0.16 + 0.125 * random())
        add(mote, x + step * random(), 0.18, z + step * random(), 0.11 + 0.09 * random())
      }
    }
    arena.bases.forEach(({ x, z }, team) => {
      const angle = (team ? 0 : Math.PI) - (mode === 'classic' ? Math.PI / 4 : 0)
      const radius = mode === 'classic' ? 4.65 : 3.42
      for (let i = 0; i < 6; i++) {
        const a = angle + (i + random() - 3) * 0.4,
          r = radius * (0.78 + 0.16 * random())
        add(glint, x + r * Math.cos(a), 0.23, z + r * Math.sin(a), 0.15 + 0.12 * random())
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
    float speed = kind < .5 ? .13 : (kind < 1.5 ? .21 : (kind < 2.5 ? .52 : .29));
    float life = fract(clock * drift.y * speed + drift.x);
    float phase = 6.283185 * drift.w + clock * drift.y;
    float fade = smoothstep(0., .16, life) * (1. - smoothstep(.72, 1., life));
    fade *= 1. - smoothstep(1024., 2304., distance2);
    local = position.xy;
    vec2 quad = local * drift.z;
    if (kind < .5) {
      p.x += 3.9 * (life - .5) + .63 * sin(phase * 1.9);
      p.z += .85 * cos(phase * 1.44);
      p.y += 4.8 * (1. - life) + .19 * cos(phase * 2.1);
      float spin = phase * 1.12 + .84 * sin(phase * 2.);
      float s = sin(spin), c = cos(spin);
      quad.x *= .68 + .32 * cos(phase * 3.6);
      quad = mat2(c, s, -s, c) * quad;
      fade *= .83 * (.37 + .63 * smoothstep(4., 60., distance2));
    } else if (kind < 2.5) {
      float water = step(1.5, kind);
      p.xz += vec2(cos(phase), sin(phase)) * mix(.51, .095, water);
      p.y += life * mix(2.45, 1.05, water);
      fade *= mix(.61, .93, water);
      quad *= .83 + .17 * sin(phase * 3.);
    } else {
      p.y += life * drift.z * .63;
      p.xz += vec2(life - .5, .21 * cos(phase)) * drift.z;
      quad *= vec2(1.31, .64) * (.77 + .44 * life);
      fade *= .175;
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
      rgb = mix(vec3(.69,.165,.012),vec3(1.,.685,.08),clamp(.52*h+.28*paint.z,0.,1.));
      rgb *= 1. - .27 * smoothstep(.0,.08,abs(q.x-.42*h));
    } else if (paint.x < 2.5) {
      float star = max(0., 1. - q.x - q.y - 6.5*q.x*q.y);
      float core = smoothstep(.59, .98, disk);
      float water = step(1.5,paint.x);
      a *= mix(core + disk*.22, star*star*2. + .21*disk, water);
      rgb = mix(vec3(.55,1.,.91),vec3(1.,.96,.63),paint.z);
      rgb = mix(rgb,vec3(1.),core);
    } else {
      a *= disk*disk;
      rgb = vec3(.62,.95,.93);
    }
    gl_FragColor = vec4(rgb, min(1.,a));
    #include <colorspace_fragment>
  }
`

export function ambience(scene: T.Scene, arena: Arena) {
  const { geometry, counts } = scatter(arena)
  const clock = { value: 0 }
  const focus = new T.Vector2(arena.width / 2, arena.height / 2)
  const material = new T.ShaderMaterial({
    uniforms: { clock, focus: { value: focus } },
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
    setFocus(p: Vec, tier: number) {
      focus.set(p.x, p.z)
      geometry.instanceCount = counts[tier] ?? counts[0]
    },
    update(time: number) {
      clock.value = time
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
