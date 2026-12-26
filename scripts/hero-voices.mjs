// Offline authoring only. No generation code or provider details are imported
// by the game. Rerunning the job skips completed takes unless --force is set.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, mkdirSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { HERO_IDS } from '../src/sim/types.ts'
import { voiceLines, VOICE_CUES, voiceURL } from '../src/art/voices.ts'
import { loadFishConfig } from '../server/env.ts'
import { readFishAudio } from '../server/fish.ts'
import { validFishMp3 } from '../server/fish-mp3.ts'

// Character pitch, preferred pace and acting cues for pick, ultimate and kill.
// Give each hero a consistent register across takes on the same narrator.
const parts = {
  frog: [0.94, 0.95, 'calm', 'shouting', 'relaxed'],
  powder: [0.89, 0.98, 'confident', 'intense', 'surprised'],
  bean: [1.16, 1.08, 'amused', 'excited', 'nervous'],
  sigma: [0.81, 0.9, 'serious', 'intense', 'whispering'],
  dog: [1.02, 1.08, 'excited', 'shouting', 'cheerful'],
  cat: [1.09, 1.01, 'whispering', 'intense', 'teasing'],
  mouse: [1.24, 1.15, 'playful', 'excited', 'amused'],
  rabbit: [1.14, 1.12, 'cheerful', 'urgent', 'confident'],
  rooster: [0.98, 1.06, 'confident', 'shouting', 'stern'],
  fish: [0.9, 0.92, 'relaxed', 'dramatic', 'calm'],
  soy: [1.04, 0.98, 'warm', 'excited', 'relieved'],
  tea: [1.1, 1.04, 'playful', 'dramatic', 'amused'],
  little: [1.27, 1.04, 'hesitant', 'excited', 'surprised'],
  egg: [0.84, 0.93, 'relaxed', 'shouting', 'serious'],
  veil: [0.93, 0.99, 'whispering', 'urgent', 'calm'],
  bottle: [1.05, 0.96, 'gentle', 'warm', 'conversational'],
  trickster: [0.87, 1.03, 'mischievous', 'shouting', 'amused'],
}
const root = fileURLToPath(new URL('../public/', import.meta.url))
const rate = 24000
const s16 = ['-ar', String(rate), '-ac', '1', '-f', 's16le']
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const where = (hero, cue) => resolve(root, voiceURL(hero, cue))
const round = (n) => Math.round(n * 100) / 100

function run(data, args) {
  // Bound decode, filter and encoder workers, even on a many-core host.
  return execFileSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-threads',
      '1',
      '-filter_threads',
      '1',
      ...args,
      '-threads',
      '1',
      'pipe:1',
    ],
    { input: data, maxBuffer: 2 * 1024 * 1024, timeout: 20000 },
  )
}
function decode(data) {
  return run(data, ['-f', 'mp3', '-i', 'pipe:0', '-t', '12', ...s16])
}
function level(bytes) {
  let peak = 0,
    sum = 0
  for (let i = 0; i < bytes.length; i += 2) {
    const value = bytes.readInt16LE(i) / 32768
    peak = Math.max(peak, Math.abs(value))
    sum += value * value
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, bytes.length / 2)), seconds: bytes.length / (2 * rate) }
}
function trim(data) {
  // Trim only outer silence. A pause in the middle can be the whole joke.
  const block = (rate / 100) * 2
  const floor = Math.max(0.0015, level(data).rms * 0.032)
  let i = 0,
    j = data.length
  while (i < j && level(data.subarray(i, i + block)).rms < floor) i += block
  while (j > i && level(data.subarray(j - block, j)).rms < floor) j -= block
  if (j - i < block * 20) throw Error('No speech in take')
  return data.subarray(Math.max(0, i - 5 * block), Math.min(data.length, j + 9 * block))
}
function master(bytes, hero, cue) {
  const dry = trim(decode(bytes))
  const pitch = parts[hero][0]
  const time = level(dry).seconds
  const duration = Math.max(1.02, Math.min(2.28, time))
  const tempo = time / duration / pitch
  if (tempo < 0.5 || tempo > 2)
    throw Error('Unusual take length, review ' + hero + '/' + cue + ' before retrying')
  // Shift register without forcing the smaller characters to speak faster.
  const shaped = run(dry, [
    ...s16,
    '-i',
    'pipe:0',
    '-af',
    'highpass=f=82,asetrate=' +
      Math.round(rate * pitch) +
      ',aresample=' +
      rate +
      ',atempo=' +
      tempo +
      ',acompressor=threshold=0.12:ratio=3:attack=8:release=70',
    ...s16,
  ])
  const { rms, peak } = level(shaped)
  if (!peak || rms < 0.002) throw Error('Silent take')
  const gain = Math.min((cue === 'ultimate' ? 0.16 : 0.13) / rms, 0.865 / peak)
  return run(shaped, [
    ...s16,
    '-i',
    'pipe:0',
    '-af',
    'volume=' + gain,
    '-map_metadata',
    '-1',
    '-c:a',
    'libmp3lame',
    '-ar',
    String(rate),
    '-ac',
    '1',
    '-b:a',
    '48k',
    '-write_xing',
    '0',
    '-id3v2_version',
    '0',
    '-f',
    'mp3',
  ])
}

async function record(config, hero, cue) {
  const [, pace, ...tags] = parts[hero]
  const direction = tags[VOICE_CUES.indexOf(cue)]
  const text = '[' + direction + '] ' + voiceLines[hero][cue]
  const signal = AbortSignal.timeout(30000)
  const response = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    signal,
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + config.apiKey,
      'Content-Type': 'application/json',
      model: 's2-pro',
    },
    body: JSON.stringify({
      text,
      format: 'mp3',
      reference_id: config.voices?.tw ?? config.voice,
      latency: 'normal',
      temperature: cue === 'ultimate' ? 0.94 : 0.84,
      top_p: 0.9,
      prosody: { speed: pace, volume: 0 },
    }),
  })
  const bytes = await readFishAudio(response, signal)
  // Never print server bodies, request headers, reference IDs or provider URLs.
  if (!bytes) throw Error('No complete recording for ' + hero + '/' + cue + ' (HTTP ' + response.status + ')')
  return bytes
}
function verify(bytes, hero, cue) {
  if (!validFishMp3(bytes) || bytes.length > 18000) throw Error('Invalid compact MP3 for ' + hero + '/' + cue)
  const { seconds, rms, peak } = level(decode(bytes))
  if (seconds < 0.88 || seconds > 2.62 || rms < 0.025 || peak >= 0.9999)
    throw Error(
      'Review ' +
        hero +
        '/' +
        cue +
        ' duration ' +
        round(seconds) +
        ' RMS ' +
        round(rms) +
        ' peak ' +
        round(peak),
    )
  return { seconds, rms, peak }
}
function commit(path, bytes) {
  mkdirSync(dirname(path), { recursive: true })
  const pending = path + '.' + process.pid + '.tmp'
  try {
    writeFileSync(pending, bytes, { flag: 'wx' })
    renameSync(pending, path)
  } finally {
    if (existsSync(pending)) unlinkSync(pending)
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      hero: { type: 'string' },
      cue: { type: 'string' },
      force: { type: 'boolean' },
      check: { type: 'boolean' },
      generate: { type: 'boolean' },
    },
  })
  if (!!values.check === !!values.generate || (values.check && values.force))
    throw Error('Choose --check or --generate [--force]')
  if (values.hero !== undefined && !HERO_IDS.includes(values.hero)) throw Error('Unknown hero')
  if (values.cue !== undefined && !VOICE_CUES.includes(values.cue)) throw Error('Unknown voice cue')
  const installed = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' })
  if (values.generate && !installed.includes('libmp3lame')) throw Error('FFmpeg needs the libmp3lame encoder')
  const all = []
  let count = 0,
    total = 0
  for (const hero of values.hero ? [values.hero] : HERO_IDS)
    for (const cue of values.cue ? [values.cue] : VOICE_CUES) {
      const path = where(hero, cue)
      const fresh = values.generate && (values.force || !existsSync(path))
      let data
      if (fresh) {
        const config = loadFishConfig()
        if (!config) throw Error('Set FISH_AUDIO_API_KEY in the private home environment')
        if (count++) await delay(250)
        const bytes = await record(config, hero, cue)
        data = master(bytes, hero, cue)
      } else data = readFileSync(path)
      const stats = verify(data, hero, cue)
      if (fresh) commit(path, data)
      all.push(stats)
      total += data.length
      console.log(
        fresh ? 'Generated' : 'Verified',
        hero,
        cue,
        voiceLines[hero][cue],
        round(stats.seconds) + 's',
        data.length + 'B',
        'peak',
        round(stats.peak),
        'RMS',
        round(stats.rms),
      )
    }
  const durations = all.map((t) => t.seconds)
  console.log(
    all.length,
    'clips,',
    total,
    'bytes,',
    round(Math.min(...durations)) + '–' + round(Math.max(...durations)) + 's,',
    count,
    'new requests',
  )
}
main().catch((err) => {
  console.error(
    err.code === 'ENOENT'
      ? 'Missing FFmpeg or voice file. Set FFMPEG or generate the missing clips.'
      : err.message,
  )
  process.exitCode = 1
})
