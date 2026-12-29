// Observe the real room scheduler with two players and eight bots. The
// deadline trace ends at entry to Rooms.update, before simulation and I/O.
// The host diagnostic windows also measure timer wakes and snapshot work.
// Unit tests use a virtual clock to avoid machine-specific timing limits.
import assert from 'node:assert/strict'
import { Rooms } from '../server/rooms.ts'
import { roomTimer } from '../server/timer.ts'
import { Game } from '../src/sim/game.ts'
import { decodeReply } from '../src/net/protocol.ts'

const ticks = Number(process.argv[2] ?? 240)
assert(Number.isInteger(ticks) && ticks >= 20 && ticks <= 2400, 'Use 20–2400 ticks')
const rooms = new Rooms((opts) => new Game({ ...opts, seed: 93 }))
let packets = 0
const peer = () => ({
  send(data) {
    if (decodeReply(data).type === 'delta') packets++
  },
  buffered: () => 0,
  close() {
    throw Error('Unplanned disconnect')
  },
})
const blue = peer(),
  red = peer()
const pick = { hero: 'frog', team: 0, lane: 'mid', name: 'A', spell: 'flash' }
const command = (actor, input, at = performance.now()) =>
  assert.equal(rooms.handle(actor, input, at), undefined)
command(blue, { type: 'create', mode: 'classic', pick })
const code = rooms.directory()[0].code
command(red, { type: 'join', code, pick: { ...pick, team: 1, hero: 'fish', name: 'B' } })
command(red, { type: 'ready', ready: true })
const started = performance.now()
command(blue, { type: 'start' }, started)
const offsets = []
let due = started + 50,
  timer,
  watchdog
try {
  await new Promise((resolve, reject) => {
    watchdog = setTimeout(() => reject(Error('Host did not reach the requested tick')), 5000 + ticks * 50)
    timer = roomTimer((now) => {
      const ready = now >= due
      if (ready) offsets.push(now - due)
      due = rooms.update(now)
      if (offsets.length >= ticks) {
        resolve()
        return Infinity
      }
      if (ready) {
        const seq = offsets.length
        const move = { x: Math.sin(seq * 0.1), z: Math.cos(seq * 0.1) }
        for (const p of [blue, red]) command(p, { type: 'input', seq, input: { move } })
      }
      return due
    })
    timer.refresh()
  })
} finally {
  clearTimeout(watchdog)
  timer?.close()
}
assert(packets >= ticks * 2)
offsets.sort((a, b) => a - b)
const p = (n) => Number(offsets[Math.ceil(ticks * n) - 1].toFixed(3))
console.log(
  JSON.stringify({
    node: process.version,
    ticks,
    packets,
    periodMs: 50,
    medianMs: p(0.5),
    p95Ms: p(0.95),
    p99Ms: p(0.99),
    maxMs: p(1),
    over2Ms: offsets.filter((n) => n > 2).length,
    diagnostics: { ...rooms.diagnostics(), ...timer.diagnostics() },
  }),
)
