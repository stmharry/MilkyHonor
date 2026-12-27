import type { Mood, Speaker } from './types.ts'
import type { Take } from './voice-buffer.ts'

function disconnect(node?: AudioNode) {
  try {
    node?.disconnect?.()
  } catch {
    /* The audio device was already released. */
  }
}

export interface Track {
  source: AudioBufferSourceNode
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
  const earliest = Math.max(first.start + buffer.duration * 0.7, first.end - 0.34)
  if (earliest > first.end - 0.16) return
  let samples
  try {
    samples = buffer.getChannelData?.(0)
  } catch {
    /* The decoder may expose duration alone. */
  }
  if (samples && buffer.sampleRate) {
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
    track.source.onended = null
    if (stop) {
      try {
        track.source.stop()
      } catch {
        /* Already ended. */
      }
    }
    disconnect(track.source)
    disconnect(track.gain)
  }

  clear() {
    for (const track of this.tracks) this.release(track, true)
  }

  dispose() {
    this.clear()
    for (const node of this.nodes) disconnect(node)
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
    const end = start + take.decoded.duration
    for (const other of this.tracks) {
      if (start >= other.end || end <= other.start) continue
      if (!take.voice || !other.take.voice || take.voice === other.take.voice || speaker === other.speaker)
        return
    }
    let source: AudioBufferSourceNode
    try {
      source = this.audio.createBufferSource()
    } catch {
      return
    }
    const track: Track = { source, speaker, take, start, end }
    this.tracks.add(track)
    try {
      const gain = this.audio.createGain?.()
      track.gain = gain
      if (gain) {
        gain.gain.value = volume
        gain.connect(this.channels[speaker])
      }
      source.buffer = take.decoded
      source.connect(gain ?? this.channels[speaker])
      source.onended = () => {
        if (!this.tracks.has(track)) return
        this.release(track, false)
        ended(track)
      }
      source.start(start)
      return track
    } catch {
      this.release(track, false)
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
    if (first.end - start < 0.1599 || start + take.decoded.duration <= first.end) return
    const second = this.play(speaker, take, ended, start)
    if (second) {
      param.setValueAtTime(1, Math.max(this.audio.currentTime, first.end - 0.22))
      param.linearRampToValueAtTime(0.72, first.end)
    }
    return second
  }

  reaction(first: Track, speaker: Speaker, take: Take) {
    const duration = first.take.decoded.duration
    if (!Number.isFinite(first.end) || !first.gain || duration < 1.8 || take.decoded.duration > 1.1) return
    const start = Math.max(this.audio.currentTime, first.start + duration * 0.4)
    if (start > first.start + duration * 0.65 || start + take.decoded.duration > first.end - 0.34) return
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
      !first.source.stop ||
      !param?.linearRampToValueAtTime ||
      !param.setValueAtTime ||
      this.tracks.size !== 1 ||
      first.end - now < 0.4 ||
      take.decoded.duration < 0.4
    )
      return
    const peak = this.play(speaker, take, ended, now)
    if (!peak) return
    param.setValueAtTime(1, now)
    param.linearRampToValueAtTime(0.22, now + 0.12)
    param.linearRampToValueAtTime(0, now + 0.4)
    first.end = now + 0.4
    first.source.stop(first.end)
    return peak
  }
}
