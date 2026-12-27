import assert from 'node:assert/strict'
import test from 'node:test'
import { arenas } from '../src/sim/maps.ts'
import type { Frame, Unit } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import type { Battle } from '../src/view/battle.ts'
import { Overlay } from '../src/view/field-overlay.ts'
import { FogGrid } from '../src/view/fog-grid.ts'
import { fitPlate, reserveBounty, type Plate } from '../src/view/nameplates.ts'

function frame(mode: Frame['mode'], hero: Unit): Frame {
  return {
    mode,
    units: [hero],
    roster: [hero],
    events: [],
    walls: [],
    zones: [],
    shots: [],
    kills: [0, 0],
    vanguard: [0, 0],
    tyrant: [0, 0],
    runes: [],
    winner: null,
    time: 10,
    tick: 200,
  }
}

test('a bounty reserves its full right edge against other bars and neighboring heroes', () => {
  const hero = { x: 150, y: 100, w: 124, h: 34 }
  reserveBounty(hero, 88, 1, { width: 568, height: 320 })
  const overlap = { x: 280, y: 100, w: 34, h: 17 }
  assert.equal(fitPlate(overlap, [hero], 1, 568, 0, 8), false)
  const next = { ...hero, x: 280 }
  assert.ok(fitPlate(next, [hero], 1, 568, 91, 21))
  assert.ok(next.x >= hero.x + hero.w || next.y + next.h <= hero.y)
})

test('the drawn coin clears level and uncapped hats at each corner and follows only live heroes', () => {
  const arena = arenas.aram
  const u = unit(1, 'hero', 0, arena.brush[0])
  u.hero = 'tea'
  u.name = 'Milk'
  u.hats = 50
  u.level = 15
  const rival = unit(2, 'hero', 1, { x: -1, z: -1 })
  rival.state.streak = 5
  const f = frame('aram', u)
  f.roster.push(rival)
  const text = new Map<string, { x: number; y: number }>()
  const pills: Plate[] = []
  const context = {
    setTransform() {},
    clearRect() {},
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
    strokeText() {},
    roundRect(x: number, y: number, w: number, h: number) {
      pills.push({ x, y, w, h })
    },
    fillText(value: string, x: number, y: number) {
      text.set(value, { x, y })
    },
  }
  const surface = { width: 568, height: 320, gl: { domElement: { after() {} } } }
  const at = { x: 0, y: 0 }
  const b = { surface, team: 0, arena, flip: 1, ppm: 18, screen: () => at } as unknown as Battle
  Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: 1 })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context, remove() {} }) },
  })
  try {
    const overlay = new Overlay(b, 'en')
    const draw = (own = true) => {
      pills.length = 0
      text.clear()
      overlay.draw(f, own ? u : undefined, [{ u, x: u.x, z: u.z, height: 2 }], null, 'full')
    }
    for (const [width, height] of [
      [568, 320],
      [852, 393],
      [1440, 900],
    ]) {
      Object.assign(surface, { width, height })
      for (const x of [1, width - 1])
        for (const y of [1, height - 1]) {
          Object.assign(at, { x, y })
          for (const [streak, amount] of [
            [3, 120],
            [4, 160],
            [5, 200],
            [8, 200],
          ]) {
            u.state.streak = streak
            draw(streak % 2 === 1)
            assert.equal(pills.length, 1)
            const p = pills[0]
            assert.ok(p.x >= 0 && p.x + p.w <= width && p.y >= 0 && p.y + p.h <= height)
            const gold = text.get('+' + amount)!
            assert.ok(gold.x > p.x && gold.x < p.x + p.w && gold.y > p.y && gold.y < p.y + p.h)
            assert.ok(text.get('×50')!.y < p.y)
            assert.ok(text.get('15')!.x + p.h < p.x)
          }
        }
    }
    Object.assign(at, { x: 300, y: 200 })
    u.state.streak = 2
    draw()
    assert.equal(pills.length, 0)
    assert.ok(text.has('Hidden'))
    rival.x = u.x
    rival.z = u.z
    f.units.push(rival)
    draw()
    assert.ok(!text.has('Hidden'))
    f.units.pop()
    u.buffs.stealth = { until: 15, source: u.id, value: 1 }
    u.lastAttackAt = 9.5
    draw()
    assert.ok(!text.has('Hidden'))
    u.lastAttackAt = 8
    u.buffs.reveal = { until: 11, source: rival.id, value: 1 }
    draw()
    assert.ok(!text.has('Hidden'))
    u.state.streak = 5
    u.kind = 'clone'
    draw(false)
    assert.equal(pills.length, 0)
    u.kind = 'hero'
    u.hp = 0
    draw(false)
    assert.equal(pills.length, 0)
    overlay.dispose()
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'devicePixelRatio')
  }
})

test('mist moves with match time while preserving every sight sample and camera overlap', () => {
  const arena = arenas.classic
  const grid = new FogGrid(arena)
  const f = frame('classic', unit(1, 'hero', 0, { x: 24, z: 24 }))
  const mask = new Uint32Array(48 * 48)
  const mist = mask.slice(),
    shifted = mask.slice()
  grid.paint(f, 0, 0, 0, 48, 48, mask)
  grid.paintMist(f, 0, 0, 0, 48, 48, mist)
  grid.paintMist(f, 0, 1, 0, 48, 48, shifted)
  for (let i = 0; i < mask.length; i++) {
    assert.equal(!!mist[i], !!mask[i])
    if (i % 48 >= 3 && i % 48 < 46) assert.equal(mist[i], shifted[i - 1])
  }
  f.time++
  grid.paintMist(f, 0, 0, 0, 48, 48, shifted)
  assert.notDeepEqual(shifted, mist)
  for (let i = 0; i < mask.length; i++) assert.equal(!!shifted[i], !!mask[i])
})
