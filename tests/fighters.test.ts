import assert from 'node:assert/strict'
import test from 'node:test'
import { fighters } from '../src/sim/fighters.ts'
import type { Cast } from '../src/sim/kit.ts'
import { add, dir, dist, pos, sub } from '../src/sim/math.ts'
import type { HeroId, Slot, Unit, Vec, Zone } from '../src/sim/types.ts'

function unit(id: number, x: number, z = 0) {
  return {
    id,
    x,
    z,
    r: 0.65,
    dir: { x: 1, z: 0 },
    kind: 'hero',
    team: id === 1 ? 0 : 1,
    level: 1,
    hp: 1500,
    stats: { hp: 1500, ad: 100, critDamage: 2 },
    shield: 0,
    lastHitAt: -10,
    lastAttackAt: -10,
    lastCastAt: -10,
    cd: [0, 0, 0],
    buffs: {},
    state: {},
  } as Unit
}

// A fixed-step combat fixture. Resolve dash positions before callbacks at the same tick.
function duel(hero: HeroId, x = 4) {
  const kit = fighters[hero]!
  const u = unit(1, 0),
    v = unit(2, x),
    foes = [v]
  u.hero = hero
  let tick = 0
  const events = new Map<number, (() => void)[]>()
  const hits: { id: number; amount: number; tag?: string }[] = []
  const after: Cast['after'] = (seconds, fn) => {
    const at = tick + Math.max(1, Math.round(seconds * 20))
    if (!events.has(at)) events.set(at, [])
    events.get(at)!.push(fn)
  }
  function unused(): never {
    throw new Error('Unexpected combat hook')
  }
  const c: Cast = {
    self: u,
    dt: 0.05,
    get now() {
      return tick / 20
    },
    arena: { rocks: [] as Cast['arena']['rocks'] } as Cast['arena'],
    world: { walls: [] as Cast['world']['walls'] } as Cast['world'],
    allies: unused,
    select: unused,
    cleanse: unused,
    wall: unused,
    clone: unused,
    projectile: unused,
    roll: unused,
    repeat: unused,
    recent: unused,
    slot: 0,
    aim: pos(v),
    direction: dir(u, v),
    target: v,
    echo: false,
    enemies(p, r) {
      return foes.filter(t => t.hp > 0 && dist(t, p) <= r + t.r)
    },
    damage(t, amount, hit) {
      t.hp -= amount
      hits.push({ id: t.id, amount, tag: hit?.tag })
      return amount
    },
    heal(t, amount) {
      t.hp += amount
    },
    shield(t, amount) {
      t.shield += amount
    },
    buff(t, key, duration, value = 0) {
      t.buffs[key] = { until: c.now + duration, value, source: u.id }
    },
    move(t, p) {
      Object.assign(t, pos(p))
    },
    dash(t, p, duration, _through, arrive) {
      const start = pos(t),
        offset = sub(p, start),
        steps = Math.round(duration * 20)
      for (let i = 1; i <= steps; i++)
        after(i / 20, () => {
          c.move(t, add(start, offset, i / steps))
          if (i === steps) arrive?.()
        })
    },
    after,
    zone(tag, p, r, duration, interval, fn) {
      const zone = { ...pos(p), r, tag, id: 1, start: c.now, until: c.now + duration, team: u.team, source: u.id } as Zone
      fn(zone)
      for (let i = interval; i < duration - 0.001; i += interval) after(i, () => fn(zone))
      return zone
    },
    fx(tag) {
      assert.ok(tag.startsWith(hero + '-'))
    },
  }
  function run(seconds: number) {
    for (let i = 0; i < Math.round(seconds * 20); i++) {
      tick++
      for (const fn of events.get(tick) ?? []) fn()
      kit.tick?.(c)
    }
  }
  function cast(slot: Slot, p: Vec = v) {
    Object.assign(c, { slot, aim: pos(p), direction: dir(u, p), target: v })
    kit.cast(c)
  }
  const basic = (t = v) => kit.basic!(c, t, 100)
  return { u, v, foes, c, run, cast, basic, hits }
}

test('eight localized melee kits expose playable skills', () => {
  assert.deepEqual(Object.keys(fighters).sort(), ['bean', 'cat', 'dog', 'frog', 'mai', 'powder', 'sigma', 'veil'])
  for (const kit of Object.values(fighters)) {
    const h = kit.hero
    for (const words of [h.name, h.title, ...[h.passive, ...h.skills].flatMap(s => [s.name, s.desc])]) {
      assert.equal(words.length, 3)
      assert.ok(words.every(w => w.trim().length > 0))
    }
    for (const s of h.skills) assert.ok(s.cost > 0 && s.cd > 0 && (s.range > 0 || s.aim === 'self'))
  }
})

test('frog banks one idle punch, then jabs three times in a narrow lane', () => {
  const { u, v, foes, run, basic, cast, hits } = duel('frog')
  run(1.95)
  assert.equal(basic(), 100)
  run(2)
  u.moving = true
  run(0.5)
  assert.ok(basic() > 100)
  assert.ok(v.buffs.slow)
  assert.equal(basic(), 100)
  foes.push(unit(3, 3, 2))
  cast(0)
  run(0.35)
  assert.deepEqual(
    hits.map(h => h.id),
    [2, 2, 2],
  )
  assert.ok(hits[2].amount > hits[0].amount)
})

test('frog counters only once during guard and launches on landing', () => {
  const { u, v, run, cast, hits, c } = duel('frog')
  cast(1)
  assert.equal(u.buffs.reduction?.value, 0.55)
  run(0.3)
  u.lastHitAt = c.now
  run(0.1)
  assert.ok(v.buffs.stun)
  u.lastHitAt = c.now
  run(1)
  assert.equal(hits.length, 1)
  v.x = 11
  cast(2)
  run(0.5)
  assert.equal(v.buffs.airborne, undefined)
  run(0.05)
  assert.ok(v.buffs.airborne)
})

test('cat blinks behind, crits once and needs a wall for the ambush bonus', () => {
  const { u, v, basic, cast, run, c, hits } = duel('cat')
  v.dir.x = -1
  assert.equal(basic(), 100)
  cast(0)
  assert.ok(u.x > v.x)
  assert.equal(basic(), 200)
  assert.equal(basic(), 100)
  u.x = 0
  cast(1)
  run(0.3)
  assert.equal(v.buffs.shred, undefined)
  u.x = 0
  c.arena.rocks.push({ x: 2, z: 0, r: 0.7 })
  cast(1)
  run(0.3)
  assert.ok(v.buffs.shred)
  assert.ok(hits[2].amount > hits[1].amount)
})

test('cat finishes a wounded foe harder and loses the chain on escape', () => {
  const fresh = duel('cat'),
    hurt = duel('cat'),
    away = duel('cat')
  hurt.v.hp = 700
  for (const d of [fresh, hurt, away]) {
    d.cast(2)
    d.run(0.15)
    if (d === away) d.v.x += 10
    d.run(1)
  }
  assert.deepEqual(
    fresh.hits.map(h => h.tag),
    ['cat-snow', 'cat-snow', 'cat-snow', 'cat-finish'],
  )
  assert.ok(hurt.hits[3].amount > fresh.hits[3].amount)
  assert.equal(away.hits.length, 1)
})

test('powder weakens attackers, reels in the closest foe, flips them and can fly on a miss', () => {
  const { u, v, c, run, foes, cast } = duel('powder', 7)
  const close = unit(3, 3)
  foes.push(close)
  fighters.powder!.struck!(c, close, 50)
  assert.equal(close.buffs.weaken?.value, 0.2)
  cast(0)
  run(0.25)
  assert.ok(close.x < 2)
  assert.equal(v.x, 7)
  foes.pop()
  v.x = 2
  cast(1)
  run(0.3)
  assert.ok(u.buffs.immune && v.buffs.stun && v.x < 0)
  cast(0, { x: 0, z: 8 })
  run(0.4)
  assert.equal(u.z, 8)
})

test('powder pulls before the slam and leaves bosses in place', () => {
  const { v, foes, cast, run } = duel('powder')
  const boss = unit(3, 4)
  boss.kind = 'tyrant'
  foes.push(boss)
  cast(2)
  run(0.3)
  assert.ok(v.x < 2)
  assert.equal(boss.x, 4)
  assert.equal(v.hp, 1500)
  run(0.45)
  assert.ok(v.buffs.airborne && v.hp < 1500)
})

test('bean builds speed, rolls through each foe once and shields on demand', () => {
  const { u, v, foes, run, cast, hits } = duel('bean', 8)
  u.moving = true
  run(1.5)
  assert.equal(u.buffs.haste?.value, 0.22)
  foes.push(unit(3, 2))
  cast(0)
  run(0.6)
  assert.deepEqual(
    hits.map(h => h.id),
    [3, 2],
  )
  assert.ok(u.buffs.immune && v.buffs.airborne)
  cast(1)
  assert.ok(u.shield > 0 && v.buffs.slow)
})

test('bean bounces in thirds with a wider final launch', () => {
  const { u, v, run, cast, foes } = duel('bean', 3)
  const far = unit(3, 9, 3.8)
  foes.push(far)
  cast(2, { x: 9, z: 0 })
  run(0.3)
  assert.equal(u.x, 3)
  assert.ok(v.buffs.slow)
  run(0.8)
  assert.equal(u.x, 9)
  assert.ok(far.buffs.airborne)
})

test('sigma vaults and orbits, timed third hit refunds blink cooldown', () => {
  const { u, v, run, cast, basic } = duel('sigma')
  cast(0)
  run(0.2)
  assert.ok(u.x > 4 && v.x < 4)
  run(0.5)
  u.cd[1] = 7
  cast(1)
  assert.ok(u.z < 0)
  assert.equal(basic(), 100)
  run(0.5)
  assert.ok(basic() > 100)
  assert.equal(u.cd[1], 4)
})

test('sigma slows then freezes, only earning the counter if struck during windup', () => {
  const calm = duel('sigma'),
    hit = duel('sigma')
  for (const d of [calm, hit]) {
    d.cast(2)
    d.run(0.6)
    assert.ok(d.v.buffs.slow && !d.v.buffs.stun)
    if (d === hit) d.u.lastHitAt = d.c.now
    d.run(0.6)
    assert.ok(d.v.buffs.stun)
  }
  assert.equal(calm.u.shield, 0)
  assert.ok(hit.u.shield > 0 && hit.v.hp < calm.v.hp)
})

test('dog scouts stealth, shreds defenses and earns a heal on three consecutive bites', () => {
  const { u, v, c, cast, run, basic } = duel('dog')
  c.buff(v, 'stealth', 5)
  cast(0)
  assert.ok(v.buffs.reveal && u.buffs.haste)
  cast(1)
  run(0.25)
  assert.equal(v.buffs.shred?.value, 0.3)
  u.hp = 900
  basic(unit(3, 5))
  basic()
  assert.equal(basic(), 100)
  assert.ok(basic() > 100 && u.hp > 900)
})

test('dog tracks a moving address, but a root stops delivery', () => {
  const chase = duel('dog', 18),
    stopped = duel('dog', 18)
  for (const d of [chase, stopped]) {
    d.cast(2)
    d.run(0.5)
    d.v.z = 7
    if (d === stopped) d.c.buff(d.u, 'root', 1)
    d.run(2)
  }
  assert.ok(chase.u.z > 5 && chase.v.buffs.stun)
  assert.equal(stopped.hits.length, 0)
})

test('frog counters a same-tick hit, but never an old hit or an expired guard', () => {
  for (const when of [-0.05, 0, 1.05]) {
    const { u, cast, run, hits } = duel('frog', 2)
    if (when < 0) u.lastHitAt = when
    cast(1)
    if (when >= 0) {
      run(when)
      u.lastHitAt = when
    }
    run(1.1)
    assert.equal(hits.length, when === 0 ? 1 : 0)
  }
})

test('sigma counts both timing boundaries and drops a late beat', () => {
  for (const delay of [1.6, 1.65]) {
    const { run, basic } = duel('sigma')
    run(0.3)
    basic()
    run(0.4)
    basic()
    run(delay)
    assert.equal(basic() > 100, delay === 1.6)
  }
})
