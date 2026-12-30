import type { Game } from './game.ts'
import { clear, constrain } from './maps.ts'
import { add, dir, dist, pos, rotate } from './math.ts'
import { PracticeMeter } from './practice-meter.ts'
import { LAUNCH_BANNER_SECONDS, openingGate, PRACTICE_CD } from './rules.ts'
import type { Options, Slot, Unit } from './types.ts'
import { attackReach, dummyName, enemy, refresh, STEP } from './units.ts'

type Defense = 0 | 100 | 200
type PracticeAction = 'gold' | 'level' | 'max' | 'zeroCd' | 'dummy' | 'reset' | Defense

/** A local control surface. Neither the commands nor the meter are player inputs or wire options. */
export interface PracticeControl {
  readonly meter: Readonly<Pick<PracticeMeter, 'dps' | 'total' | 'last' | 'type'>>
  readonly defense: Defense
  readonly zeroCd: boolean
  command(action: PracticeAction): void
}

const castTicks = Math.round(PRACTICE_CD / STEP)
const slots = [0, 1, 2] as const

export function practiceOptions({ players: [player], seed }: Options): Options {
  // Use neutral stats, irrespective of the saved AI level. An opposing hero seat
  // enables champion-only passives, skill targeting, on-hit equipment and vamp.
  return {
    mode: 'duel', seed,
    players: [player, {
      team: enemy(player.team), lane: 'mid', hero: 'egg', name: dummyName[0], spell: 'heal',
    }],
  }
}

export class Practice {
  readonly meter = new PracticeMeter()
  readonly hero: Unit
  readonly dummy: Unit
  defense: Defense = 100
  zeroCd = false
  private readonly ready = [0, 0, 0]
  private readonly g: Game

  constructor(g: Game) {
    this.g = g
    const w = g.world
    // Begin on the open field so movement, landing indicators, audio and
    // teleportation all agree that the Duel gate has already disappeared.
    w.tick = Math.ceil((openingGate(w.mode) + LAUNCH_BANNER_SECONDS) / STEP)
    w.time = w.tick / 20
    const hero = this.hero = w.roster[0]
    hero.spawn = { x: g.arena.width / 2, z: g.arena.height / 2 }
    Object.assign(hero, hero.spawn)
    const dummy = this.dummy = w.roster[1]
    Object.assign(dummy, { dummy: true, r: .8, gold: 0, build: [] })
    dummy.score.earned = 0
    Object.assign(dummy.stats, { hp: 10000, ad: 0, regen: 0, speed: 0 })
    this.placeDummy()
  }

  private restoreDummy() {
    const u = this.dummy
    u.hp = u.stats.hp
    u.shield = u.shieldUntil = 0
    u.lastHitAt = -100
    u.buffs = {}
    u.state = {}
    u.stats.armor = u.stats.mr = this.defense
  }

  private placeDummy() {
    const { hero, dummy, g } = this
    // Prefer the player's facing. At a wall or cliff, try the two sides
    // and finally behind them so a melee hero can still reach the target.
    const reach = Math.max(hero.r + dummy.r + .15, Math.min(2.45, attackReach(hero, dummy) - .12))
    for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const at = add(hero, rotate(hero.dir, turn * Math.PI / 4), reach)
      const spot = constrain(g.arena, hero, at, dummy.r, g.world.walls, true)
      const distance = dist(spot, hero)
      if (turn !== 4 && (distance < dummy.r + hero.r || distance > reach + .01 ||
        !clear(g.arena, hero, spot, 0, g.world.walls))) continue
      Object.assign(dummy, spot)
      break
    }
    dummy.dir = dir(dummy, hero)
    dummy.spawn = pos(dummy)
    this.restoreDummy()
  }

  advance() {
    if (this.meter.advance(this.g.world.tick)) this.restoreDummy()
  }

  cast(slot: Slot) {
    this.ready[slot] = this.g.world.tick + castTicks
    this.refreshSpells()
  }

  refreshSpells() {
    const u = this.hero
    // Keep the same short lockout through natural refunds, recasts and a
    // rapid off/on gesture. Basic attacks keep their real attack interval.
    for (const slot of slots) {
      u.cd[slot] = Math.max(0, this.ready[slot] - this.g.world.tick) * STEP
      const key = 'readyAt' + slot
      if (key in u.state) u.state[key] = this.g.world.time + u.cd[slot]
    }
    u.mp = u.stats.mp
    u.spellCd = Math.min(PRACTICE_CD, u.spellCd)
    u.healCd = Math.min(PRACTICE_CD, u.healCd)
    u.activeCd = Math.min(PRACTICE_CD, u.activeCd)
  }

  private resetHero() {
    const u = this.hero
    u.buffs = {}
    u.state = {}
    u.shield = u.shieldUntil = u.deadUntil = 0
    u.attackCd = u.spellCd = u.healCd = u.activeCd = 0
    u.cd.fill(0)
    this.ready.fill(0)
    u.lastHitAt = u.lastAttackAt = u.lastCastAt = -100
    Object.assign(u, u.spawn)
    u.dir = { x: u.team === 0 ? 1 : -1, z: 0 }
    this.g.combat.incoming.clear(u)
    refresh(u, true)
  }

  command(action: PracticeAction) {
    const u = this.hero
    switch (action) {
      case 'gold':
        u.gold += 5000
        u.score.earned += 5000
        break
      case 'level':
      case 'max':
        u.level = action === 'max' ? 15 : Math.min(15, u.level + 1)
        refresh(u, true)
        break
      case 'zeroCd':
        this.zeroCd = !this.zeroCd
        if (this.zeroCd) {
          u.spellCd = u.healCd = u.activeCd = 0
          this.refreshSpells()
        }
        break
      case 0:
      case 100:
      case 200:
      case 'dummy':
      case 'reset':
        // A projectile, ticking zone or queued basic from the previous
        // trial must never become the first sample at a new defense.
        this.g.clearTrial()
        this.meter.clear()
        if (typeof action === 'number') this.defense = action
        if (action === 'reset') this.resetHero()
        if (typeof action === 'number') this.restoreDummy()
        else this.placeDummy()
        break
    }
  }
}
