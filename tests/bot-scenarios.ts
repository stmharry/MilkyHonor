// Identical drafts on both sides isolate decision differences from hero balance,
// player ordering, purchases and the combat RNG.
import { Bots } from '../src/sim/bots.ts'
import { Game } from '../src/sim/game.ts'
import { pos } from '../src/sim/math.ts'
import { LANES, type HeroId, type PickConfig, type Road, type Team, type Vec } from '../src/sim/types.ts'
import { settle, unit } from '../src/sim/units.ts'

export const center = { x: 56, z: 56 }
export function mirror(seed = 157, support: HeroId = 'bottle') {
  const draft: HeroId[] = ['frog', 'little', 'rabbit', 'cat', support]
  const players = ([0, 1] as const).flatMap((team) =>
    LANES.map((lane, i): PickConfig => ({
      lane,
      hero: draft[i],
      team,
      bot: true,
      name: draft[i],
      spell: lane === 'jungle' ? 'smite' : 'flash',
    })),
  )
  const g = new Game({ mode: 'classic', seed, players })
  const bots = new Bots(seed)
  const f = g.world
  const side = (team: Team) => f.roster.filter((v) => v.team === team)
  const fort = (team: Team, tier: number, lane: Road = 'mid') =>
    f.units.find((v) => v.team === team && v.tier === tier && v.lane === lane)!
  function wave(team: Team, point: Vec, kind: 'melee' | 'siege' | 'super' = 'siege', lane: Road = 'mid') {
    const v = unit(g.uid(), kind, team, pos(point), lane)
    settle(v, f)
    g.add(v)
    return v
  }
  function time(seconds: number) {
    f.time = seconds
    f.tick = Math.round(20 * seconds)
  }
  time(35)
  for (const u of f.roster) {
    u.gold = 0
    u.cd.fill(99)
    u.healCd = u.spellCd = 99
  }
  const commands = (team: Team, controller = bots) => {
    const view = g.view(team, true)
    return side(team).map((u) => controller.think(view, g.arena, u, 'normal'))
  }
  return { g, f, bots, side, fort, wave, time, commands }
}
