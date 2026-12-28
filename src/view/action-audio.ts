import { heroes as roster } from '../sim/heroes.ts'
import { rangedAttack } from '../sim/units.ts'
import { isSignalId } from '../sim/signals.ts'
import type { Frame, GameEvent, HeroId, Shot, Unit, Vec } from '../sim/types.ts'
import type { Hybrid, Sample } from './hybrid.ts'
import { heroes, items, signals, spells, type Layer } from './sound-routes.ts'

type Mix = Pick<Hybrid, 'play' | 'impact' | 'takedown' | 'voices'>
type Position = { gain: number; pan: number; priority: 0 | 1 | 2 }
export type Projection = (p: Vec) => number
const center: Position = { gain: 0.7, pan: 0, priority: 2 }
const quiet = [{ cue: 'rush', gain: 0.3, trim: 0.12 }] as const
const swarms: Record<string, Layer> = {
  melee: { cue: 'rush', trim: 0.11 },
  super: { cue: 'parcel', rate: 0.78 },
  boar: { cue: 'rush', rate: 0.78 },
  red: { cue: 'jab', rate: 0.84 },
  blue: { cue: 'jab', rate: 0.81 },
  tyrant: { cue: 'rush', rate: 0.75 },
  overlord: { cue: 'rush', rate: 0.63 },
  ranged: { cue: 'shot' },
  siege: { cue: 'shot', rate: 0.75 },
  vanguard: { cue: 'parcel', rate: 0.73 },
  wisp: { cue: 'zap', trim: 0.125 },
  tower: { cue: 'charge', rate: 0.76, trim: 0.15 },
  clone: { cue: 'tea', gain: 0.5, trim: 0.14 },
}
const camps: Record<string, Sample> = { sprite: 'plop', wisp: 'zap', boar: 'bonk', red: 'ward', blue: 'ward' }
const itemIntervals: Record<string, number> = {
  volt: 0.16,
  oven: 0.85,
  goldblade: 0.22,
  sour: 0.22,
  mirror: 0.22,
}
const secondary = new Set([
  'trickster-poison',
  'trickster-mist',
  'soy-cauldron',
  'bottle-warmth',
  'rooster-down',
  'smite',
  'execute',
])
const isHero = (tag?: string): tag is HeroId => !!tag && Object.hasOwn(heroes, tag)
const inView = (p: Vec) => p.x >= 0 && p.z >= 0
export function attenuation(me: Vec, p: Vec) {
  return inView(p) ? Math.max(0, 1 - Math.hypot(p.x - me.x, p.z - me.z) / 18) ** 2 : 0
}
function basic(tag: string | undefined, u: Unit | undefined, ranged: boolean): readonly Layer[] {
  if (tag && Object.hasOwn(swarms, tag)) return [swarms[tag]]
  if (isHero(tag)) return heroes[tag].basic
  if (isHero(u?.hero)) return heroes[u.hero].basic
  return ranged ? [{ cue: 'shot' }] : quiet
}
function cast(e: GameEvent, u?: Unit): readonly Layer[] {
  const hero = isHero(e.tag) ? e.tag : u?.hero
  if (e.slot !== 0 && e.slot !== 1 && e.slot !== 2) return []
  return isHero(hero) ? heroes[hero].skills[e.slot] : quiet
}
function effect(tag: string): readonly Layer[] {
  const name = tag.split('-', 1)[0]
  if (isHero(name) && Object.hasOwn(heroes[name].effects, tag)) return heroes[name].effects[tag]
  if (tag === 'tyrant' || tag === 'overlord') return [{ cue: 'slam', rate: tag === 'tyrant' ? 0.92 : 0.74 }]
  return []
}
function item(tag: string) {
  const id = tag.slice(5)
  return Object.hasOwn(items, id) ? items[id] : undefined
}

// Common to both local input feedback and confirmed actions. Primary first.
// Shorten busy remote flourishes before the two reserved alert slots are needed.
function layers(mix: Mix, list: readonly Layer[], at: Position, pitch = 1) {
  for (const [i, l] of list.entries()) {
    if (i && !at.priority && mix.voices >= 8) break
    const shout = !at.priority && (l.cue === 'bark' || l.cue === 'squeak')
    if (
      !mix.play(l.cue, {
        pan: at.pan,
        priority: i ? 0 : at.priority,
        gain: at.gain * (l.gain ?? 1),
        rate: pitch * (l.rate ?? 1),
        trim: l.trim,
        delay: l.delay,
        gap: shout ? 0.4 : undefined,
      })
    )
      break
  }
}

function action(mix: Mix, e: GameEvent, u: Unit | undefined, at: Position, ranged?: boolean) {
  const tag = e.tag ?? ''
  switch (e.type) {
    case 'attack': {
      // Authoritative ranged launches are keyed by the projectile, never the attack.
      if (
        ranged === undefined &&
        (u
          ? rangedAttack(u)
          : isHero(tag)
            ? roster[tag].range > 3
            : ['tower', 'ranged', 'siege', 'vanguard', 'wisp'].includes(tag))
      )
        return
      const gain = ranged ? 0.76 : at.gain
      layers(mix, basic(tag, u, !!ranged), { ...at, gain })
      return
    }
    case 'cast':
      layers(mix, cast(e, u), at)
      return
    case 'spell':
      if (Object.hasOwn(spells, tag)) layers(mix, spells[tag as keyof typeof spells], at)
      return
    case 'effect':
      if (tag.startsWith('item-')) layers(mix, item(tag)?.layers ?? [], at)
      return
    case 'buy':
      if ((e.amount ?? 1) < 0) layers(mix, [{ cue: 'back' }, { cue: 'coins', trim: 0.14, gain: 0.54 }], at)
      else mix.play('till', at)
      return
    case 'recall':
      mix.play('recall', at)
      return
  }
}

type Group = { fresh: GameEvent[]; full: GameEvent[]; local: boolean }
const groupId = (e: GameEvent) => e.source + ':' + e.time
const owns = (me: Unit, e: GameEvent | Shot) => e.source === me.id || e.target === me.id
const hiddenPan = (p: Vec, pan: Projection) => (inView(p) ? pan(p) : 0)
const namedLanding =
  /-(impact|slam|suplex|wave|deliver|counter|stomp|cross|burst|finish|snow|splash|freeze|rewind|execute|pop|bloom|jab|beat|bounce|gust|tear|whip)$/

// Keep the simulation clock for combos. No inferred casts, zone polling or
// access to private buffs, undiscovered opponents or their scoreboard locations.
export class ActionAudio {
  private combos = new Map<number, { time: number; target: number; count: number }>()
  private bursts = new Map<string, { time: number; count: number }>()
  private until = new Map<string, number>()
  reset() {
    this.combos.clear()
    this.bursts.clear()
    this.until.clear()
  }
  private first(e: GameEvent, key: string, interval: number) {
    const id = e.source + ':' + key
    if ((this.until.get(id) ?? -1) > e.time + 1e-6) return false
    this.until.set(id, e.time + interval)
    return true
  }
  private step(tag: string, source: number, time: number, span: number, max: number) {
    const key = source + ':' + tag,
      prior = this.bursts.get(key)
    const count = prior && time - prior.time < span ? Math.min(max, prior.count + 1) : 0
    this.bursts.set(key, { time, count })
    return count
  }
  private forget(id: number) {
    this.combos.delete(id)
    for (const [who, last] of this.combos) if (last.target === id) this.combos.delete(who)
  }
  press(mix: Mix, e: GameEvent, me: Unit, pan: Projection, ranged?: boolean) {
    action(
      mix,
      e,
      me,
      { gain: 1, priority: 1, pan: e.type === 'buy' ? 0 : hiddenPan(e, pan) },
      ranged ?? rangedAttack(me),
    )
  }
  private shot(mix: Mix, f: Frame, s: Shot, me: Unit, pan: Projection) {
    const own = owns(me, s),
      u = f.units.find((v) => v.id === s.source)
    const gain = own ? 0.76 : 0.39 * attenuation(me, s)
    if (gain <= 0.05) return
    const at: Position = {
      gain: !own && !u?.hero ? Math.min(0.34, gain) : gain,
      pan: hiddenPan(u ?? s, pan),
      priority: own ? 1 : 0,
    }
    if (s.tag === 'rabbit-express') {
      const n = this.step(s.tag, s.source, f.time, 0.4, 2)
      mix.play('shot', { ...at, rate: 1.15 + 0.07 * n, jitter: 0.015 })
    } else layers(mix, basic(s.tag, u, true), at)
  }
  update(mix: Mix, f: Frame, me: Unit, events: GameEvent[], shots: Shot[], pan: Projection) {
    if (!events.length && !shots.length) return
    for (const [id, t] of this.until) if (t < f.time - 0.35) this.until.delete(id)
    for (const [id, last] of this.combos) if (last.time < f.time - 1.2) this.combos.delete(id)
    for (const [id, last] of this.bursts) if (last.time < f.time - 1.2) this.bursts.delete(id)

    const groups = new Map<string, Group>()
    const kills = new Map<number, { multi: number; ally: boolean; ace: boolean }>()
    for (const e of events) {
      const own = owns(me, e),
        tag = e.tag ?? ''
      if (e.type === 'kill') {
        const last = kills.get(e.source)
        kills.set(e.source, {
          multi: Math.max(last?.multi ?? 1, e.multi ?? 1),
          ally: e.team === me.team,
          ace: !!(e.ace || last?.ace),
        })
        continue
      }
      if (e.type === 'signal') {
        if (e.team === me.team && isSignalId(tag))
          mix.play(signals[tag], {
            ...center,
            gain: 0.63,
            jitter: 0,
            pan: tag === 'beacon' ? hiddenPan(e, pan) : 0,
          })
        continue
      }
      if (e.type === 'tower') {
        mix.play('collapse', tag === 'crystal' ? { ...center, gain: 0.45, trim: 0.32 } : center)
        continue
      }
      if (e.type === 'objective' && (tag === 'tyrant' || tag === 'overlord')) {
        mix.play('collapse', { ...center, rate: tag === 'tyrant' ? 1.2 : 0.83 })
        if (e.steal) mix.play(e.team === me.team ? 'rally' : 'warning', { ...center, delay: 0.09, jitter: 0 })
        continue
      }
      if (e.type === 'wave') {
        mix.play('rush', { ...center, rate: 0.8, gain: 0.3, priority: 0 })
        continue
      }
      if (e.type === 'end') continue
      if ((e.type === 'buy' || e.type === 'recall' || e.type === 'respawn') && !own) continue
      if (!own && 0.65 * attenuation(me, e) < 0.04) continue
      const id = groupId(e)
      let group = groups.get(id)
      if (!group) {
        group = { fresh: [], full: [], local: false }
        groups.set(id, group)
      }
      group.local ||= own
      group.fresh.push(e)
    }
    for (const k of [...kills.values()].sort((a, b) => Number(b.ace) - Number(a.ace) || b.multi - a.multi))
      mix.takedown(k.multi, k.ally, k.ace)

    // A hidden acknowledgement still explains the coincident jab, arrow,
    // item shield or heal. It never produces a second launch.
    if (groups.size) for (const e of f.events) groups.get(groupId(e))?.full.push(e)
    for (const local of [true, false]) {
      for (const group of groups.values()) {
        if (group.local !== local) continue
        const source = group.fresh[0].source
        const u = source === me.id ? me : f.units.find((v) => v.id === source)
        this.group(mix, group, u, me, pan)
      }
      for (const s of shots) if (owns(me, s) === local) this.shot(mix, f, s, me, pan)
    }
    for (const e of events) if (e.type === 'kill' || e.type === 'respawn') this.forget(e.target || e.source)
  }

  private group(mix: Mix, group: Group, u: Unit | undefined, me: Unit, pan: Projection) {
    let ward = false,
      heal = false,
      landing = false
    const casts = new Set<string>()
    for (const e of group.full) {
      const tag = e.tag ?? ''
      if (e.type === 'cast') {
        casts.add((isHero(tag) ? tag : u?.hero) + ':' + e.slot)
        for (const l of cast(e, u)) {
          ward ||= l.cue === 'ward'
          heal ||= l.cue === 'heal' || l.cue === 'pour'
        }
      } else if (e.type === 'effect') {
        if (tag.startsWith('item-')) {
          ward ||= ['item-bloodrage', 'item-bucket', 'item-fiery', 'item-dawnlight', 'item-drinker'].includes(
            tag,
          )
          heal ||= tag === 'item-spring' || tag === 'item-shell'
        } else landing ||= namedLanding.test(tag) && effect(tag).length > 0
      } else if (e.type === 'spell') heal ||= tag === 'heal' || tag === 'restore' || tag === 'cleanse'
      else if (e.type === 'rune' || e.type === 'respawn') heal = true
    }
    let best: GameEvent | undefined, pos: Position | undefined
    for (const e of group.fresh) {
      const own = owns(me, e),
        tag = e.tag ?? ''
      const at: Position = {
        gain: own ? 1 : 0.65 * attenuation(me, e),
        priority: own ? 1 : 0,
        pan: e.type === 'buy' ? 0 : hiddenPan(e, pan),
      }
      if ((e.type === 'hit' || e.type === 'effect') && tag.startsWith('item-')) {
        const config = item(tag)
        if (!config?.layers.length) continue
        const id = tag.slice(5)
        const useHit = config.channel === 'hit' || id === 'frostspear'
        if ((e.type === 'hit' && !useHit) || (e.type === 'effect' && config.channel === 'hit')) continue
        if (this.first(e, tag, Object.hasOwn(itemIntervals, id) ? itemIntervals[id] : 0.04))
          layers(mix, config.layers, at)
        continue
      }
      switch (e.type) {
        case 'hit': {
          if (tag === 'fountain') {
            if (e.target === me.id && this.first(e, tag, 1)) mix.play('warning', { ...center, gain: 0.52 })
            break
          }
          if (tag === 'soy-fog') {
            if (this.first(e, tag, 1.2)) mix.play('boil', { ...at, gain: at.gain * 0.35, trim: 0.22 })
            break
          }
          if (secondary.has(tag) || (tag === 'red' && e.team !== 2)) break
          if (
            !best ||
            Number(!!e.crit) > Number(!!best.crit) ||
            (!!e.crit === !!best.crit && (e.amount ?? 0) > (best.amount ?? 0))
          ) {
            best = e
            pos = at
          }
          break
        }
        case 'effect': {
          if (tag === 'frog-ready' && e.source !== me.id) break
          if (
            (tag === 'frog-jab' && casts.has('frog:0')) ||
            (tag === 'fish-arrow' && casts.has('fish:0') && e.radius !== 0.32)
          )
            break
          const list = effect(tag)
          if (!list.length || !this.first(e, tag, tag === 'dog-gust' ? 0.25 : 0.04)) break
          let rate = 1
          if (tag === 'cat-snow') rate += 0.03 * this.step(tag, e.source, e.time, 0.4, 5)
          if (tag === 'bean-bounce') rate += 0.1 * this.step(tag, e.source, e.time, 0.85, 1)
          if (tag === 'little-stomp' && (u?.level ?? 0) >= 10) rate = 0.88
          if (tag === 'mouse-coins' && casts.has('mouse:2')) at.gain *= 0.48
          layers(mix, list, at, rate)
          break
        }
        case 'heal':
          if (!heal && (e.amount ?? 0) > 20 && this.first(e, 'heal', 0.35))
            mix.play('heal', { ...at, gain: at.gain * 0.56 })
          break
        case 'shield':
          if (!ward && this.first(e, 'shield', 0.22)) mix.play('ward', { ...at, gain: at.gain * 0.65 })
          break
        case 'respawn':
          if (tag === 'egg-revive') layers(mix, [{ cue: 'shell' }, { cue: 'heal' }], at)
          else mix.play(tag === 'return' ? 'marker' : 'heal', at)
          break
        case 'rune':
          mix.play(tag === 'rally' ? 'rally' : 'heal', { ...at, gain: at.gain * 0.7 })
          break
        case 'objective':
          if (Object.hasOwn(camps, tag)) mix.play(camps[tag], { ...at, gain: at.gain * 0.46 })
          break
        default:
          if (e.type === 'attack' && !own && !u?.hero) at.gain = Math.min(0.34, at.gain)
          action(mix, e, u, at)
      }
    }
    if (!best || !pos) return
    const last = this.combos.get(best.source)
    if (last?.time === best.time) return
    const same =
      last &&
      best.target !== 0 &&
      best.target === last.target &&
      best.time - last.time <= 0.850001 &&
      best.time > last.time
    const count = same ? Math.min(6, last.count + 1) : 1
    this.combos.set(best.source, { time: best.time, target: best.target, count })
    if (landing && !best.crit) pos.gain *= 0.3
    mix.impact(best.amount ?? 0, !!best.crit, count, pos)
  }
}
