import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Audience } from '../server/audience.ts'
import type { Peer } from '../server/rooms.ts'
import type { Room } from '../src/net/api.ts'
import { decodeReply, type Reply } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import type { PickConfig } from '../src/sim/types.ts'

const code = '0037'
const pick: PickConfig = {
  hero: 'frog',
  team: 0,
  lane: 'mid',
  spell: 'flash',
  name: 'Milk',
  build: ['knife'],
  runes: ['force'],
}
function room(round: number, phase: Room['phase']): Room {
  return {
    code,
    round,
    phase,
    mode: 'duel',
    host: 'A',
    banned: [],
    members: [{ ...pick, key: 'A', connected: true, ready: true }],
  }
}

function watch(audience: Audience, now: number, pin?: string, delay: 0 | 10 = 10) {
  const replies: Reply[] = []
  let blocked = false
  const peer: Peer = {
    send: (data) => replies.push(decodeReply(data)),
    buffered: () => (blocked ? 250_000 : 0),
    close() {},
  }
  assert.equal(audience.watch(peer, { type: 'spectate', code: pin, delay }, now), undefined)
  return { peer, replies, block: (value: boolean) => (blocked = value) }
}

function match(audience: Audience, round: number, start: number) {
  const game = new Game({ mode: 'duel', players: [pick] })
  const w = game.world
  audience.publish(room(round, 'match'))
  function capture(tick: number, event?: 'kill' | 'end') {
    w.tick = tick
    w.time = tick / 20
    if (event === 'end') w.winner = 0
    if (event) game.event(event, w.roster[0], w.roster[1])
    audience.capture(code, w, start + tick * 50)
  }
  capture(0)
  return { w, capture }
}

test('delayed pinned and auto viewers finish the old round before rebasing on a fast rematch', () => {
  const audience = new Audience()
  const first = match(audience, 1, 0)
  const viewers = [watch(audience, 0, code), watch(audience, 0)]
  first.w.kills = [9, 1]
  first.capture(2)
  first.capture(4)
  first.capture(202)
  first.capture(203, 'end')
  const end = 10_150
  audience.update(end)
  assert.equal(audience.next(end), Infinity) // Rooms still owns the normal tail
  audience.publish(room(2, 'lobby'))
  const second = match(audience, 2, end)
  audience.update(end)
  assert.equal(audience.next(end), end + 50)
  const fresh = watch(audience, end, code)
  const current = fresh.replies.at(-1)
  assert(current?.type === 'watch' && current.room?.round === 2)
  audience.update(end + 50)
  for (const { replies } of viewers) {
    assert.equal(replies.length, 3)
    const [channel, base, patch] = replies.splice(0)
    assert(channel.type === 'watch' && channel.room?.round === 1)
    assert(!JSON.stringify(channel).match(/build|runes/))
    assert(base.type === 'broadcast' && base.frame.tick === 2)
    assert(base.frame.units.concat(base.frame.roster).every((u) => !u.build.length && !u.runes.length))
    assert(patch.type === 'broadcast-delta' && patch.delta.tick === 4)
  }
  assert.deepEqual(first.w.roster[0].build, pick.build)
  assert.deepEqual(first.w.roster[0].runes, pick.runes)
  second.capture(100, 'kill')
  audience.update(end + 9999)
  assert.equal(audience.next(end + 9999), end + 10_000)
  for (const { replies } of viewers) {
    assert.equal(replies.length, 1)
    const before = replies.shift()
    assert(before?.type === 'broadcast-delta' && before.delta.winner === null)
    assert(!before.add?.events.length)
  }
  audience.update(end + 10_000)
  assert.equal(audience.next(end + 10_000), end + 15_000)
  audience.update(end + 14_999)
  for (const { replies } of viewers) {
    assert.equal(replies.length, 1)
    const terminal = replies.shift()
    assert(terminal?.type === 'broadcast-delta' && terminal.delta.winner === 0)
    assert.deepEqual(terminal.add?.events.map((e) => e.type), ['end'])
  }
  second.w.kills = [4, 7]
  second.capture(300, 'kill')
  // A newer, unrelated match must not pull auto viewers away from this rematch.
  audience.publish({ ...room(1, 'match'), code: '1111' })
  audience.update(end + 15_000)
  for (const { replies } of viewers) {
    const [channel, base] = replies
    assert(channel.type === 'watch' && channel.room?.code === code && channel.room.round === 2)
    assert(base.type === 'broadcast' && base.frame.tick === 100)
    assert.deepEqual(base.frame.kills, [0, 0])
    assert.deepEqual(base.timeline.events.map((e) => [e.id, e.type]), [[1, 'kill']])
    assert.deepEqual(base.timeline.gold.map((g) => g.time), [0, 5])
  }
  assert.equal(audience.next(end + 15_000), Infinity)
})

test('an idle lobby resumes live and blocked delayed viewers five seconds after each terminal packet', () => {
  const audience = new Audience()
  const game = match(audience, 1, 0)
  const live = watch(audience, 0, code, 0)
  const delayed = watch(audience, 0)
  game.capture(1, 'end')
  audience.update(50)
  audience.publish(room(2, 'lobby'))
  audience.update(51)
  assert.equal(audience.next(51), 5050)
  audience.update(5050)
  const lobby = live.replies.at(-1)
  assert(lobby?.type === 'watch' && lobby.room?.round === 2 && lobby.room.phase === 'lobby')
  assert.equal(audience.next(5050), 10_000)
  delayed.block(true)
  audience.update(10_050)
  assert.equal(delayed.replies.length, 1)
  delayed.block(false)
  audience.update(12_000)
  const final = delayed.replies.at(-1)
  assert(final?.type === 'broadcast' && final.frame.winner === 0)
  assert.equal(audience.next(12_000), 17_000)
  audience.update(17_000)
  const follow = delayed.replies.at(-1)
  assert(follow?.type === 'watch' && follow.room?.round === 2)
  assert.equal(audience.next(17_000), Infinity)
})

test('leaving or closing the replacement lobby releases old tapes without losing a pending final', () => {
  const audience = new Audience()
  const game = match(audience, 1, 0)
  const pin = watch(audience, 0, code)
  const auto = watch(audience, 0)
  game.capture(1, 'end')
  audience.publish(room(2, 'lobby'))
  audience.remove(code)
  audience.leave(auto.peer)
  audience.update(10_050)
  const final = pin.replies.at(-1)
  assert(final?.type === 'broadcast' && final.frame.winner === 0)
  assert.equal(auto.replies.length, 1)
  audience.update(15_050)
  assert.equal(audience.has(pin.peer), false)
  assert.equal(audience.watching(code), false)
  assert.equal(audience.next(15_050), Infinity)
})

test('fractional timer deadlines release the last packet and the report on the scheduled wake', () => {
  // Subtracting these performance.now() timestamps rounds the elapsed duration down.
  for (const [delay, end] of [[10, 6384.1], [0, 3192.3]] as const) {
    const audience = new Audience()
    const first = match(audience, 1, end - 50)
    const tv = watch(audience, end - 50, code, delay)
    first.capture(1, 'end')
    audience.update(end)
    audience.publish(room(2, 'lobby'))
    const terminalAt = end + delay * 1000
    if (delay) {
      audience.update(terminalAt - 1)
      assert.equal(audience.next(terminalAt - 1), terminalAt)
      audience.update(terminalAt)
    }
    const terminal = tv.replies.at(-1)
    assert(terminal?.type === 'broadcast-delta' && terminal.delta.winner === 0)
    const switchAt = audience.next(terminalAt)
    assert.equal(switchAt, terminalAt + 5000)
    audience.update(switchAt)
    const lobby = tv.replies.at(-1)
    assert(lobby?.type === 'watch' && lobby.room?.round === 2)
    assert.equal(audience.next(switchAt), Infinity)
  }
})
