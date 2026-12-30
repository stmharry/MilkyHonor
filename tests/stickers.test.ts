import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldView } from '../src/broadcast/heat.ts'
import { Game, LocalSession, STEP } from '../src/sim/game.ts'
import { openingGate } from '../src/sim/rules.ts'
import { STICKER_COOLDOWN, STICKER_DURATION, stickerIds } from '../src/sim/stickers.ts'
import type { Frame, PickConfig } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { stickerArt } from '../src/ui/sticker-art.ts'
import { stickerName } from '../src/ui/sticker-words.ts'
import type { Battle } from '../src/view/battle.ts'
import type { Label } from '../src/view/field-overlay.ts'
import { placeSticker, StickerBubbles } from '../src/view/stickers.ts'

const blue: PickConfig = {
  name: 'Blue',
  hero: 'frog',
  team: 0,
  lane: 'mid',
  spell: 'flash',
}
const red: PickConfig = { ...blue, name: 'Red', hero: 'egg', team: 1 }
const ally: PickConfig = { ...blue, name: 'Ally', hero: 'cat', lane: 'farm' }
const match = () => new Game({ mode: 'classic', players: [blue, red, ally], seed: 27 })
const pops = (frame: Frame) => frame.events.filter((e) => e.type === 'sticker').map((e) => [e.source, e.tag])

test('the eight presets have independent vector art and localized names', () => {
  assert.equal(stickerIds.length, 8)
  assert.equal(new Set(stickerIds.map((id) => stickerArt(id))).size, 8)
  for (const lang of ['tw', 'en', 'cn'] as const)
    assert.equal(new Set(stickerIds.map((id) => stickerName(lang, id))).size, 8)
  for (const id of stickerIds) {
    const art = stickerArt(id)
    assert.match(art, /^<svg .*viewBox="0 0 100 100"/)
    assert.doesNotMatch(art, /(?:<script|<image|<foreignObject|href=|\bid=|url\()/i)
  }
})

test('first blood and an ace only celebrate the credited player, including a tower finish', () => {
  const g = match()
  const [me, , friend] = g.players.map((id) => g.get(id)!)
  const rivals = g.world.roster.filter((u) => u.team === 1)
  for (const rival of rivals.slice(0, -1)) g.down(rival, me)
  assert.deepEqual(pops(g.world), [[me.id, 'gg']])
  const last = rivals.at(-1)!
  last.state['from' + friend.id] = 2
  g.down(
    last,
    g.world.units.find((u) => u.kind === 'tower' && u.team === 0)!,
  )
  assert.deepEqual(pops(g.world), [
    [me.id, 'gg'],
    [friend.id, 'cheers'],
  ])
  assert.equal(g.world.events.at(-1)?.ace, true)
})

test('victory celebrates living human winners once, honors opt-out, and takes no further commands', () => {
  for (const state of ['default', 'silent', 're-enabled', 'dead', 'takeover'] as const) {
    const g = match()
    const [me, enemy, friend] = g.players.map((id) => g.get(id)!)
    if (state === 'silent' || state === 're-enabled') g.input(me.id, { autoEmote: false })
    if (state === 're-enabled') g.input(me.id, { autoEmote: true })
    if (state === 'dead') me.hp = 0
    if (state === 'takeover') g.setBot(me.id, true)
    const crystal = g.world.units.find((u) => u.kind === 'crystal' && u.team === enemy.team)!
    g.down(crystal, friend)
    g.input(enemy.id, { sticker: 'huh' })
    assert.equal(g.world.winner, 0)
    assert.equal(g.world.events.at(-1)?.type, 'end')
    const winners = state === 'default' || state === 're-enabled' ? [me.id, friend.id] : [friend.id]
    assert.deepEqual(
      pops(g.world),
      winners.map((id) => [id, 'cheers']),
      state,
    )
  }
})

test('manual and automatic emotes share a per-player 50 tick cooldown and opt-out allows manual sends', () => {
  for (const manual of [true, false]) {
    const g = new Game({ mode: 'duel', players: [blue, red] })
    const [me, rival] = g.world.roster
    for (let i = 0; i < 53; i++) g.step()
    if (manual) g.input(me.id, { sticker: 'sly' })
    g.down(rival, me)
    g.input(rival.id, { sticker: 'smug' })
    g.input(me.id, { autoEmote: false })
    for (let i = 0; i < STICKER_COOLDOWN / STEP; i++) {
      g.input(me.id, { sticker: 'shook' })
      g.step()
    }
    const first = [me.id, manual ? 'sly' : 'gg']
    assert.deepEqual(pops(g.world), [first])
    g.input(me.id, { sticker: 'huh' })
    assert.deepEqual(pops(g.world), [first, [me.id, 'huh']])
    g.step()
    g.step()
    assert.deepEqual(pops(g.world), [[me.id, 'huh']])
  }
})

test('brush hides the speaker and their active sticker from rivals and team TV immediately', () => {
  const g = new Game({ mode: 'duel', players: [blue, red] })
  const [a, b] = g.world.roster
  const grass = g.arena.brush[0]
  Object.assign(a, { x: grass.x, z: grass.z + 3 })
  Object.assign(b, { x: grass.x, z: grass.z + 5 })
  g.input(a.id, { sticker: 'sweat' })
  const expected = [[a.id, 'sweat']]
  for (const inside of [false, true, false]) {
    a.z = grass.z + (inside ? 0 : 3)
    assert.deepEqual(pops(g.view(0)), expected)
    assert.deepEqual(pops(g.view(1)), inside ? [] : expected)
    assert.deepEqual(pops(fieldView(g.arena, g.world, 'full')), expected)
    assert.deepEqual(pops(fieldView(g.arena, g.world, 1)), inside ? [] : expected)
    assert.equal(
      g.view(1).units.some((u) => u.id === a.id),
      !inside,
    )
  }
})

test('offline stickers are immediate and leave steering, ability cooldown and recall intact', () => {
  const s = new LocalSession({ mode: 'duel', players: [blue, red] })
  const me = () => s.frame.roster.find((u) => u.id === s.id)!
  for (let i = 0; i < openingGate('duel') / STEP; i++) s.advance(STEP)
  const start = me().x
  s.input({ move: { x: 1, z: 0 } })
  s.input({ action: { type: 'skill', slot: 0, aim: { x: 1, z: 0 } } })
  const cd = me().cd[0]
  assert(cd > 0)
  s.input({ sticker: 'grin' })
  assert.deepEqual(pops(s.frame), [[s.id, 'grin']])
  assert.equal(me().cd[0], cd)
  for (let i = 0; i < 51; i++) s.advance(STEP)
  assert(me().x > start + 6)
  s.input({ action: { type: 'recall' } })
  const recall = me().recallUntil
  assert(recall > s.frame.time)
  s.input({ sticker: 'gg' })
  s.advance(0.1)
  assert.equal(me().recallUntil, recall)
  assert.deepEqual(pops(s.frame), [[s.id, 'gg']])
  s.dispose()
})

test('stickers slide into a fixed screen margin without switching sides or rows', () => {
  const screen = { width: 568, height: 320 }
  const box = { x: 0, y: 0 }
  const place = (x: number, y: number) => placeSticker({ x, y }, 42, screen, 46, box)
  for (let i = 0; i <= 1136; i++) {
    const x = i / 2
    const y = 86 + i / 8
    const prevX = box.x,
      prevY = box.y
    assert(place(x, y))
    assert.equal(box.x, Math.min(521, Math.max(5, x - 21)))
    assert.equal(box.y, Math.max(51, y - 88))
    if (i) {
      assert(Math.abs(box.x - prevX) <= 0.5)
      assert(Math.abs(box.y - prevY) <= 0.125)
    }
  }
  assert(place(0, 0))
  assert.deepEqual(box, { x: 5, y: 51 })
  assert(place(568, 320))
  assert.deepEqual(box, { x: 521, y: 232 })
  for (const [x, y] of [
    [-1, 90],
    [569, 20],
    [0, -1],
    [0, 321],
    [NaN, 10],
  ])
    assert(!place(x, y))
  assert(!placeSticker({ x: 10, y: 10 }, 42, { width: 50, height: 90 }, 46, box))
})

function bubbleFixture() {
  const g = match()
  const hero = g.world.roster[0]
  g.input(hero.id, { sticker: 'gg' })
  // The label has its own interpolated pose. Raw simulation and event
  // coordinates must never be substituted for it.
  const label: Label = { u: hero, x: 192, z: 240, height: 28 }
  const battle = {
    surface: { width: 568, height: 320 },
    screen(at: Label, height: number, out: { x: number; y: number }) {
      out.x = at.x
      out.y = at.z - height
      return out
    },
  } as unknown as Battle
  const bubbles = new StickerBubbles()
  bubbles['images'].set('gg', { naturalWidth: 192 } as HTMLImageElement)
  const drawn: { x: number; y: number; alpha: number; scale: number; tail: number }[] = []
  let x = 0,
    y = 0,
    scale = 0,
    tail = 0
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    beginPath() {},
    arc() {},
    moveTo() {},
    stroke() {},
    fill() {},
    translate(cx: number, cy: number) {
      x = cx
      y = cy
    },
    scale(s: number) {
      scale = s
    },
    lineTo(dx: number, dy: number) {
      if (dy > 21) tail = dx
    },
    drawImage() {
      drawn.push({ x, y, scale, tail, alpha: this.globalAlpha })
    },
  }
  function draw(labels: Label[], time = 1, remaining = Infinity) {
    drawn.length = 0
    bubbles.draw(ctx as unknown as CanvasRenderingContext2D, battle, g.world, labels, time, 36, remaining)
    return drawn.at(0)
  }
  return { hero, label, draw }
}

test('the sticker follows only the moving head through a crowd and never rotates its tail', () => {
  const { draw, label, hero } = bubbleFixture()
  const wave = Array.from({ length: 36 }, (_, i) => ({
    u: unit(100 + i, i % 3 ? 'melee' : 'hero', 1, hero),
    x: 180 + i,
    z: 180,
    height: 30,
  }))
  for (let i = 0; i < 120; i++) {
    label.x += 0.375
    label.z -= 0.125
    label.height += 0.0625
    hero.state.streak = i % 2 ? 0 : 10
    for (const other of wave) other.x += 0.5
    const point = draw(i % 3 ? [...wave, label] : [label], 0.3 + i / 64)!
    assert.equal(point.x, label.x)
    assert.equal(point.y, label.z - label.height - 36 - 9 - 21)
    assert.equal(point.tail, 0)
    assert.equal(point.scale, 1)
  }
  label.x = 1
  assert(draw([label])!.tail < 0)
  label.x = 567
  assert(draw([label])!.tail > 0)
})

test('a live sticker pops and fades, but never outlives sight of the matching actor', () => {
  const { hero, label, draw } = bubbleFixture()
  const first = draw([label], 0)!
  const settled = draw([label], 1)!
  assert(first.scale > 0 && first.scale < settled.scale)
  assert.equal(first.y, settled.y)
  assert.equal(settled.alpha, 1)
  for (const alpha of [draw([label], STICKER_DURATION - 0.1)!.alpha, draw([label], 1, 0.1)!.alpha]) {
    assert(alpha > 0 && alpha < 1)
  }
  assert.equal(draw([label], STICKER_DURATION), undefined)
  assert.equal(draw([]), undefined)
  for (const patch of [{ team: 1 }, { hp: 0 }, { kind: 'clone' }, { x: -1, z: -1 }] as const) {
    assert.equal(draw([{ ...label, u: { ...hero, ...patch } }]), undefined)
  }
  assert.deepEqual(draw([label]), settled)
  hero.buffs.untargetable = { until: 2, source: hero.id, value: 1 }
  hero.hero = 'fish'
  assert.equal(draw([label]), undefined)
  hero.hero = 'veil'
  hero.lastSlot = 2
  assert.equal(draw([label]), undefined)
})
