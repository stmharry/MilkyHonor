// Offline authoring only. No generation code or provider details are imported
// by the game. Re-mastering a cached take does not spend another credit.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, mkdirSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { HERO_IDS } from '../src/sim/types.ts'
import { voiceLines, VOICE_CUES, voiceURL, voiceURLs } from '../src/art/voices.ts'
import { loadFishConfig } from '../server/env.ts'
import { readFishAudio } from '../server/fish.ts'
import { validFishMp3 } from '../server/fish-mp3.ts'
import { ffmpeg, measureAudio } from './measure-audio.mjs'
import { readCast, engine } from './voice-cast.ts'

const root = fileURLToPath(new URL('../public/', import.meta.url))
const rate = 24000
const s16 = ['-ar', String(rate), '-ac', '1', '-f', 's16le']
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
  const wav = data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WAVE'
  if (!wav && !validFishMp3(data)) throw Error('Expected PCM WAV or a complete MP3')
  if (wav && (data.toString('ascii', 12, 16) !== 'fmt ' || data.length < 44 || data.readUInt16LE(20) !== 1))
    throw Error('Only uncompressed PCM WAV is supported')
  return run(data, [
    '-protocol_whitelist',
    'pipe',
    '-f',
    wav ? 'wav' : 'mp3',
    '-i',
    'pipe:0',
    '-t',
    '12',
    ...s16,
  ])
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
function trim(data, releaseBlocks = 9) {
  // Trim only outer silence. A pause in the middle can be the whole joke.
  const block = (rate / 100) * 2
  const floor = Math.max(0.0015, level(data).rms * 0.032)
  let i = 0,
    j = data.length
  while (i < j && level(data.subarray(i, i + block)).rms < floor) i += block
  while (j > i && level(data.subarray(j - block, j)).rms < floor) j -= block
  if (j - i < block * 20) throw Error('No speech in take')
  // The 45 ms dry gap replaces the normal release padding for tagged lines.
  return data.subarray(Math.max(0, i - 5 * block), Math.min(data.length, j + releaseBlocks * block))
}
// Keep tiny edge fades on both speech and effects. Tails are separate sounds
// after the last syllable, never part of the speech compressor's input.
function normalize(pcm, target, ceiling) {
  const { rms, peak } = level(pcm)
  if (!peak || rms < 0.002) throw Error('Silent take')
  const gain = Math.min(target / rms, ceiling / peak)
  const fade = Math.floor(rate * 0.006) * 2
  for (let i = 0; i < pcm.length; i += 2) {
    const edge = Math.min(1, i / fade, (pcm.length - 2 - i) / fade)
    pcm.writeInt16LE(Math.round(pcm.readInt16LE(i) * gain * edge), i)
  }
  return pcm
}
// Preserve breaths and pauses in the longer spoken rotations.
// Match the level before compression so even a very quiet aside gets the
// same treatment as a shout. Retain up to 140 ms after the last syllable.
function masterSpeech(bytes, hero, cue, referenceLUFS) {
  const dry = trim(decode(bytes), 14)
  const { rms, seconds } = level(dry)
  if (rms < 0.002 || seconds < 1.1 || seconds > 5) throw Error('Review speech before mastering')
  // A long ultimate still needs to release the speaker before a queued
  // takedown expires. Leave room for MP3 padding without cutting the last word.
  const tempo = hero === 'rooster' && cue === 'ultimate' && seconds > 4.4 ? seconds / 4.4 : 1
  if (tempo > 1.05) throw Error('Review the pace of the ultimate')
  // Reserve a little more headroom for Rooster's emphatic consonants.
  const limit = hero === 'rooster' ? 0.5 : 0.58
  const shaped = run(dry, [
    ...s16,
    '-i',
    'pipe:0',
    '-af',
    (tempo > 1 ? 'atempo=' + tempo + ',' : '') +
      'highpass=f=82,volume=' + 0.19 / rms +
      ',acompressor=threshold=0.18:ratio=3:attack=5:release=70' +
      ',alimiter=limit=' + limit + ':attack=3:release=60:level=0:latency=1',
    ...s16,
  ])
  const target = cue === 'ultimate' ? 0.16 : 0.13
  if (referenceLUFS === undefined) return encode(normalize(shaped, target, 0.82))

  // Match the original recording for this cue after MP3 decoding. Apply
  // the correction to fresh PCM so the delivered take is encoded only once.
  let gainDb = 0
  for (let pass = 0; pass < 5; pass++) {
    const candidate = encode(normalize(Buffer.from(shaped), target * 10 ** (gainDb / 20), 0.82))
    const { integrated, peak } = measureAudio(candidate)
    if (integrated === referenceLUFS && peak <= -1.5) return candidate
    // The meter rounds to tenths. Halve subsequent steps to avoid oscillation.
    gainDb += (referenceLUFS - integrated) / 2 ** pass
  }
  throw Error('Review ' + cue + ' against its original at ' + referenceLUFS + ' LUFS')
}

function master(bytes, hero, cue, { pitch, tail }) {
  if (hero === 'veil') return masterSpeech(bytes, hero, cue)
  const dry = trim(decode(bytes), tail ? 1 : 9)
  const time = level(dry).seconds
  const duration = Math.max(1.02, Math.min(hero === 'soy' ? 2.14 : 2.28, time))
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
  const voice = normalize(shaped, cue === 'ultimate' ? 0.16 : 0.13, 0.865)
  if (tail) {
    const effect = normalize(Buffer.from(decode(tail)), 0.09, 0.6)
    const gap = Buffer.alloc(Math.round(0.045 * rate) * 2)
    const combined = encode(Buffer.concat([voice, gap, effect]))
    if (combined.length / 6000 <= 2.3) {
      console.log('Appended dry effect', hero, cue)
      return combined
    }
    console.log('Omitted long tail', hero, cue)
  }
  return encode(voice)
}
function encode(pcm) {
  return run(pcm, [
    ...s16,
    '-i',
    'pipe:0',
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

async function record(config, hero, cue, body) {
  const signal = AbortSignal.timeout(30000)
  const response = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    signal,
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + config.apiKey,
      'Content-Type': 'application/json',
      model: engine,
    },
    body,
  })
  const bytes = await readFishAudio(response, signal)
  // Never print server bodies, request headers, reference IDs or provider URLs.
  if (!bytes) throw Error('No complete recording for ' + hero + '/' + cue + ' (HTTP ' + response.status + ')')
  return bytes
}
function verify(bytes, hero, cue) {
  const fullIntro = hero === 'rabbit' && cue === 'select'
  const alternate =
    (hero === 'soy' || hero === 'rooster') &&
    /-\d+\.mp3$/.test(cue) &&
    !(hero === 'rooster' && cue === 'select-2.mp3')
  const spoken = hero === 'veil' || alternate
  const maxSpeech = alternate && !cue.startsWith('ultimate-') ? 5 : 4.5
  const maxBytes = spoken ? maxSpeech * 6000 : 18000
  if (!validFishMp3(bytes) || (fullIntro ? bytes.length !== 39600 : bytes.length > maxBytes))
    throw Error('Invalid compact MP3 for ' + hero + '/' + cue)
  for (let i = 0; i < bytes.length; i += 144) {
    if (bytes[i] !== 255 || (bytes[i + 1] & 254) !== 242 || bytes[i + 2] !== 100 || bytes[i + 3] >> 6 !== 3)
      throw Error('Expected headerless 24 kHz mono 48 kbps CBR for ' + hero + '/' + cue)
  }
  const { seconds, rms, peak } = level(decode(bytes))
  const [min, max] = fullIntro ? [6.6, 6.6] : spoken ? [1.2, maxSpeech] : [0.88, 2.62]
  if (seconds < min || seconds > max || rms < 0.025 || peak >= 0.9999)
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
function commit(path, bytes, mode = 0o644) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const pending = path + '.' + process.pid + '.tmp'
  try {
    writeFileSync(pending, bytes, { flag: 'wx', mode })
    chmodSync(pending, mode)
    renameSync(pending, path)
  } finally {
    if (existsSync(pending)) unlinkSync(pending)
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      blueprint: { type: 'string' },
      'master-from': { type: 'string' },
      'cache-only': { type: 'boolean' },
      hero: { type: 'string' },
      cue: { type: 'string' },
      force: { type: 'boolean' },
      check: { type: 'boolean' },
      generate: { type: 'boolean' },
    },
  })
  // Offline batch mode reads only the approved filenames. Validate the
  // entire set before replacing any file. No credentials or TTS calls.
  const folder = values['master-from']
  if (folder !== undefined) {
    const hero = values.hero
    if (!folder || !['veil', 'soy', 'rooster'].includes(hero) || Object.keys(values).length !== 2)
      throw Error('Use --master-from <private folder> --hero <veil|soy|rooster>')
    const takes = VOICE_CUES.flatMap((cue) => {
      // Both of Rooster's original selections and the other supplied masters
      // are read-only. Match the primary for each cue after encoding.
      const keep = hero === 'veil' ? 0 : hero === 'rooster' && cue === 'select' ? 2 : 1
      const reference = keep ? measureAudio(where(hero, cue)).integrated : undefined
      return voiceURLs(hero, cue).slice(keep).map((url) => {
        const file = url.split('/').pop()
        const bytes = masterSpeech(readFileSync(resolve(folder, file)), hero, cue, reference)
        verify(bytes, hero, file)
        return { url, bytes }
      })
    })
    for (const { url, bytes } of takes) commit(resolve(root, url), bytes)
    console.log('Mastered', takes.length, 'local recordings without synthesis')
    return
  }
  if (
    !!values.check === !!values.generate ||
    (values.check && (values.force || values.blueprint || values['cache-only']))
  )
    throw Error('Choose --check or --generate --blueprint <private JSON>')
  if (values.generate && !values.blueprint) throw Error('Missing --blueprint <private JSON>')
  if (values.force && (!values.hero || !values.cue || values['cache-only']))
    throw Error('A paid retake needs both --hero and --cue')
  const cast = values.generate ? readCast(values.blueprint) : null
  const cache = cast && resolve(dirname(values.blueprint), '.hero-takes')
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
      let data
      let source = 'Verified'
      if (cast) {
        const take = cast.get(hero + '/' + cue)
        if (take.mastered) {
          data = take.mastered
          source = 'Reused master'
        } else {
          const file = resolve(cache, take.key + '.mp3')
          let bytes = take.local
          source = 'Local'
          if (!bytes && !values.force && existsSync(file)) {
            bytes = readFileSync(file)
            source = 'Cached'
          }
          if (!bytes) {
            if (values['cache-only']) throw Error('No saved take for ' + hero + '/' + cue)
            const config = loadFishConfig()
            if (!config) throw Error('Set FISH_AUDIO_API_KEY in the private home environment')
            if (count++) await delay(250)
            bytes = await record(config, hero, cue, take.body)
            commit(file, bytes, 0o600)
            source = 'Recorded'
          }
          data = master(bytes, hero, cue, take)
        }
      } else data = readFileSync(path)
      const stats = verify(data, hero, cue)
      if (cast) commit(path, data)
      all.push(stats)
      total += data.length
      console.log(
        source,
        hero,
        cue,
        voiceLines[hero][cue],
        stats.seconds + 's',
        data.length + 'B',
        'peak',
        round(stats.peak),
        'RMS',
        round(stats.rms),
      )
      // Numbered takes are mastered separately from the primary recording.
      for (const alternate of voiceURLs(hero, cue).slice(1)) {
        const bytes = readFileSync(resolve(root, alternate))
        const verified = verify(bytes, hero, alternate.split('/').pop())
        all.push(verified)
        total += bytes.length
        console.log('Verified', alternate, verified.seconds + 's', bytes.length + 'B', 'peak', round(verified.peak), 'RMS', round(verified.rms))
      }
    }
  if (total > 1792 * 1024) throw Error('Source library exceeds 1792 KiB')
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
