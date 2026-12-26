// Offline deterministic 5v5 benchmark. Sampling runs separately so the profiler
// cannot perturb the timing trials. Use the same Node version and CPU binding.
import { createHash } from 'node:crypto'
import { writeFileSync, mkdirSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { join } from 'node:path'
import { cpus } from 'node:os'
import { Game } from '../src/sim/game.ts'

const out = process.env.SHOTS || 'test-results/profile'
mkdirSync(out, { recursive: true })
const seed = 186,
  ticks = 2400
const median = (a) => a.toSorted((x, y) => x - y)[a.length >> 1]
function run(digest) {
  const g = new Game({ mode: 'classic', players: [], seed })
  const hash = digest ? createHash('sha256') : undefined
  let units = 0,
    stepMs = 0,
    viewMs = 0
  // Alternate teams on consecutive ticks. Never time two reads of one tick.
  for (let i = 0; i < ticks; i++) {
    const start = performance.now()
    g.step()
    const next = performance.now()
    stepMs += next - start
    const frame = g.view(i & 1)
    viewMs += performance.now() - next
    units += frame.units.length
    if (hash && i % 20 === 19) hash.update(JSON.stringify([g.world, g.view(0), g.view(1)]))
  }
  return {
    stepUs: (stepMs * 1000) / ticks,
    viewUs: (viewMs * 1000) / ticks,
    avgUnits: units / ticks,
    hash: hash?.digest('hex'),
  }
}

async function allocations() {
  global.gc?.()
  const session = new Session()
  session.connect()
  try {
    await session.post('HeapProfiler.startSampling', {
      samplingInterval: 32768,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    })
    run(false)
    const { profile } = await session.post('HeapProfiler.stopSampling')
    let total = 0
    const roots = {},
      frames = {}
    function count(node, owner = 'other') {
      const name = node.callFrame.functionName
      if (['view', 'step', 'botSnapshot'].includes(name)) owner = name
      const key =
        (node.callFrame.url.split('/').at(-1) || 'runtime') +
        ':' +
        (node.callFrame.lineNumber + 1) +
        ' ' +
        name
      frames[key] = (frames[key] || 0) + node.selfSize
      total += node.selfSize
      roots[owner] = (roots[owner] || 0) + node.selfSize
      for (const kid of node.children || []) count(kid, owner)
    }
    count(profile.head)
    return {
      total,
      roots,
      top: Object.entries(frames)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15),
    }
  } finally {
    session.disconnect()
  }
}
const warmup = run(true)
run(false)
const trials = []
for (let i = 0; i < 7; i++) {
  global.gc?.()
  trials.push(run(false))
}
const samples = []
for (let i = 0; i < 3; i++) samples.push(await allocations())
const result = {
  node: process.version,
  cpu: cpus()[0].model,
  seed,
  ticks,
  worldAndViews: warmup.hash,
  stepUs: median(trials.map((t) => t.stepUs)),
  viewUs: median(trials.map((t) => t.viewUs)),
  sampledBytesPerStepAndView: median(samples.map((s) => s.total / ticks)),
  trials,
  samples,
}
console.log(JSON.stringify({ ...result, trials: undefined, samples: undefined }))
writeFileSync(join(out, 'simulation.json'), JSON.stringify(result, null, 2) + '\n')
