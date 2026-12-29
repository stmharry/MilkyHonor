// This fixture is bundled into the loopback test page only. Battle sees the
// same team-filtered frames as a player. The world is kept outside its reach.
import { PMREMGenerator } from 'three'
import { outfits } from '../src/meta/cosmetics.ts'
import { Game } from '../src/sim/game.ts'
import { settle, unit } from '../src/sim/units.ts'
import { openingGate } from '../src/sim/rules.ts'
import { Battle } from '../src/view/battle.ts'
import { Surface } from '../src/view/surface.ts'

document.getElementById('loading').hidden = true
document.body.dataset.page = 'battle'
// Observe the cold surface, preparation, live draws and disposal together.
// The field builds one shared sky atlas. A studio bake is never expected.
const isolation = (window.contactIsolation = {
  fieldPMREM: 0,
  otherPMREM: 0,
  showcaseActors: 0,
  showcaseGeometry: 0,
  refinements: 0,
})
let fieldAtlas
for (const method of ['fromEquirectangular', 'fromCubemap', 'fromScene']) {
  const generate = PMREMGenerator.prototype[method]
  PMREMGenerator.prototype[method] = function (...args) {
    const field = method === 'fromEquirectangular' && args[0].name === 'Jade valley skylight'
    if (field) isolation.fieldPMREM++
    else isolation.otherPMREM++
    const target = generate.apply(this, args)
    if (field) fieldAtlas = target.texture
    return target
  }
}
const surface = new Surface(document.getElementById('scene'))
const renderer = surface.gl
const gl = renderer.getContext()
const pixel = new Uint8Array(4)
const probes = (window.contactCounts = { actor: 0, piece: 0, detail: 0 })
for (const [method, key] of [
  ['createProgram', 'program'],
  ['compileShader', 'shader'],
  ['createVertexArray', 'vao'],
  ['createBuffer', 'buffer'],
  ['createTexture', 'texture'],
]) {
  probes[key] = 0
  const fn = gl[method].bind(gl)
  gl[method] = (...args) => {
    probes[key]++
    return fn(...args)
  }
}
const heroes = ['mouse', 'fish', 'egg', 'dog', 'cat', 'frog', 'powder', 'sigma', 'tea', 'little']
const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
const fence = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
const position = (u, x, z) => Object.assign(u, { x, z, dir: { x: u.team ? -1 : 1, z: 0 } })
const check = (test, msg) => {
  if (!test) throw Error(msg)
}

window.contact = async function ({ quality, opening, frames, mode, duringGate, adapt, baseline }) {
  const rigs = []
  window.contactActor = (actor, requested) => {
    const { root } = actor
    if (requested === 'showcase' || root.userData.detail === 'showcase') isolation.showcaseActors++
    if (!baseline) {
      const body = root.getObjectByProperty('isSkinnedMesh', true)
      rigs.push({ root, body, geometry: body.geometry })
    }
    const detail = actor.detail.bind(actor)
    actor.detail = (...args) => {
      probes.detail++
      return detail(...args)
    }
  }
  surface.quality(quality)
  const game = new Game({ mode, players: [], seed: 186 })
  const world = game.world
  const allies = world.roster.filter((u) => !u.team)
  const rivals = world.roster.filter((u) => u.team)
  for (const [i, u] of [...allies, ...rivals].entries()) {
    const index = u.team && rivals.length === 1 ? 5 : i
    Object.assign(u, {
      hero: heroes[index],
      ...outfits[index % outfits.length].look,
    })
  }
  const me = allies[0]
  const gate = openingGate(world.mode)
  const cold = performance.now()
  const battle = new Battle(surface, game.arena, 0, 'en')
  const setupMs = performance.now() - cold
  const cx = game.arena.width / 2,
    cz = game.arena.height / 2
  const rows = []
  const loading = { stages: [], readyMs: 0, ms: 0, constructs: {} }
  const render = async (stage, time) => {
    world.time = time
    world.tick = Math.floor(time * 20)
    const casting = stage === 'cast'
    const frog = rivals[0]
    if (casting) check(game.combat.cast(frog, { type: 'skill', slot: 2, aim: me }), 'Frog ultimate rejected')
    const f = game.view(0)
    let posed = false
    if (casting && !baseline) {
      check(
        f.events.some((e) => e.type === 'cast' && e.source === frog.id && e.slot === 2 && e.time === time),
        'First cast missing from player frame',
      )
      const actor = battle.actors.active.get(frog.id).actor
      const animate = actor.animate
      actor.animate = (dt, pose) => {
        actor.animate = animate
        posed = pose.battle && pose.slot === 2 && pose.castAge === 0
        return animate.call(actor, dt, pose)
      }
    }
    const friendsOnly = ['gate', 'approach', 'hidden'].includes(stage)
    const enemies = f.units.filter((u) => u.team === 1 && u.kind === 'hero')
    check(
      enemies.length === (friendsOnly ? 0 : rivals.length),
      'Unexpected enemy count ' + stage + ' ' + enemies.length,
    )
    if (friendsOnly) {
      check(
        f.roster.filter((u) => u.team === 1).every((u) => u.x === -1 && u.z === -1),
        'Incorrect hidden roster',
      )
      // Reading a redacted sentinel still risks a wake, shadow, brush response
      // or movement streak at the map edge. Permit public cosmetics only.
      for (const u of f.roster) {
        if (u.team !== 1) continue
        for (const key of ['x', 'z', 'dir', 'moving', 'target', 'lastCastAt', 'lastAttackAt']) {
          Object.defineProperty(u, key, {
            get() {
              throw Error('Battle read ' + key + ' from an unseen roster entry at ' + stage)
            },
          })
        }
      }
    }
    // The public match path shields preparation with the loading cover.
    // Record those batches separately, before the first live frame. The TV
    // and late-attach path can also be measured with CONTACT_DURING_GATE.
    if (!rows.length && !duringGate && battle.prepare) {
      const advance = battle.advanceUpload.bind(battle)
      const prior = { ...probes }
      const start = performance.now()
      battle.advanceUpload = (...args) => {
        const begin = performance.now()
        advance(...args)
        loading.stages.push(performance.now() - begin)
        for (const hidden of rivals) {
          const root = battle.actors.active.get(hidden.id)?.group
          check(!root?.parent && !root?.visible, 'Private seat escaped staging')
        }
      }
      await battle.prepare(f)
      loading.ms = performance.now() - start
      fence()
      loading.readyMs = performance.now() - start
      for (const key in prior) loading.constructs[key] = probes[key] - prior[key]
      check(battle.ready && battle.actors.active.size === world.roster.length, 'Incomplete prepared roster')
      check(battle.labels.length === 0, 'Pre-render leaked a label')
      check(
        battle.actors.active.size ===
          loading.constructs.actor - [...battle.actors.echoes.values()].reduce((a, s) => a + s.length, 0),
        'Warm bodies mismatch',
      )
      battle.advanceUpload = advance
    }
    const player = f.units.find((u) => u.id === me.id)
    await tick()
    const counts = { ...probes }
    const t0 = performance.now()
    battle.draw(f, player, 1 / 60)
    const end = performance.now()
    fence()
    const fenced = performance.now()
    for (const key in counts) counts[key] = probes[key] - counts[key]
    if (!baseline) {
      if (casting) check(posed, 'First cast did not reach the combat rig')
      check(fieldAtlas && battle.scene.environment === fieldAtlas, 'Wrong field environment at ' + stage)
      for (const { root, body, geometry } of rigs) {
        check(root.userData.detail !== 'showcase', 'Showcase rig at ' + stage)
        check(body.geometry === geometry, 'Combat geometry changed at ' + stage)
      }
    }
    const seen = battle.labels.filter((p) => p.u.team === 1 && p.u.kind === 'hero').length
    check(seen === enemies.length, 'Wrong number of visible enemy bars at ' + stage + ': ' + seen)
    for (const enemy of rivals) {
      const root = battle.actors.active.get(enemy.id)?.group
      if (friendsOnly) check(!root?.parent, 'Hidden enemy still attached at ' + stage)
      else check(root?.visible && root.parent, 'Visible enemy missing at ' + stage)
    }
    check(!gl.isContextLost(), 'Lost WebGL context')
    rows.push({ stage, time, seen, ms: end - t0, fencedMs: fenced - t0, ...counts })
  }
  for (let i = 0; i < opening; i++) {
    if (adapt && i === opening - 1) {
      // The field was prepared at full quality. Force two automatic steps
      // while the opponents are hidden, then walk into sight on Battery.
      for (let j = 0; j < 6; j++) surface.sample(0.62, 7)
      check(surface.low && surface.tier === 2, 'Quality did not react to sustained GPU stalls')
    }
    await render('gate', (gate * i) / opening)
  }
  const before = { ...probes }
  // Walk up the bridge. At first contact put the enemy team just beyond
  // the old ten-metre detail threshold. A scout exposes the whole wave.
  for (let i = 0; i < 6; i++) {
    for (const [j, u] of allies.entries())
      position(u, cx - 6 - (5 - i) * 0.3 + (j % 2) * 0.45, cz + (j - 2) * 1.35)
    await render('approach', gate + 5 + i / 60)
  }
  for (const [i, u] of rivals.entries()) {
    position(u, cx + 7.2, cz + (i - 2) * 1.45)
    u.buffs.reveal = { until: gate + 50 }
    if (mode === 'aram') u.hats = 1 + i
  }
  for (let i = 0; i < 10; i++) {
    const team = Number(i >= 5)
    const u = unit(9000 + i, ['melee', 'melee', 'ranged', 'siege', 'super'][i % 5], team, {
      x: cx + team * 2 - 1,
      z: cz + ((i % 5) - 2) * 1.5,
    })
    settle(u, world)
    game.add(u)
  }
  const at = gate + 5.1
  const first = Math.floor(frames * 0.18)
  const mirror = Math.floor(frames * 0.32)
  // Separate first sight from the first skill without adding a render.
  const stages = { 0: 'contact', 1: 'cast', [first]: 'cross', [mirror]: 'copies' }
  for (let i = 0; i < frames; i++) {
    if (i === first) for (const u of rivals) u.x = cx + 2.1
    if (i === mirror) {
      for (const u of rivals.filter((u) => u.hero === 'tea' || u.hero === 'little'))
        for (let n = 0; n < 3; n++)
          game.add({
            ...u,
            id: 12000 + u.id * 8 + n,
            owner: u.id,
            kind: 'clone',
            x: cx - 1 + n,
            z: cz + (u.hero === 'tea' ? 4.4 : -4.4),
            expires: at + 10,
          })
    }
    if (i === mirror + 2) {
      const one = world.units.find((u) => u.kind === 'clone')
      world.units = world.units.filter((u) => u.kind !== 'clone' || u === one)
    }
    await render(stages[i] ?? 'fight', at + i / 60)
  }
  world.units = world.units.filter((u) => u.kind !== 'clone' && u.id < 9000)
  for (const u of rivals) {
    delete u.buffs.reveal
    position(u, game.arena.bases[1].x, game.arena.bases[1].z)
  }
  await render('hidden', at + frames / 60)
  for (const [i, u] of rivals.entries()) {
    position(u, cx + 2.1, cz + (i - 2) * 1.45)
    u.buffs.reveal = { until: gate + 50 }
  }
  await render('return', at + (frames + 1) / 60)
  const active = { ...renderer.info.memory }
  battle.dispose()
  await tick()
  const released = {
    ...renderer.info.memory,
    overlays: document.querySelectorAll('#field-ink').length,
    programs: renderer.info.programs.length,
  }
  delete window.contactActor
  const report = { ...isolation, rigs: rigs.length }
  return { mode, quality, setupMs, loading, before, active, released, rows, isolation: report }
}
window.contactStop = () => {
  const handles = renderer.info.programs.map((p) => p.program)
  surface.dispose()
  return {
    ...renderer.info.memory,
    programs: renderer.info.programs?.length ?? 0,
    driverPrograms: handles.filter((p) => gl.isProgram(p)).length,
  }
}
