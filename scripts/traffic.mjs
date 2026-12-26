// Compare application payloads on the same deterministic match. These are
// UTF-8 JSON bytes, before WebSocket/TCP framing or any transport compression.
import { pathToFileURL } from 'node:url'
import { Game } from '../src/sim/game.ts'
import { Snapshots } from '../server/snapshots.ts'
import { encodeReply } from '../src/net/protocol.ts'

const seconds = 120
const seed = 157
const game = new Game({ mode: 'classic', players: [], seed })
const streams = [{ name: 'current', interval: 1, Snapshot: Snapshots }]
// Optional path to the unmodified v0.5.1 server/snapshots.ts module.
if (process.argv[2]) {
  const old = await import(pathToFileURL(process.argv[2]).href)
  streams.unshift({ name: 'v0.5.1', interval: 2, Snapshot: old.Snapshots })
}
const measurements = streams.map(({ name, interval, Snapshot }) => ({
  name,
  interval,
  history: [new Snapshot(), new Snapshot()],
  deltas: [],
  frames: [],
}))
for (let tick = 0; tick <= seconds * 20; tick++) {
  if (tick) game.step()
  if (game.world.winner !== null) throw Error('Fixture ended early')
  for (const team of [0, 1]) {
    const view = game.view(team)
    for (const s of measurements) {
      if (tick % s.interval) continue
      const history = s.history[team]
      const delta = history.update(view)
      if (!tick) continue
      const old = s.interval === 2
      const packet = old
        ? JSON.stringify({ type: 'delta', delta })
        : encodeReply({ type: 'delta', ack: 0, delta })
      s.deltas.push(Buffer.byteLength(packet))
      if (tick % 100 === 0) {
        const id = view.roster.find((u) => u.team === team).id
        const full = old
          ? JSON.stringify({ type: 'frame', frame: view, id })
          : encodeReply({ type: 'frame', frame: history.current, id, ack: 0 })
        s.frames.push(Buffer.byteLength(full))
      }
    }
  }
}
const q = (values, ratio) => values.sort((a, b) => a - b)[Math.floor(values.length * ratio)]
const results = measurements.map(({ name, interval, deltas, frames }) => ({
  name,
  hz: 20 / interval,
  packets: deltas.length,
  median: q(deltas, 0.5),
  p95: q(deltas, 0.95),
  fullMedian: q(frames, 0.5),
  bytesPerPlayerSecond: Math.round(deltas.reduce((sum, v) => sum + v, 0) / (2 * seconds)),
}))
console.log(JSON.stringify({ mode: 'classic', seed, seconds, results }, null, 2))
