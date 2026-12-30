import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldView } from '../src/broadcast/heat.ts'
import { Game, LocalSession, STEP } from '../src/sim/game.ts'
import { openingGate } from '../src/sim/rules.ts'
import { STICKER_COOLDOWN, stickerIds } from '../src/sim/stickers.ts'
import type { Frame, PickConfig } from '../src/sim/types.ts'
import { stickerArt } from '../src/ui/sticker-art.ts'
import { stickerName } from '../src/ui/sticker-words.ts'
import { placeSticker } from '../src/view/stickers.ts'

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

test('bubble placement leaves the phone score, hero plate and another sticker clear', () => {
  const screen = { width: 568, height: 320 }
  const plate = { x: 200, y: 118, w: 100, h: 29 }
  const out = () => ({ x: 0, y: 0, w: 0, h: 0 })
  const a = out(),
    b = out()
  assert(placeSticker({ x: 250, y: 118 }, 42, screen, [plate], a))
  assert(a.y >= 51 && a.y + a.h < plate.y)
  assert(placeSticker({ x: 254, y: 118 }, 42, screen, [plate, a], b))
  assert(a.x + a.w <= b.x || b.x + b.w <= a.x)
  assert(!placeSticker({ x: -3, y: 118 }, 42, screen, [], b))
})
