import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'

export const ffmpeg = process.env.FFMPEG || 'ffmpeg'
export const ff = [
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

// Measure encoded MP3s before publishing, including an in-memory candidate.
export function measureAudio(source, effects = '') {
  const input = Buffer.isBuffer(source) ? source : undefined
  const path = input ? 'pipe:0' : source
  const result = spawnSync(
    ffmpeg,
    [...ff, '-i', path, '-af', effects + 'ebur128=peak=true', '-f', 'null', '-'],
    {
      encoding: 'utf8',
      maxBuffer: 2 << 20,
      input,
      timeout: 30000,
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
