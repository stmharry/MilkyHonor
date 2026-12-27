// Player-camera frames with real team vision, combat and nameplates.
import { Game } from '../src/sim/game.ts'
import type { Mode, Slot } from '../src/sim/types.ts'
import { Battle } from '../src/view/battle.ts'
import { Surface } from '../src/view/surface.ts'

document.body.dataset.page = 'battle'
document.getElementById('loading')!.hidden = true
const surface = new Surface(document.querySelector<HTMLCanvasElement>('#scene')!)
surface.quality('detail')
let battle: Battle | undefined

function draw(mode: Mode, slot?: Slot) {
  battle?.dispose()
  const classic = mode === 'classic'
  const game = new Game({
    mode,
    seed: 12,
    players: [
      { hero: 'mai', team: 0, lane: classic ? 'jungle' : 'mid', name: '', spell: classic ? 'smite' : 'flash' },
      { hero: 'frog', team: 1, lane: classic ? 'clash' : 'mid', name: '', spell: 'flash' },
    ],
  })
  // Stage a face-off on the road, clear of the Duel rune and Classic riverbank brush.
  const [x, z] = { duel: [29, 15], classic: [46, 66], aram: [45, 16] }[mode]
  const mai = game.world.roster.find(u => u.hero === 'mai' && u.team === 0)!
  const rival = game.world.roster.find(u => u.hero === 'frog' && u.team === 1)!
  Object.assign(mai, { x, z, dir: { x: 0.8, z: 0.6 } })
  Object.assign(rival, { x: x + 5, z: z + 1, dir: { x: -1, z: 0 } })
  game.world.time = 30
  game.world.tick = 600
  if (slot !== undefined) {
    const aim = { x: x + 3.5, z: z + 0.5 }
    if (!game.combat.cast(mai, { type: 'skill', slot, aim })) throw Error('Mai cast failed')
    const steps = [11, 8, 30][slot]
    for (let i = 0; i < steps; ++i) game.step()
    const tag = ['mai-cotton', 'mai-stink', 'mai-spray'][slot]
    if (!game.world.events.some(e => e.type === 'effect' && e.tag === tag)) throw Error('Missing ' + tag)
    if (slot === 1 && !rival.buffs.fear) throw Error('The rival resisted the ambush')
  }
  const frame = game.view(0)
  battle = new Battle(surface, game.arena, 0, 'tw')
  battle.draw(frame, frame.roster.find(u => u.id === mai.id)!, 1 / 60)
  if (surface.gl.getContext().isContextLost()) throw Error('Lost WebGL context on ' + mode)
}

Object.assign(window, {
  maiField: {
    draw,
    dispose() {
      battle?.dispose()
      surface.dispose()
    },
  },
})
