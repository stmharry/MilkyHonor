import type { Mood, Speaker } from './types.ts'
import { duration, type Take } from './voice-buffer.ts'

function disconnect(node?: AudioNode) {
  try {
    node?.disconnect?.()
  } catch {
    /* The audio device was already released. */
  }
}

export interface Track {
  source?: AudioBufferSourceNode
  gain?: GainNode
  speaker: Speaker
  take: Take
  start: number
  end: number
}

const quiet = (mood?: Mood) => mood === 'analytic' || mood === 'calm' || mood === 'somber'

// Look for a drop to a quarter of the preceding energy in 20 ms windows.
// With no clear decay (or no PCM access), use a short, fixed pickup.
function pickupTime(first: Track) {
  const buffer = first.take.decoded
  const earliest = Math.max(first.start + duration(first.take) * 0.7, first.end - 0.34)
  if (earliest > first.end - 0.16) return
  let samples
  try {
    samples = buffer?.getChannelData?.(0)
  } catch {
    /* The decoder may expose duration alone. */
  }
  if (samples && buffer?.sampleRate) {
    const size = Math.round(buffer.sampleRate * 0.02)
    let peak = 0
    for (let left = 26; left >= 8; left--) {
      const offset = samples.length - left * size
      let energy = 0
      for (let i = Math.max(offset, 0); i < offset + size; i++) energy += samples[i] ** 2
      peak = Math.max(peak, energy)
      const at = first.end - left * 0.02
      if (at >= earliest && energy < peak * 0.25) return at
    }
  }
  return Math.max(earliest, first.end - 0.22)
}

/** One shared output for the booth. Envelopes belong to sources so cancelling
 * a scheduled response can never change the next take's gain. */
export class BoothMixer {
  private tracks = new Set<Track>()
  private nodes: AudioNode[] = []
  private fadingUntil = 0
  private channels: Record<Speaker, AudioNode>

  constructor(private audio: AudioContext) {
    let bus: AudioNode = audio.destination
    try {
      const compressor = audio.createDynamicsCompressor?.()
      if (compressor) {
        compressor.threshold.value = -10
        compressor.ratio.value = 3.5
        compressor.attack.value = 0.004
        compressor.connect(bus)
        this.nodes.push(compressor)
        bus = compressor
      }
    } catch {
      /* Basic Web Audio implementations can omit dynamics. */
    }
    const channel = (pan: number) => {
      try {
        const panner = audio.createStereoPanner?.()
        if (panner) {
          panner.pan.value = pan
          panner.connect(bus)
          this.nodes.push(panner)
          return panner
        }
      } catch {
        /* Keep mono output. */
      }
      return bus
    }
    this.channels = { lead: channel(-0.2), cohost: channel(0.2) }
  }

  private release(track: Track, stop: boolean) {
    if (!this.tracks.delete(track)) return
    if (track.take.live && stop) {
      // Keep the output path connected until the worklet completes its 15 ms
      // envelope. Its drain callback can no longer advance a replacement turn.
      this.fadingUntil = performance.now() + 40
      track.take.live.stop()
      return
    }
    if (track.source) {
      track.source.onended = null
      if (stop) {
        try {
          track.source.stop()
        } catch {
          /* Already ended. */
        }
      }
      disconnect(track.source)
    }
    disconnect(track.gain)
  }

  clear() {
    for (const track of this.tracks) this.release(track, true)
  }

  dispose(done: () => void) {
    this.clear()
    const release = () => {
      for (const node of this.nodes) disconnect(node)
      done()
    }
    const remaining = this.fadingUntil - performance.now()
    if (remaining > 0 && this.audio.state === 'running') setTimeout(release, remaining)
    else release()
  }

  watermark() {
    const samples = { lead: 0, cohost: 0 }
    for (const track of this.tracks) {
      if (track.take.live) samples[track.speaker] += track.take.live.bufferedSamples
    }
    const reading = (samples: number) => ({ samples, ms: samples / 48 })
    return { lead: reading(samples.lead), cohost: reading(samples.cohost) }
  }

  // All three kinds of overlap pass through this check, including a reaction
  // arriving after a follow-up has already been scheduled on the same channel.
  play(
    speaker: Speaker,
    take: Take,
    ended: (track: Track) => void,
    start = this.audio.currentTime,
    volume = 1,
  ) {
    const end = start + duration(take)
    for (const other of this.tracks) {
      if (start >= other.end || end <= other.start) continue
      if (!take.voice || !other.take.voice || take.voice === other.take.voice || speaker === other.speaker)
        return
    }
    const track: Track = { speaker, take, start, end }
    this.tracks.add(track)
    try {
      const gain = this.audio.createGain?.()
      track.gain = gain
      if (gain) {
        gain.gain.value = volume
        gain.connect(this.channels[speaker])
      }
      const drain = () => {
        if (!this.tracks.has(track)) return disconnect(track.gain)
        this.release(track, false)
        ended(track)
      }
      const output = gain ?? this.channels[speaker]
      if (take.live) {
        take.claim()
        take.live.start(output, start, drain)
        if (!Number.isFinite(end))
          void take.live.lengthKnown.then(() => {
            // Underruns postpone the actual tail. Count unplayed PCM from the
            // audio clock, never from a wall-clock estimate of sentence length.
            if (this.tracks.has(track) && !Number.isFinite(track.end)) {
              track.end = Math.max(start, this.audio.currentTime) + take.live.remainingSamples / 48_000
            }
          })
      } else {
        const source = (track.source = this.audio.createBufferSource())
        source.buffer = take.decoded
        source.connect(output)
        source.onended = drain
        source.start(start)
      }
      return track
    } catch {
      this.release(track, true)
      return
    }
  }

  pickup(
    first: Track,
    mood: Mood | undefined,
    speaker: Speaker,
    reply: Mood | undefined,
    take: Take,
    ended: (track: Track) => void,
  ) {
    if (!Number.isFinite(first.end) || quiet(mood) || quiet(reply)) return
    const param = first.gain?.gain
    if (!param?.linearRampToValueAtTime || !param.setValueAtTime) return
    const at = pickupTime(first)
    if (at === undefined) return
    const start = Math.max(at, this.audio.currentTime)
    // Never create an overlap too short to read, or a reply ending first.
    if (first.end - start < 0.1599 || start + duration(take) <= first.end) return
    const second = this.play(speaker, take, ended, start)
    if (second) {
      param.setValueAtTime(1, Math.max(this.audio.currentTime, first.end - 0.22))
      param.linearRampToValueAtTime(0.72, first.end)
    }
    return second
  }

  reaction(first: Track, speaker: Speaker, take: Take) {
    const length = duration(first.take)
    if (!Number.isFinite(first.end) || !first.gain || length < 1.8 || duration(take) > 1.1) return
    const start = Math.max(this.audio.currentTime, first.start + length * 0.4)
    if (start > first.start + length * 0.65 || start + duration(take) > first.end - 0.34) return
    return this.play(speaker, take, () => {}, start, 0.72)
  }

  cancelPickup(first: Track, second: Track) {
    if (second.start <= this.audio.currentTime) return false
    this.release(second, true)
    const param = first.gain!.gain
    param.cancelScheduledValues?.(this.audio.currentTime)
    param.value = 1
    return true
  }

  interrupt(first: Track, speaker: Speaker, take: Take, ended: (track: Track) => void) {
    const now = this.audio.currentTime
    const param = first.gain?.gain
    if (
      (!first.source?.stop && !first.take.live) ||
      !param?.linearRampToValueAtTime ||
      !param.setValueAtTime ||
      this.tracks.size !== 1 ||
      first.end - now < 0.4 ||
      (first.take.live && first.take.live.bufferedSamples < 19_200) ||
      duration(take) < 0.4
    )
      return
    const peak = this.play(speaker, take, ended, now)
    if (!peak) return
    param.setValueAtTime(1, now)
    param.linearRampToValueAtTime(0.22, now + 0.12)
    param.linearRampToValueAtTime(0, now + 0.4)
    first.end = now + 0.4
    if (first.take.live) first.take.live.stop(first.end)
    else first.source!.stop(first.end)
    return peak
  }
}
