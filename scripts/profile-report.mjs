// Usage: node scripts/profile-report.mjs BEFORE_DIR AFTER_DIR [OUTPUT_DIR]
// Each input contains the raw timings and optional paired probes documented
// in docs/performance.md. Fail before graphing incomparable workloads.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
const [before, after, out = after] = process.argv.slice(2)
if (!before || !after) throw Error('Expected two profile directories')
const median = (values) => {
  const a = values.toSorted((a, b) => a - b)
  assert(a.length && a.every(Number.isFinite))
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const fmt = (n, d = 1) => n.toLocaleString('en-US', { maximumFractionDigits: d })
const sustained = existsSync(join(before, 'sustained.json'))
const music = [before, after].some((dir) => existsSync(join(dir, 'music.json')))
const extended = ['extras', 'match', 'probe'].some((key) =>
  [before, after].some((dir) => existsSync(join(dir, key + '.json'))),
)
assert.equal(
  sustained,
  existsSync(join(after, 'sustained.json')),
  'Provide both sustained samples or neither',
)
function read(dir) {
  const file = (key) => JSON.parse(readFileSync(join(dir, key + '.json')))
  const b = file('browser'),
    s = file('simulation')
  const trials = b.arena.filter((a) => a.quality === 'auto')
  assert.equal(trials.length, b.iterations)
  const frames = trials.flatMap((a) => a.frames)
  const returns = trials.flatMap((a) => a.reentry)
  for (const runs of [b.home, b.broadcast, b.terrain, trials, b.media])
    assert.equal(runs.length, b.iterations)
  assert(trials.every((a) => a.setup.visible === 20 && a.disposeEnd.geometries === 0))
  assert(b.media.every((a) => a.unique === b.media[0].unique && a.after === a.unique))
  for (const runs of [b.home, b.broadcast]) assert(runs.every((a) => a.bytes === runs[0].bytes))
  assert(/^\d+\.\d+\.\d+$/.test(b.version))
  const series = {
    entry: b.entry.bytes,
    entryGzip: b.entry.gzip,
    home: b.home[0].bytes,
    homeGzip: b.home[0].gzip,
    tv: b.broadcast[0].bytes,
    all: b.all.bytes,
    homeReady: median(b.home.map((t) => t.ms)),
    tvReady: median(b.broadcast.map((t) => t.ms)),
    floor: median(b.terrain.map((t) => t.readyMs)),
    paint: median(b.terrain.map((t) => t.ms)),
    repaint: median(trials.map((t) => t.rematch.bake.ms)),
    cold: median(trials.map((t) => t.cold.readyMs)),
    rematch: median(trials.map((t) => t.rematch.readyMs)),
    pixels: (b.terrain[0].width * b.terrain[0].height * 4) / 1048576,
    fills: b.coldCanvas.paving.fill,
    gradients: b.coldCanvas.paving.createRadialGradient,
    calls: mean(frames.map((f) => f.calls)),
    triangles: mean(frames.map((f) => f.triangles)),
    update: median(trials.flatMap((a) => a.update)),
    fence: mean(frames.map((f) => f.fencedMs)),
    submit: mean(frames.map((f) => f.submitMs)),
    back: median(returns.map((t) => t.submitMs)),
    heroes: mean(returns.map((t) => t.actor)),
    minions: mean(returns.map((t) => t.piece)),
    fonts: trials[0].overlay.font,
    shades: trials[0].overlay.createRadialGradient,
    step: s.stepUs,
    view: s.viewUs,
    alloc: s.sampledBytesPerStepAndView,
    voice: median(b.media.map((t) => t.timeToStart)),
    kill: median(b.media.map((t) => t.killStart)),
    portraits: median(b.media.map((t) => t.onReveal)),
  }
  if (sustained) {
    const extra = file('sustained')
    for (const prop of ['cpu', 'engine', 'version', 'revision']) assert.equal(extra[prop], b[prop], prop)
    assert.equal(extra.frames.length, 180)
    assert.equal(extra.setup.visible, 20)
    for (const [name, field] of [
      ['submit', 'submitMs'],
      ['frame', 'fencedMs'],
    ]) {
      const samples = extra.frames.map((r) => r[field]).sort((a, b) => a - b)
      series[name + 'Mean'] = mean(samples)
      series[name + 'P95'] = samples[Math.ceil(samples.length * 0.95) - 1]
    }
  }
  if (!extended) return { b, s, series }
  const net = file('match'),
    extra = file('extras'),
    probe = file('probe')
  for (const result of [net, extra, probe]) {
    for (const key of ['version', 'revision']) assert.equal(result[key], b[key], key)
    if (result.engine) assert.equal(result.engine, b.engine)
  }
  series.tvGzip = b.broadcast[0].gzip
  series.host = Object.values(extra.lan).reduce((n, sizes) => n + sizes[1], 0)
  series.upgrade = median(extra.upgrade.map((r) => r.ms))
  series.updateBytes = median(extra.upgrade.map((r) => r.bytes))
  series.requests = median(extra.upgrade.map((r) => r.requests))
  series.warmClips = median(b.media.map((r) => r.cached))
  for (const name of ['sources', 'gains', 'panners']) series[name] = median(extra.mix.map((r) => r[name]))
  for (const map of ['classic', 'aram']) {
    const run = net.modes[map].median
    for (const name of [
      'step',
      'view',
      'snapshot',
      'encode',
      'expand',
      'spectator',
      'total',
      'bytes',
      'tvBytes',
    ])
      series[map + name] = run[name].mean
    series[map + 'p95'] = run.total.p95
    const trials = probe.rows.filter((row) => row.map === map)
    assert.equal(trials.length, b.iterations)
    series[map + 'heap'] = median(trials.map((row) => row.active)) / 1048576
    series[map + 'released'] = median(trials.map((row) => row.final)) / 1048576
    series[map + 'floor'] = median(trials.map((row) => row.cold.bake.w * row.cold.bake.h * 4)) / 1048576
    series[map + 'calls'] = mean(trials.flatMap((row) => row.frames.map((f) => f.calls)))
    assert.ok(trials.every((row) => row.setup.visible === 20 && !row.disposed.geometries))
  }
  return { b, s, series, net, extra }
}
const A = read(before),
  B = read(after)
for (const prop of ['node', 'cpu', 'seed', 'ticks', 'worldAndViews']) assert.equal(A.s[prop], B.s[prop], prop)
for (const prop of ['engine', 'cpu', 'iterations']) assert.equal(A.b[prop], B.b[prop], prop)
assert.equal(A.b.media[0].unique, B.b.media[0].unique)
if (extended) {
  for (const key of ['node', 'seed', 'cpu', 'count', 'ticks']) assert.equal(A.net[key], B.net[key], key)
  for (const key of ['prior', 'lag']) assert.equal(A.extra[key], B.extra[key], key)
  for (const map of ['classic', 'aram'])
    assert.equal(A.net.modes[map].digest, B.net.modes[map].digest, map + ' simulation or snapshot mismatch')
}
if (music) {
  const recordings = [before, after].map((dir) => JSON.parse(readFileSync(join(dir, 'music.json'))))
  const identity = (album) => [
    album.rate,
    ...album.rows.map(({ id, frames, channels }) => [id, frames, channels]),
  ]
  assert.deepEqual(identity(recordings[0]), identity(recordings[1]), 'Different music workloads')
  for (const [i, sample] of [A, B].entries()) {
    const album = recordings[i]
    for (const key of ['version', 'revision', 'engine']) assert.equal(sample.b[key], album[key])
    sample.series.pcm = album.held / 1048576
    sample.series.overlap = album.overlap / 1048576
  }
}
let everyTick
if ([before, after].some((dir) => existsSync(join(dir, 'equivalence.json')))) {
  const [a, b] = [before, after].map((dir) => JSON.parse(readFileSync(join(dir, 'equivalence.json'))))
  for (const key of ['node', 'seed', 'ticks']) assert.equal(a[key], b[key], key)
  for (const map of ['classic', 'aram', 'duel']) {
    assert.match(a.modes[map].digest, /^[0-9a-f]{64}$/)
    assert.equal(a.modes[map].digest, b.modes[map].digest, map + ' every-tick digest')
  }
  everyTick = { seed: a.seed, ticks: a.ticks, modes: a.modes }
}
const rows = [
  ['entry', 'Entry module', 'B'],
  ['entryGzip', 'Entry, gzip', 'B'],
  ['home', 'Home JS', 'B'],
  ['homeGzip', 'Home JS, gzip', 'B'],
  ['tv', 'Spectator JS', 'B'],
  ['all', 'All offline JS', 'B'],
  ['homeReady', 'Home visible', 'ms'],
  ['tvReady', 'Spectator visible', 'ms'],
  ['paint', 'Floor commands', 'ms'],
  ['floor', 'Floor ready in WebGL', 'ms'],
  ['repaint', 'Rematch floor commands', 'ms'],
  ['cold', 'First match', 'ms'],
  ['rematch', 'Rematch', 'ms'],
  ['pixels', 'RGBA floor', 'MiB'],
  ['fills', 'Floor fills', ''],
  ['gradients', 'Floor gradients', ''],
  ['calls', 'Draw calls per frame', ''],
  ['triangles', 'Triangles per frame', ''],
  ['update', 'JS update without WebGL', 'ms', 3],
  ['submit', 'Initial frame submission', 'ms', 3],
  ['fence', 'Initial software frame', 'ms'],
  ...(sustained
    ? [
        ['submitMean', 'Sustained submission', 'ms', 3],
        ['submitP95', 'Sustained submission p95', 'ms', 3],
        ['frameMean', 'Sustained software frame', 'ms'],
        ['frameP95', 'Sustained frame p95', 'ms'],
      ]
    : []),
  ['back', 'Fog return submission', 'ms'],
  ['heroes', 'Hero rebuilds per return', ''],
  ['minions', 'Minion rebuilds per wave', ''],
  ['fonts', 'Font writes in 60 frames', ''],
  ['shades', 'Overlay gradients in 60 frames', ''],
  ['step', 'Simulation step', 'µs'],
  ['view', 'Team view', 'µs'],
  ['alloc', 'Allocation per step + view', 'B', 0],
  ['voice', 'Ultimate cue to start', 'ms'],
  ['kill', 'Kill cue to start', 'ms'],
  ['portraits', 'Portraits on first reveal', 'of ' + A.b.media[0].unique],
  ...(music
    ? [
        ['pcm', 'Music PCM during play', 'MiB', 2],
        ['overlap', 'Music PCM at track change', 'MiB', 2],
      ]
    : []),
  ...(extended
    ? [
        ['tvGzip', 'Spectator JS, gzip', 'B'],
        ['host', 'LAN scripts and styles', 'B'],
        ['upgrade', 'SW upgrade', 'ms'],
        ['updateBytes', 'Upgrade transfers', 'B'],
        ['requests', 'Upgrade requests', ''],
        ['warmClips', 'Hero clips before combat', ''],
        ['sources', 'Effect sources', ''],
        ['gains', 'Effect gains', ''],
        ['panners', 'Effect panners', ''],
        ...['classic', 'aram'].flatMap((map) =>
          [
            ['step', 'step', 'µs'],
            ['view', 'team view', 'µs'],
            ['snapshot', 'team snapshot', 'µs'],
            ['encode', 'serialize', 'µs'],
            ['expand', 'client expansion', 'µs'],
            ['spectator', 'TV capture', 'µs'],
            ['total', 'server tick', 'µs'],
            ['p95', 'server tick p95', 'µs'],
            ['bytes', 'player delta', 'B'],
            ['tvBytes', 'TV delta', 'B'],
            ['calls', 'draw calls', ''],
            ['floor', 'floor RGBA', 'MiB'],
            ['heap', 'active JS heap', 'MiB'],
            ['released', 'JS heap after exit', 'MiB'],
          ].map(([key, label, unit]) => [
            map + key,
            (map === 'classic' ? 'Classic ' : 'ARAM ') + label,
            unit,
            unit === 'MiB' ? 2 : 1,
          ]),
        ),
      ]
    : []),
].map(([id, name, unit, digits]) => {
  const a = A.series[id],
    b = B.series[id]
  assert.ok(Number.isFinite(a) && Number.isFinite(b), id)
  const change = a ? ((b - a) * 100) / a : null
  const show = (x) => (x < 0.05 && unit === 'ms' ? '<0.1' : fmt(x, digits))
  const delta =
    change === null
      ? '—'
      : id === 'repaint' && b < 0.05 && a > 5
        ? '>99% less'
        : (change > 0 ? '+' : '') + fmt(change) + '%'
  return { id, name, unit, a, b, change, left: show(a), right: show(b), delta }
})
const prev = 'v' + A.b.version,
  next = 'v' + B.b.version
mkdirSync(out, { recursive: true })
const save = (name, data) => writeFileSync(join(out, name), data + '\n')
const digests =
  extended && Object.fromEntries(Object.entries(A.net.modes).map(([map, result]) => [map, result.digest]))
save(
  'metrics.json',
  JSON.stringify({ prev, next, worldAndViews: A.s.worldAndViews, digests, everyTick, rows }, null, 2),
)
const table = [
  '| Measurement | ' + prev + ' | ' + next + ' | Change |',
  '|---|---:|---:|---:|',
  ...rows.map(
    (r) =>
      '| ' +
      r.name +
      (r.unit ? ' (' + r.unit + ')' : '') +
      ' | ' +
      r.left +
      ' | ' +
      r.right +
      ' | ' +
      r.delta +
      ' |',
  ),
].join('\n')
save('metrics.md', table)
console.log(table)

const sections = [
  ['Launch', ['entry', 'home', 'tv', 'homeReady', 'tvReady', 'cold', 'rematch']],
  ...(extended ? [['Delivery', ['host', 'updateBytes', 'requests', 'upgrade']]] : []),
  [
    'Teamfight',
    [
      'calls',
      'triangles',
      'submit',
      'fence',
      ...(sustained ? ['submitMean', 'submitP95', 'frameMean', 'frameP95'] : []),
      'back',
    ],
  ],
  ['Simulation', ['step', 'view', 'alloc']],
  ...(extended
    ? [
        [
          'Host and network',
          [
            'classicstep',
            'aramstep',
            'classictotal',
            'aramtotal',
            'classicp95',
            'aramp95',
            'classicbytes',
            'arambytes',
          ],
        ],
        [
          'Audio and memory',
          [
            ...(music ? ['pcm', 'overlap'] : []),
            'warmClips',
            'sources',
            'gains',
            'panners',
            'aramfloor',
            'classicheap',
            'aramheap',
          ],
        ],
      ]
    : []),
]
const plots = sections
  .map(([heading, ids]) => {
    const blocks = ids
      .map((id) => {
        const r = rows.find((row) => row.id === id)
        const suffix = r.unit ? ' ' + r.unit : ''
        const max = Math.max(r.a, r.b, Number.EPSILON)
        return (
          '<div class="metric"><div class="name">' +
          r.name +
          '</div><strong' +
          (r.change > 0 ? ' class="higher"' : '') +
          '>' +
          r.delta.replace('-', '−') +
          '</strong>' +
          '<div class="bars"><span style="width:' +
          (100 * r.a) / max +
          '%"></span><span style="width:' +
          (100 * r.b) / max +
          '%"></span></div>' +
          '<div class="nums">' +
          r.left +
          ' → <b>' +
          r.right +
          suffix +
          '</b></div></div>'
        )
      })
      .join('')
    return '<section><h2>' + heading + '</h2>' + blocks + '</section>'
  })
  .join('')
const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Honor of Milky performance</title><style>' +
  'body{margin:0;color:var(--foreground,CanvasText);font:14px/1.4 var(--font-sans,system-ui);font-variant-numeric:tabular-nums}' +
  'header,aside,.legend,.key{display:flex;align-items:center;gap:12px}header{justify-content:space-between;flex-wrap:wrap;margin:0 0 9px}h2{font-size:13px;font-weight:650;margin:0 0 6px}' +
  'section{padding:11px 0;border-top:1px solid var(--border,#8886)}.legend,.key{gap:7px;font-size:12px}.legend{gap:14px}.key i{width:10px;height:10px;border-radius:3px}' +
  '.metric{display:grid;align-items:center;grid-template-columns:minmax(116px,1fr) minmax(100px,1.2fr) minmax(185px,auto) 61px;gap:0 10px;padding:5px 0;font-size:13px}.name{grid-row:1;grid-column:1}' +
  '.bars{height:17px;display:flex;gap:3px;flex-direction:column;justify-content:center;grid-row:1;grid-column:2}.bars span{display:block;height:6px;border-radius:2px;min-width:1px}.bars span:first-child,.key:first-child i{background:var(--chart-2,#a47d47);opacity:.66}.bars span:nth-child(2),.key:nth-child(2) i{background:var(--chart-1,#147c72)}' +
  '.nums{grid-column:3;grid-row:1;text-align:right;white-space:nowrap;font-size:12px}.nums b{font-weight:650}strong{grid-column:4;grid-row:1;text-align:right;font-size:12px;color:var(--success,#168664)}' +
  'footer{font-size:12px;line-height:1.5;color:var(--muted-foreground,GrayText)}@media(max-width:595px){.metric{grid-template-columns:minmax(0,1fr) auto;gap:2px 9px}.bars{grid-column:1;grid-row:2}.nums{grid-column:2;grid-row:2;font-size:11px}strong{grid-column:2}.name{font-size:12px}.metric{padding:7px 0}}' +
  'strong.higher{color:var(--warning,#c57b23)}' +
  '</style></head><body><header><b>Honor of Milky · Performance</b><div class="legend"><div class="key"><i></i>' +
  prev +
  '</div><div class="key"><i></i>' +
  next +
  '</div></div></header>' +
  plots +
  '<footer>Each pair uses its own scale. Lower is better. Chromium with software WebGL at 844 × 390, Auto quality. First match and rematch end at the first completed frame. Node ' +
  B.s.node +
  ' ran ' +
  fmt(B.s.ticks) +
  ' simulation steps with matching world and team views. Phone performance remains unmeasured.</footer></body></html>'
save('comparison.html', html)
console.log('Saved', resolve(out))
