import { has } from './augments.ts'
import { bridgeCast, bridgeCooldown, bridgeHit, bridgeHurt } from './bridge-combat.ts'
import { Conduits, hitGrowth, immobilize, type CastWindow } from './bridge-growth.ts'
import { skillCooldown } from './cooldowns.ts'
import { boosted } from './boost.ts'
import type { Game } from './game.ts'
import { CLONE_ATTACK_RATIO, gatePosition, PRACTICE_CD } from './rules.ts'
import type { Cast, Context, Hit } from './kit.ts'
import type { Action, Buff, HeroId, Shot, Slot, Status, Unit, Vec, Zone } from './types.ts'
import { heroes, kits } from './heroes.ts'
import { copyLook } from './looks.ts'
import { constrain, inBrush, visible } from './maps.ts'
import { add, clamp, dir, dist, len, nearest, pos, toward } from './math.ts'
import { itemHit, itemHurt, itemSave, jungle } from './items.ts'
import { healingReceived, modifiesStats } from './items/modifiers.ts'
import { survivalHurt } from './items/survival.ts'
import { overhealCap, vampHit } from './items/vamp.ts'
import { TimedEffects } from './timed-effects.ts'
import { DamageLedger } from './recap.ts'
import { STEP, alive, attackReach, boss, building, canSiege, champion, rangedAttack, refresh, unit, waveUnit } from './units.ts'

const control: Status[] = ['slow', 'airborne', 'stun', 'taunt', 'fear', 'root', 'silence']
export const CAST_LOCK = 0.14
const allySkill = (hero: HeroId, slot: Slot) => (hero === 'egg' && slot === 2) || (hero === 'bottle' && slot === 0)
export const buff = (u: Unit, k: Status) => u.buffs[k]?.value ?? 0
const incapacitated = (u: Unit) => !!(u.buffs.stun || u.buffs.airborne || u.buffs.stasis)
export const disabled = (u: Unit) => incapacitated(u) || !!u.buffs.fear
export const actionLocked = (u: Unit, now: number) => disabled(u) || u.state.maiShakeUntil > now + 1e-7
export const targetable = (v: Unit) => alive(v) && !v.buffs.untargetable && !v.buffs.stasis
export function cleanse(u: Unit) {
  for (const key of control) delete u.buffs[key]
  delete u.buffs.weaken
  delete u.buffs.shred
  delete u.buffs.armorShred
}
type Dash = {
  u: Unit
  from: Vec
  to: Vec
  start: number
  duration: number
  through: boolean
  arrive?: () => void
}
type Schedule = { u: Unit; life: number; time: number; run: () => void }
type History = { u: Unit; time: number; hero: HeroId; slot: Slot }

export class Combat {
  readonly effects = new TimedEffects()
  readonly incoming = new DamageLedger()
  readonly conduits = new Conduits()
  private g: Game
  private contexts = new Map<number, Context>()
  // Buffs are public. Keep the caster's position at impact out of fogged snapshots.
  private fearCenters = new WeakMap<Buff, Vec>()
  private dashes = new Map<number, Dash>()
  private queue: Schedule[] = []
  private projectiles = new Map<number, () => void>()
  private fields = new Map<number, { at: number; period: number; tick: (z: Zone) => void }>()
  private history: History[] = []
  constructor(game: Game) {
    this.g = game
  }
  get now() {
    return this.g.world.time
  }
  dashing(u: Unit) {
    return this.dashes.has(u.id)
  }
  stop(u: Unit) {
    this.dashes.delete(u.id)
  }
  clearTrial() {
    this.dashes.clear()
    this.queue.length = this.history.length = 0
    this.projectiles.clear()
    this.fields.clear()
    this.contexts.clear()
  }
  fearCenter(u: Unit) {
    const fear = u.buffs.fear
    if (!fear || !alive(u) || incapacitated(u) || u.buffs.root || this.dashing(u)) return
    return this.fearCenters.get(fear)
  }
  move(u: Unit, at: Vec, through = false) {
    if (!alive(u) || building(u)) return
    const { arena, world } = this.g
    const to = gatePosition(arena, world.time, u, constrain(arena, u, at, u.r, world.walls, through))
    u.x = to.x
    u.z = to.z
  }
  apply(by: Unit, u: Unit, key: Status, seconds: number, value = 1) {
    if ((!alive(u) && key !== 'invulnerable') || building(u)) return
    const hostile = u.team !== by.team
    if (key === 'fear' && (!hostile || !targetable(u) || u.buffs.invulnerable)) return
    if (hostile && control.includes(key)) {
      if (u.buffs.immune || boss(u)) return
      seconds *= 1 - clamp(u.stats.tenacity, 0, 0.7)
      if (key !== 'slow') u.recallUntil = 0
    }
    const prior = u.buffs[key]
    const added = { source: by.id, until: this.now + seconds, value }
    const chosen = this.effects.merge(key, prior, added, this.now)
    u.buffs[key] = chosen
    if (hostile && chosen === added && seconds > 0 && !u.buffs.invulnerable && targetable(u) &&
        (key === 'stun' || key === 'root' || key === 'airborne'))
      immobilize(by, u, this.now)
    if (key === 'fear' && chosen === added) this.fearCenters.set(chosen, pos(by))
    if (prior?.value !== chosen.value && modifiesStats(key)) refresh(u)
  }
  heal(by: Unit, u: Unit, amount: number, overheal?: 'drinker') {
    if (!alive(u) || building(u) || !Number.isFinite(amount) || amount <= 0) return
    const potential = amount * healingReceived(u, this.now) * (has(by, 'firstAid') ? 1.25 : 1)
    const received = Math.min(potential, Math.max(0, u.stats.hp - u.hp))
    if (overheal && potential > received) this.shield(by, u, potential - received, 5, overheal)
    if (received <= 0) return
    u.hp += received
    by.score.healed += Math.round(received)
    if (by !== u && by.team === u.team) u.state['aid' + by.id] = this.now + 8
    if (received >= 4) this.g.event('heal', by, u, { target: u.id, amount: Math.round(received) })
  }
  shield(by: Unit, u: Unit, amount: number, duration: number, layer?: 'drinker') {
    if (!alive(u) || building(u) || !Number.isFinite(amount) || amount <= 0) return
    // Converted overhealing has already received the caster's power bonus.
    if (!layer && has(by, 'firstAid')) amount *= 1.25
    let granted = Math.min(amount, u.stats.hp * 0.8 - u.shield)
    if (layer) {
      const prior = u.buffs[layer]?.value ?? 0
      granted = Math.min(granted, overhealCap(u) - prior)
      if (prior || granted > 0) this.apply(by, u, layer, duration, prior + Math.max(0, granted))
      if (!prior && granted > 0) this.context(u).fx('item-drinker', u, u.r)
    } else if (granted > 0) this.effects.grant(u, granted, this.now + duration)
    if (granted <= 0) return
    u.shield += granted
    if (by !== u && by.team === u.team) u.state['aid' + by.id] = this.now + 8
    this.g.event('shield', by, u, { target: u.id, amount: Math.max(1, Math.round(granted)) })
  }
  projectile(source: Unit, tag: string, target: Unit, speed: number, land: () => void) {
    const shot: Shot = {
      ...pos(source),
      id: this.g.uid(),
      team: source.team,
      source: source.id,
      target: target.id,
      tag,
      speed,
      end: pos(target),
    }
    this.g.world.shots.push(shot)
    this.projectiles.set(shot.id, land)
  }
  context(self: Unit): Context {
    const saved = this.contexts.get(self.id)
    if (saved) return saved
    const g = this.g,
      world = g.world,
      arena = g.arena
    const c: Context = {
      world,
      arena,
      self,
      get now() {
        return world.time
      },
      dt: STEP,
      enemies: (at, r) =>
        world.units.filter(
          (v) => v.team !== self.team && !building(v) && targetable(v) && dist(at, v) <= r + v.r * 0.5,
        ),
      allies: (at, r) =>
        world.units.filter((v) => v.team === self.team && champion(v) && alive(v) && dist(at, v) <= r),
      select: (at, r) => {
        const list = c.enemies(at, r).filter((v) => self.team === 2 || visible(arena, world, self.team, v))
        return nearest(at, list.filter(champion)) ?? nearest(at, list)
      },
      damage: (u, n, opts) => this.damage(self, u, n, opts),
      heal: (u, amt, overheal) => this.heal(self, u, amt, overheal),
      shield: (u, amt, t) => this.shield(self, u, amt, t),
      buff: (u, k, d, v) => this.apply(self, u, k, d, v),
      cleanse,
      move: (u, to, through) => {
        this.stop(u)
        this.move(u, to, through)
      },
      dash: (u, to, duration, through = false, arrive) => {
        if (!alive(u) || building(u) || (u !== self && (boss(u) || u.buffs.immune))) return
        u.recallUntil = 0
        this.dashes.set(u.id, {
          u,
          from: pos(u),
          // Resolve once, so a dash started before release cannot bank its
          // remaining distance for the first unguarded tick.
          to: gatePosition(arena, world.time, u, pos(to)),
          start: world.time,
          duration: Math.max(STEP, duration),
          through,
          arrive,
        })
      },
      after: (delay, run) =>
        this.queue.push({ u: self, life: self.score.deaths, time: world.time + delay, run }),
      zone: (tag, at, r, t, period, tick, hidden = false) => {
        const z: Zone = {
          ...pos(at),
          id: g.uid(),
          team: self.team,
          source: self.id,
          tag,
          r,
          start: world.time,
          until: world.time + t,
          hidden,
        }
        world.zones.push(z)
        this.fields.set(z.id, {
          tick,
          at: world.time + Math.max(STEP, period),
          period: Math.max(STEP, period),
        })
        tick(z)
        return z
      },
      wall: (a, b, t) => {
        const n = Math.max(1, Math.ceil(dist(a, b) / 0.85)),
          d = dir(a, b)
        for (let i = 0; i <= n; i++)
          world.walls.push({
            ...add(a, d, (dist(a, b) * i) / n),
            id: g.uid(),
            side: self.team,
            r: 0.52,
            until: world.time + t,
          })
        for (const u of world.units) if (!building(u) && alive(u)) this.move(u, u, true)
      },
      clone: (at, t) => {
        const clone = unit(
          g.uid(),
          'clone',
          self.team,
          gatePosition(arena, world.time, self, constrain(arena, self, at, self.r, world.walls, true)),
          self.lane,
        )
        clone.owner = self.id
        clone.hero = self.hero
        clone.name = self.name
        clone.dir = pos(self.dir)
        clone.level = self.level
        Object.assign(clone, copyLook(self))
        if (self.hats !== undefined) {
          clone.hats = self.hats
          clone.augments = self.augments
          clone.augmentStacks = self.augmentStacks
          clone.adaptiveStat = self.adaptiveStat
          clone.dualityAttacks = self.dualityAttacks
        }
        clone.stats = { ...self.stats, ad: CLONE_ATTACK_RATIO * self.stats.ad }
        clone.hp = self.hp
        clone.mp = self.mp
        clone.expires = world.time + t
        g.add(clone)
        return clone
      },
      fx: (tag, at, radius, to) => {
        // Capture the identity before pos() flattens a victim to a point.
        // A lit tile may still contain a hidden hero.
        const anchor = at !== self && 'id' in at ? at : to
        const target = anchor && 'id' in anchor && typeof anchor.id === 'number' &&
          g.get(anchor.id) === anchor ? anchor.id : 0
        g.event('effect', self, at, { tag, radius, target, to: to && pos(to) })
      },
      projectile: (tag, target, speed, land) => this.projectile(self, tag, target, speed, land),
      roll: (chance) => g.random() < chance,
      repeat: (hero, slot, aim, target) => {
        if (hero !== 'little') this.cast(self, { type: 'skill', slot, aim, target: target?.id }, hero)
      },
      recent: () =>
        this.history.find((h) => h.u.id !== self.id && h.hero !== 'little' && h.time >= world.time - 8),
    }
    if (self.kind === 'hero') this.contexts.set(self.id, c)
    return c
  }
  skillTarget(u: Unit, cmd: Action, hero = u.hero) {
    if (!hero || cmd.slot === undefined || u.team === 2) return
    const skill = heroes[hero].skills[cmd.slot]
    const ally = allySkill(hero, cmd.slot)
    let target = this.g.get(cmd.target ?? (cmd.aim ? undefined : u.state.lock))
    if (
      target &&
      (!targetable(target) ||
        building(target) ||
        !visible(this.g.arena, this.g.world, u.team, target) ||
        dist(u, target) > skill.range + target.r ||
        (ally ? target.team !== u.team : target.team === u.team))
    )
      target = undefined
    if (!target && !ally) {
      const possible = this.context(u)
        .enemies(u, skill.range)
        .filter((v) => visible(this.g.arena, this.g.world, u.team as 0 | 1, v))
      if (cmd.aim && skill.aim === 'lock') target = nearest(cmd.aim, possible)
      else if (!cmd.aim || skill.aim === 'lock')
        target = nearest(u, possible.filter(champion)) ?? nearest(u, possible)
    }
    return target
  }
  cast(u: Unit, cmd: Action, copy?: HeroId): boolean {
    if (!u.hero || u.team === 2 || !alive(u) || cmd.slot === undefined) return false
    const hero = copy ?? u.hero,
      slot = cmd.slot,
      kit = kits[hero]
    const free = this.g.practice?.zeroCd && this.g.practice.hero === u
    const skill = kit.hero.skills[slot],
      c = this.context(u)
    if (
      !skill ||
      (!copy &&
        (actionLocked(u, this.now) ||
          u.buffs.silence ||
          u.buffs.taunt ||
          u.cd[slot] > 0 ||
          (!free && u.mp < skill.cost) ||
          this.dashing(u) ||
          this.now - u.lastCastAt < CAST_LOCK))
    )
      return false
    if (skill.aim === 'dash' && u.buffs.root) return false
    const target = this.skillTarget(u, cmd, hero)
    const ally = allySkill(hero, slot)
    if (skill.aim === 'lock' && !target && !ally) return false
    const desired = cmd.aim ?? target ?? (ally ? u : add(u, u.dir, skill.range))
    const mark = skill.aim === 'self' ? pos(u) : toward(u, desired, skill.range)
    // Skyfall uses a ground circle. Its telegraph and eventual landing must
    // agree with the gate just like a directional dash.
    const relocating = skill.aim === 'dash' || (hero === 'frog' && slot === 2)
    const aim = relocating ? gatePosition(this.g.arena, this.now, u, mark) : mark
    const direction = dist(u, aim) > 0.001 ? dir(u, aim) : pos(u.dir)
    if (!copy) {
      u.lastCastAt = this.now
      u.lastSlot = slot
      u.recallUntil = 0
      if (len(direction) > 0.2) u.dir = direction
      u.mp = free ? u.stats.mp : u.mp - skill.cost
      u.cd[slot] = free ? PRACTICE_CD : skillCooldown(u, slot, skill.cd)
      if (u.augments?.length) bridgeCooldown(c, slot, typeof this.g.random === 'function' ? () => this.g.random() : undefined)
      delete u.buffs.stealth
      this.history.unshift({ u, time: this.now, hero, slot })
      if (this.history.length > 64) this.history.pop()
    }
    this.g.event('cast', u, u, {
      target: target?.id ?? 0,
      tag: hero,
      slot,
      radius: skill.radius,
      to: pos(aim),
    })
    // Prototype keeps the live time getter intact during delayed skills.
    const cast: Cast = Object.assign(Object.create(c), { slot, aim, direction, target, echo: !!copy })
    // Delayed effects retain this cast, even after another spell starts.
    // Little's copied attack comes from the second skill on Little's own kit.
    const window: CastWindow | undefined = u.augments ? {} : undefined
    cast.damage = (v, amount, hit) => this.damage(u, v, amount, { ...hit, skill: true }, copy ? 1 : slot, window)
    if (!copy && u.augments?.length && typeof this.g.random === 'function') bridgeCast(c, slot, aim)
    kit.cast(cast)
    // Recast kits can substitute a delay or consume a refund during cast.
    if (free && !copy) this.g.practice!.cast(slot)
    return true
  }
  attack(u: Unit, v: Unit) {
    if (
      !alive(u) ||
      !targetable(v) ||
      u.team === v.team ||
      u.attackCd > 0 ||
      actionLocked(u, this.now) ||
      this.dashing(u) ||
      u.recallUntil ||
      u.stats.ad <= 0
    )
      return
    if (dist(u, v) > attackReach(u, v) + 0.025 || !canSiege(this.g.world, v)) return
    if (u.team !== 2 && !visible(this.g.arena, this.g.world, u.team, v)) return
    const hero = u.hero && u.kind === 'hero' ? heroes[u.hero] : undefined
    const prior = u.target === v.id && this.now - u.lastAttackAt < 2.1
    u.dir = dir(u, v)
    u.target = v.id
    u.lastAttackAt = this.now
    delete u.buffs.stealth
    u.attackCd = Math.max(0.26, u.stats.interval / (1 + buff(u, 'frenzy')))
    const ranged = rangedAttack(u)
    const tag = building(u) ? 'tower' : (hero?.id ?? u.kind)
    this.g.event('attack', u, u, { target: v.id, to: pos(v), tag })
    // Only override the impact-time check when the basic itself applied a
    // slow. A projectile can still benefit from allies' intervening slows.
    const beforeSlow = v.buffs.slow
    let crit = !!hero && !building(v) && this.g.random() < u.stats.crit
    let amount = u.stats.ad * (crit ? u.stats.critDamage : 1)
    if (hero && !building(v)) {
      const before = u.state.catNext
      amount = kits[hero.id].basic?.(this.context(u), v, amount) ?? amount
      if (u.hero === 'cat' && before !== u.state.catNext) crit = true
      if (hero.magic) amount += 0.22 * u.stats.ap
    }
    const preSlowed = beforeSlow === v.buffs.slow ? undefined : (beforeSlow?.until ?? 0) > this.now
    if (building(u) && champion(v)) {
      u.state.ramp = prior ? Math.min(3, (u.state.ramp || 0) + 1) : 0
      amount *= 1 + 0.36 * u.state.ramp
    }
    if (building(v)) amount += 0.38 * u.stats.ap
    const impact = () => {
      if (!targetable(v)) return
      this.damage(u, v, amount, {
        basic: true,
        type: hero?.magic && !building(v) ? 'magic' : 'physical',
        crit,
        preSlowed,
        tag,
      })
      if (boss(u)) {
        for (const other of this.g.world.units)
          if (
            other !== v &&
            other.team !== 2 &&
            !building(other) &&
            targetable(other) &&
            dist(v, other) < 3.1
          )
            this.damage(u, other, amount * 0.55, { type: 'magic', tag: u.kind })
        this.g.event('effect', u, v, { tag: u.kind, radius: 3.1, target: v.id })
      }
    }
    if (ranged) this.projectile(u, tag, v, building(u) ? 18 : 21, impact)
    else impact()
  }
  damage(by: Unit, v: Unit, raw: number, hit: Hit = {}, slot?: Slot, cast?: CastWindow): number {
    const g = this.g,
      w = g.world
    if (
      by.team === v.team ||
      !targetable(v) ||
      v.buffs.invulnerable ||
      !Number.isFinite(raw) ||
      raw <= 0 ||
      w.winner !== null
    )
      return 0
    const magic = hit.type === 'magic',
      fort = building(v),
      owner = g.get(by.owner) ?? by
    let power = raw
    if (!fort && !hit.secondary && by.augments?.length) {
      if (hit.basic && has(by, 'colossus')) power += .03 * by.stats.hp
      if (hit.skill && slot === 2 && has(by, 'overdrive')) power *= 1.2
      if (hit.skill && !hit.basic && (has(by, 'gauntlet') || has(by, 'surge')) && g.random() < by.stats.crit) {
        power *= (has(by, 'gauntlet') ? 1.55 : 1.35) + 0.02 * (by.augmentStacks?.siphon ?? 0)
        hit = { ...hit, crit: true }
      }
      if (has(by, 'last') && by.hp < .35 * by.stats.hp) power *= 1.3
      if (v.kind === 'hero' && has(by, 'exec') && v.hp < .45 * v.stats.hp) power *= 1.18
    }
    if (by.augments?.length) {
      if (has(by, 'celestial')) power *= .92
      if (v.kind === 'hero' && has(by, 'giantSlayer'))
        power *= 1 + .28 * clamp(v.stats.hp / by.stats.hp - 1, 0, 1)
      if (has(by, 'glassCannon')) power *= 1.32
    }
    if (fort) {
      if (!canSiege(w, v)) return 0
      if (v.kind === 'tower' && has(by, 'siege')) power *= 1.25
      const escorted = w.units.some((u) => u.team === by.team && waveUnit(u) && alive(u) && dist(u, v) < 10)
      power *= escorted ? 1 : 0.14
      if (by.kind === 'siege' || by.kind === 'vanguard') power *= 1.8
    }
    if (v.team === 2 && jungle(by) && hit.type !== 'true') power *= 1.32
    if (v.kind === 'clone') power *= 1.55
    if (hit.type !== 'true') {
      // Split before mitigation and recombine before shields, scoring,
      // takedowns and lifesteal so the conversion never generates a second hit.
      const converted = has(by, 'glassCannon') ? .15 * power : 0
      power -= converted
      const defense = magic ? v.stats.mr : v.stats.armor
      const pierce = magic ? by.stats.magicPen : by.stats.penetration
      const ratio = magic ? by.stats.percentMagicPen : by.stats.percentPen
      const shred = Math.max(buff(v, 'shred'), magic ? 0 : buff(v, 'armorShred'))
      const result = Math.max(0, defense * (1 - shred) * (1 - ratio) - pierce)
      power *= 100 / (100 + result)
      power *=
        (1 - buff(v, 'reduction')) * (1 - buff(by, 'weaken')) * (1 + buff(by, 'empower') + buff(by, 'tyrant'))
      power += converted
    }
    if (owner.kind === 'hero' && v.kind === 'hero' && owner.team !== 2) {
      owner.state.heroCombatAt = v.state.heroCombatAt = this.now
      delete owner.buffs.sprint
      delete v.buffs.sprint
    }
    if (by.kind === 'hero' && v.kind === 'hero' && by.team !== 2) {
      if (!hit.secondary) {
        if (has(by, 'tankEngine')) by.state.engineUntil = this.now + 5
        if (has(v, 'tankEngine')) v.state.engineUntil = this.now + 5
      }
      const firstHit = !(v.state['from' + by.id] > this.now)
      if(firstHit && inBrush(g.arena, by) >= 0 && inBrush(g.arena, by) !== inBrush(g.arena, v))
        v.state['ambush' + by.id] = this.now + 5
      v.state['from' + by.id] = this.now + 8
      for (const tower of w.units)
        if (building(tower) && tower.team === v.team && dist(tower, by) < tower.stats.range + 0.6) {
          tower.state.offender = by.id
          tower.state.angry = this.now + 2.4
        }
    }
    if (boosted(by)) power *= 1.18
    if (boosted(v)) power *= 0.85
    // Regeneration and shields retain sub-HP precision. Count the actual
    // damage once for both the numbers above the target and the scoreboard.
    const previousHp = v.hp
    const available = previousHp + v.shield
    const rounded = Math.max(1, Math.round(power))
    const total = v.dummy ? rounded : Math.min(available, rounded)
    const shown = Math.max(1, Math.round(total))
    const absorbed = Math.min(v.shield, total)
    if (absorbed) this.effects.absorb(v, absorbed)
    // A lethal subtraction through a fractional shield can leave a tiny residue.
    if (v.dummy) {
      // Keep accepting full-strength hits even after a lethal combo. Report
      // each resolved hit once, before equipment can generate a secondary hit.
      v.hp = Math.max(1, v.hp - (total - absorbed))
      g.practice?.meter.hit(w.tick, shown, hit.type ?? 'physical')
    } else v.hp = total >= available ? 0 : Math.max(0, v.hp - (total - absorbed))
    v.lastHitAt = this.now
    v.recallUntil = 0
    if (v.team === 2) {
      if (owner.team !== 2) {
        // A steal is a last hit on a contested camp where the opposition
        // contributed most damage. Reset after a disengage or a full heal.
        if (available >= v.stats.hp || (v.state.contested ?? 0) < this.now)
          v.state.epic0 = v.state.epic1 = 0
        v.state.contested=this.now+6
        v.state['lastSide'+owner.team]=this.now
        v.state['epic'+owner.team] = (v.state['epic'+owner.team] || 0) + total
      }
      v.target = by.id
      v.state.aggro = this.now + 4
    }
    if (fort) owner.score.towers += shown
    if (v.kind === 'hero') {
      v.score.taken += shown
      owner.score.damage += shown
    }
    g.event('hit', by, v, {
      target: v.id, amount: shown, tag: hit.tag, crit: hit.crit,
      slot: hit.skill && slot === 2 ? 2 : undefined,
    })
    if (v.kind === 'hero' && v.hp > 0 && v.hp < previousHp && v.items.length)
      survivalHurt(this.context(v), previousHp - v.hp)
    let revived = false
    if (v.hp <= 0 && v.kind === 'hero') {
      const revival = v.buffs.revive
      const shellUses = v.state.shellUses
      if (revival && revival.until > this.now) {
        revived = true
        v.hp = v.stats.hp * revival.value
        delete v.buffs.revive
        cleanse(v)
        this.apply(v, v, 'invulnerable', 1.1)
        g.event('respawn', g.get(revival.source) ?? v, v, { target: v.id, tag: 'egg-revive' })
      } else if (itemSave(this.context(v))) {
        // Preserver leaves the same life at 1 HP. Eggshell starts a new one.
        revived = v.state.shellUses !== shellUses
        if (v.items.includes('empty')) refresh(v)
      }
    }
    if (v.kind === 'hero' && !v.dummy) {
      if (revived) {
        // An instant revival skips Game.down. Keep steering, but discard the previous life's edge.
        g.orders.cancelQueued(v)
        this.incoming.clear(v)
      } else this.incoming.record(v, this.now, owner, previousHp - v.hp, hit, slot)
    }
    const apAtImpact = by.stats.ap
    const primary = by.kind === 'hero' && alive(by) && !fort && !hit.secondary
    if (primary) vampHit(this.context(by), v, total, hit)
    if (!fort && by.augments?.length && (hit.secondary || (!hit.basic && !hit.skill))) {
      const vamp = has(by, 'blood') ? .25 : has(by, 'symphony') && by.augmentStacks?.symphony === 12 ? .12 : 0
      if (vamp) this.heal(by, by, total * vamp * (v.kind === 'hero' ? 1 : .4), has(by, 'barrier') ? 'drinker' : undefined)
    }
    if (by.augments?.length && by.kind === 'hero' && alive(by) && !fort) {
      const c = this.context(by)
      hitGrowth(c, v, hit, cast)
      if (hit.skill && !hit.secondary && has(by, 'conduit')) this.conduits.ignite(c, v)
    }
    if (v.hp <= 0) g.down(v, by)
    if (primary) {
      // Frostspear checks the slow already present before this basic hit.
      itemHit(this.context(by), v, total, hit)
      if (by.augments?.length) bridgeHit(this.context(by), v, total, hit, apAtImpact)
      if (hit.basic && by.buffs.red && alive(v)) {
        this.apply(by, v, 'burn', 2.6, 14 + by.level * 3)
        this.apply(by, v, 'slow', 1.2, 0.19)
      }
    }
    if (v.kind === 'hero' && v.hero && !v.dummy && alive(v) && !hit.secondary) {
      const c = this.context(v)
      itemHurt(c, by, total, hit)
      if (v.augments?.length) bridgeHurt(c, by, total)
      kits[v.hero].struck?.(c, by, total)
    }
    return total
  }
  advance() {
    const w = this.g.world,
      t = this.now
    if (w.mode === 'aram') this.conduits.step(t)
    // Snapshot iterables. Callbacks may immediately chain another leap or zone.
    for (const d of Array.from(this.dashes.values())) {
      const u = d.u
      if (!alive(u)) {
        this.stop(u)
        continue
      }
      const v = clamp((t - d.start) / d.duration, 0, 1)
      const at = add(d.from, dir(d.from, d.to), dist(d.from, d.to) * v)
      if (d.through && v < 0.99999) {
        const next = gatePosition(this.g.arena, t, u, at)
        u.x = clamp(next.x, u.r, this.g.arena.width - u.r)
        u.z = clamp(next.z, u.r, this.g.arena.height - u.r)
      } else this.move(u, at, d.through)
      if (v >= 0.99999) {
        this.stop(u)
        d.arrive?.()
      }
    }
    const pending = this.queue
    this.queue = []
    for (const q of pending) {
      if (!alive(q.u) || q.life !== q.u.score.deaths) continue
      if (t + 1e-6 >= q.time) q.run()
      else this.queue.push(q)
    }
    for (const z of w.zones.slice()) {
      const f = this.fields.get(z.id)
      if (t + 1e-6 >= z.until) {
        this.fields.delete(z.id)
        continue
      }
      if (f && f.at <= t + 1e-6) {
        f.at += f.period
        f.tick(z)
      }
    }
    w.zones = w.zones.filter((z) => {
      if (z.until > t + 1e-6) return true
      this.fields.delete(z.id)
      return false
    })
    w.walls = w.walls.filter((v) => v.until > t)
    const shots = w.shots
    w.shots = []
    for (const s of shots) {
      const u = this.g.get(s.target)
      if (u && targetable(u)) {
        const d = dist(s, u)
        if (d > s.speed * STEP + 0.1) {
          const point = toward(s, u, s.speed * STEP)
          s.x = point.x
          s.z = point.z
          s.end = pos(u)
          w.shots.push(s)
          continue
        }
        this.projectiles.get(s.id)?.()
      }
      this.projectiles.delete(s.id)
    }
  }
}
