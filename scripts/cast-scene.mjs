// Test-only entry. Mount the real match, including controls, HUD and mixer.
// Count work over both synchronous input and the following asynchronous frames.
import { mountMatch } from './src/match.ts'
import { prefs } from './src/prefs.ts'
import { LocalSession } from './src/sim/game.ts'
import { openingGate } from './src/sim/rules.ts'
import { hasHeroVoice, voiceURLs, VOICE_CUES } from './src/art/voices.ts'
import { Surface } from './src/view/surface.ts'
import { Battle } from './src/view/battle.ts'
import { Sound } from './src/view/audio.ts'
import { Effects } from './src/view/effects.ts'
import { Overlay } from './src/view/field-overlay.ts'
import { Puppets } from './src/view/puppets.ts'
import { Hud } from './src/ui/hud.ts'
import { HeroVoices } from './src/view/hero-voices.ts'
import { Sfx } from './src/view/sfx.ts'

document.getElementById('loading').hidden = true
document.body.dataset.page = 'battle'
const surface = new Surface(document.getElementById('scene'))
surface.quality('detail')
const gl = surface.gl.getContext()
const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
const pixel = new Uint8Array(4)
const fence = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
const round = (value) => Math.round(value * 100) / 100
const counts = { reads: 0, decode: 0, pcm: 0, rig: 0 }
let battle, sample
function observe(obj, key, onCall) {
  const fn = obj[key]
  obj[key] = function (...args) {
    onCall.apply(this, args)
    return fn.apply(this, args)
  }
}
for (const name of [
  'createBuffer',
  'createTexture',
  'createProgram',
  'compileShader',
  'createVertexArray',
  'bufferData',
]) {
  counts[name] = 0
  observe(gl, name, () => counts[name]++)
}
observe(Puppets.prototype, 'create', () => counts.rig++)
observe(Battle.prototype, 'advanceUpload', function () {
  battle = this
})
observe(window, 'fetch', (url) => {
  if (/\/voices\/|sfx-sprite\.mp3|sprite-manifest\.json/.test(String(url))) counts.reads++
})
if (typeof AudioBuffer === 'function') {
  window.AudioBuffer = new Proxy(AudioBuffer, {
    construct(target, args) {
      if (args[0].length > 1) counts.pcm++
      return Reflect.construct(target, args)
    },
  })
}
observe(AudioContext.prototype, 'decodeAudioData', () => counts.decode++)
observe(AudioContext.prototype, 'createBuffer', (_, n) => {
  if (n > 1) counts.pcm++
})
for (const [type, method, name] of [
  [Battle, 'draw', 'battle'],
  [Effects, 'update', 'vfx'],
  [Overlay, 'draw', 'overlay'],
  [Hud, 'update', 'hud'],
  [Sfx, 'update', 'sfx'],
  [HeroVoices, 'update', 'voice'],
]) {
  const fn = type.prototype[method]
  type.prototype[method] = function (...args) {
    const before = performance.now()
    const result = fn.apply(this, args)
    if (sample) sample[name] = round(performance.now() - before)
    return result
  }
}
const resources = () => ({
  ...counts,
  points: battle.effects.g.points.length,
  labels: battle.labelPool.length,
  projectiles: battle.effects.heads.size + battle.effects.spare.length,
})
const delta = (before, after) =>
  Object.fromEntries(
    Object.keys(before)
      .filter((name) => before[name] !== after[name])
      .map((key) => [key, after[key] - before[key]]),
  )

window.prepareCast = async (hero) => {
  const takes = hasHeroVoice(hero) ? VOICE_CUES.flatMap((cue) => voiceURLs(hero, cue)).length : 0
  Object.assign(prefs, { lang: 'tw', muted: false, music: 0, effects: 0.55, heroVoices: true })
  const sound = new Sound(false)
  sound.play(true)
  sound.heroes.preload(hero)
  const session = new LocalSession({
    mode: 'duel',
    seed: 112,
    players: [
      { hero, team: 0, lane: 'mid', name: 'First', spell: 'flash' },
      { hero: hero === 'bean' ? 'frog' : 'bean', team: 1, lane: 'mid', name: 'Second', spell: 'flash' },
    ],
  })
  const { world } = session.game
  const [me, other] = world.roster
  const fail = () => {
    throw Error('Unexpected match exit')
  }
  const start = performance.now()
  const match = mountMatch({
    host: document.getElementById('match'),
    panels: document.getElementById('panels'),
    session,
    surface,
    sound,
    online: false,
    loading: { terrainReady() {}, warm() {} },
    back: fail,
    toast: fail,
    canHear: () => true,
    finish: fail,
  })
  await match.prepare()
  await document.fonts.ready
  const uploadMs = round(performance.now() - start)
  // The first paint completes under the loader, just like main.launch.
  // A forced software readback can itself take longer than a Duel gate.
  await tick()
  const paint = performance.now()
  match.draw(0)
  const paintMs = round(performance.now() - paint)
  fence()
  const fencedPaintMs = round(performance.now() - paint)
  const locked = { reads: counts.reads, decode: counts.decode }
  window.firstCast = async (baseline) => {
    const fx = sound.effects
    const state = () => ({
      upload: battle.ready,
      sprite: !!fx.mix?.sprite,
      sub: !!fx.mix?.cache.has('sub'),
      stingers: fx.cache.size,
      voices: sound.heroes.cache.size,
    })
    const unlock = performance.now()
    const gate = openingGate('duel')
    const render = async (slot) => {
      await tick()
      sample = {}
      const start = performance.now()
      if (slot !== undefined) {
        session.input({ action: { type: 'skill', slot, aim: { x: other.x, z: other.z }, target: other.id } })
        sample.input = round(performance.now() - start)
        if (!world.events.some((e) => e.source === me.id && e.type === 'cast' && e.slot === slot))
          throw Error('Missing real cast ' + hero + '/' + slot)
      }
      match.draw(0.05)
      sample.ms = round(performance.now() - start)
      fence()
      sample.fencedMs = round(performance.now() - start)
      sample.points = battle.effects.g.cursor
      return sample
    }
    // No firing, fake audio activation or synchronous PCM access during this wait.
    while (performance.now() - unlock < gate * 1000) {
      const ready = state()
      if (ready.sprite && (baseline || (ready.sub && ready.stingers === 4 && ready.voices === takes))) break
      await tick()
    }
    const warmedMs = round(performance.now() - unlock)
    // Isolate the first duel contact from the first ultimate.
    world.time = gate + 0.15
    world.tick = Math.round(world.time * 20)
    Object.assign(me, { x: 26, z: 15 })
    Object.assign(other, { x: 29, z: 15 })
    session.frame = session.capture(false)
    const controls = []
    for (let i = 0; i < 7; i++) controls.push(await render())
    const control = controls.map((s) => s.ms).sort((a, b) => a - b)[3]
    const ready = state()
    const before = resources()
    const frames = [await render(2)]
    for (let i = 0; i < 13; i++) frames.push(await render())
    const lazy = delta(before, resources())
    const peak = Math.max(...frames.map((s) => s.ms))
    const clones = world.units.filter((u) => u.kind === 'clone').length
    match.dispose()
    sound.effects.dispose()
    sound.heroes.dispose()
    surface.dispose()
    return {
      hero,
      takes,
      locked,
      ready,
      warmedMs,
      uploadMs,
      paintMs,
      fencedPaintMs,
      control,
      controls,
      before,
      frames,
      peak,
      lazy,
      clones,
    }
  }
}
