// Two touch browsers, actual room protocol, and a test-owned engine. Trigger
// the lethal hit and crystal destruction on real simulation ticks. Neither
// the browser build nor the network host exposes a test command.
import { strict as assert } from 'node:assert'
import { setTimeout as pause } from 'node:timers/promises'
import { resolve } from 'node:path'
import { createHost } from '../server/http.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { decodeReply, expand } from '../src/net/protocol.ts'

if (process.env.SITE || process.env.ROOM_SERVER) throw Error('Party test must run on loopback')
const mobile = process.env.MOBILE_WEBKIT === '1'
const games = []
const tick = {}
function makeHost() {
  return createHost(
    resolve('dist'),
    (options) => {
      const g = new Game({ ...options, seed: 121 })
      const step = g.step.bind(g)
      g.step = () => {
        step()
        const event = tick.next
        tick.next = undefined
        event?.(g)
      }
      games.push({ g, options })
      return g
    },
    new Set(itemList.map((i) => i.id)),
  )
}

// A slow software renderer can outlive a no-input Duel. Keep ordinary
// shopping, timers and snapshots running throughout the device sweep.
export function holdDuel(g) {
  for (const p of g.world.roster) if (p.bot) g.setBot(p.id, false)
  const advance = g.step
  g.step = () => {
    for (const u of g.world.units)
      if (u.kind === 'tower' || u.kind === 'crystal') u.hp = u.stats.hp
    advance()
  }
}

async function until(ok, why, seconds = 15) {
  const end = Date.now() + seconds * 1000
  while (!ok()) {
    assert.ok(Date.now() < end, why)
    await pause(50)
  }
}
function watchSeat(page) {
  const s = { page, sockets: 0, issues: [], pongs: 0, rounds: [] }
  page.on('websocket', (socket) => {
    s.sockets++
    socket.on('framereceived', ({ payload }) => {
      const msg = decodeReply(payload)
      switch (msg.type) {
        case 'room':
          s.room = msg.room
          s.key = msg.key
          break
        case 'pong':
          s.pongs++
          break
        case 'error':
          s.issues.push(msg.code)
          break
        case 'frame':
          s.ack = msg.ack
          s.id = msg.id
          s.frame = msg.frame
          s.rounds.push([msg.ack, msg.frame.tick])
          break
        case 'delta':
          s.ack = msg.ack
          s.frame = expand(s.frame, msg.delta)
          break
      }
    })
  })
  return s
}
const button = '.ml-foot .ml-gold:enabled'
const tap = async (p, selector) => p.locator(selector).first().tap()
const unique = (room) => new Set(room.members.map((m) => m.key))

export { button, games, makeHost, mobile, tap, tick, unique, until, watchSeat }
