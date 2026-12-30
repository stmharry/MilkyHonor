// Test-only executable. Playwright serves this in place of the production
// entry for deterministic scene measurements. Nothing hooks live clients.
import { Game } from '../src/sim/game.ts'
import { unit, settle } from '../src/sim/units.ts'
import { Battle } from '../src/view/battle.ts'
import { makeTerrain } from '../src/view/terrain.ts'
import { Surface } from '../src/view/surface.ts'
import { HeroVoices } from '../src/view/hero-voices.ts'
import { Minimap } from '../src/ui/hud/minimap.ts'
import { portrait } from '../src/ui/words.ts'

const now = () => performance.now()
const seed = 186
const arena = new URL(location.href).searchParams.get('map') || 'classic'
const fresh = () => new Game({ mode: arena, players: [], seed })
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const profiles = (window.runs = { paving: [], actor: [], piece: [] })
const surface = new Surface(document.querySelector('#scene'))
const { gl } = surface
const gpu = gl.getContext()
const pixel = new Uint8Array(4)
function fence() {
  gpu.readPixels(0, 0, 1, 1, gpu.RGBA, gpu.UNSIGNED_BYTE, pixel)
  if (gpu.isContextLost()) throw Error('Context lost')
  if (gpu.getError() !== gpu.NO_ERROR) throw Error('WebGL error while profiling')
}
document.getElementById('loading').hidden = true
const mode = new URL(location.href).searchParams.get('quality') || 'auto'
surface.quality(mode)
gl.info.autoReset = false
let scene
// Canvas2D may defer most of the work until the upload. Measure both the
// synchronous JS call and the time to a texture a shader can actually sample.
// This probe owns a separate cold page, so it cannot warm the scene trials.
function terrain() {
  const texture = gpu.createTexture()
  const target = gpu.createFramebuffer()
  let result
  window.uploadPaving = (canvas, start) => {
    const ms = now() - start
    gpu.bindTexture(gpu.TEXTURE_2D, texture)
    gpu.texImage2D(gpu.TEXTURE_2D, 0, gpu.RGBA, gpu.RGBA, gpu.UNSIGNED_BYTE, canvas)
    gpu.bindFramebuffer(gpu.FRAMEBUFFER, target)
    gpu.framebufferTexture2D(gpu.FRAMEBUFFER, gpu.COLOR_ATTACHMENT0, gpu.TEXTURE_2D, texture, 0)
    if (gpu.checkFramebufferStatus(gpu.FRAMEBUFFER) !== gpu.FRAMEBUFFER_COMPLETE)
      throw Error('Incomplete floor framebuffer')
    fence()
    result = { ms, readyMs: now() - start, width: canvas.width, height: canvas.height }
    if (gpu.getError() !== gpu.NO_ERROR) throw Error('Failed floor upload')
  }
  try {
    // Profile the requested starting quality even after an adaptive tier change.
    const art = makeTerrain(fresh().arena, surface)
    art.dispose()
    return result
  } finally {
    delete window.uploadPaving
    gpu.bindFramebuffer(gpu.FRAMEBUFFER, null)
    gpu.bindTexture(gpu.TEXTURE_2D, null)
    gpu.deleteFramebuffer(target)
    gpu.deleteTexture(texture)
  }
}
function draw() {
  const { battle, frame, me } = scene
  gl.info.reset()
  battle.draw(frame, me, 1 / 60)
}
function start() {
  if (scene) throw Error('Previous match still open')
  const game = fresh()
  const me = game.world.roster[0]
  const frame = game.view(me.team)
  const before = profiles.paving.length
  const start = now()
  const battle = new Battle(surface, game.arena, me.team, 'tw')
  const ready = now()
  scene = { battle, frame, me, game }
  draw()
  const submitted = now()
  fence()
  const end = now()
  const [bake] = profiles.paving.slice(before)
  return {
    makeMs: ready - start,
    submittedMs: submitted - start,
    readyMs: end - start,
    bake,
    calls: gl.info.render.calls,
    shadow: battle.sun.shadow.mapSize.width,
  }
}
function close() {
  scene.battle.dispose()
  scene = undefined
  fence()
  return { ...gl.info.memory }
}
function fight() {
  const { battle, game } = scene
  const { width, height } = game.arena
  const x = width / 2,
    z = height / 2
  const frame = structuredClone(game.world)
  frame.tick = 400
  frame.time = 20
  frame.units = frame.roster.slice()
  const me = frame.roster[0]
  const perTeam = frame.roster.length / 2
  frame.roster.forEach((u, i) => {
    u.x = x + ((i % perTeam) - Math.floor(perTeam / 2)) * 3
    u.z = z + (i < perTeam ? 2 : -2)
    u.hp = Math.round(u.stats.hp * (u === me ? 0.14 : 0.82))
    u.dir = { x: 0, z: i < perTeam ? -1 : 1 }
    u.buffs = {}
  })
  const minions = []
  for (let team = 0; team < 2; team++) {
    for (const [i, kind] of ['melee', 'melee', 'ranged', 'siege', 'super'].entries()) {
      const m = unit(1000 + minions.length, kind, team, { x: x + (i - 2) * 2, z: z + (team ? -0.6 : 0.6) })
      settle(m, frame)
      minions.push(m)
    }
  }
  frame.units.push(...minions)
  battle.peek = { x, z }
  scene = { battle, game, frame, me, minions }
  pulse()
  draw()
  fence()
  return { heroes: frame.roster.length, minions: minions.length, visible: battle.labels.length }
}
function pulse() {
  const { frame, me } = scene
  const near = frame.roster[frame.roster.length / 2]
  frame.events = Array.from({ length: 8 }, (_, i) => {
    const heal = !!(i % 2)
    const target = heal ? me : near
    return {
      id: 200 + i,
      type: heal ? 'heal' : 'hit',
      time: frame.time - 0.02 * i,
      x: target.x,
      z: target.z,
      source: me.id,
      target: target.id,
      team: me.team,
      amount: 110 + i,
    }
  })
}
function advance() {
  const { frame } = scene
  frame.time += 1 / 60
  frame.tick = Math.floor(frame.time * 20)
  for (const e of frame.events) e.time += 1 / 60
  for (const [i, u] of frame.roster.entries()) u.x += Math.sin(frame.time * 6 + i) * 0.035
  draw()
}
function frames(n) {
  const rows = []
  for (let i = 0; i < n; i++) {
    const t = now()
    advance()
    const cpu = now() - t
    fence()
    rows.push({
      submitMs: cpu,
      fencedMs: now() - t,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
    })
  }
  return rows
}
// Keep the extra inspection frame out of both the timing and the allocation
// sample. Submitted triangles respect drawRange, groups and instance counts.
function submissions(start = now()) {
  const render = gl.renderBufferDirect
  const passes = {}
  const byPass = {
    main: { calls: 0, triangles: 0 },
    shadow: { calls: 0, triangles: 0 },
    offscreen: { calls: 0, triangles: 0 },
  }
  const terrain = scene.battle.terrain.root
  gl.renderBufferDirect = function (camera, stage, geometry, material, object, group) {
    const stats = gl.info.render
    const calls = stats.calls
    const triangles = stats.triangles
    render.call(this, camera, stage, geometry, material, object, group)
    if (calls === stats.calls) return
    // Both the rigid depth cache and the moving sun pass render offscreen.
    // Keep any other render target separate from the visible color buffer.
    const target = gl.getRenderTarget()
    const pass = !target ? 'main'
      : target === scene.battle.sun.shadow.map || material.isMeshDepthMaterial ? 'shadow' : 'offscreen'
    const kind = object.isSkinnedMesh
      ? 'rig'
      : object.name.startsWith('wave-')
        ? 'waves'
        : object.parent === terrain || geometry.attributes.motion
          ? 'terrain'
          : 'other'
    const bucket = (passes[pass + '.' + kind] ??= { calls: 0, triangles: 0 })
    for (const row of [bucket, byPass[pass]]) {
      row.calls += stats.calls - calls
      row.triangles += stats.triangles - triangles
    }
  }
  try {
    advance()
    const submitMs = now() - start
    fence()
    const ink = document.getElementById('field-ink')
    return {
      submitMs,
      passes,
      byPass,
      ink: [ink.width, ink.height],
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      buffer: [gpu.drawingBufferWidth, gpu.drawingBufferHeight],
    }
  } finally {
    gl.renderBufferDirect = render
  }
}
// Inspect the very first tier change in a fully populated scene. Checking
// gl.info.programs.length alone misses a program released and built again.
async function transitions() {
  await scene.battle.prepare(scene.frame)
  frames(3)
  const initialTier = surface.tier
  const links = gpu.linkProgram,
    compiles = gpu.compileShader
  let shaders = 0,
    programs = 0
  gpu.compileShader = function (shader) {
    shaders++
    compiles.call(this, shader)
  }
  gpu.linkProgram = function (program) {
    programs++
    links.call(this, program)
  }
  const rows = []
  const depth = scene.battle.sun.shadow
  const target = depth.map
  try {
    // Drive both directions through the real governor, then exercise the
    // explicit user settings on the same context. No shader warm-up here.
    const sequence = [1, 2, 1, 0, 'battery', 'detail', 'battery', 'auto', 'detail', 'auto', 1]
    if (initialTier === 2) sequence.unshift('auto')
    for (const quality of sequence) {
      if (typeof quality === 'number') {
        const fps = quality < surface.tier ? 60 : quality === 1 ? 52 : 38
        for (let i = 0; i < 1800 && surface.tier !== quality; i++) surface.sample(1 / fps, 3.6)
        if (surface.tier !== quality) throw Error('Failed to reach Auto tier ' + quality)
      }
      const start = now()
      if (typeof quality === 'number') surface.size()
      else surface.quality(quality)
      const first = submissions(start)
      const fencedMs = now() - start
      const second = submissions()
      rows.push({
        initialTier,
        quality,
        tier: surface.tier,
        submitMs: first.submitMs,
        fencedMs,
        shaders,
        programs,
        density: gl.getPixelRatio(),
        buffer: first.buffer,
        ink: first.ink,
        samples: [first, second],
        opaque: gl.getClearAlpha(),
        sameTarget: depth.map === target,
        shadow: depth.map.width,
        shadowDraws: [first, second].map(({ passes }) => passes['shadow.rig']?.calls ?? 0),
      })
    }
    // Drop an enemy on what would have been a reused frame, then restore
    // it immediately. Neither its shadow nor its label may linger.
    const { frame, battle } = scene
    const visible = frame.units
    const enemy = frame.roster.find((u) => u.team !== scene.me.team)
    const visibility = []
    for (const present of [true, false, true, true]) {
      frame.units = present ? visible : visible.filter((u) => u !== enemy)
      const draw = submissions()
      visibility.push({
        labels: battle.labels.some(({ u }) => u.id === enemy.id),
        casters: draw.passes['shadow.rig']?.calls ?? 0,
      })
    }
    return { rows, visibility }
  } finally {
    gpu.linkProgram = links
    gpu.compileShader = compiles
  }
}
// Use separate runs for instrumentation, rendering and JS-only timing.
function withoutGPU(action) {
  const drawWebGL = gl.render
  gl.render = () => {}
  try {
    return action()
  } finally {
    gl.render = drawWebGL
  }
}
function updateBatches(batches, count) {
  return withoutGPU(() =>
    Array.from({ length: batches }, () => {
      const t = now()
      for (let i = 0; i < count; i++) advance()
      return (now() - t) / count
    }),
  )
}
function countCanvas(action) {
  const counts = { font: 0, fill: 0, beginPath: 0, createRadialGradient: 0 }
  const proto = CanvasRenderingContext2D.prototype
  const initial = Object.getOwnPropertyDescriptors(proto)
  for (const key of Object.keys(counts)) {
    const d = initial[key]
    if (key === 'font')
      Object.defineProperty(proto, key, {
        ...d,
        set(v) {
          counts[key]++
          d.set.call(this, v)
        },
      })
    else
      proto[key] = function (...args) {
        counts[key]++
        return d.value.apply(this, args)
      }
  }
  try {
    action()
    return counts
  } finally {
    for (const key of Object.keys(counts)) Object.defineProperty(proto, key, initial[key])
  }
}
function churn() {
  const { frame, minions } = scene
  const rows = []
  // A nine second absence exceeds the old hero and minion expiry windows.
  for (let i = 0; i < 3; i++) {
    frame.events = []
    frame.time += 9
    frame.tick += 180
    frame.units = []
    draw()
    fence()
    for (const u of minions) u.id += 100
    frame.units = [...frame.roster, ...minions]
    const a = profiles.actor.length,
      p = profiles.piece.length
    const t = now()
    draw()
    const submit = now()
    fence()
    rows.push({
      actor: profiles.actor.length - a,
      piece: profiles.piece.length - p,
      submitMs: submit - t,
      readyMs: now() - t,
    })
  }
  return rows
}
window.profile = {
  terrain,
  start,
  prepare: () => scene.battle.prepare(scene.frame),
  close,
  fight,
  frames,
  submissions,
  transitions,
  churn,
  updateBatches,
  countBake: () => {
    window.countPaving = (fn) => {
      window.pavingCounts = countCanvas(fn)
    }
    const all = countCanvas(() => {
      start()
      close()
    })
    delete window.countPaving
    return { all, paving: window.pavingCounts }
  },
  countOverlay: () =>
    withoutGPU(() =>
      countCanvas(() => {
        for (let i = 0; i < 60; i++) advance()
      }),
    ),
  async stop() {
    if (scene) close()
    surface.dispose()
  },
  async media() {
    const context = new AudioContext()
    await context.resume()
    const master = context.createGain()
    master.gain.value = 0
    master.connect(context.destination)
    const voices = new HeroVoices(() => ({ context, master }))
    voices.setEnabled(true)
    const g = fresh(),
      me = g.world.roster[0]
    const visible = g.view(me.team)
    const map = new Minimap(document.createElement('canvas'), {
      arena: g.arena,
      team: me.team,
      mode: 'classic',
      id: me.id,
      frame: () => visible,
      me: () => me,
      blocked: () => false,
      peek: () => {},
      world: (x, y) => ({ x: x / 10, z: y / 10 }),
      viewport: { width: 844, height: 390 },
      portrait,
    })
    const times = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      times.push(now())
      return start.apply(this, args)
    }
    const roster = new Set(g.world.roster.map((u) => u.hero))
    const ready = () => [...roster].filter((id) => map.photos.get(id)?.naturalWidth).length
    try {
      voices.update(visible, me)
      map.update(visible)
      await wait(600)
      const cached = voices.cache.size
      const decoded = ready()
      g.world.tick = 20
      g.world.time = 1
      g.world.events = [{ id: 1, type: 'cast', time: 1, source: me.id, slot: 2 }]
      const t = now()
      voices.update(g.world, me)
      for (let i = 0; i < 300 && !times.length; i++) await wait(5)
      if (!times.length) throw Error('No ultimate heard')
      map.update(g.world)
      const onReveal = ready()
      await wait(600)
      for (let i = 0; i < 100 && voices.current; i++) await wait(30)
      if (voices.current) throw Error('Ultimate did not finish')
      g.world.tick = 40
      g.world.time = 2
      g.world.events = [{ id: 2, type: 'kill', time: 2, source: me.id, target: g.world.roster[5].id }]
      const second = now()
      voices.update(g.world, me)
      for (let i = 0; i < 300 && times.length < 2; i++) await wait(5)
      if (times.length !== 2) throw Error('No kill voice or duplicate cue')
      return {
        timeToStart: times[0] - t,
        killStart: times[1] - second,
        cached,
        decoded,
        onReveal,
        after: ready(),
        unique: roster.size,
      }
    } finally {
      AudioBufferSourceNode.prototype.start = start
      voices.dispose()
      map.dispose()
      await context.close()
    }
  },
}
