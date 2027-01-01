import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { roomCode } from '../../src/room-code.ts'
import { VERSION, decodeReply, encodeCommand, expand } from '../../src/net/protocol.ts'

class ScenarioError extends Error {}

export function check(ok, reason) {
  if (!ok) throw new ScenarioError(reason)
}

// Keep processing every peer while the caller awaits deployment or allocation.
export function session(origin, mode) {
  const peers = []
  let failure
  function health() {
    if (failure) throw failure
    for (const p of peers) {
      if (!p.done && p.frame) check(performance.now() - p.last < 5000, p.role + ' stalled')
    }
  }
  async function until(test, label, timeout = 10000) {
    const end = performance.now() + timeout
    for (;;) {
      health()
      if (test()) return
      check(performance.now() < end, 'Timeout waiting for ' + label)
      await sleep(20)
    }
  }
  async function connect(role, code) {
    const tv = role === 'TV'
    const url = new URL('/ws', origin)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set(code ? 'room' : 'create', code ?? '1')
    const ws = new WebSocket(url, { origin, handshakeTimeout: 8000 })
    const p = {
      role,
      code,
      ack: 0,
      maxGapMs: 0,
      send(type, fields = {}) {
        check(ws.readyState === WebSocket.OPEN, role + ' unavailable')
        ws.send(encodeCommand({ type, ...fields }))
      },
      async close(drop = false) {
        if (p.done) return
        p.done = true
        if (drop || ws.readyState !== WebSocket.OPEN) return ws.terminate()
        ws.send(encodeCommand({ type: 'leave' }))
        ws.close()
        await new Promise((resolve) => {
          const timer = setTimeout(() => {
            ws.terminate()
            resolve()
          }, 1200)
          ws.once('close', () => {
            clearTimeout(timer)
            resolve()
          })
        })
      },
    }
    peers.push(p)
    function fail(reason) {
      if (!p.done) failure ??= new Error(role + ' ' + reason)
    }
    ws.on('error', () => fail('socket error'))
    ws.on('close', () => fail('unexpected close'))
    ws.on('message', (bytes, binary) => {
      if (p.done || failure) return
      let msg
      try {
        const packet = binary ? bytes : bytes.toString()
        msg = decodeReply(packet)
        // The decoder silently drops malformed grants. Even those must stay off player sockets.
        if (!binary && JSON.parse(packet).ttsToken != null && !msg.ttsToken) return fail('invalid grant')
      } catch {
        return fail('invalid v19 reply')
      }
      try {
        check(msg.type !== 'error' && msg.type !== 'kicked', 'command rejected')
        if (msg.ttsToken !== undefined) {
          check(
            tv &&
              p.subscribed &&
              msg.type === 'hello' &&
              typeof msg.ttsToken === 'string' &&
              msg.ttsToken.length === 32,
            'invalid speech grant',
          )
          p.granted = true
        }
        check(!tv || (!msg.token && !msg.key), 'seat credentials on TV')
        check(tv || !msg.booth, 'booth on player socket')
        if (msg.type === 'pong') p.pong = msg.nonce
        if (msg.type === 'room' || msg.type === 'watch') {
          check(tv === (msg.type === 'watch'), 'wrong recipient')
          if (tv) check(msg.delay === 10 && !msg.auto && !msg.room?.aram, 'invalid subscription')
          const room = msg.room
          check(room && roomCode(room.code) && room.mode === mode, 'invalid room')
          p.code ??= room.code
          check(room.code === p.code && (!p.round || room.round === p.round), 'room changed')
          if (room.phase === 'match') p.round = room.round
          if (!tv) {
            check(!p.key || p.key === msg.key, 'seat changed')
            p.key = msg.key
            p.token ??= msg.token
          }
          p.room = room
        }
        if (!['frame', 'delta', 'broadcast', 'broadcast-delta'].includes(msg.type)) return
        check(tv === msg.type.startsWith('broadcast'), 'wrong frame audience')
        if (tv) {
          check(msg.code === p.code, 'broadcast changed room')
          if (msg.timeline)
            check(
              msg.timeline.gold.every((g) => g.time <= msg.frame.time),
              'future replay',
            )
        } else {
          check(Number.isSafeInteger(msg.ack) && msg.ack >= p.ack, 'invalid acknowledgement')
          p.ack = msg.ack
          if (msg.frame) {
            p.id ??= msg.id
            check(p.id === msg.id, 'actor changed')
          }
        }
        const now = performance.now()
        if (p.frame) {
          const tick = (msg.frame ?? msg.delta).tick
          check(
            tick > p.frame.tick && (!msg.delta || tick - p.frame.tick <= (tv ? 2 : 1)),
            'tick discontinuity',
          )
          p.maxGapMs = Math.max(p.maxGapMs, Math.round(now - p.last))
          check(now - p.last < 5000, 'frame gap')
        }
        p.first ??= now
        p.last = now
        p.frame = msg.frame ?? expand(p.frame, msg.delta)
        check(p.frame.mode === mode, 'mode changed')
        if (tv)
          check(
            p.frame.roster.every(
              (u) => !u.build.length && !u.runes.length && !u.offer && u.rerolls === undefined && !u.recap,
            ),
            'private replay data',
          )
      } catch (error) {
        fail(error instanceof ScenarioError ? error.message : 'invalid reply state')
      }
    })
    await until(() => ws.readyState === WebSocket.OPEN, role + ' handshake')
    return p
  }
  check(VERSION === 19, 'Expected protocol 19')
  return { connect, until, health, close: () => Promise.allSettled(peers.map((p) => p.close())) }
}
