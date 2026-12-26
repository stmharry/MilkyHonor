// Offline visual regression scene. No fixtures or test shortcuts are shipped to the game.
import { Battle } from '../src/view/battle.ts'
import { Surface } from '../src/view/surface.ts'
import { Game } from '../src/sim/game.ts'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'
const surface = new Surface(document.querySelector('canvas')!)
const duel = new Game({ mode: 'duel', players: [] })
let b = new Battle(surface, duel.arena, 0, 'tw')
const all = document.createElement('canvas')
all.width = 5 * 256
all.height = 4 * 256
const ctx = all.getContext('2d')!
ctx.fillStyle = '#0b293b'
ctx.fillRect(0, 0, all.width, all.height)
function photo() {
  const out = document.createElement('canvas')
  out.width = innerWidth
  out.height = innerHeight
  const g = out.getContext('2d')!
  for (const el of document.querySelectorAll('body > canvas')) g.drawImage(el, 0, 0, out.width, out.height)
  return out
}
function hero(id: HeroId) {
  const game = new Game({
    mode: 'duel',
    players: [
      { hero: id, team: 0, lane: 'mid', name: '', spell: 'flash' },
      { hero: 'egg', team: 1, lane: 'mid', name: '', spell: 'heal' },
    ],
  })
  const [u, v] = game.world.roster
  Object.assign(u, { x: 29, z: 14.6, dir: { x: 0.26, z: 0.9656 } })
  Object.assign(v, { x: 35, z: 15.1, dir: { x: -1, z: 0 } })
  for (let i = 0; i < 30; i++) game.step()
  const frame = game.view(0)
  for (let i = 0; i < 4; i++) b.draw(frame, u, 0.122)
  const img = photo()
  const index = HERO_IDS.indexOf(id),
    x = (index % 5) * 256,
    y = Math.floor(index / 5) * 256
  const center = b.screen(u)
  ctx.drawImage(img, center.x - 128, center.y - 163, 256, 222, x, y, 256, 222)
  ctx.fillStyle = '#ffe39a'
  ctx.font = 'bold 15px system-ui'
  ctx.fillText(id.toUpperCase(), x + 12, y + 244)
  return img.toDataURL()
}
function battle(mode: 'classic' | 'duel') {
  const game = new Game({ mode, players: [], seed: 328 })
  b.dispose()
  b = new Battle(surface, game.arena, 0, 'tw')
  for (let i = 0; i < (mode === 'duel' ? 164 : 367); i++) game.step()
  const f = game.view(0)
  const u = f.roster.find((u) => u.team === 0 && u.lane === 'mid')!
  for (let i = 0; i < 5; i++) b.draw(f, u, 0.077)
  const p = b.screen(u),
    q = b.world(p.x, p.y)
  if (Math.hypot(u.x - q.x, u.z - q.z) > 0.001) throw new Error('Aim projection')
  return photo().toDataURL()
}
Object.assign(window, { field: { ids: HERO_IDS, hero, battle, sheet: () => all.toDataURL() } })
