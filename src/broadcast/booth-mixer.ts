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

// Unlike a stream's estimated end, this boundary is enforced by the audio
// graph. Even a sealed live take can outlast its packet count after a stall.
interface Playback {
  until: number
  retiring?: 'interrupted' | 'cancelled'
  timer?: ReturnType<typeof setTimeout>
}

function distinct(first: Track, speaker: Speaker, take: Take) {
  const a = first.take.voice?.trim()
  const b = take.voice?.trim()
  return first.speaker !== speaker && !!a && !!b && a !== b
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
  private tracks = new Map<Track, Playback>()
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
    const state = this.tracks.get(track)
    if (!state) return
    this.tracks.delete(track)
    clearTimeout(state.timer)
    if (track.source) track.source.onended = null
    if (stop) {
      try {
        if (track.take.live) track.take.live.stop()
        else track.source?.stop()
      } catch {
        /* Already ended. */
      }
    }
    disconnect(track.source)
    disconnect(track.gain)
  }

  cancel(track: Track): void {
    const state = this.tracks.get(track)
    if (!state || state.retiring === 'cancelled') return
    clearTimeout(state.timer)
    const now = this.audio.currentTime
    const until = Math.min(state.until, now + 0.015)
    const param = track.gain?.gain
    if (this.audio.state !== 'running' || track.start > now || (!track.take.live && track.start === now))
      return this.release(track, true)
    if (until <= now) {
      // A capped live reaction is already silent. Leave it connected for
      // the worklet's final drain so it can release its port and processor.
      if (!track.take.live) return this.release(track, false)
      state.retiring = 'cancelled'
      track.take.live.stop()
      return
    }
    if (!param?.setValueAtTime || !param.linearRampToValueAtTime) return this.release(track, true)

    // Keep a fading channel reserved until it is guaranteed silent, including
    // when clear() and the first call of the next match share one audio frame.
    state.retiring = 'cancelled'
    state.until = until
    this.fadingUntil = performance.now() + 40
    this.fade(track, state, now, false)
  }

  clear() {
    for (const track of this.tracks.keys()) this.cancel(track)
  }

  dispose(done: () => void) {
    this.clear()
    const release = () => {
      for (const track of this.tracks.keys()) this.release(track, false)
      for (const node of this.nodes) disconnect(node)
      done()
    }
    const remaining = this.fadingUntil - performance.now()
    if (remaining > 0 && this.audio.state === 'running') setTimeout(release, remaining)
    else release()
  }

  watermark() {
    const samples = { lead: 0, cohost: 0 }
    for (const [track, state] of this.tracks) {
      if (!track.take.live || state.retiring === 'cancelled') continue
      const left = state.until - Math.max(track.start, this.audio.currentTime)
      samples[track.speaker] += Math.min(
        track.take.live.bufferedSamples,
        Math.max(0, Math.round(left * 48_000)),
      )
    }
    const reading = (samples: number) => ({ samples, ms: samples / 48 })
    return { lead: reading(samples.lead), cohost: reading(samples.cohost) }
  }

  play(
    speaker: Speaker,
    take: Take,
    ended: (track: Track) => void,
    start = this.audio.currentTime,
    volume = 1,
  ) {
    return this.schedule(speaker, take, ended, start, volume)
  }

  private schedule(
    speaker: Speaker,
    take: Take,
    ended: (track: Track) => void,
    start: number,
    volume: number,
    reactingTo?: Track,
  ) {
    if (!Number.isFinite(start)) return
    start = Math.max(start, this.audio.currentTime)
    // A just-cancelled reaction or ducked analyst can still be audible.
    // Wait out its envelope before reusing that channel or voice.
    for (const [other, state] of this.tracks) {
      if (state.retiring && !distinct(other, speaker, take)) start = Math.max(start, state.until)
    }
    if (reactingTo && start >= reactingTo.end) return
    const cap = reactingTo ? 1.2 : Infinity
    const until = start + Math.min(cap, take.live ? Infinity : duration(take))
    for (const [other, state] of this.tracks) {
      if (start >= state.until || until <= other.start) continue
      if (!distinct(other, speaker, take)) return
    }

    const state: Playback = { until }
    const audio = this.audio
    const track: Track = {
      speaker,
      take,
      start,
      get end() {
        if (!take.live || !Number.isFinite(duration(take))) return state.until
        const estimate = Math.max(start, audio.currentTime) + take.live.remainingSamples / 48_000
        return Math.min(state.until, estimate)
      },
    }
    this.tracks.set(track, state)
    try {
      const gain = audio.createGain?.()
      track.gain = gain
      if (gain) {
        gain.gain.value = volume
        gain.connect(this.channels[speaker])
      }
      const capped = take.live ? !!reactingTo : duration(take) > cap
      if (capped) {
        gain.gain.setValueAtTime(volume, until - 0.08)
        gain.gain.linearRampToValueAtTime(0, until)
      }
      const drain = () => {
        if (!this.tracks.has(track)) return
        this.release(track, false)
        if (!state.retiring) ended(track)
      }
      const output = gain ?? this.channels[speaker]
      if (take.live) {
        take.claim()
        take.live.start(output, start, drain)
        if (capped) this.expire(track, state)
      } else {
        const source = (track.source = audio.createBufferSource())
        source.buffer = take.decoded
        source.connect(output)
        source.onended = drain
        source.start(start)
        if (capped) source.stop(until)
      }
      return track
    } catch {
      this.release(track, true)
      return
    }
  }

  // stop(at) closes the decoder immediately. The gain enforces the audible
  // limit while this timer follows the audio clock across context suspensions.
  private expire(track: Track, state: Playback) {
    if (!this.tracks.has(track) || state.retiring) return
    const left = state.until - this.audio.currentTime
    if (left <= 0) return this.cancel(track)
    state.timer = setTimeout(() => this.expire(track, state), Math.max(16, Math.ceil(left * 1000)))
  }

  pickup(
    first: Track,
    mood: Mood | undefined,
    speaker: Speaker,
    reply: Mood | undefined,
    take: Take,
    ended: (track: Track) => void,
  ) {
    if (!this.active(first) || !Number.isFinite(first.end) || quiet(mood) || quiet(reply)) return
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
    if (
      !this.active(first) ||
      !Number.isFinite(first.end) ||
      !first.gain ||
      length < 1.8 ||
      duration(take) > 1.1
    )
      return
    const start = Math.max(this.audio.currentTime, first.start + length * 0.4)
    if (start > first.start + length * 0.65 || start + duration(take) > first.end - 0.34) return
    return this.play(speaker, take, () => {}, start, 0.72)
  }

  private active(track: Track) {
    const state = this.tracks.get(track)
    return state && !state.retiring
  }

  peakReaction(first: Track, take: Take, at: number): Track | undefined {
    if (!this.active(first) || first.speaker !== 'lead' || !first.gain) return
    return this.schedule('cohost', take, () => {}, Math.max(first.start, at), 10 ** (-2 / 20), first)
  }

  cancelPickup(first: Track, second: Track) {
    if (!this.active(first) || !this.active(second) || second.start <= this.audio.currentTime) return false
    this.release(second, true)
    const param = first.gain!.gain
    param.cancelScheduledValues?.(this.audio.currentTime)
    param.value = 1
    return true
  }

  private fade(track: Track, state: Playback, now: number, duck: boolean) {
    const { until } = state
    const param = track.gain!.gain
    const level = param.value
    param.cancelScheduledValues?.(now)
    if (until > now) {
      param.setValueAtTime(level, now)
      if (duck)
        param.linearRampToValueAtTime(level * 10 ** (-9 / 20), now + Math.min(0.07, (until - now) / 2))
      param.linearRampToValueAtTime(0, until)
    } else param.setValueAtTime(0, now)
    try {
      if (track.take.live) track.take.live.stop(state.retiring === 'cancelled' ? undefined : until)
      else track.source!.stop(until)
    } catch {
      this.release(track, true)
    }
  }

  interrupt(first: Track, speaker: Speaker, take: Take, ended: (track: Track) => void) {
    const state = this.tracks.get(first)
    const param = first.gain?.gain
    if (!state || state.retiring || !param?.linearRampToValueAtTime || !param.setValueAtTime) return
    const now = this.audio.currentTime
    const duck = first.speaker === 'cohost' && speaker === 'lead' && distinct(first, speaker, take)
    const available = first.take.live ? first.take.live.bufferedSamples / 48_000 : first.end - now
    const until = now + Math.max(0, Math.min(available, duck ? 0.35 : 0.02))

    // Reserve a clean handoff without changing the old gain or cancelling its
    // stream until the replacement has actually started or been scheduled.
    const previous = state.until
    state.until = until
    const peak = this.play(speaker, take, ended, duck ? now : until)
    if (!peak) {
      state.until = previous
      return
    }
    state.retiring = 'interrupted'
    clearTimeout(state.timer)
    this.fade(first, state, now, duck)
    return peak
  }
}
