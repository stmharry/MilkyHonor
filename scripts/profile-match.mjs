// Match the room's two team streams and one shared 10 Hz spectator tape.
// Keep packet expansion and digest checks separate from timed measurements.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { Snapshots } from '../server/snapshots.ts'
import { Tape } from '../server/tape.ts'
import { decodeReply, encodeReply, expand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'

const out = process.env.SHOTS || 'test-results/profile'
const { version, revision } = JSON.parse(readFileSync('dist/build.json', 'utf8'))
const ticks = Number(process.env.TICKS || 1200)
const count = Number(process.env.REPS || 5)
const everyTick = process.env.EVERY_TICK === '1'
const seed = 157
const results = {
  version,
  revision,
  seed,
  node: process.version,
  cpu: cpus()[0].model,
  ticks,
  count,
  modes: {},
}
const quantile = (values, q = 0.5) => values.slice().sort((a, b) => a - b)[Math.ceil(values.length * q) - 1]
assert(Number.isInteger(ticks) && ticks >= 100 && ticks <= 2400)
assert(Number.isInteger(count) && count >= 1)
mkdirSync(out, { recursive: true })

function run(mode, verify) {
  const g = new Game({ mode, seed, players: [] })
  const histories = [new Snapshots(), new Snapshots()]
  const receivers = []
  const digest = verify ? createHash('sha256') : null
  const tape = new Tape()
  let tvBase = -1
  const metrics = {
    step: [],
    view: [],
    snapshot: [],
    encode: [],
    expand: [],
    spectator: [],
    total: [],
    bytes: [],
    tvBytes: [],
  }
  for (let i = 0; i <= ticks; i++) {
    const start = performance.now()
    if (i) g.step()
    let time = performance.now()
    if (i) metrics.step.push(time - start)
    if (g.world.tick !== i) throw Error('Early match end at ' + g.world.tick)
    if (i % 2 === 0) {
      tape.capture(g.world, i * 50)
      const packet = tape.packet('1234', tape.last, tvBase)
      if (verify && everyTick) digest.update(JSON.stringify(tape.last.frame))
      tvBase = i
      const done = performance.now()
      if (i) {
        metrics.spectator.push(done - time)
        metrics.tvBytes.push(Buffer.byteLength(packet))
      }
    }
    let clientUs = 0
    for (const team of [0, 1]) {
      time = performance.now()
      const view = g.view(team)
      const viewed = performance.now()
      const history = histories[team]
      const delta = history.update(view)
      const snapped = performance.now()
      const packet = encodeReply(
        i
          ? { type: 'delta', ack: 0, delta }
          : {
              type: 'frame',
              ack: 0,
              frame: history.current,
              id: view.roster.find((u) => u.team === team).id,
            },
      )
      const encoded = performance.now()
      const reply = decodeReply(packet)
      const received = reply.type === 'frame' ? reply.frame : expand(receivers[team], reply.delta)
      receivers[team] = received
      const end = performance.now()
      clientUs += end - encoded
      if (i) {
        metrics.view.push(viewed - time)
        metrics.snapshot.push(snapped - viewed)
        metrics.encode.push(encoded - snapped)
        metrics.bytes.push(Buffer.byteLength(packet))
        metrics.expand.push(end - encoded)
      }
      if (verify && (everyTick || i % 20 === 0)) {
        // Compare JSON values only. Undefined optional fields disappear in transit.
        assert.deepEqual(JSON.parse(JSON.stringify(received)), JSON.parse(JSON.stringify(history.current)))
        if (!team) digest.update(JSON.stringify(g.world))
        digest.update(JSON.stringify(view))
        digest.update(JSON.stringify(history.current))
      }
    }
    if (i) metrics.total.push(performance.now() - start - clientUs)
  }
  if (verify) return digest.digest('hex')
  const timings = {}
  for (const [key, values] of Object.entries(metrics)) {
    const scale = key.endsWith('ytes') ? 1 : 1000
    timings[key] = {
      mean: (scale * values.reduce((n, v) => n + v, 0)) / values.length,
      p50: scale * quantile(values),
      p95: scale * quantile(values, 0.95),
    }
  }
  return timings
}
for (const mode of everyTick ? ['classic', 'aram', 'duel'] : ['classic', 'aram']) {
  const digest = run(mode, true)
  if (everyTick) {
    results.modes[mode] = { digest }
    console.log(mode, digest)
    writeFileSync(join(out, 'equivalence.json'), JSON.stringify(results, null, 2) + '\n')
    continue
  }
  const samples = []
  for (let pass = 0; pass < count; pass++) {
    global.gc?.()
    samples.push(run(mode, false))
  }
  const median = {}
  for (const key of Object.keys(samples[0])) {
    median[key] = Object.fromEntries(
      ['mean', 'p50', 'p95'].map((field) => [field, quantile(samples.map((s) => s[key][field]))]),
    )
  }
  results.modes[mode] = { digest, median, samples }
  console.log(mode, digest, JSON.stringify(median))
  writeFileSync(join(out, 'match.json'), JSON.stringify(results, null, 2) + '\n')
}
