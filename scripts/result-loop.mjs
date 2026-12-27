// Check real MP3 decoding and the samples Web Audio returns at the splice.
// The two browser engines disagree on whether encoder padding is included.
import assert from 'node:assert/strict'
import { endingRange, endings } from '../src/view/music.ts'

export async function checkLoops(page) {
  for (const id of endings) {
    for (const sampleRate of [44100, 48000]) {
      const handle = await page.evaluateHandle(
        async ({ id, sampleRate }) => {
          const ctx = new OfflineAudioContext(2, 16384, sampleRate)
          const response = await fetch('./audio/' + id + '.mp3')
          return { ctx, buffer: await ctx.decodeAudioData(await response.arrayBuffer()) }
        },
        { id, sampleRate },
      )
      const duration = await handle.evaluate(({ buffer }) => buffer.duration)
      const loop = endingRange(id, { duration, sampleRate })
      const splice = await page.evaluate(
        async ({ handle: { ctx, buffer }, loop }) => {
          const source = ctx.createBufferSource()
          source.buffer = buffer
          source.loop = true
          source.loopStart = loop.start
          source.loopEnd = loop.end
          source.connect(ctx.destination)
          const split = 8192
          const original = buffer.getChannelData(0)
          const start = Math.round(loop.start * ctx.sampleRate)
          const before = Math.round(loop.end * ctx.sampleRate)
          const reference = new Float32Array(split * 2)
          reference.set(original.slice(before - split, before))
          reference.set(original.slice(start, start + split), split)
          source.start(0, loop.end - split / ctx.sampleRate)
          const pcm = (await ctx.startRendering()).getChannelData(0)
          let step = 0,
            energy = 0
          for (let i = split - 4; i <= split + 4; i++)
            step = Math.max(step, Math.abs(pcm[i] - pcm[i - 1]))
          for (const sample of pcm) energy += sample * sample
          // A browser may round the fractional start time by one sample.
          let error = 1
          for (let lag = -1; lag <= 1; lag++) {
            let e = 0
            for (let i = 1; i < pcm.length - 1; i++) e += (pcm[i] - reference[i + lag]) ** 2
            error = Math.min(error, Math.sqrt(e / energy))
          }
          return { step, error, rms: Math.sqrt(energy / pcm.length) }
        },
        { handle, loop },
      )
      await handle.dispose()
      console.log(id, sampleRate, 'decoded', duration, 'play', loop, 'splice', splice)
      assert(Math.abs(loop.end - loop.start - (id === 'milky-victory' ? 27 : 24)) < 1e-4)
      assert(splice.step < 0.13 && splice.error < 0.02 && splice.rms > 0.01)
    }
  }
}
