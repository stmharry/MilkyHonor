import { bounty, bridgeTurn, choose, detonate, reroll, reward } from './bridge.ts'
import { endCombatStacks, growthTick, turretGrowth } from './bridge-growth.ts'
import { choiceDeadline, has } from './augments.ts'
import { commonHaste } from './cooldowns.ts'
import { boosted, setBoost } from './boost.ts'
import { shutdownBounty, streakBonus } from './bounty.ts'
import { resetTeleports } from './motion-events.ts'
import { SCORE_HIGHLIGHTS } from './types.ts'
import type {
  ActionType,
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
import { arenas, lit, observers, visible } from './maps.ts'
import {
  addPlayer,
  alive,
  award,
  boss,
  building,
  discount,
  enemy,
  lineup,
  refresh,
  settle,
  STEP,
  waveUnit,
} from './units.ts'
import { dist, nearest, pos } from './math.ts'
import { kits } from './heroes.ts'
import { closeRecast } from './kit.ts'
import { designatedSupport, itemTick, jungle } from './items.ts'
import { healingReceived, modifiesStats, updateAuras } from './items/modifiers.ts'
import { itemTakedown } from './items/vamp.ts'
import { TeamSignals } from './signals.ts'
import { isStickerId, STICKER_COOLDOWN, STICKER_DURATION, type StickerId } from './stickers.ts'
import { Bots } from './bots.ts'
import { botBuild, botPurchase } from './bots/equipment.ts'
import { Combat } from './combat.ts'
import { Orders } from './orders.ts'
import { ARAM_FIRST_SHRINE, canShop, openingGate } from './rules.ts'
import { Field } from './field.ts'
import { Practice, practiceOptions, type PracticeControl } from './practice.ts'

export { STEP } from './units.ts'
// Only LocalSession can opt in. Neither a serialized Options object nor an
// input action can turn a room or a normal solo match into a sandbox.
const localPractice = Symbol('practice')
const countdown = (n: number) => (n < STEP + 0.00001 ? 0 : n - STEP)
const persistent = [
  'bunkerAt', 'chainAt', 'frostAt', 'cometAt', 'phantomHits', 'engineTicks',
  'shellUses', 'shellAt', 'preserveAt', 'heartAt', 'doubleAt', 'echoAt', 'chinAt',
  'lichAt', 'frostgripAt', 'runebladeAt', 'dawnlightAt', 'fieryAt', 'longnightAt', 'heroCombatAt',
]
const bulletin = new Set<EventType>(['kill', 'tower', 'objective', 'end', 'wave'])
// Orders.input only queues basic attacks. Actual damage happens after all
// decisions. New action types default to invalidating every observation.
const localOrders = new Set<ActionType>(['attack', 'last', 'push', 'buy', 'sell', 'swap', 'stop', 'lock', 'recall'])

function withoutRecap(copy: Unit): Unit {
  delete copy.recap
  return copy
}

// Only the hero's kill streak is public among the mechanic counters.
function publicState(u: Unit): Unit['state'] {
  return u.kind === 'hero' && u.state.streak !== undefined ? { streak: u.state.streak } : {}
}

// The scoreboard shows earned gold, equipped items and level. Current
// spending power, level progress and skill timers belong to teammates only.
function rival(copy: Unit, humans: ReadonlySet<number>): Unit {
  delete copy.offer
  delete copy.rerolls
  // Keep original bot identities public without exposing an opponent's
  // temporary takeover through either the live or hidden scoreboard row.
  if (copy.bot && humans.has(copy.id)) copy.bot = false
  copy.gold = copy.xp = 0
  copy.attackCd = copy.activeCd = copy.healCd = copy.spellCd = 0
  copy.cd = [0, 0, 0]
  return withoutRecap(copy)
}

// The public scoreboard keeps level and equipment. Dynamic range, defenses
// and other live bonuses would disclose a hidden action or nearby teammate.
function hiddenStats(u: Unit) {
  const b = u.buffs
  if (!(b.blue || b.ramp || b.polar || b.cheer || b.banner || b.shadow || b.twilight || b.bloodrage || b.sunbow || b.nectar)) return u.stats
  const base = { ...u, buffs: {} }
  refresh(base)
  return base.stats
}

/** Authoritative match. No timers, browser APIs or external randomness. */
export class Game {
  readonly arena: Arena
  readonly world: Frame
  readonly players: number[] = []
  readonly combat: Combat
  readonly orders: Orders
  readonly practice?: Practice
  private field: Field
  private seed: number
  private readonly deckSeed: number
  private next = 1
  private sequence = 0
  private byId = new Map<number, Unit>()
  private humans = new Set<number>()
  private readonly bots: Bots
  private signals = new TeamSignals()
  // Seat preferences and cooldowns must not enter unit data, clones or scoreboards.
  private readonly silent = new Set<number>()
  private readonly stickerReadyTick = new Map<number, number>()
  private difficulty: NonNullable<Options['difficulty']>

  constructor(opts: Options, variant?: typeof localPractice) {
    this.deckSeed = this.seed = opts.seed ?? 157
    this.bots = new Bots(this.deckSeed)
    this.difficulty = opts.difficulty ?? 'normal'
    this.arena = variant === localPractice ? { ...arenas.duel, structures: [], runes: [] } : arenas[opts.mode]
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
      runes: this.arena.runes.map(() => (opts.mode === 'aram' ? ARAM_FIRST_SHRINE : 10)),
      vanguard: [0, 0],
      tyrant: [0, 0],
    }
    const picks = lineup(opts, () => this.random())
    for (const p of picks) {
      const u = addPlayer(this.uid(), p, this.arena, this.difficulty)
      this.add(u)
      this.world.roster.push(u)
      this.players.push(u.id)
      if (!u.bot) this.humans.add(u.id)
    }
    // Deal styles against complete allied lineups before the first buy.
    for (const [i, u] of this.world.roster.entries()) {
      const style = u.bot ? this.bots.style(this.world, u) : undefined
      if (u.bot && !picks[i].build?.length) u.build = botBuild(picks[i], opts.mode, picks, style)
      if (opts.mode === 'aram') bridgeTurn(this, u, this.deckSeed, style)
    }
    this.combat = new Combat(this)
    this.orders = new Orders(this)
    this.field = new Field(this)
    if (variant === localPractice) this.practice = new Practice(this)
  }
  clearTrial() {
    if (!this.practice) return
    const w = this.world
    this.combat.clearTrial()
    for (const u of w.units) {
      // The thumbstick sends changes only. A second finger may reset the
      // target while a stationary thumb is still steering the hero.
      const stick = u === this.practice.hero ? this.orders.order(u).stick : undefined
      this.orders.clear(u)
      if (stick) this.orders.order(u).stick = stick
      if (u.kind === 'clone') this.byId.delete(u.id)
    }
    w.units = w.roster.slice()
    w.shots.length = w.zones.length = w.walls.length = w.events.length = 0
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
  setBoost(id: number, enabled: boolean) {
    if (this.practice) return
    const u = this.get(id)
    if (!u || u.bot || !this.humans.has(id) || this.world.winner !== null) return
    setBoost(u, enabled)
  }
  setBot(id: number, enabled: boolean) {
    const u = this.get(id)
    if (u?.kind !== 'hero') return
    if (u.offer && u.bot !== enabled) u.offer.until = choiceDeadline(this.world.time, enabled)
    u.bot = enabled
    this.orders.clear(u)
  }
  private sticker(u: Unit, id: StickerId, automatic = false) {
    if (!alive(u) || u.bot || u.dummy || !this.humans.has(u.id) || (automatic && this.silent.has(u.id))) return
    const tick = this.world.tick
    if (tick < (this.stickerReadyTick.get(u.id) ?? 0)) return
    this.stickerReadyTick.set(u.id, tick + STICKER_COOLDOWN / STEP)
    // Only the currently visible body can place this sticker. Even a later
    // reveal during its lifetime must never disclose where it was sent.
    this.event('sticker', u, { x: -1, z: -1 }, { tag: id })
  }
  input(id: number, cmd: Input) {
    const u = this.get(id)
    if (u?.kind !== 'hero' || u.bot || u.dummy || this.world.winner !== null) return
    if (cmd.sticker !== undefined || cmd.autoEmote !== undefined) {
      if (Object.keys(cmd).length !== 1) return
      if (isStickerId(cmd.sticker)) this.sticker(u, cmd.sticker)
      else if (cmd.autoEmote === false) this.silent.add(id)
      else if (cmd.autoEmote === true) this.silent.delete(id)
      return
    }
    if (cmd.signal !== undefined) {
      if (Object.keys(cmd).length !== 1) return
      const mark = this.signals.send(u, cmd.signal, this.arena.mode, this.world.time, this.world.roster)
      if (!mark) return
      const tag = cmd.signal.id
      if ('x' in mark) this.event('signal', u, mark, { tag })
      else this.event('signal', u, { x: -1, z: -1 }, { tag, ...mark })
      return
    }
    if (cmd.action?.type === 'augment' || cmd.action?.type === 'reroll') {
      if (cmd.move || cmd.go) this.orders.input(u, { move: cmd.move, go: cmd.go })
      if (cmd.action.type === 'augment') choose(this, u, cmd.action)
      else if (this.world.mode === 'aram') reroll(u, this.deckSeed, cmd.action)
      return
    }
    this.orders.input(u, cmd)
    if (this.practice?.zeroCd) this.practice.refreshSpells()
  }
  private finish(winner: Team, source: Unit, crystal: Unit) {
    this.world.winner = winner
    for (const u of this.world.roster) if (u.team === winner) this.sticker(u, 'cheers', true)
    this.event('end', source, crystal, { target: crystal.id })
  }
  down(v: Unit, by: Unit) {
    const w = this.world,
      source = this.get(by.owner) ?? by
    const side = source.team === 2 ? enemy(v.team as Team) : source.team
    v.hp = 0
    this.orders.clear(v)
    this.combat.stop(v)
    if (w.mode === 'aram') this.combat.conduits.clear(v)
    if (building(v)) {
      v.deadUntil = 99999
      for (const u of w.roster) if (u.team === side) {
        award(u, u === source ? 155 : 90, 75)
        if (v.kind === 'tower' && w.mode === 'aram') turretGrowth(u)
      }
      this.event('tower', source, v, { tag: v.kind, target: v.id })
      if (v.kind === 'crystal' && w.winner === null) this.finish(side, source, v)
      return
    }
    if (v.kind === 'hero') {
      this.combat.incoming.finish(v, w.time)
      const team = v.team as Team
      const first = w.kills[0] + w.kills[1] === 0
      const recent = w.roster.filter((u) => u.team !== team && v.state['from' + u.id] > w.time)
      const winner =
        source.kind === 'hero'
          ? source
          : recent.sort((a, b) => v.state['from' + b.id] - v.state['from' + a.id])[0]
      const streak = v.state.streak
      const claimed = winner && shutdownBounty(streak)
      v.score.deaths++
      v.deadUntil = w.time + (w.mode === 'duel' ? 5 + v.level * 0.56 : w.mode === 'aram' ? 5 + v.level * 0.8 : 7 + v.level * 0.95)
      let solo = false
      if (winner) {
        const s = winner.state
        winner.score.kills++
        award(winner, bounty(winner, (first ? 265 : 200) + streakBonus(streak)), 155)
        s.multi = (s.lastKill > 0 && w.time - s.lastKill <= 9 ? s.multi || 0 : 0) + 1
        s.lastKill = w.time
        s.streak = (s.streak || 0) + 1
        kits[winner.hero!].kill?.(this.combat.context(winner), v, false)
        itemTakedown(this.combat.context(winner))
        if (w.mode === 'aram') reward(this.combat.context(winner))
        const assists = w.roster.filter(
          (u) =>
            u.team === side && u !== winner && (recent.includes(u) || winner.state['aid' + u.id] > w.time),
        )
        solo = assists.length === 0
        for (const u of assists) {
          u.score.assists++
          award(u, bounty(u, 85), 80)
          kits[u.hero!].kill?.(this.combat.context(u), v, true)
          itemTakedown(this.combat.context(u))
          if (w.mode === 'aram') reward(this.combat.context(u))
        }
      }
      w.kills[side]++
      const ace = w.mode !== 'duel' && !w.roster.some((u) => u.team === team && alive(u))
      const run = winner?.state.streak
      if (winner) {
        const flags =
          (first ? SCORE_HIGHLIGHTS.first : 0) |
          (ace ? SCORE_HIGHLIGHTS.ace : 0) |
          (run === 7 ? SCORE_HIGHLIGHTS.legendary : 0)
        if (flags) winner.score.highlights = (winner.score.highlights ?? 0) | flags
        if (first || ace) this.sticker(winner, ace ? 'cheers' : 'gg', true)
      }
      this.event('kill', winner ?? source, v, {
        target: v.id,
        team: side,
        first,
        ace,
        solo,
        ambush: !!winner && v.state['ambush'+winner.id] > w.time,
        multi: winner?.state.multi,
        streak: run,
        ...(claimed ? { shutdown: streak, bounty: claimed } : {}),
        rivalry: !!winner && !winner.bot && !v.bot,
        flawless: winner && winner.state.streak >= 4 && winner.score.deaths === 0 ? true : undefined,
      })
      v.buffs = {}
      v.shield = 0
      v.shieldUntil = 0
      if (v.augmentStacks) endCombatStacks(v)
      for (const slot of [0, 1, 2] as const) closeRecast(v, slot, w.time)
      v.state = Object.fromEntries(persistent.filter((k) => k in v.state).map((k) => [k, v.state[k]]))
      refresh(v)
      if (winner && w.mode === 'aram') detonate(this.combat.context(winner), v)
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
          this.combat.apply(u, u, v.kind, 55, v.kind === 'blue' ? 25 : 1)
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
      const other = enemy(side)
      const steal = v.state['lastSide'+other] >= w.time - 5 &&
        v.state['epic'+other] > (v.state['epic'+side] || 0)
      this.event('objective', source, v, { target: v.id, tag: v.kind, steal })
      return
    }
    if (waveUnit(v)) {
      const gold = v.kind === 'siege' ? 78 : v.kind === 'ranged' ? 42 : 52
      const last = source.kind === 'hero'
      if (last) source.score.lastHits++
      const near = w.roster.filter((u) => u.team === side && alive(u) && dist(v, u) <= 13)
      if (last && !near.includes(source)) near.push(source)
      const helper = near.length > 1 ? designatedSupport(w, side) : undefined
      const farmers = near.length - (helper && near.includes(helper) ? 1 : 0)
      const split = 1 / Math.max(1, Math.sqrt(farmers))
      for (const u of near) {
        const share = u === helper ? 0.53 : split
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
      if (!this.practice && w.tick % 20 === 0) {
        const helping = u === designatedSupport(w, u.team) &&
          w.roster.some((v) => v !== u && v.team === u.team && alive(v) && dist(u, v) <= 13)
        if (w.mode === 'aram') award(u, bounty(u, helping ? 19 : 16), 13)
        else award(u, (helping ? 10 : 7) + (w.mode === 'duel' ? 2 : 0), 6)
      }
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
          if (w.mode === 'aram') delete u.state.aramLeftBase
          this.combat.incoming.clear(u)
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
    if (u.shield) this.combat.effects.expire(u, w.time)
    let changed = false
    for (const name in u.buffs) {
      if (!Object.hasOwn(u.buffs, name)) continue
      const key = name as Status
      if (u.buffs[key]!.until > w.time + 1e-7) continue
      const next = this.combat.effects.remaining(u.buffs[key]!, w.time)
      if (next) u.buffs[key] = next
      else delete u.buffs[key]
      changed ||= modifiesStats(key)
    }
    if (changed) refresh(u)
    const burn = u.buffs.burn
    if (burn && w.tick % 20 === 0) {
      const by = this.get(burn.source)
      if (by) this.combat.damage(by, u, burn.value, { tag: 'red', type: 'true', secondary: true })
    }
    if (!alive(u) || u.kind !== 'hero' || u.dummy) return
    const c = this.combat.context(u),
      base = this.arena.bases[u.team as Team]
    if (u.augments?.length) growthTick(u, w.time)
    const atHome = w.mode !== 'aram' && dist(u, base) < 4.3
    if (u.hp < u.stats.hp) {
      const regen = (w.time - u.lastHitAt > 4 ? u.stats.regen : 0) + (atHome ? u.stats.hp * .28 : 0)
      u.hp = Math.min(u.stats.hp, u.hp + STEP * regen * healingReceived(u, w.time))
    }
    const passive = 5.5 + (has(u, 'fountain') ? .05 * u.stats.mp : 0) + (u.buffs.blue ? 18 : 0)
    const regen = passive * (1 + .005 * commonHaste(u)) + (atHome ? u.stats.mp * .32 : 0)
    u.mp = Math.min(u.stats.mp, u.mp + STEP * regen)
    if (dist(u, this.arena.bases[enemy(u.team as Team)]) < 3.6 && w.tick % 10 === 0) {
      const fountain = w.units.find((b) => b.kind === 'crystal' && b.team !== u.team)
      if (fountain) this.combat.damage(fountain, u, u.stats.hp * 0.27, { type: 'true', tag: 'fountain' })
    }
    if (!alive(u)) return
    if (!u.buffs.stasis) {
      kits[u.hero!].tick?.(c)
      itemTick(c)
    }
  }
  step(surrender?: Team) {
    const w = this.world
    if (w.winner !== null) return
    w.tick++
    w.time = w.tick / 20
    // Give a concession its own terminal tick for the tape, delta stream
    // and settlement. No player earned a kill or structure bounty.
    if (surrender !== undefined && w.mode !== 'duel') {
      const core = w.units.find(u => u.kind === 'crystal' && u.team === surrender)!
      const winner = enemy(surrender)
      const source = w.units.find(u => u.kind === 'crystal' && u.team === winner)!
      core.hp = 0
      core.deadUntil = 99999
      this.finish(winner, source, core)
      return
    }
    // Only the world owns these lists. Compact in order so initiative and
    // event delivery stay unchanged, even with multiple simultaneous expiries.
    let kept = 0
    for (const e of w.events)
      if (e.time > w.time - (e.type === 'sticker' ? STICKER_DURATION : 2.4)) w.events[kept++] = e
    w.events.length = kept
    kept = 0
    for (const u of w.units) {
      if (!u.expires || u.expires > w.time) w.units[kept++] = u
      else {
        this.byId.delete(u.id)
        this.orders.clear(u)
        this.combat.stop(u)
      }
    }
    w.units.length = kept
    if (this.practice) this.practice.advance()
    else this.field.opening()
    updateAuras(w.roster)
    for (const u of w.units) {
      // Passives read the previous step before navigation writes this one.
      this.lifecycle(u)
      u.moving = false
    }
    this.field.runes()
    this.combat.advance()
    if (w.winner !== null) return
    // Let bots make their first move on exactly the same step as held player inputs.
    if (!this.practice && (w.tick % 4 === 1 || w.time === openingGate(w.mode))) {
      const views: Partial<Record<Team, Frame>> = {}
      const observed = new Map<number, Unit>()
      for (const u of w.roster)
        if (w.mode === 'aram' && u.bot && !alive(u) && !this.humans.has(u.id)) {
          const action = botPurchase(u, discount(w, u.team), this.bots.style(w, u))
          if (action) this.orders.input(u, { action })
        } else if (u.bot && alive(u)) {
          const team = u.team as Team
          const cached = views[team]
          const frame = cached
            ? this.botSnapshot(cached, observed)
            : (views[team] = this.observe(team, observed))
          const cmd = this.bots.think(frame, this.arena, u, this.difficulty, this.signals.get(team, w.time))
          this.orders.input(u, cmd)
          if (!cmd.action || localOrders.has(cmd.action.type)) observed.delete(u.id)
          else observed.clear()
        }
    }
    // Alternate initiative so a tie between simultaneous melee hits is
    // independent of the team's position in the initial player list.
    const n = w.units.length
    for (let i = 0; i < n && w.winner === null; i++) {
      const u = w.units[w.tick % 2 ? i : n - 1 - i]
      if (u.dummy) continue
      if (u.kind === 'hero') this.orders.tick(u)
      else this.field.tick(u)
    }
    this.field.separate()
    if (this.practice?.zeroCd) this.practice.refreshSpells()
    if (w.mode === 'aram')
      for (const u of w.roster) {
        if (w.winner === null) {
          // A disconnected player's bot picks by role without a permanent bot's style.
          const style = u.bot && !this.humans.has(u.id) ? this.bots.style(w, u) : undefined
          bridgeTurn(this, u, this.deckSeed, style)
        }
        if (alive(u) && !u.state.aramLeftBase && !canShop(this.arena, u)) u.state.aramLeftBase = 1
      }
  }
  // Keep the team's visibility selection for this tick, but read fresh hero
  // stats after earlier bots act. A retained view must never acquire a recap.
  private botSnapshot(frame: Frame, observed: Map<number, Unit>, units = frame.units.slice()): Frame {
    const roster: Unit[] = []
    for (let i = 0; i < units.length; i++) {
      const u = units[i]
      if (u.kind !== 'hero') continue
      let hero = observed.get(u.id)
      if (!hero) {
        hero = Object.freeze(withoutRecap({ ...this.get(u.id)! }))
        observed.set(u.id, hero)
      }
      units[i] = hero
      roster.push(hero)
    }
    return { ...frame, units, roster }
  }
  view(team: Team, thinking = false): Frame {
    return this.observe(team, thinking ? new Map() : undefined)
  }
  private observe(team: Team, observed?: Map<number, Unit>): Frame {
    const w = this.world,
      a = this.arena
    const units: Unit[] = []
    const vision = observers(w, team)
    // One index for target redaction and scoreboard identity. Thinking views
    // only need target lookups for projectiles.
    const ids = new Map<number, number>()
    const index = !observed || w.shots.length > 0
    for (const u of w.units) {
      if (!visible(a, vision, team, u)) continue
      if (index) ids.set(u.id, units.length)
      units.push(u)
    }
    const shots: Frame['shots'] = []
    for (const s of w.shots)
      if (s.team === team || lit(a, vision, team, s))
        shots.push(ids.has(s.target) ? s : { ...s, end: pos(s), target: 0 })
    if (observed)
      return this.botSnapshot({
        ...w,
        zones: w.zones.filter((z) => z.team === team || (!z.hidden && lit(a, vision, team, z))),
        shots,
        walls: w.walls.filter((v) => v.side === team || lit(a, vision, team, v)),
        events: [],
      }, observed, units)
    for (let i = 0; i < units.length; i++) {
      const u = units[i]
      if (u.team === team) {
        const lost = u.target && !ids.has(u.target)
        const unlocked = u.state.lock && !ids.has(u.state.lock)
        if (lost || unlocked || u.recap || boosted(u)) {
          const copy = { ...u }
          if (lost) copy.target = 0
          if (unlocked) copy.state = { ...u.state, lock: 0 }
          units[i] = copy
        }
        continue
      }
      const copy = { ...u, target: ids.has(u.target) ? u.target : 0, state: publicState(u), build: [], runes: [] }
      units[i] = u.kind === 'hero' || u.kind === 'clone' ? rival(copy, this.humans) : withoutRecap(copy)
    }
    const roster = w.roster.map((u) => {
      const slot = ids.get(u.id)
      if (slot !== undefined) return units[slot]
      const stats = hiddenStats(u)
      return rival({
        ...u,
        x: -1,
        z: -1,
        dir: { x: 0, z: 0 },
        mp: 0,
        hp: u.hp > 0 ? stats.hp : 0,
        stats,
        lastSlot: 0,
        state: publicState(u),
        build: [],
        runes: [],
        buffs: {},
        shield: 0,
        shieldUntil: 0,
        lastAttackAt: -100,
        lastHitAt: -100,
        lastCastAt: -100,
        recallUntil: 0,
        target: 0,
        moving: false,
      }, this.humans)
    })
    const events: GameEvent[] = []
    for (const e of w.events) {
      if (e.type === 'sticker') {
        if (ids.has(e.source)) events.push(e)
        continue
      }
      if (e.type === 'signal') {
        // The only signal target is a public roster ID supplied by a teammate.
        if (e.team === team) events.push(e)
        continue
      }
      if (e.type === 'buy' && e.team !== team) continue
      if (e.type === 'cast' && e.tag === 'trickster' && e.slot === 0 && e.team !== team) continue
      const publicEvent =
        bulletin.has(e.type) && (e.type !== 'objective' || e.tag === 'tyrant' || e.tag === 'overlord')
      if (publicEvent) {
        const concealed = e.type === 'kill' && !ids.has(e.target)
        events.push(!concealed && lit(a, vision, team, e) ? e : { ...e, x: -1, z: -1, to: undefined })
        continue
      }
      if (e.team !== team && !ids.has(e.source) && !ids.has(e.target)) continue
      const hiddenTarget = e.target && !ids.has(e.target)
      if (e.type === 'effect' && (hiddenTarget || !ids.has(e.source))) continue
      if (hiddenTarget && e.type === 'hit' && this.get(e.target)) continue
      if ((e.team !== team || (hiddenTarget && e.type === 'hit')) && !lit(a, vision, team, e)) continue
      if (hiddenTarget || (e.to && !lit(a, vision, team, e.to)))
        events.push({ ...e, to: undefined, target: ids.has(e.target) ? e.target : 0 })
      else events.push(e)
    }
    return {
      ...w,
      units,
      roster,
      events,
      walls: w.walls.filter((v) => v.side === team || lit(a, vision, team, v)),
      zones: w.zones.filter((z) => z.team === team || (!z.hidden && lit(a, vision, team, z))),
      shots,
    }
  }
}

export class LocalSession implements Session {
  get queued() {
    const hero = this.game.get(this.id)
    return !this.disposed && hero ? this.game.orders.queued(hero) : undefined
  }
  readonly practice?: PracticeControl
  readonly id: number
  readonly arena: Arena
  readonly game: Game
  readonly team: Team
  frame: Frame
  private remaining = 0
  private lead = STEP
  private lastMotionEvent = 0
  private disposed = false
  private tracks = new Map<number, { unit: Unit; x: number; z: number; dx: number; dz: number }>()
  constructor(options: Options, variant?: 'practice') {
    const training = variant === 'practice' && options.mode === 'duel' && !options.ranked &&
      options.players.length === 1 && !options.players[0].bot
    this.game = training ? new Game(practiceOptions(options), localPractice) : new Game(options)
    this.team = options.players[0]?.team ?? 0
    this.id = this.game.players[0]
    this.arena = this.game.arena
    this.frame = this.capture(false)
    const practice = this.game.practice
    if (practice) this.practice = {
      meter: practice.meter,
      get zeroCd() { return practice.zeroCd },
      get defense() { return practice.defense },
      command: (action) => {
        if (this.disposed) return
        practice.command(action)
        this.frame = this.capture(false)
        this.render()
      },
    }
  }
  // Battle reads the player directly for both the camera and the actor. Other
  // actors use this callback, so all consumers see the same render positions.
  readonly sampleRemote = (unit: Unit, out: Vec) => {
    if (this.tracks.get(unit.id)?.unit !== unit) return false
    out.x = unit.x
    out.z = unit.z
    return true
  }
  private capture(stepped: boolean) {
    const f = this.game.view(this.team)
    this.lastMotionEvent = resetTeleports(this.tracks, f.events, this.lastMotionEvent).through
    const next: typeof this.tracks = new Map()
    // Only carry motion across consecutive visible, live samples. Game.view
    // shares allies with the simulation, so detach before writing coordinates.
    for (let i = 0; i < f.units.length; i++) {
      const u = f.units[i]
      if (!alive(u) || building(u) || f.winner !== null) continue
      const unit = { ...u }
      const t = this.tracks.get(u.id) ?? { unit, x: u.x, z: u.z, dx: 0, dz: 0 }
      const dx = u.x - t.x,
        dz = u.z - t.z
      // An input can blink instantly between steps. Other actions retain the
      // current segment so a purchase or cast cannot interrupt a walk.
      if (stepped || dx || dz) {
        const snap =
          !stepped ||
          dx * dx + dz * dz >= 2.25 ** 2 ||
          (t.unit.recallUntil > 0 && t.unit.recallUntil <= f.time)
        t.dx = snap ? 0 : dx
        t.dz = snap ? 0 : dz
        t.x = u.x
        t.z = u.z
      }
      f.units[i] = t.unit = unit
      next.set(u.id, t)
    }
    for (let i = 0; i < f.roster.length; i++) {
      const t = next.get(f.roster[i].id)
      if (t) f.roster[i] = t.unit
    }
    this.tracks = next
    return f
  }
  private render() {
    const lag = Math.max(0, 1 - (this.remaining + this.lead) / STEP)
    for (const t of this.tracks.values()) {
      t.unit.x = t.x - t.dx * lag
      t.unit.z = t.z - t.dz * lag
    }
  }
  setBoost(enabled: boolean) {
    if (!this.disposed) this.game.setBoost(this.id, enabled)
  }
  input(cmd: Input) {
    if (this.disposed || this.frame.winner !== null) return
    this.game.input(this.id, cmd)
    if (cmd.action || cmd.signal || cmd.sticker) {
      this.frame = this.capture(false)
      this.render()
    } else {
      // Continuous movement can cancel recall without producing an event.
      const me = this.tracks.get(this.id)?.unit
      if (me) me.recallUntil = this.game.get(this.id)!.recallUntil
    }
  }
  advance(dt: number) {
    if (this.disposed || this.frame.winner !== null || !Number.isFinite(dt) || dt <= 0) return
    const untilTick = STEP - this.remaining
    this.remaining += Math.min(0.25, dt)
    const tick = this.game.world.tick
    while (this.remaining + 1e-10 >= STEP) {
      this.game.step()
      this.remaining = Math.max(0, this.remaining - STEP)
    }
    if (tick !== this.game.world.tick || this.game.world.winner !== null) {
      // Save up to one paint of latency. Limit the lead to the shortest gap
      // from a paint to the next tick so clock drift doesn't cause repeated
      // stops at the endpoint. At 20 Hz or after a hitch, settle immediately.
      this.lead = dt >= STEP ? STEP : Math.min(this.lead, untilTick)
      this.frame = this.capture(true)
    }
    this.render()
  }
  dispose() {
    this.disposed = true
    this.tracks.clear()
    this.remaining = 0
  }
}
