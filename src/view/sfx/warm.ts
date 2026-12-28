// The live path can still play immediately if a cue beats its idle pass.
export type Synthesis = Generator<void, AudioBuffer>
export type Buffers = Pick<BaseAudioContext, 'createBuffer'>

// A PCM buffer has no clock or output. Browsers supporting the constructor
// can fill it while the splash is still up, without requesting an audio session.
export const detachedBuffers: Buffers = {
  createBuffer(numberOfChannels, length, sampleRate) {
    return new AudioBuffer({ numberOfChannels, length, sampleRate })
  },
}

export function finish(work: Synthesis) {
  let step = work.next()
  while (!step.done) step = work.next()
  return step.value
}

// Yield after at most eight 1024-sample blocks, even on coarse clocks.
// During busy scenes a timeout still permits one small slice of progress.
export function warm(work: Generator<void>) {
  let cancel: (() => void) | undefined
  function schedule() {
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(slice, { timeout: 12 })
      cancel = () => globalThis.cancelIdleCallback?.(id)
    } else {
      const timer = setTimeout(slice, 16)
      cancel = () => clearTimeout(timer)
    }
  }
  function slice(deadline?: IdleDeadline) {
    if (!cancel) return
    cancel = undefined
    const budget = deadline && !deadline.didTimeout ? Math.min(1, deadline.timeRemaining()) : 1
    const end = performance.now() + budget
    try {
      for (let i = 0; i < 8 && performance.now() < end; i++) {
        if (work.next().done) return
      }
    } catch {
      // Speculative allocations must never break activation or playback.
      return
    }
    schedule()
  }
  schedule()
  return () => {
    cancel?.()
    cancel = undefined
  }
}
