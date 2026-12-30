// WebSocket application payloads. No framing, transport compression or TLS.
// The player trace and the input trace are independent so steering never
// changes the simulation, vision, score or number of events being compared.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { Game } from '../src/sim/game.ts'
import { Snapshots } from '../server/snapshots.ts'
import { deltaBody, withAck } from '../src/net/binary.ts'
import { VERSION, encodeCommand, encodeReply } from '../src/net/protocol.ts'
import { TurnStream } from '../src/net/turns.ts'

const seconds = 120
const seed = 157
const hz = 20
const ticks = seconds * hz
const frequency = 25
const q = (sorted, fraction) => sorted[Math.floor(sorted.length * fraction)]
const round = (n) => Math.round(n * 1000) / 1000
const bySize = (a, b) => a - b

// One 40 ms sample per step (longer than the v17 coalescing window).
// Each second starts with a held heading, followed by a turning sweep
// and a release. Replace the middle sample with a targeted attack or cast.
function inputTrace(binary) {
  let seq = 0
  let packets = 0
  let bytes = 0
  let moves = 0
  let actions = 0
  let pings = 0
  const sizes = []
  const ack = [0]
  function send(command) {
    const packet = binary ? encodeCommand(command) : JSON.stringify({ ...command, v: 17 })
    const n = Buffer.byteLength(packet)
    if (command.type === 'ping') pings++
    else {
      sizes.push(n)
      if (command.input.action) actions++
      else moves++
    }
    bytes += n
    packets++
  }
  const turns = new TurnStream((input, id) => send({ type: 'input', seq: id, input }), {
    apply: (_, id) => {
      seq = id
    },
    discard: () => assert.fail('40 ms samples should not be held'),
  })
  let i = 0
  for (let tick = 1; tick <= ticks; tick++) {
    while (i * hz < tick * frequency) {
      const j = i % frequency
      const second = Math.floor(i / frequency)
      const angle = second * 1.73 + Math.max(0, j - 8) * 0.108
      const move = j === frequency - 1 ? { x: 0, z: 0 } : { x: Math.cos(angle), z: Math.sin(angle) }
      const input =
        j !== 12
          ? { move }
          : second % 3
            ? { action: { type: 'attack', target: 6 } }
            : { action: { type: 'skill', slot: second % 2, aim: { x: 40.23, z: 38.92 } } }
      if (binary) turns.input(input, seq + 1, i / frequency)
      else send({ type: 'input', seq: ++seq, input })
      i++
    }
    if (tick % (2 * hz) === 0) send({ type: 'ping', nonce: tick / (2 * hz) })
    ack.push(seq)
  }
  sizes.sort(bySize)
  assert.equal(moves + actions, seq)
  assert.equal(actions, seconds)
  assert.equal(i, frequency * seconds)
  return {
    ack,
    inbound: {
      samples: i,
      packets,
      moves,
      actions,
      pings,
      bytes,
      inputMedian: q(sizes, 0.5),
      inputP95: q(sizes, 0.95),
      bytesPerPlayerSecond: round(bytes / seconds),
    },
  }
}

function measure(Simulation, History, encode, binary) {
  const { ack, inbound } = inputTrace(binary)
  const game = new Simulation({ mode: 'classic', players: [], seed })
  const histories = [new History(), new History()]
  const deltas = []
  const frames = []
  let bytes = 0
  let advancing = 0
  for (let tick = 0; tick <= ticks; tick++) {
    if (tick) game.step()
    assert.equal(game.world.tick, tick, 'Fixture ended early')
    for (const team of [0, 1]) {
      const history = histories[team]
      const delta = history.update(game.view(team))
      if (!tick) continue
      assert.equal(delta.base, tick - 1)
      // Fixed ACK reproduces the published v17 comparison. Also price
      // the exact same team body with a changing sequence on every tick.
      const body = binary && deltaBody(delta)
      const packet = (n) => (binary ? withAck(body, n) : encode({ type: 'delta', ack: n, delta }))
      const n = Buffer.byteLength(packet(0))
      deltas.push(n)
      bytes += n
      advancing += Buffer.byteLength(packet(ack[tick]))
      if (tick % 100 === 0) {
        const frame = history.current
        const id = frame.roster.find((u) => u.team === team).id
        frames.push(Buffer.byteLength(encode({ type: 'frame', frame, id, ack: 0 })))
      }
    }
  }
  assert.equal(deltas.length, 2 * ticks)
  deltas.sort(bySize)
  frames.sort(bySize)
  return {
    hz,
    packets: deltas.length,
    skipped: 2 * ticks - deltas.length,
    median: q(deltas, 0.5),
    p95: q(deltas, 0.95),
    fullMedian: q(frames, 0.5),
    fullP95: q(frames, 0.95),
    bytes,
    bytesPerPlayerSecond: round(bytes / (2 * seconds)),
    advancingAckBytesPerPlayerSecond: round(advancing / (2 * seconds)),
    inbound,
  }
}

// By default use the original published v2.16.2 numbers. Supply an
// extracted v2.16.2 source directory to measure both actual encoders.
let reference = {
  source: 'recorded v2.16.2',
  hz: 20,
  packets: 4800,
  median: 1686,
  p95: 2796,
  fullMedian: 29895,
  fullP95: 35390,
  bytes: 8127150,
  skipped: 0,
  bytesPerPlayerSecond: 33863.125,
  advancingAckBytesPerPlayerSecond: 33915.75,
  inbound: inputTrace(false).inbound,
}
if (process.argv[2]) {
  const legacy = (path) => import(pathToFileURL(resolve(process.argv[2], path)))
  const { VERSION: old, encodeReply: encode } = await legacy('src/net/protocol.ts')
  assert.equal(old, 17)
  const { Game: Simulation } = await legacy('src/sim/game.ts')
  const { Snapshots: History } = await legacy('server/snapshots.ts')
  reference = { source: 'measured v17', ...measure(Simulation, History, encode, false) }
}
const current = { version: VERSION, ...measure(Game, Snapshots, encodeReply, true) }
const reduction = {
  outbound: round(reference.bytesPerPlayerSecond / current.bytesPerPlayerSecond),
  inbound: round(reference.inbound.bytesPerPlayerSecond / current.inbound.bytesPerPlayerSecond),
}
console.log(
  JSON.stringify({ mode: 'classic', seed, seconds, inputHz: frequency, reference, current, reduction }, null, 2),
)
assert(current.bytesPerPlayerSecond <= 1500 && current.advancingAckBytesPerPlayerSecond <= 1500)
assert(current.inbound.bytesPerPlayerSecond <= 150)
assert(reduction.inbound >= 8)
