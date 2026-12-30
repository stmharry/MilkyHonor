// One mono source per take. All counters except clock frames are in 48 kHz PCM.
const rate = 48000
const fadeFrames = Math.round(0.015 * sampleRate)

class BoothPCM extends AudioWorkletProcessor {
  constructor({ processorOptions: { capacity, prebuffer, rebuffer } }) {
    super()
    this.ring = new Float32Array(capacity)
    this.prebuffer = prebuffer
    this.rebuffer = rebuffer
    this.written = this.read = this.reported = this.phase = 0
    this.start = this.stop = Infinity
    this.fade = fadeFrames
    this.waiting = true
    this.sealed = this.done = false
    this.port.onmessage = ({ data }) => {
      if (data === 'dispose') this.done = true
      else if (data === 'seal') this.sealed = true
      else if (data instanceof Float32Array) {
        const offset = this.written % capacity
        const first = Math.min(capacity - offset, data.length)
        this.ring.set(data.subarray(0, first), offset)
        if (first < data.length) this.ring.set(data.subarray(first))
        this.written += data.length
      } else if ('start' in data) this.start = Math.round(data.start * sampleRate)
      else if ('stop' in data) {
        // If the last packet is almost spent, fit the fade to its remaining PCM.
        const tail = Math.ceil(((this.written - this.read) * sampleRate - this.phase) / rate)
        const at = Number.isFinite(data.stop) ? Math.round(data.stop * sampleRate) : currentFrame + fadeFrames
        if (this.stop <= at) return
        this.stop = Math.min(currentFrame + tail, at)
        this.fade = Math.min(fadeFrames, this.stop - currentFrame)
        this.sealed = true
      }
    }
  }

  process(_inputs, outputs) {
    if (this.done) return false
    const out = outputs[0][0]
    const end = currentFrame + out.length
    if (end <= this.start) return true
    if (this.sealed || this.written - this.read >= this.prebuffer) this.waiting = false

    // Keep a rational source position across render quanta and ring wraps.
    // On starvation the zeroed output continues, but the source clock pauses.
    const ring = this.ring
    for (let i = Math.max(0, this.start - currentFrame); !this.waiting && i < out.length; i++) {
      const remaining = this.stop - (currentFrame + i)
      const available = this.written - this.read
      if (remaining <= 0 || (this.sealed && !available)) break
      const next = this.phase + rate
      const step = Math.floor(next / sampleRate)
      if (!this.sealed && available < Math.max(step, this.phase ? 2 : 1)) {
        this.waiting = true
        // Older clients at this URL only understand sample counts and 'ended'.
        if (this.rebuffer) {
          this.prebuffer = this.rebuffer
          this.port.postMessage('starved')
        }
        break
      }
      const a = ring[this.read % ring.length]
      const b = available > 1 ? ring[(this.read + 1) % ring.length] : a
      out[i] = (a + (b - a) * (this.phase / sampleRate)) * Math.min(1, remaining / this.fade)
      this.read += Math.min(available, step)
      this.phase = next - step * sampleRate
    }

    this.done = end >= this.stop || (this.sealed && this.read === this.written)
    if (
      this.read !== this.reported &&
      (this.done || this.waiting || this.read === this.written || this.read - this.reported >= rate / 100)
    ) {
      this.reported = this.read
      this.port.postMessage(this.read)
    }
    if (this.done) this.port.postMessage('ended')
    return !this.done
  }
}

registerProcessor('booth-pcm-v1', BoothPCM)
