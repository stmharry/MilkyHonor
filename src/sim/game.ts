import type {
  Arena,
  EventType,
  Frame,
  GameEvent,
  Input,
  Options,
  Session,
  Status,
  Team,
  Unit,
  Vec,
} from './types.ts'
import { arenas, lit, visible } from './maps.ts'
import {
  addPlayer,
  alive,
  award,
  boss,
  building,
  enemy,
  lineup,
  refresh,
  settle,
  STEP,
  waveUnit,
} from './units.ts'
import { dist, nearest, pos } from './math.ts'
import { kits } from './heroes.ts'
import { itemTick, jungle, support } from './items.ts'
import { Bots } from './bots.ts'
import { Combat } from './combat.ts'
import { Orders } from './orders.ts'
import { Field } from './field.ts'

export { STEP } from './units.ts'
const countdown = (n: number) => (n < STEP + 0.00001 ? 0 : n - STEP)
const persistent = ['shellUses', 'shellAt', 'preserveAt', 'heartAt', 'doubleAt', 'echoAt', 'chinAt']
const bulletin = new Set<EventType>(['kill', 'tower', 'objective', 'end', 'wave'])

/** Authoritative match. No timers, browser APIs or external randomness. */
export class Game {
  readonly arena: Arena
  readonly world: Frame
  readonly players: number[] = []
  readonly combat: Combat
  readonly orders: Orders
  private field: Field
  private seed: number
  private next = 1
  private sequence = 0
  private byId = new Map<number, Unit>()
  private bots = new Bots()
  private difficulty: NonNullable<Options['difficulty']>

  constructor(opts: Options) {
    this.seed = opts.seed ?? 157
    this.difficulty = opts.difficulty ?? 'normal'
    this.arena = arenas[opts.mode]
    this.world = {
      mode: opts.mode,
      winner: null,
      time: 0,
      tick: 0,
      units: [],
      roster: [],
      walls: [],
      zones: [],
      shots: [],
      events: [],
      kills: [0, 0],
      runes: this.arena.runes.map(() => 10),
      vanguard: [0, 0],
      tyrant: [0, 0],
    }
    const picks = lineup(opts, () => this.random())
    for (const p of picks) {
      const u = addPlayer(this.uid(), p, this.arena)
      this.add(u)
      this.world.roster.push(u)
      this.players.push(u.id)
    }
    this.combat = new Combat(this)
    this.orders = new Orders(this)
    this.field = new Field(this)
  }
  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  uid() {
    return this.next++
  }
  get(id?: number) {
    return id ? this.byId.get(id) : undefined
  }
  add(u: Unit) {
    this.byId.set(u.id, u)
    this.world.units.push(u)
  }
  event(type: EventType, by: Unit, at: Vec, fields: Partial<GameEvent> = {}) {
    const w = this.world
    w.events.push({
      ...pos(at),
      id: ++this.sequence,
      time: w.time,
      type,
      source: by.id,
      team: by.team,
      target: 0,
      ...fields,
    })
  }
  setBot(id: number, enabled: boolean) {
    const u = this.get(id)
    if (u?.kind !== 'hero') return
    u.bot = enabled
    this.orders.clear(u)
  }
  input(id: number, cmd: Input) {
    const u = this.get(id)
    if (u?.kind === 'hero' && !u.bot && this.world.winner === null) this.orders.input(u, cmd)
  }
  down(v: Unit, by: Unit) {
    const w = this.world,
      source = this.get(by.owner) ?? by
    const side = source.team === 2 ? enemy(v.team as Team) : source.team
    v.hp = 0
    this.orders.clear(v)
    this.combat.stop(v)
    if (building(v)) {
      v.deadUntil = 99999
      for (const u of w.roster) if (u.team === side) award(u, u === source ? 155 : 90, 75)
      this.event('tower', source, v, { tag: v.kind, target: v.id })
      if (v.kind === 'crystal' && w.winner === null) {
        w.winner = side
        this.event('end', source, v, { target: v.id })
      }
      return
    }
    if (v.kind === 'hero') {
      const team = v.team as Team
      const first = w.kills[0] + w.kills[1] === 0
      const recent = w.roster.filter((u) => u.team !== team && v.state['from' + u.id] > w.time)
      const winner =
        source.kind === 'hero'
          ? source
          : recent.sort((a, b) => v.state['from' + b.id] - v.state['from' + a.id])[0]
      v.score.deaths++
      v.deadUntil = w.time + (w.mode === 'duel' ? 5 + v.level * 0.56 : 7 + v.level * 0.95)
      if (winner) {
        const s = winner.state
        winner.score.kills++
        award(winner, (first ? 265 : 200) + Math.min(200, (v.state.streak || 0) * 40), 155)
        s.multi = (s.lastKill > 0 && w.time - s.lastKill <= 9 ? s.multi || 0 : 0) + 1
        s.lastKill = w.time
        s.streak = (s.streak || 0) + 1
        kits[winner.hero!].kill?.(this.combat.context(winner), v, false)
        const assists = w.roster.filter(
          (u) =>
            u.team === side && u !== winner && (recent.includes(u) || winner.state['aid' + u.id] > w.time),
        )
        for (const u of assists) {
          u.score.assists++
          award(u, 85, 80)
          kits[u.hero!].kill?.(this.combat.context(u), v, true)
        }
      }
      w.kills[side]++
      const ace = w.mode === 'classic' && !w.roster.some((u) => u.team === team && alive(u))
      this.event('kill', winner ?? source, v, {
        target: v.id,
        team: side,
        first,
        ace,
        multi: winner?.state.multi,
        streak: winner?.state.streak,
      })
      v.buffs = {}
      v.shield = 0
      v.state = Object.fromEntries(persistent.filter((k) => k in v.state).map((k) => [k, v.state[k]]))
      return
    }
    if (v.team === 2) {
      const epic = boss(v)
      v.deadUntil = w.time + (epic ? 105 : v.kind === 'sprite' ? 31 : 48)
      const u =
        source.kind === 'hero'
          ? source
          : nearest(
              v,
              w.roster.filter((x) => x.team === side && alive(x)),
            )
      if (u) {
        award(u, (jungle(u) ? 135 : 85) + (epic ? 120 : 0), jungle(u) ? 165 : 105)
        u.score.lastHits++
        if (v.kind === 'red' || v.kind === 'blue')
          this.combat.apply(u, u, v.kind, 55, v.kind === 'blue' ? 0.18 : 1)
      }
      if (epic) {
        if (v.kind === 'tyrant') w.tyrant[side] = w.time + 65
        else w.vanguard[side] = w.time + 56
        for (const ally of w.roster)
          if (ally.team === side) {
            award(ally, 145, 115)
            if (v.kind === 'tyrant') this.combat.apply(ally, ally, 'tyrant', 65, 0.17)
          }
      }
      this.event('objective', source, v, { target: v.id, tag: v.kind })
      return
    }
    if (waveUnit(v)) {
      const gold = v.kind === 'siege' ? 78 : v.kind === 'ranged' ? 42 : 52
      const last = source.kind === 'hero'
      if (last) source.score.lastHits++
      const near = w.roster.filter((u) => u.team === side && alive(u) && dist(v, u) <= 13)
      if (last && !near.includes(source)) near.push(source)
      const farmers = near.filter((u) => !support(u)).length
      for (const u of near) {
        const share = support(u) && farmers ? 0.53 : 1 / Math.max(1, Math.sqrt(farmers))
        award(u, Math.round(share * gold * (source === u ? 1.2 : 0.74)), Math.round(share * 64))
      }
    }
    v.expires = w.time + 0.2
  }
  private lifecycle(u: Unit) {
    const w = this.world
    u.attackCd = countdown(u.attackCd)
    if (u.kind === 'hero') {
      u.spellCd = countdown(u.spellCd)
      u.healCd = countdown(u.healCd)
      u.activeCd = countdown(u.activeCd)
      for (let i = 0; i < 3; i++) u.cd[i] = countdown(u.cd[i])
      if (w.tick % 20 === 0) award(u, (support(u) ? 10 : 7) + (w.mode === 'duel' ? 2 : 0), 6)
    }
    if (u.hp <= 0) {
      if (u.deadUntil > 0 && u.deadUntil <= w.time && (u.kind === 'hero' || u.team === 2)) {
        u.buffs = {}
        u.deadUntil = 0
        u.shield = 0
        u.attackCd = 0
        u.x = u.spawn.x
        u.z = u.spawn.z
        if (u.kind === 'hero') {
          refresh(u, true)
          this.combat.apply(u, u, 'invulnerable', 1.5)
          this.combat.apply(u, u, 'haste', 3, 0.32)
          const t = w.tyrant[u.team as Team]
          if (t > w.time) this.combat.apply(u, u, 'tyrant', t - w.time, 0.17)
          this.event('respawn', u, u, { target: u.id })
        } else {
          u.state = {}
          settle(u, w)
        }
      }
      return
    }
    for (const key of Object.keys(u.buffs) as Status[])
      if (u.buffs[key]!.until <= w.time + 1e-7) delete u.buffs[key]
    if (u.shield && u.shieldUntil <= w.time) u.shield = 0
    const burn = u.buffs.burn
    if (burn && w.tick % 20 === 0) {
      const by = this.get(burn.source)
      if (by) this.combat.damage(by, u, burn.value, { tag: 'red', type: 'true', secondary: true })
    }
    if (!alive(u) || u.kind !== 'hero') return
    const c = this.combat.context(u),
      base = this.arena.bases[u.team as Team]
    const atHome = dist(u, base) < 4.3
    u.hp = Math.min(
      u.stats.hp,
      u.hp + STEP * ((w.time - u.lastHitAt > 4 ? u.stats.regen : 0) + (atHome ? u.stats.hp * 0.28 : 0)),
    )
    u.mp = Math.min(
      u.stats.mp,
      u.mp + STEP * (5.5 + (u.buffs.blue ? 18 : 0) + (atHome ? u.stats.mp * 0.32 : 0)),
    )
    if (dist(u, this.arena.bases[enemy(u.team as Team)]) < 3.6 && w.tick % 10 === 0) {
      const fountain = w.units.find((b) => b.kind === 'crystal' && b.team !== u.team)
      if (fountain) this.combat.damage(fountain, u, u.stats.hp * 0.27, { type: 'true', tag: 'fountain' })
    }
    if (!alive(u)) return
    for (const [i, rune] of this.arena.runes.entries())
      if (
        w.time >= w.runes[i] &&
        dist(u, rune) < 1.48 &&
        (u.hp < u.stats.hp - 0.1 || u.mp < u.stats.mp - 5)
      ) {
        c.heal(u, u.stats.hp * 0.27)
        u.mp = Math.min(u.stats.mp, u.mp + u.stats.mp * 0.4)
        w.runes[i] = w.time + 32
        this.event('rune', u, rune, { target: u.id, tag: 'heal' })
      }
    if (!u.buffs.stasis) {
      kits[u.hero!].tick?.(c)
      itemTick(c)
    }
  }
  step() {
    const w = this.world
    if (w.winner !== null) return
    w.tick++
    w.time = w.tick / 20
    w.events = w.events.filter((e) => e.time > w.time - 2.4)
    w.units = w.units.filter((u) => {
      if (!u.expires || u.expires > w.time) return true
      this.byId.delete(u.id)
      this.orders.clear(u)
      this.combat.stop(u)
      return false
    })
    this.field.opening()
    for (const u of w.units) {
      // Passives read the previous step before navigation writes this one.
      this.lifecycle(u)
      u.moving = false
    }
    this.combat.advance()
    if (w.winner !== null) return
    const views: Partial<Record<Team, Frame>> = {}
    if (w.tick % 4 === 1)
      for (const u of w.roster)
        if (u.bot && alive(u)) {
          const team = u.team as Team
          const frame = (views[team] ??= this.view(team, true))
          this.orders.input(u, this.bots.think(frame, this.arena, u, this.difficulty))
        }
    // Alternate initiative so a tie between simultaneous melee hits is
    // independent of the team's position in the initial player list.
    const n = w.units.length
    for (let i = 0; i < n && w.winner === null; i++) {
      const u = w.units[w.tick % 2 ? i : n - 1 - i]
      if (u.kind === 'hero') this.orders.tick(u)
      else this.field.tick(u)
    }
    this.field.separate()
  }
  view(team: Team, thinking = false): Frame {
    const w = this.world,
      a = this.arena
    const seen = w.units.filter((u) => visible(a, w, team, u))
    if (thinking)
      return {
        ...w,
        units: seen,
        roster: seen.filter((u) => u.kind === 'hero'),
        zones: w.zones.filter((z) => z.team === team || (!z.hidden && lit(a, w, team, z))),
        shots: w.shots.filter((s) => s.team === team || lit(a, w, team, s)),
        walls: w.walls.filter((v) => v.side === team || lit(a, w, team, v)),
        events: [],
      }
    const ids = new Set(seen.map((u) => u.id))
    const units = seen.map((u) => {
      if (u.team === team) return u
      return { ...u, target: ids.has(u.target) ? u.target : 0, state: {}, build: [], runes: [] }
    })
    const roster = w.roster.map(
      (u) =>
        units.find((v) => v.id === u.id) ?? {
          ...u,
          x: -1,
          z: -1,
          dir: { x: 0, z: 0 },
          mp: 0,
          hp: u.hp > 0 ? u.stats.hp : 0,
          state: {},
          buffs: {},
          shield: 0,
          shieldUntil: 0,
          attackCd: 0,
          activeCd: 0,
          healCd: 0,
          spellCd: 0,
          cd: [0, 0, 0] as [number, number, number],
          lastAttackAt: -100,
          lastHitAt: -100,
          lastCastAt: -100,
          recallUntil: 0,
          target: 0,
          moving: false,
          build: [],
          runes: [],
        },
    )
    const events: GameEvent[] = []
    for (const e of w.events) {
      if (e.type === 'buy' && e.team !== team) continue
      if (e.type === 'cast' && e.tag === 'trickster' && e.slot === 0 && e.team !== team) continue
      const publicEvent =
        bulletin.has(e.type) && (e.type !== 'objective' || e.tag === 'tyrant' || e.tag === 'overlord')
      if (publicEvent) {
        events.push(lit(a, w, team, e) ? e : { ...e, x: -1, z: -1, to: undefined })
        continue
      }
      if (e.team !== team && !ids.has(e.source) && !ids.has(e.target)) continue
      if (e.team !== team && !lit(a, w, team, e)) continue
      if (e.target && !ids.has(e.target) && e.type === 'hit' && !lit(a, w, team, e)) continue
      if ((e.to && !lit(a, w, team, e.to)) || (e.target && !ids.has(e.target)))
        events.push({ ...e, to: undefined, target: ids.has(e.target) ? e.target : 0 })
      else events.push(e)
    }
    return {
      ...w,
      units,
      roster,
      events,
      walls: w.walls.filter((v) => v.side === team || lit(a, w, team, v)),
      zones: w.zones.filter((z) => z.team === team || (!z.hidden && lit(a, w, team, z))),
      shots: w.shots
        .filter((s) => s.team === team || lit(a, w, team, s))
        .map((s) => (ids.has(s.target) ? s : { ...s, end: pos(s), target: 0 })),
    }
  }
}

export class LocalSession implements Session {
  readonly id: number
  readonly arena: Arena
  readonly game: Game
  readonly team: Team
  frame: Frame
  private remaining = 0
  constructor(options: Options) {
    this.game = new Game(options)
    this.team = options.players[0]?.team ?? 0
    this.id = this.game.players[0]
    this.arena = this.game.arena
    this.frame = this.game.view(this.team)
  }
  input(cmd: Input) {
    this.game.input(this.id, cmd)
  }
  advance(dt: number) {
    this.remaining += Math.min(0.25, dt)
    const tick = this.game.world.tick
    while (this.remaining >= STEP) {
      this.game.step()
      this.remaining -= STEP
    }
    if (tick !== this.game.world.tick) this.frame = this.game.view(this.team)
  }
  dispose() {
    this.remaining = 0
  }
}
