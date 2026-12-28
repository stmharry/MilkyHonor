import { unit } from '../../sim/units.ts'
import type { GameEvent, HeroId, Shot } from '../../sim/types.ts'
import { drawEvent } from './bursts.ts'
import type { Ink } from './ink.ts'
import { projectile, projectileHead, status, wall, zone } from './live.ts'

// One example of each distinct stroke family, including delayed impacts.
// These are brush names, not orders, and are never sent to the simulation.
const impacts: Record<HeroId, string> = {
  frog: 'jab cross impact',
  powder: 'lasso grip slam',
  bean: 'roll bounce wave',
  sigma: 'step cross freeze',
  dog: 'gust bite deliver',
  cat: 'pounce snow finish',
  mouse: 'coin dividend',
  rabbit: 'hop parcel relay',
  rooster: 'feather gust warning',
  fish: 'arrow dive freeze',
  soy: 'vial slide splash',
  tea: 'wave swap mirage burst',
  little: 'stomp copy valley',
  egg: 'dawn guard sunrise',
  veil: 'whip cross fade warning execute',
  bottle: 'drip pulse lanterns',
  trickster: 'mist pop bloom-tell bloom',
  mai: 'cotton rip bite stink spray splash',
}
const zones: Partial<Record<HeroId, string>> = {
  frog: 'skyfall',
  powder: 'sunset',
  bean: 'dune',
  sigma: 'clock',
  mouse: 'rain',
  fish: 'tide',
  soy: 'cauldron fog',
  little: 'footprint',
  bottle: 'warmth',
  trickster: 'mine mist',
  mai: 'stink',
}

// Reuse the actual Ink staging arrays. None of these samples are committed
// to a draw range or the live event clock. Yield between kits, including
// when a spectator is already rendering while the upload is in progress.
export function* primeAbilities(g: Ink, heroes: ReadonlySet<HeroId>) {
  const from = unit(1, 'hero', 0, { x: 0, z: 0 })
  const to = unit(2, 'hero', 1, { x: 3, z: 1 })
  const actors = new Map([
    [from.id, from],
    [to.id, to],
  ])
  const e: GameEvent = {
    id: 1,
    source: from.id,
    target: to.id,
    team: 0,
    time: 0,
    x: 0,
    z: 0,
    to,
    type: 'cast',
    radius: 3,
    amount: 280,
  }
  const shot: Shot = { id: 1, x: 0, z: 0, team: 0, source: 1, target: 2, speed: 14, end: to, tag: 'basic' }
  const head = { x: 0, z: 0 }
  g.begin(false)
  wall(g, { id: 1, x: 0, z: 1, side: 0, r: 1, until: 1 }, 0, 0.1)
  from.shield = 200
  status(g, from, 0.1)
  for (const type of ['attack', 'hit', 'heal', 'shield'] as const)
    drawEvent(g, { ...e, type, crit: true }, 0.1, actors, 0)
  // A full-resolution Tea burst plus her echoes used 128 scratch points
  // in isolation. Leave space for several simultaneous impacts.
  for (let i = 0; i < 128 * Math.max(4, heroes.size); i++) g.at(0, 0)
  yield
  for (const hero of heroes) {
    g.begin(false)
    from.hero = hero
    for (const slot of [0, 1, 2] as const) drawEvent(g, { ...e, tag: hero, slot }, 0.1, actors, 0)
    for (const suffix of impacts[hero].split(' '))
      drawEvent(g, { ...e, type: 'effect', tag: hero + '-' + suffix }, 0.1, actors, 0)
    for (const suffix of zones[hero]?.split(' ') ?? [])
      zone(
        g,
        { id: 1, x: 1, z: 1, source: 1, team: 0, start: 0, until: 1, r: 3, tag: hero + '-' + suffix },
        0,
        0.2,
      )
    shot.tag = hero === 'rabbit' ? 'rabbit-express' : hero
    projectileHead(shot, undefined, 0.01, 0.01, head)
    projectile(g, shot, from, head, 0.1)
    yield
  }
}
