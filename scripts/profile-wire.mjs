// Time only the host side. One process per revision keeps JIT and GC
// samples separate. Use an extracted v2.16.2 tree as the optional argument.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { PerformanceObserver } from 'node:perf_hooks'
import { resolve } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { getHeapStatistics } from 'node:v8'

const moduleAt = (path) =>
  import(process.argv[2] ? pathToFileURL(resolve(process.argv[2], path)) : new URL('../' + path, import.meta.url))
const { Game } = await moduleAt('src/sim/game.ts')
const { Snapshots } = await moduleAt('server/snapshots.ts')
const { Tape } = await moduleAt('server/tape.ts')
const { VERSION } = await moduleAt('src/net/protocol.ts')
assert([17, 18, 19].includes(VERSION))
const wire = VERSION >= 18 ? await moduleAt('src/net/binary.ts') : null
const ticks = Number(process.env.TICKS || 2400)
const reps = Number(process.env.REPS || 3)
assert(Number.isInteger(ticks) && ticks >= 100 && ticks <= 2400)
assert(Number.isInteger(reps) && reps > 0)
assert(global.gc, 'Run with --expose-gc')
const allocated = () => getHeapStatistics().total_allocated_bytes
const samples = []
const percentile = (values, q) => values.slice().sort((a, b) => a - b)[Math.floor(values.length * q)]
const observer = new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) samples.push(entry.duration)
})
observer.observe({ entryTypes: ['gc'] })
async function drain() {
  await setImmediate()
  await setImmediate()
}

async function run(n) {
  const game = new Game({ mode: 'classic', players: [], seed: 157 })
  const histories = [new Snapshots(), new Snapshots()]
  const tape = new Tape()
  for (const team of [0, 1]) histories[team].update(game.view(team))
  tape.capture(game.world, 0)
  const times = []
  let bytes = 0,
    trafficAlloc = 0,
    seats = 0
  global.gc()
  await drain()
  samples.length = 0
  const usage = process.cpuUsage()
  for (let i = 1; i <= n; i++) {
    game.step()
    assert.equal(game.world.tick, i)
    const heap = allocated()
    const start = performance.now()
    if (i % 2 === 0) {
      tape.capture(game.world, i * 50)
      bytes += Buffer.byteLength(tape.packet('1234', tape.last, i - 2))
    }
    for (const team of [0, 1]) {
      const d = histories[team].update(game.view(team))
      // Same one encoding and five independent acknowledgements as broadcast().
      const body = wire ? wire.deltaBody(d) : JSON.stringify(d)
      for (let j = 0; j < 5; j++) {
        const ack = i + j
        const packet = wire ? wire.withAck(body, ack) : '{"type":"delta","ack":' + ack + ',"delta":' + body + '}'
        bytes += Buffer.byteLength(packet)
        seats++
      }
    }
    times.push((performance.now() - start) * 1000)
    if (heap !== undefined) trafficAlloc += allocated() - heap
  }
  const cpu = process.cpuUsage(usage)
  await drain()
  assert.equal(seats, n * 10)
  return {
    bytes,
    seats,
    fanoutMeanUs: times.reduce((a, b) => a + b, 0) / n,
    fanoutP95Us: percentile(times, 0.95),
    fanoutHeapBytesPerTick: trafficAlloc ? trafficAlloc / n : null,
    // Both metrics below include advancing the simulation and test overhead.
    cpuMs: (cpu.user + cpu.system) / 1000,
    collections: samples.length,
    gcMs: samples.reduce((a, b) => a + b, 0),
  }
}
await run(Math.min(600, ticks))
const results = []
for (let i = 0; i < reps; i++) results.push(await run(ticks))
observer.disconnect()
const median = Object.fromEntries(
  Object.keys(results[0]).map((k) => [
    k,
    percentile(
      results.map((r) => r[k]),
      0.5,
    ),
  ]),
)
console.log(
  JSON.stringify(
    { version: VERSION, cpu: cpus()[0].model, node: process.version, ticks, reps, median, results },
    null,
    2,
  ),
)
