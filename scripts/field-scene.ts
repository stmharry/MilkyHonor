// Offline visual regression scene. No fixtures or test shortcuts are shipped to the game.
import { Battle } from '../src/view/battle.ts'
import { Surface } from '../src/view/surface.ts'
import { heroes } from '../src/sim/heroes.ts'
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

// Capture the actual simulation and effects buffers at a useful point in
// each cast. The source 3D actors remain fully articulated by Battle.draw.
const spells = document.createElement('canvas')
spells.width = 4 * 420
spells.height = 5 * 276
const effects = spells.getContext('2d')!
effects.fillStyle = '#092839'
effects.fillRect(0, 0, spells.width, spells.height)
function action(id: HeroId, slot: 0 | 1 | 2, index: number, after?: number) {
  const game = new Game({
    mode: 'duel',
    players: [
      { hero: id, team: 0, lane: 'mid', name: '', spell: 'flash' },
      { hero: 'mouse', team: 1, lane: 'mid', name: '', spell: 'flash' },
    ],
  })
  const [u, v] = game.world.roster
  Object.assign(u, { x: 29, z: 14, dir: { x: 0.8, z: 0.6 } })
  Object.assign(v, { x: 32.5, z: 16, dir: { x: -0.8, z: -0.6 } })
  if (id === 'bottle') u.hp -= 450
  const self = id === 'egg' || id === 'bottle'
  const target = self ? u : v
  game.input(u.id, { action: { type: 'skill', slot, aim: { x: target.x, z: target.z }, target: target.id } })
  if (!game.world.events.some((e) => e.type === 'cast' && e.source === u.id && e.slot === slot))
    throw Error('No cast ' + id)
  const ticks =
    after ??
    (slot === 2
      ? ((
          {
            frog: 12,
            powder: 11,
            bean: 9,
            sigma: 10,
            cat: 7,
            dog: 9,
            rooster: 16,
            veil: 4,
            trickster: 11,
          } as Partial<Record<HeroId, number>>
        )[id] ?? 5)
      : slot === 1
        ? 7
        : 2)
  for (let i = 0; i < ticks; i++) game.step()
  const frame = game.view(0)
  for (let i = 0; i < 3; i++) b.draw(frame, u, 0.095)
  if (id === 'soy' && after !== undefined) {
    const tag =
      slot === 0
        ? after < 7
          ? 'soy-vial'
          : 'soy-splash'
        : slot === 1
          ? 'soy-slide'
          : after > 24
            ? 'soy-fog'
            : 'soy-cauldron'
    if (![...frame.events, ...frame.zones].some((e) => e.tag === tag)) throw new Error('Missing ' + tag)
    return
  }
  const img = photo()
  const x = (index % 4) * 420,
    y = Math.floor(index / 4) * 276
  const c = b.screen({ x: (u.x + v.x) / 2, z: (u.z + v.z) / 2 })
  effects.drawImage(img, c.x - 263, c.y - 186, 526, 300, x, y, 420, 240)
  effects.fillStyle = '#fce6b2'
  effects.font = 'bold 16px Cloudrise'
  effects.fillText(heroes[id].name[0] + '   ·   ' + heroes[id].skills[slot].name[0], x + 12, y + 265)
  if (id === 'veil' || id === 'soy') return img.toDataURL()
}
function soyPlays() {
  const strip = document.createElement('canvas')
  strip.width = 1280
  strip.height = 3 * 450
  const c = strip.getContext('2d')!
  c.fillStyle = '#092839'
  c.fillRect(0, 0, strip.width, strip.height)
  const samples = [
    [0, 2, '毒瓶請慢用'],
    [0, 9, '藥瓶碎裂'],
    [1, 2, '滑一跤燙一排'],
    [1, 6, '熱湯'],
    [2, 7, '自己人補外人吐'],
    [2, 32, '三層限奶酶'],
  ] as const
  for (const [i, [slot, ticks, caption]] of samples.entries()) {
    action('soy', slot, 19, ticks)
    const x = 640 * (i % 2),
      y = 450 * Math.floor(i / 2)
    c.drawImage(photo(), 320, slot === 2 ? 206 : 165, 640, 414, x, y, 640, 414)
    c.fillStyle = '#fce6b2'
    c.font = 'bold 16px Cloudrise'
    c.fillText(caption + '   ·   ' + (ticks / 20).toFixed(2) + ' s', x + 14, y + 438)
  }
  return strip.toDataURL()
}
Object.assign(window, {
  field: {
    ids: HERO_IDS,
    hero,
    battle,
    action,
    soyPlays,
    spells: () => spells.toDataURL(),
    sheet: () => all.toDataURL(),
  },
})
