import { delayedEvent, delayedLead } from '../src/broadcast/delayed.ts'
import { MAX_PACKETS } from '../src/broadcast/live-packet.ts'
import type { Timeline } from '../src/broadcast/types.ts'
import type { Frame, Lang } from '../src/sim/types.ts'
import type { BoothListener } from './audience.ts'
import { FightInput } from './fight-input.ts'
import type { Listener } from './live-take.ts'
import type { SpeechCache } from './speech-core.ts'

type Script = Parameters<SpeechCache['live']>[0]
type Head = Parameters<Listener['start']>

// A private take for one opted-in viewer. Use the uncached steering path
// even for a closed sentence so a future result never enters a shared cache.
class Preview implements Listener {
  readonly controller = new AbortController()
  readonly input: FightInput
  readonly result: Promise<number>
  private first?: Head
  private packets: Buffer[] = []
  private sink?: Listener
  private expiry?: ReturnType<typeof setTimeout>
  visible = false

  constructor(
    readonly tick: number,
    readonly open: boolean,
    first: FightInput['first'],
    speech: SpeechCache,
  ) {
    this.input = new FightInput(first)
    if (!open) this.input.close()
    this.result = speech.steer(this.input, this.controller.signal, this)
    // A rejection can precede the public frame. Keep that result for the
    // actual requester, including ambiguity about whether a call was billed.
    void this.result.catch(() => {})
  }

  start(...header: Head) {
    if (this.controller.signal.aborted) return
    if (this.sink) this.sink.start(...header)
    else this.first = header
  }

  packet(bytes: Buffer) {
    if (this.controller.signal.aborted) return
    if (this.sink) this.sink.packet(bytes)
    else if (this.packets.length < MAX_PACKETS) this.packets.push(bytes)
    else this.cancel()
  }

  release(expire: () => void) {
    if (this.visible) return
    this.visible = true
    // An unloaded renderer may receive its first playable frame late. A
    // stopped simulation by itself can never run this wall-clock timer.
    this.expiry = setTimeout(expire, 8000)
    this.expiry.unref?.()
  }

  attach(sink: Listener) {
    clearTimeout(this.expiry)
    this.sink = sink
    if (this.first) sink.start(...this.first)
    for (const bytes of this.packets) {
      if (this.controller.signal.aborted) break
      sink.packet(bytes)
    }
    this.packets = []
    return this.result
  }

  cancel() {
    clearTimeout(this.expiry)
    this.controller.abort()
    this.input.close()
    this.packets = []
  }
}

export class DelayedSpeech implements BoothListener {
  private held?: Preview
  private previous = -1
  private detached = false

  constructor(
    private readonly lang: Lang,
    private readonly speech: SpeechCache,
    private readonly permitted: () => boolean,
  ) {}

  get busy() {
    return !!this.held
  }

  preview(frame: Frame, add: Timeline) {
    if (this.held || this.detached || frame.tick <= this.previous) return
    const event = delayedEvent(frame, add)
    this.offer(frame.tick, event && delayedLead(this.lang, frame, event))
  }

  // Room owners can send the same private lead over a service binding.
  // It stays unclaimable until the tape releases the corresponding tick.
  offer(tick: number, lead: ReturnType<typeof delayedLead>) {
    if (this.detached || tick <= this.previous) return
    this.previous = tick
    if (this.held) return
    if (!lead || !this.permitted()) return
    this.held = new Preview(
      tick,
      lead.open,
      { ...lead.clause, lang: this.lang, speaker: 'lead' },
      this.speech,
    )
  }

  release(tick: number) {
    const held = this.held
    if (!held || tick < held.tick) return
    held.release(() => {
      if (this.held === held) this.discard()
    })
  }

  claim(line: Script, opening?: FightInput['first']) {
    const held = this.held
    if (!held || !held.visible || line.clauses || line.lang !== this.lang || line.speaker !== 'lead') return
    const { first } = held.input
    if (line.text !== first.text || line.mood !== first.mood) return
    if (opening && (!held.open || opening.cue !== first.cue)) return
    this.held = undefined
    if (opening) held.input.adopt()
    else held.input.close()
    return held
  }

  private discard() {
    this.held?.cancel()
    this.held = undefined
  }

  detach() {
    this.detached = true
    this.discard()
  }
}
