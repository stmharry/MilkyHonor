// Exercise real HTTP, fresh WebSockets, a dropped phone and a spectator on the
// same server. SITE sets the HTTP endpoint. ORIGIN can simulate the Pages app.
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { arenas } from '../src/sim/maps.ts'
import { dist } from '../src/sim/math.ts'
import { FOUNTAIN_RADIUS, openingGate } from '../src/sim/rules.ts'
import { decodeReply, encodeCommand, expand } from '../src/net/protocol.ts'

const host = process.env.SITE ? undefined : (await import('../dist-server/server.mjs')).createGameServer()
const sockets = []
const mode = ['duel', 'aram'].includes(process.env.MODE) ? process.env.MODE : 'classic'
const full = process.env.FULL === '1' && mode !== 'duel'
try {
  if (host) {
    host.server.listen(0, '127.0.0.1')
    await once(host.server, 'listening')
  }
  const site = new URL(process.env.SITE || 'http://127.0.0.1:' + host.server.address().port + '/')
  const url = new URL('/ws', site).href.replace(/^http/, 'ws')
  const errors = []
  const until = async (condition, reason, timeout = 4500) => {
    const end = performance.now() + timeout
    while (!condition()) {
      if (errors.length) throw errors[0]
      if (performance.now() > end) throw Error('Timed out waiting for ' + reason)
      await wait(8)
    }
  }
  const connect = async (viewer = false) => {
    const ws = new WebSocket(url, { origin: process.env.ORIGIN || site.origin, handshakeTimeout: 6000 })
    sockets.push(ws)
    const ticks = new Map()
    let seq = 0
    const c = {
      ws,
      ticks,
      send: (type, payload = {}) =>
        ws.send(encodeCommand({ type, seq: type === 'input' ? ++seq : undefined, ...payload })),
    }
    ws.on('error', (e) => errors.push(e))
    ws.on('message', (bytes, isBinary) => {
      try {
        const msg = decodeReply(isBinary ? bytes : bytes.toString())
        if (msg.type === 'error') throw Error('Server replied ' + msg.code)
        if (msg.type === 'room') {
          assert(!viewer)
          c.key = msg.key
          c.room = msg.room
          if (msg.token) c.token = msg.token
        }
        if (msg.type === 'watch') {
          assert(viewer && msg.delay === 10 && !msg.token)
          c.lobby = msg.room
        }
        const base = viewer ? 'broadcast' : 'frame'
        const patch = viewer ? 'broadcast-delta' : 'delta'
        if (msg.type === base || msg.type === patch) {
          if (!viewer) {
            assert(Number.isSafeInteger(msg.ack) && msg.ack >= (c.ack ?? 0))
            c.ack = msg.ack
            seq = Math.max(seq, c.ack)
            if (msg.delta) {
              assert.equal(msg.delta.tick, c.frame.tick + 1)
              ;(c.bytes ??= []).push(bytes.length)
            }
          }
          if (!c.first) c.first = performance.now()
          if (msg.id) c.id = msg.id
          c.frame = msg.type === base ? msg.frame : expand(c.frame, msg.delta)
          const { tick, kills, roster } = c.frame
          if (c.frame.time < openingGate(mode)) {
            for (const u of roster) {
              if (u.x < 0) continue // The opposing fountain is in fog.
              assert(
                dist(u, arenas[mode].bases[u.team]) <= FOUNTAIN_RADIUS + 0.01,
                'Crossed the opening ring',
              )
              if (u.bot) assert(!u.moving && !u.spellCd && u.cd.every((t) => t === 0), 'Early bot order')
            }
          }
          const score = roster.map((r) => [
            r.id,
            r.level,
            r.score.earned,
            r.score.kills,
            r.score.deaths,
            r.items,
            r.hats,
            r.augments,
          ])
          c.ticks.set(tick, { at: performance.now(), state: [kills, score] })
        }
      } catch (e) {
        errors.push(e)
      }
    })
    await once(ws, 'open')
    return c
  }
  const [a, b, tv] = await Promise.all([connect(), connect(), connect(true)])
  a.send('create', {
    mode,
    pick: {
      team: 0,
      lane: 'mid',
      hero: 'frog',
      spell: 'flash',
      name: 'Session A',
      build: ['axe'],
      runes: ['force'],
    },
  })
  await until(() => a.token, 'room')
  const { code } = a.room
  assert.match(code, /^\d{4}$/)
  tv.send('spectate', { code, delay: 10 })
  b.send('join', {
    code,
    pick: {
      team: 1,
      lane: mode !== 'duel' ? 'roam' : 'mid',
      hero: 'egg',
      spell: 'heal',
      name: 'Session B',
    },
  })
  await until(() => tv.lobby?.members.length === 2 && b.token && a.room.members.length === 2, 'lobby')
  assert(!b.room.members[0].build && !tv.lobby.members[0].runes)
  assert.deepEqual(a.room.members[0].build, ['axe'])
  const data = await (await fetch(new URL('/lan', site), { signal: AbortSignal.timeout(4000) })).json()
  assert(data.rooms.some((r) => r.code === code && r.players === 2 && r.phase === 'lobby'))
  const seats = [a, b]
  if (full) {
    const players = [
      [0, 'clash', 'powder'],
      [0, 'farm', 'rabbit'],
      [0, 'jungle', 'cat'],
      [0, 'roam', 'bottle'],
      [1, 'clash', 'bean'],
      [1, 'mid', 'tea'],
      [1, 'farm', 'fish'],
      [1, 'jungle', 'dog'],
    ]
    const others = await Promise.all(players.map(() => connect()))
    for (const [index, [team, lane, hero]] of players.entries()) {
      others[index].send('join', {
        code,
        pick: { team, lane, hero, spell: lane === 'jungle' ? 'smite' : 'flash', name: 'LAN ' + index },
      })
    }
    seats.push(...others)
    await until(() => seats.every((p) => p.token && p.room.members.length === 10), 'ten players')
    assert.equal(new Set(a.room.members.map((m) => m.team + '|' + m.lane)).size, 10)
    assert.equal(new Set(seats.map((p) => p.token)).size, 10)
  }
  for (const guest of seats.slice(1)) guest.send('ready', { ready: true })
  await until(() => a.room.members.slice(1).every((m) => m.ready), 'all guests ready')
  if (mode === 'aram') {
    a.send('start')
    await until(() => seats.every((p) => p.room.aram), 'deal')
    assert(!tv.lobby.aram)
    const locked = await (await fetch(new URL('/lan', site))).json()
    assert(locked.rooms.find((r) => r.code === code)?.locked, 'deal must lock discovery')
    assert(b.room.members[0].concealed)
    const current = a.room.members[0].hero
    const red = structuredClone(b.room.aram)
    assert.equal(new Set(a.room.aram.hands).size, 5)
    assert.equal(a.room.aram.dice, 2)
    a.send('aram', { current })
    await until(() => a.room.aram?.bench.includes(current), 'rolled')
    assert.equal(a.room.aram.dice, 1)
    assert.deepEqual(b.room.aram, red)
    a.send('aram', { current: a.room.members[0].hero, hero: current })
    await until(() => a.room.members[0].hero === current, 'reclaimed from bench')
    assert.equal(a.room.aram.dice, 1)
    assert.deepEqual(b.room.aram, red)
    assert(!tv.lobby.aram)
    for (const guest of seats.slice(1)) guest.send('ready', { ready: true })
    await until(() => a.room.members.slice(1).every((m) => m.ready), 'all guests ready with deal')
  }
  const start = performance.now()
  a.send('start')
  await until(() => seats.every((p) => p.frame), 'initial frames')
  assert.equal(a.frame.roster.filter((r) => r.bot).length, (mode === 'duel' ? 2 : 10) - seats.length)
  assert.equal(new Set(seats.map((p) => p.id)).size, seats.length)
  const extra = mode === 'aram' ? 3 : 0
  const earned = new Map()
  const checkLoadouts = (client) => {
    for (const hero of client.frame.roster) {
      if (mode !== 'aram') {
        assert.equal(hero.hats, undefined)
        assert.equal(hero.augments, undefined)
        assert.equal(hero.offer, undefined)
        assert.equal(hero.rerolls, undefined)
      } else if (earned.has(hero.id)) {
        assert.equal(hero.hats, 1)
        assert.deepEqual(hero.augments, [earned.get(hero.id)])
        assert.equal(hero.offer, undefined)
        const self = client.frame.roster.find((u) => u.id === client.id)
        assert.equal(hero.rerolls, self?.team === hero.team ? 1 : undefined)
      }
    }
  }
  if (mode === 'aram') {
    const initial = new Map()
    for (const seat of seats) {
      const me = seat.frame.roster.find((p) => p.id === seat.id)
      assert.equal(me.offer.level, 3)
      assert.equal(me.offer.until, 0)
      assert.equal(me.offer.choices.length, 3)
      assert.equal(me.rerolls, 2)
      assert(seat.frame.roster.every((p) => p.team === me.team || (!p.offer && p.rerolls === undefined)))
      initial.set(me.id, me.offer.choices)
      seat.send('input', { input: { action: { type: 'reroll', level: 3, roll: 0 } } })
    }
    await until(() => seats.every((p) => p.frame.roster.find((u) => u.id === p.id).offer?.roll === 1), 'new hands')
    for (const [i, seat] of seats.entries()) {
      const me = seat.frame.roster.find((p) => p.id === seat.id)
      assert.equal(me.rerolls, 1)
      assert.equal(new Set([...initial.get(me.id), ...me.offer.choices]).size, 6)
      const slot = i % 3
      earned.set(seat.id, me.offer.choices[slot])
      seat.send('input', { input: { action: { type: 'augment', level: 3, roll: 1, slot } } })
      seat.send('input', { input: { action: { type: 'buy', item: 'cappa' } } })
    }
  }
  for (const guest of seats.slice(1)) {
    guest.send('input', { input: { action: { type: 'buy', item: 'knife' } } })
  }
  assert.equal(a.frame.roster.find((r) => r.id === b.id).x, -1)
  const blue = () => a.frame.units.find((r) => r.id === a.id)
  const x = blue().x
  a.send('input', { input: { move: { x: 1, z: 0 }, action: { type: 'buy', item: 'knife' } } })
  await until(() => blue().x > x + 0.5 && blue().items.includes('knife'), 'movement and purchase')
  assert(a.frame.time < openingGate(mode), 'Starter purchase missed the opening window')
  await until(() => a.frame.time >= openingGate(mode), 'opening gate', openingGate(mode) * 1000 + 4500)
  assert(dist(blue(), arenas[mode].bases[0]) > FOUNTAIN_RADIUS, 'Held stick did not carry through release')
  a.send('input', { input: { move: { x: 0, z: 0 } } })
  await until(() => a.ack === 2 + extra && seats.every((p) => p.frame.time >= openingGate(mode)), 'clock')
  seats.forEach(checkLoadouts)
  for (const seat of seats) assert(seat.frame.roster.find((r) => r.id === seat.id).items.includes('knife'))
  assert.equal(a.ack, 2 + extra)
  assert.equal(b.ack, 1 + extra)
  assert.equal(a.ws.extensions, '')
  const skew = []
  for (const [tick, one] of a.ticks) {
    const same = seats.map((p) => p.ticks.get(tick))
    if (!same.every(Boolean)) continue
    for (const record of same) assert.deepEqual(record.state, one.state)
    const times = same.map((p) => p.at)
    skew.push(Math.max(...times) - Math.min(...times))
  }
  assert(skew.length >= 12)
  b.ws.terminate()
  await until(() => a.room.members[1].connected === false, 'bot substitution')
  const c = await connect()
  c.send('resume', { code, token: b.token })
  await until(() => c.frame && a.room.members[1].connected, 'rejoined seat')
  assert.equal(c.id, b.id)
  assert.equal(c.key, b.key)
  assert.equal(c.frame.roster.find((r) => r.id === b.id).bot, false)
  checkLoadouts(c)
  await until(() => tv.first, 'delayed frame', 14500)
  const delay = tv.first - start
  assert(delay >= 9910, 'Early spectator feed')
  assert.equal(tv.frame.roster.filter((r) => r.x >= 0).length, mode === 'duel' ? 2 : 10)
  await until(() => tv.frame.tick >= 10 && tv.frame.roster.every((u) =>
    !earned.has(u.id) || u.hats === 1), 'delayed motion and purchases')
  checkLoadouts(tv)
  if (earned.size) console.log(earned.size, 'redraws, augment choices and hats match across both teams, resume and delayed TV')
  assert(tv.frame.tick <= a.frame.tick - 196)
  assert.deepEqual(errors, [])
  const middle = (arr) => arr.sort((a, b) => a - b)[Math.floor(arr.length / 2)]
  const updates = [...a.ticks.values()].map((v) => v.at)
  const median = middle(a.bytes)
  const interval = middle(updates.slice(1).map((t, i) => t - updates[i]))
  assert(a.ticks.size >= 200)
  assert(median < 2500, `median packet ${median} exceeds target`)
  if (host) {
    const report = host.diagnostics()
    for (const key of ['tickLateMs', 'snapshotMs', 'eventLoopDelayMs', 'backlogBytes']) {
      const { samples, p50, p95, max } = report[key]
      assert(samples > 0 && samples <= 128)
      assert(0 <= p50 && p50 <= p95 && p95 <= max && Number.isFinite(max))
    }
    console.log('Room diagnostics', JSON.stringify(report))
  }
  console.log(
    site.origin,
    mode,
    seats.length,
    'players,',
    skew.length,
    'scoreboards and purchases agreed, max arrival skew',
    Math.max(...skew).toFixed(1) + 'ms, resume passed, first spectator frame',
    Math.round(delay) + 'ms, player medians',
    median + 'B,',
    interval.toFixed(1) + 'ms',
  )
} finally {
  for (const ws of [...sockets].reverse())
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encodeCommand({ type: 'leave' }))
      ws.close()
    }
  await host?.close()
}
