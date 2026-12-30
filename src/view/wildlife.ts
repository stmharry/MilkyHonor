import * as T from 'three'
import type { Arena, Frame, GameEvent, Vec } from '../sim/types.ts'
import type { UploadStage } from './upload.ts'
import { sampler, tau, type Point } from './terrain/garden.ts'

const { sin, cos } = Math
type Species = 'crane' | 'butterfly' | 'dragonfly'

// A little folded wing study in local coordinates. +X is the bill, +/-Z
// the wingspan. Keep a separate rigid torso so the wing beat doesn't bend
// the neck, legs or abdomen. Build each of the three patterns only once.
function pattern(species: Species) {
  const points: number[] = [],
    paint: number[] = []
  const ink = 0x233342,
    ivory = 0xfff7dc
  const color = new T.Color()
  function triangle(a: Point, b: Point, c: Point, tint: number) {
    points.push(...a, ...b, ...c)
    color.setHex(tint)
    for (let i = 0; i < 3; i++) paint.push(color.r, color.g, color.b)
  }
  function body(back: number, front: number, radius: number, y: number, tint: number) {
    const center = back + (front - back) * 0.64
    const ridge: Point = [center, y + radius, 0]
    for (const s of [-1, 1]) {
      const side: Point = [center, y, s * radius]
      triangle([back, y, 0], side, ridge, tint)
      triangle([front, y, 0], ridge, side, tint)
    }
  }
  if (species === 'crane') {
    body(-0.52, 0.32, 0.135, 0, ivory)
    body(0.13, 0.69, 0.054, 0.04, ink)
    body(0.52, 0.77, 0.084, 0.068, ivory)
    body(0.6, 0.73, 0.052, 0.138, 0xd73022)
    body(0.71, 1.02, 0.033, 0.078, 0xb97823)
    for (const s of [-1, 1]) {
      triangle([-0.25, 0.025, 0], [-0.46, 0.02, 0.076 * s], [-0.99, -0.06, 0.058 * s], ink)
    }
  } else if (species === 'dragonfly') {
    body(-0.39, 0.06, 0.038, 0, 0x078d9f)
    body(-0.08, 0.18, 0.065, 0.012, 0x113e50)
    body(0.09, 0.22, 0.064, 0.036, 0x45dbb9)
  } else {
    body(-0.17, 0.16, 0.038, 0, ink)
  }
  const torso = points.length
  for (const s of [-1, 1]) {
    const p = (x: number, z: number, y = 0): Point => [x, y, s * z]
    if (species === 'crane') {
      // Ivory coverts, blue-grey trailing shadows and splayed black primaries.
      const shoulder = p(0.19, 0.035, 0.06),
        back = p(-0.27, 0.03, 0.03)
      const elbow = p(0.28, 0.57, 0.135),
        wrist = p(0.14, 0.83, 0.106),
        edge = p(-0.29, 0.65, 0.056)
      triangle(shoulder, back, elbow, ivory)
      triangle(back, edge, elbow, 0xd9e0da)
      triangle(elbow, edge, wrist, ivory)
      triangle(back, p(-0.42, 0.45), edge, 0x92a6ac)
      for (let j = 0; j < 5; j++) {
        const tip = p(0.16 - 0.157 * j, 1.05 - 0.016 * j * j, -0.043)
        triangle(wrist, edge, tip, j === 0 ? ivory : ink)
        triangle(edge, tip, p(0.04 - 0.15 * j, 0.98 - 0.016 * j * j), 0x405363)
      }
    } else if (species === 'butterfly') {
      const root = p(0.025, 0),
        shoulder = p(0.25, 0.26),
        tip = p(0.17, 0.386, 0.043)
      const notch = p(-0.044, 0.281),
        tail = p(-0.249, 0.256, 0.031),
        heel = p(-0.194, 0.116)
      triangle(root, shoulder, tip, ink)
      triangle(root, tip, notch, 0xe68a13)
      triangle(root, notch, tail, ink)
      triangle(root, tail, heel, 0xec7826)
      triangle(root, p(0.216, 0.238, 0.028), p(0.124, 0.33, 0.062), 0xffda59)
      triangle(root, p(-0.075, 0.253, 0.021), p(-0.199, 0.224, 0.041), 0xffb624)
      triangle(p(0.149, 0.314, 0.052), p(0.204, 0.303, 0.042), p(0.18, 0.36, 0.047), ivory)
    } else {
      for (const d of [-1, 1]) {
        const tip = p(0.029 + d * 0.143, 0.431, 0.028),
          edge = p(0.026 + d * 0.224, 0.365, 0.014)
        const root = p(0.056 + d * 0.031, 0),
          fold = p(0.035 + d * 0.035, 0.29, 0.062)
        triangle(root, fold, edge, 0x72bdbb)
        triangle(fold, edge, tip, 0xbff3ee)
        triangle(edge, tip, p(0.027 + d * 0.217, 0.423, 0.021), ink)
      }
    }
  }
  return { vertices: new Float32Array(points), colors: new Float32Array(paint), torso }
}

type Pattern = ReturnType<typeof pattern>

function gardens(arena: Arena) {
  const random = sampler(707)
  const insects: (Vec & { y: number; dragon: boolean; phase: number })[] = []
  // Follow the same seeded lily beds as makeTerrain. Each clump draws six
  // radii from that stream. Flight phases use a separate seed.
  const beds = sampler(931)
  for (let i = 1; i < arena.river.length; i++) {
    const a = arena.river[i - 1],
      b = arena.river[i]
    const dx = b.x - a.x,
      dz = b.z - a.z
    for (const s of [-1, 1]) {
      const t = 0.23 + 0.57 * beds(),
        r = (s * (arena.riverWidth * 0.5 - 1.01)) / Math.hypot(dx, dz)
      if ((i % 2 ? 1 : -1) === s) {
        insects.push({
          x: a.x + t * dx - r * dz,
          z: a.z + t * dz + r * dx,
          y: 0.74,
          dragon: i % 3 !== 0,
          phase: random() * tau,
        })
      }
      for (let j = 0; j < 6; j++) beds()
    }
  }
  arena.rocks.forEach(({ x, z, r }, i) => {
    if (i % (arena.mode === 'classic' ? 4 : 2) !== 0) return
    const side = z < arena.height / 2 ? 1 : -1
    const pond = arena.mode === 'duel' && i % 4 === 0
    insects.push({
      x: x + (pond ? 0.82 : 0) * r,
      z: z + side * (pond ? -0.84 : 0.92) * r,
      y: pond ? 0.83 : arena.mode === 'aram' ? 1.43 : 1.78,
      dragon: pond || i % 5 === 2,
      phase: random() * tau,
    })
  })
  return insects
}

// Announcements without coordinates are deliberately public even outside
// vision. Never infer the location from the announced tower, kill or camp.
function major(e: GameEvent, f: Frame) {
  if (e.x < 0 || e.z < 0) return false
  if (e.type === 'tower') return e.tag !== 'crystal'
  if (e.type === 'kill' || (e.type === 'objective' && (e.tag === 'tyrant' || e.tag === 'overlord'))) return true
  // A cast always starts with an aim point. Fog can strip it even
  // while leaving the caster's position and the spell name public.
  if (e.type !== 'cast' || e.slot !== 2 || !e.to) return false
  let actor = false,
    opponent = false
  for (const u of f.units) {
    if (u.hp <= 0 || u.kind !== 'hero' || u.x < 0 || u.z < 0) continue
    if (u.id === e.source) actor = true
    if (u.team !== e.team && (u.x - e.x) ** 2 + (u.z - e.z) ** 2 < 81) opponent = true
  }
  return actor && opponent
}

export function wildlife(scene: T.Scene, arena: Arena) {
  const insects = gardens(arena)
  const crane = pattern('crane'),
    dragon = pattern('dragonfly'),
    butterfly = pattern('butterfly')
  // Two independent takeoffs at most, three birds in each. Keep the old
  // launch site on cooldown so a teamfight doesn't continually flush birds.
  const flights = Array.from({ length: 2 }, () => ({ time: -Infinity, id: -1, x: 0, z: 0, heading: 0 }))
  // On the bridge every third planted plinth carries a little roof.
  const perches = arena.mode === 'aram' ? arena.rocks.filter((_, i) => i % 3 === 2) : arena.rocks
  function launch(e: GameEvent) {
    let flight = flights[0]
    for (const other of flights) {
      if (other.id === e.id && other.time === e.time) return
      if (e.time - other.time < 8 && (e.x - other.x) ** 2 + (e.z - other.z) ** 2 < 22 ** 2) return
      if (other.time < flight.time) flight = other
    }
    if (e.time - flight.time < 5) return
    let nearest = Infinity
    for (const peak of perches) {
      const dx = peak.x - e.x,
        dz = peak.z - e.z
      const d = dx * dx + dz * dz
      if (d >= nearest) continue
      nearest = d
      flight.x = peak.x
      flight.z = peak.z
      // Bank across the edge of the fight, keeping the centre clear.
      flight.heading = Math.atan2(dz, dx) + 1.88
    }
    if (nearest < Infinity) {
      flight.id = e.id
      flight.time = e.time
    }
  }

  // All moving silhouettes and their real shadows share the same posed
  // positions. Compact visible triangles into a fixed allocation.
  const capacity =
    insects.length * Math.max(dragon.vertices.length, butterfly.vertices.length) +
    3 * flights.length * crane.vertices.length
  const positions = new T.BufferAttribute(new Float32Array(capacity), 3).setUsage(T.DynamicDrawUsage)
  const colors = new T.BufferAttribute(new Float32Array(capacity), 3).setUsage(T.DynamicDrawUsage)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', colors)
  geometry.setDrawRange(0, 0)
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    flatShading: true,
    roughness: 0.74,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Garden wings'
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
  const xyz = positions.array,
    rgb = colors.array
  const span = { start: 0, count: 0 }
  let cursor = 0
  // Decimal arguments are boxed on every call V8 leaves out of line. Hand the
  // pose over in one reused row: x, y, z, heading, wing beat and scale.
  const stance = new Float64Array(6)
  function pose(model: Pattern) {
    const x = stance[0],
      y = stance[1],
      z = stance[2],
      angle = stance[3],
      beat = stance[4],
      scale = stance[5]
    const dx = cos(angle) * scale,
      dz = sin(angle) * scale,
      lift = sin(beat),
      spread = cos(beat)
    rgb.set(model.colors, cursor)
    const v = model.vertices
    for (let i = 0; i < v.length; i += 3) {
      const across = i < model.torso ? v[i + 2] : v[i + 2] * spread
      const h = i < model.torso ? v[i + 1] : v[i + 1] + Math.abs(v[i + 2]) * lift
      xyz[cursor + i] = x + v[i] * dx - across * dz
      xyz[cursor + i + 1] = y + h * scale
      xyz[cursor + i + 2] = z + v[i] * dz + across * dx
    }
    cursor += v.length
  }
  return {
    warm(stage: UploadStage) {
      // A first ultimate can flush a flock before any garden is visible.
      // Prime the shared double-sided shadow material and streaming buffers.
      const sample = mesh.clone()
      sample.visible = true
      const { start, count } = geometry.drawRange
      geometry.setDrawRange(0, 3)
      try {
        stage.draw(sample)
      } finally {
        geometry.setDrawRange(start, count)
      }
    },
    update(time: number, frame: Frame | undefined, focus: Vec, tier: number, reset: boolean) {
      if (reset) for (let i = 0; i < flights.length; i++) flights[i].time = -Infinity
      if (frame)
        for (let i = 0; i < frame.events.length; i++) {
          const e = frame.events[i],
            age = time - e.time
          if (age >= 0 && age < 0.45 && major(e, frame)) launch(e)
        }
      cursor = 0
      for (let i = 0; i < insects.length; i++) {
        const { x, z, y, dragon: fast, phase } = insects[i]
        if ((tier === 2 && i % 2) || (x - focus.x) ** 2 + (z - focus.z) ** 2 > 48 ** 2) continue
        const gust = T.MathUtils.smoothstep(sin(0.31 * x - 0.17 * z - 1.34 * time), 0.18, 1)
        // Hover between quick crossings of the lily bed. Butterflies use
        // a looser path with a rising and falling stroke.
        const t = phase + time * (fast ? 1.27 : 0.93)
        const a = fast ? t + 0.44 * sin(t * 2) : t
        const beat = fast ? 0.16 + 0.28 * sin(47 * time + phase) : 0.54 + 0.65 * sin(22 * time + phase)
        stance[0] = x + 0.81 * sin(a) + 0.25 * gust
        stance[1] = y + 0.17 * cos(t * 2.5) + 0.09 * sin(phase + 4 * time)
        stance[2] = z + 0.49 * sin(2 * a) - 0.13 * gust
        stance[3] = Math.atan2(0.98 * cos(2 * a), 0.81 * cos(a))
        stance[4] = beat
        stance[5] = 0.83 + 0.18 * sin(phase)
        pose(fast ? dragon : butterfly)
      }
      for (let n = 0; n < flights.length; n++) {
        const flight = flights[n],
          age = time - flight.time
        if (age < 0 || age >= 5) continue
        for (let i = 0; i < (tier === 2 ? 2 : 3); i++) {
          const t = age - i * 0.19
          if (t < 0 || t >= 4.5) continue
          const a = flight.heading + (i === 0 ? 0 : i === 1 ? 0.21 : -0.23)
          const arc = 0.16 * t
          const dx = cos(a + arc),
            dz = sin(a + arc)
          const wing = 0.13 + (0.2 + 0.67 * Math.max(0, 1 - t * 0.52)) * sin(11 * t + i)
          const scale =
            (i === 0 ? 0.82 : 0.69) *
            T.MathUtils.smoothstep(t, 0, 0.29) *
            (1 - T.MathUtils.smoothstep(t, 3.25, 4.5))
          stance[0] = flight.x + dx * t * 3.6
          stance[1] = 2.35 + 1.26 * t + 0.4 * sin(1.7 * t) + 0.07 * cos(11 * t + i)
          stance[2] = flight.z + dz * t * 3.6
          stance[3] = a + arc + Math.atan(arc)
          stance[4] = wing
          stance[5] = scale
          pose(crane)
        }
      }
      geometry.setDrawRange(0, cursor / 3)
      mesh.visible = cursor > 0
      if (cursor) {
        span.count = cursor
        // Three empties these lists after an upload. Pushing onto an empty
        // list reserves 17 slots each frame, a literal holds just the one.
        positions.updateRanges = [span]
        colors.updateRanges = [span]
        positions.needsUpdate = colors.needsUpdate = true
      }
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
