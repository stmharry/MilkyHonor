// Local asset audit. The EBU gate needs a 400 ms window, so pad only
// one-shots shorter than that window. These are pre-bus readings.
import { strict as assert } from 'node:assert'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CURATED_VOICE_HEROES, VOICE_CUES, voiceURLs } from '../src/art/voices.ts'
import { tracks, endings, isEnding, trackTrim, battleLevel, duckLevel } from '../src/view/music.ts'
import { prefs } from '../src/prefs.ts'
import { originOf } from '../src/view/hybrid.ts'

const out = resolve(process.env.SHOTS || 'test-results/mix')
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const ff = [
  '-nostdin',
  '-hide_banner',
  '-nostats',
  '-threads',
  '1',
  '-filter_threads',
  '1',
  '-filter_complex_threads',
  '1',
]
const sprite = 'public/audio/sfx-sprite.mp3'
const cues = JSON.parse(readFileSync('public/audio/sprite-manifest.json', 'utf8'))
const bytes = execFileSync(
  ffmpeg,
  [...ff, '-v', 'error', '-i', sprite, '-ar', '24000', '-ac', '1', '-f', 'f32le', '-'],
  { maxBuffer: 5 << 20 },
)
const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
const origin = originOf({
  numberOfChannels: 1,
  duration: samples.length / 24000,
  sampleRate: 24000,
  getChannelData: () => samples,
})
function read(path, effects = '') {
  const result = spawnSync(
    ffmpeg,
    [...ff, '-i', path, '-af', effects + 'ebur128=peak=true', '-f', 'null', '-'],
    {
      encoding: 'utf8',
      maxBuffer: 2 << 20,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  if (result.error) throw result.error
  assert.equal(result.status, 0, path)
  const log = result.stderr.split('Summary:').at(-1)
  const integrated = Number(log.match(/\bI:\s*(-?[\d.]+) LUFS/)?.[1])
  const peak = Number(log.match(/\bPeak:\s*(-?[\d.]+) dB/)?.[1])
  assert(Number.isFinite(peak + integrated) && integrated > -70, path + ' ' + effects)
  return { integrated, peak }
}

const db = (g) => 20 * Math.log10(g)
const num = (d) => +d.toFixed(2)
const music = [...tracks, ...endings].map((id) => {
  const stats = read('public/audio/' + id + '.mp3')
  const matched = stats.integrated + db(trackTrim(id))
  const level = matched + db(prefs.music * (isEnding(id) ? 1 : battleLevel))
  const scene = isEnding(id) ? { result: num(level) } : { battle: num(level) }
  return { id, ...stats, matched: num(matched), ...scene, underVoice: num(level + db(duckLevel)) }
})
const voices = CURATED_VOICE_HEROES.flatMap((hero) =>
  VOICE_CUES.flatMap((cue) =>
    voiceURLs(hero, cue).map((url) => {
      const id = url.slice(2)
      return { id, ...read('public/' + id) }
    }),
  ),
)
const effects = Object.entries(cues).map(([id, { start, duration, gain }]) => ({
  id,
  gain,
  ...read(
    sprite,
    'atrim=start=' +
      (start + origin) +
      ':duration=' +
      duration +
      ',asetpts=PTS-STARTPTS,' +
      (duration < 0.4 ? 'apad,atrim=duration=0.401,' : ''),
  ),
}))
mkdirSync(out, { recursive: true })
writeFileSync(resolve(out, 'loudness.json'), JSON.stringify({ music, voices, effects }, null, 2) + '\n')
console.table(music)
for (const [kind, rows] of Object.entries({ music, voices, effects })) {
  const levels = rows.map((v) => v.integrated).sort((a, b) => a - b)
  console.log(
    kind,
    rows.length,
    'raw LUFS min, median, max',
    levels[0],
    levels[Math.floor(levels.length / 2)],
    levels.at(-1),
    'highest true peak',
    Math.max(...rows.map((v) => v.peak)),
    'dBTP',
  )
}
assert.equal(effects.length, 45)
for (const track of music) {
  if (isEnding(track.id)) assert(track.peak <= -1.5, track.id + ' needs more result headroom')
  assert(Math.abs(track.matched + 16) <= 0.3, track.id + ' needs a loudness check')
  assert(track.peak + db(trackTrim(track.id)) <= -1, track.id + ' needs more peak headroom')
}
// Mai's two snores and squeaky toy are quiet effects. The original masters
// are pinned in mai-audio.test.ts. Check their own measured levels closely.
const naturalEffects = new Map([
  ['voices/mai/select.mp3', -21],
  ['voices/mai/select-2.mp3', -19.2],
  ['voices/mai/kill.mp3', -19.5],
])
for (const take of voices) {
  const effect = naturalEffects.get(take.id)
  const levelOK = effect === undefined
    ? take.integrated >= -19 && take.integrated <= -15
    : Math.abs(take.integrated - effect) <= 0.2
  assert(
    levelOK && take.peak <= -1,
    take.id + ' needs a level check',
  )
}
for (const cue of effects) assert(cue.peak <= -1, cue.id + ' is too hot')
