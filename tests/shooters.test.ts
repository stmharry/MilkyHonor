import assert from 'node:assert/strict'
import test from 'node:test'
import type { Cast, Hit } from '../src/sim/kit.ts'
import { arenas } from '../src/sim/maps.ts'
import { dir, dist, pos } from '../src/sim/math.ts'
import { shooters } from '../src/sim/shooters.ts'
import type { Frame, HeroId, Slot, Unit, Vec, Zone } from '../src/sim/types.ts'

function unit(id: number, x: number, team = 1) {
  return {
    id, x, z: 15, r: .6, team, kind: 'hero', hp: 2000, level: 1, gold: 400,
    buffs: {}, state: {}, score: { earned: 0 }, stats: { ad: 90, ap: 100 },
    attackCd: 1, cd: [0, 0, 0], shield: 0,
  } as Unit
}

// Drive live timestamps and first-tick-immediate zones without a match or bots.
function scene(hero: HeroId) {
  const kit = shooters[hero]!
  const self = unit(1, 20, 0), foe = unit(2, 24), ally = unit(3, 22, 0)
  self.hero = hero
  const units = [self, foe, ally]
  const hits: { id: number, amount: number, hit?: Hit }[] = []
  const zones: Zone[] = [], effects: string[] = [], repeats: string[] = []
  const queue: { at: number, run: () => void }[] = []
  let now = 0
  const after: Cast['after'] = (delay, run) => queue.push({ at: Math.round((now + delay) * 100) / 100, run })
  const hooks: Partial<Cast> = {
    self, world: { units, zones } as Frame, arena: arenas.classic, after,
    enemies: (p, r) => units.filter(t => t.team !== self.team && t.hp > 0 && dist(t, p) <= r + t.r),
    allies: (p, r) => units.filter(t => t.team === self.team && t.hp > 0 && dist(t, p) <= r + t.r),
    select: () => foe,
    fx: tag => effects.push(tag),
    damage(t, amount, hit) {
      hits.push({ id: t.id, amount, hit })
      return amount
    },
    buff(t, key, duration, value = 1) {
      t.buffs[key] = { until: now + duration, value, source: self.id }
    },
    move: (t, p) => Object.assign(t, pos(p)),
    dash(t, p, duration, through, arrive) {
      t.state.through = Number(!!through)
      Object.assign(t, pos(p))
      if (arrive) after(duration, arrive)
    },
    clone(p, duration) {
      const t = Object.assign(unit(units.length + 1, p.x, self.team), pos(p), {
        kind: 'clone' as const, expires: now + duration, owner: self.id,
      })
      units.push(t)
      return t
    },
    projectile: (_tag, _t, _speed, land) => after(.1, land),
    shield: (t, amount) => { t.shield += amount },
    heal: (t, amount) => { t.hp += amount },
    recent: () => undefined,
    repeat: (hero, slot) => repeats.push(hero + slot),
    zone(tag, p, r, duration, interval, tick) {
      const z = { ...pos(p), r, tag, start: now, until: now + duration, team: self.team, source: self.id, id: zones.length + 1 }
      zones.push(z)
      function pulse() {
        if (now >= z.until) return
        tick(z)
        after(interval, pulse)
      }
      pulse()
      return z
    },
  }
  function context(slot: Slot = 0, aim: Vec = foe, echo = false) {
    return { ...hooks, get now() { return now }, slot, echo, aim: pos(aim), direction: dir(self, aim), target: foe } as Cast
  }
  function cast(slot: Slot, aim: Vec = foe, echo = false) {
    if (!echo) self.cd[slot] = kit.hero.skills[slot].cd
    kit.cast(context(slot, aim, echo))
  }
  function advance(to: number) {
    queue.sort((a, b) => a.at - b.at)
    while (queue.length && queue[0].at <= to) {
      const event = queue.shift()!
      now = event.at
      event.run()
      queue.sort((a, b) => a.at - b.at)
    }
    now = to
    kit.tick?.(context())
  }
  return { self, foe, ally, units, hits, zones, effects, repeats, kit, hooks, context, cast, advance }
}

test('seven complete trilingual kits', () => {
  assert.equal(Object.keys(shooters).length, 7)
  for (const [id, { hero }] of Object.entries(shooters)) {
    assert.equal(id, hero.id)
    assert.equal(hero.skills.length, 3)
    for (const field of [hero.name, hero.title, ...[hero.passive, ...hero.skills].flatMap(s => [s.name, s.desc])]) {
      assert.equal(field.length, 3)
      assert.ok(field.every(w => w.trim().length > 0))
    }
  }
})

test('Mouse rewards hero takedowns only, aims the coin fan and compounds six payouts', () => {
  const { self, foe, kit, context, units, hits, cast, advance, effects } = scene('mouse')
  kit.kill!(context(), foe, false)
  kit.kill!(context(), foe, true)
  kit.kill!(context(), { ...foe, kind: 'melee' }, false)
  assert.equal(self.gold, 470)
  assert.equal(self.score.earned, 70)
  units.push({ ...unit(4, 24), z: 16.5 }, unit(5, 17))
  cast(0)
  assert.equal(effects.filter(e => e === 'mouse-coin').length, 5)
  assert.deepEqual(hits.map(h => h.id), [2, 4])
  assert.equal(hits[0].amount, hits[1].amount * 1.3)
  cast(1)
  assert.equal(self.x, foe.x)
  assert.equal(self.attackCd, 0)
  assert.equal(self.buffs.frenzy?.value, .4)
  cast(2)
  advance(3)
  const rain = hits.filter(h => h.id === foe.id && h.hit?.tag === 'mouse-rain')
  assert.equal(rain.length, 6)
  assert.ok(rain.every((h, i) => !i || h.amount > rain[i - 1].amount))
})

test('Fish swims faster in water, pierces with water arrows, dives and freezes only enemies still in the tide', () => {
  const { self, foe, units, kit, context, cast, hits, advance } = scene('fish')
  Object.assign(self, arenas.classic.river[0])
  advance(0)
  assert.equal(self.buffs.haste?.value, .25)
  Object.assign(self, { x: 20, z: 15 })
  const second = unit(4, 26)
  units.push(second)
  const attack = () => kit.basic!(context(), foe, 80)
  const plain = attack()
  cast(0)
  assert.equal(hits.length, 2)
  assert.ok(hits.every(h => h.hit?.type === 'magic'))
  assert.ok(attack() > plain && plain > 80)
  assert.equal(self.buffs.frenzy?.value, .5)
  cast(1)
  assert.equal(self.buffs.untargetable?.until, 1)
  cast(2)
  assert.equal(second.buffs.slow?.value, .45)
  second.x += 8
  advance(.85)
  assert.ok(!foe.buffs.stun)
  advance(.9)
  assert.ok(foe.buffs.stun)
  assert.ok(!second.buffs.stun)
  advance(4)
  assert.equal(attack(), plain)
})

test('Rabbit hops twice over walls, volleys and earns a last-dash reset', () => {
  const { self, foe, kit, context, cast, advance, hits } = scene('rabbit')
  cast(0)
  assert.equal(self.state.through, 1)
  assert.equal(self.buffs.untargetable?.until, .2)
  assert.equal(self.attackCd, 0)
  assert.ok(kit.basic!(context(), foe, 80) > 80)
  assert.equal(kit.basic!(context(), foe, 80), 80)
  advance(.5)
  cast(0, { x: 21, z: 15 })
  assert.equal(self.cd[0], 8.5)
  cast(1)
  advance(1)
  assert.equal(hits.length, 3)
  assert.equal(foe.buffs.slow?.value, .35)
  for (const t of [1, 2, 3]) {
    advance(t)
    cast(2)
    assert.ok(kit.basic!(context(), foe, 80) > 180)
  }
  assert.equal(self.cd[2], 25)
  kit.kill!(context(), foe, true)
  assert.equal(self.cd[2], 0)
  cast(2)
  advance(6)
  assert.equal(self.cd[2], 22)
  kit.kill!(context(), foe, false)
  assert.equal(self.cd[2], 22)
})

test('Rooster bursts on the fourth shot, peels melee foes and telegraphs a long piercing gust', () => {
  const { self, foe, kit, context, cast, units, advance, hits } = scene('rooster')
  foe.x = 22
  units.push(unit(4, 23), unit(5, 43))
  const attack = () => kit.basic!(context(), foe, 80)
  assert.deepEqual([attack(), attack(), attack()], [80, 80, 80])
  assert.ok(attack() > 80)
  assert.deepEqual(hits.map(h => h.id), [4])
  cast(0)
  assert.equal(foe.buffs.shred?.value, .18)
  cast(1, { x: 18, z: 15 })
  assert.ok(self.x < 20 && foe.x > 22)
  hits.length = 0
  cast(2)
  self.z += 10
  advance(.7)
  assert.equal(hits.length, 0)
  advance(.75)
  assert.deepEqual(hits.map(h => h.id), [2, 4, 5])
  assert.equal(foe.buffs.reveal?.until, 3.75)
})

test('Soy doses expire, mix attacks and spells, and never chain from fog', () => {
  const { self, foe, kit, context, cast, zones, advance, hits } = scene('soy')
  const attack = () => kit.basic!(context(), foe, 80)
  attack()
  advance(4)
  attack()
  cast(0)
  advance(4.4)
  assert.equal(foe.buffs.slow?.value, .35)
  assert.equal(zones.length, 0)
  cast(1)
  assert.ok(self.shield > 0)
  advance(8)
  assert.deepEqual(zones.map(z => z.tag), ['soy-fog'])
  assert.equal(hits.filter(h => h.hit?.tag === 'soy-fog').length, 4)
})

test('Soy cauldron heals nearby allies and poisons enemies over eight pulses', () => {
  const { self, ally, foe, cast, advance, hits } = scene('soy')
  cast(2)
  assert.ok(ally.hp > 2000 && self.hp === ally.hp)
  assert.ok(foe.buffs.poison)
  ally.x -= 9
  advance(5)
  assert.ok(self.hp > ally.hp)
  assert.equal(foe.hp, 2000)
  assert.ok(hits.every(h => h.id === foe.id && h.hit?.type === 'magic'))
  assert.equal(hits.filter(h => h.hit?.tag === 'soy-cauldron').length, 8)
})

test('Tea swaps only with the living decoy, caps mirrored waves and bursts surviving doubles', () => {
  const { self, foe, units, cast, hits, advance } = scene('tea')
  cast(0, { x: 22, z: 15 })
  const double = units[3]
  assert.ok(self.buffs.stealth)
  advance(.5)
  cast(0)
  assert.deepEqual([self.x, double.x, self.cd[0]], [22, 20, 9.5])
  cast(2)
  cast(1)
  assert.equal(hits.length, 2)
  assert.equal(hits[0].amount, 2 * hits[1].amount)
  assert.equal(foe.buffs.slow?.value, .4)
  units[4].hp = 0
  advance(1.7)
  const burst = hits.filter(h => h.hit?.tag === 'tea-burst')
  assert.equal(burst.length, 2)
  assert.ok(burst[0].amount > burst[1].amount)
  const other = scene('tea')
  other.cast(0)
  other.units[3].hp = 0
  other.advance(1)
  assert.equal(other.self.cd[0], 9)
})

test('Little memorizes a cast across an echo and falls back to a growing knockup', () => {
  const { self, foe, hooks, cast, advance, repeats, hits, zones } = scene('little')
  cast(1)
  advance(.55)
  assert.ok(foe.buffs.airborne)
  self.level = 10
  cast(2)
  assert.deepEqual(self.cd.slice(0, 2), [0, 0])
  hooks.recent = () => ({ hero: 'mouse', slot: 2 })
  cast(1)
  hooks.recent = () => ({ hero: 'fish', slot: 0 })
  advance(1)
  assert.deepEqual(repeats, ['mouse2', 'mouse2'])
  cast(0)
  advance(2.1)
  assert.equal(hits.length, 3)
  assert.ok(zones[1].r > zones[0].r && hits[1].amount > hits[0].amount)
  advance(5)
  cast(1)
  advance(6)
  assert.deepEqual(repeats, ['mouse2', 'mouse2', 'fish0'])
})

test('copied spells preserve the borrower’s cooldowns and cannot start a recast loop', () => {
  for (const id of ['mouse', 'rabbit', 'tea', 'little'] as const) {
    const { self, foe, hooks, cast, advance, repeats } = scene(id)
    self.hero = 'little'
    self.cd = [3, 8, 30]
    hooks.recent = () => ({ hero: 'rabbit', slot: 0 })
    for (const slot of [0, 1, 2] as const) cast(slot, foe, true)
    advance(6)
    assert.deepEqual(self.cd, [3, 8, 30])
    assert.deepEqual(repeats, [])
  }
})

test('expired recasts restore the remaining cooldown after haste', () => {
  for (const id of ['rabbit', 'tea'] as const) {
    const { kit, self, context, advance } = scene(id)
    self.cd[0] = 6
    kit.cast(context())
    assert.ok(self.cd[0] < 1)
    advance(4)
    assert.equal(self.cd[0], 2)
  }
})

test('Rabbit stops launching parcels when the target dives', () => {
  const { foe, cast, hits, advance } = scene('rabbit')
  cast(1)
  advance(.1)
  foe.buffs.untargetable = { until: 1, source: foe.id, value: 1 }
  advance(.5)
  assert.equal(hits.length, 1)
  assert.ok(!foe.buffs.slow)
})

test('overlapping Soy clouds deal only one dose of damage per pulse', () => {
  const { foe, units, cast, advance, hits } = scene('soy')
  units.push(unit(4, foe.x + .5), unit(5, foe.x - .5))
  cast(2)
  advance(1.5)
  const fog = hits.filter(h => h.hit?.tag === 'soy-fog')
  assert.deepEqual(fog.map(h => h.id), [2, 4, 5, 2, 4, 5])
})
