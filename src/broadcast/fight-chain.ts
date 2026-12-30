import type { Steering } from './live-socket.ts'
import type { Callout, VoiceClause } from './types.ts'
import { fightLimits, readClause } from './voice-line.ts'

const { windowMs } = fightLimits
export type FightBeat = { call: Callout; clause: VoiceClause; reversal?: boolean }

// The window starts on the selected TV feed, even if the decoder is still
// loading. Buffer at most five facts and flush them in order on attachment.
export class FightChain {
  private beats: FightBeat[]
  private through = 1
  private transport?: Steering
  private sealed = false
  private cancelled = false
  private timer?: ReturnType<typeof setTimeout>
  private until = 0
  private latest: Callout
  separate = false
  edgeOnly = false

  constructor(
    call: Callout,
    readonly opening: VoiceClause,
    private readonly escalated?: (beat: FightBeat) => void,
  ) {
    this.latest = call
    this.beats = [{ call, clause: opening }]
    this.renew()
  }

  private renew() {
    clearTimeout(this.timer)
    this.until = performance.now() + windowMs
    this.timer = setTimeout(() => this.close(), windowMs)
  }

  private forward() {
    while (this.transport && this.through < this.beats.length) {
      if (!this.transport.append(this.beats[this.through].clause)) {
        this.edgeOnly = true
        return this.close()
      }
      const beat = this.beats[this.through++]
      this.escalated?.(beat)
    }
  }

  attach(handle: Steering) {
    if (this.cancelled || this.separate) return handle.cancel()
    this.transport = handle
    this.forward()
    if (!this.timer) this.close()
  }

  get caption() {
    return this.beats[this.through - 1]
  }

  // Leave one slot for the strongest event in an oversized batch, e.g. a
  // flash of action at the boss followed by all five kills in one frame.
  appendBatch(events: readonly Callout[], headline: Callout) {
    let heard = false
    const reserve = events.some((event) => event.id === headline.id)
    for (const event of events) {
      if (reserve && !heard && this.beats.length === fightLimits.clauses - 1 && event.id !== headline.id)
        continue
      if (this.append(event) && event.id === headline.id) heard = true
    }
    return heard
  }

  append(call: Callout) {
    const cue = call.fight
    if (!cue || !this.timer) return false
    if (this.beats.some((beat) => beat.call.id === call.id)) return true
    const previous = this.latest
    const elapsed = call.time - previous.time
    if (elapsed < 0 || call.time > previous.time + windowMs / 1000 || performance.now() >= this.until) {
      this.close()
      return false
    }
    if (cue.kind === 'dive' || cue.kind === 'chase' || cue.kind === 'contest') return false
    const flipped = call.team !== 2 && previous.team !== 2 && call.team !== previous.team
    const turned = cue.target !== undefined && cue.target === previous.fight?.source
    const clause = readClause((turned || flipped) && cue.reversal ? cue.reversal : cue.next)
    if (!clause) return false
    this.latest = call
    this.beats.push({ call, clause, reversal: !!((turned || flipped) && cue.reversal) })
    this.renew()
    this.forward()
    if (this.beats.length === fightLimits.clauses) this.close()
    return true
  }

  private close() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.transport && !this.sealed) {
      this.sealed = true
      this.transport.close()
    }
  }

  // EOF marks the exact prefix sent upstream. A racing append after the
  // host cut-off can still be spoken separately without rebuying the prefix.
  drained(sent: number) {
    this.transport = undefined
    this.close()
    this.through = sent
    this.edgeOnly = true
  }

  // Only before the first take reaches the mixer. A sent request may have
  // spent the entire budget even when no audio made it back to the viewer.
  fallback(edgeOnly: boolean) {
    if (this.separate) return
    this.transport?.cancel()
    this.transport = undefined
    this.edgeOnly ||= edgeOnly
    this.separate = true
    this.through = 1
  }

  next() {
    if (this.through >= this.beats.length) return
    this.separate = true
    let beat = this.beats[this.through++]
    // Multiple medals for one takedown need just the fullest call. Never
    // coalesce distinct victims, including a simultaneous team wipe.
    const target = beat.call.fight?.target
    while (target !== undefined && this.beats[this.through]?.call.fight?.target === target)
      beat = this.beats[this.through++]
    return beat
  }

  cancel() {
    this.cancelled = true
    this.transport?.cancel()
    this.transport = undefined
    this.close()
  }
}
