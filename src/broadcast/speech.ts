import { BoothMixer, type Track } from './booth-mixer.ts'
import { duration, VoiceBuffer, type Copy, type Take } from './voice-buffer.ts'
import { FightChain, type FightBeat } from './fight-chain.ts'
import type { Lang } from '../sim/types.ts'
import type { Callout, Mood, Speaker, VoiceTurn } from './types.ts'
import { fightLimits, plainLine, readClause, readClauses } from './voice-line.ts'

const locale = { tw: 'zh-TW', en: 'en-US', cn: 'zh-CN' }
const prosody: Record<Mood, { rate: number; pitch: number }> = {
  hype: { rate: 1.11, pitch: 1.1 },
  shock: { rate: 1.08, pitch: 1.12 },
  tense: { rate: 1.04, pitch: 1.04 },
  playful: { rate: 1, pitch: 1.05 },
  analytic: { rate: 0.96, pitch: 0.97 },
  somber: { rate: 0.94, pitch: 0.92 },
  dry: { rate: 0.96, pitch: 0.96 },
  calm: { rate: 1, pitch: 0.98 },
}
export const aceRank = 4
export const victoryRank = 5
const maxWait = 7500
const breathMs = 150
const audioDeadline = 5600 // Server allows 5.2s for Fish and Edge, plus client transfer and decode.
type Line = Copy & {
  id: number
  index: number
  rank: number
  at: number
  peak: boolean
  reply?: Line
  reaction?: VoiceTurn
}
type Preparation = { line: Line; controller: AbortController; take: Promise<Take | undefined> }
export type SpeechMode = 'fish' | 'neural' | 'system' | 'pending'

function fresh(line: Line, now: number) {
  return line.rank >= aceRank || now - line.at <= maxWait
}

function clippedLine(text: string) {
  return plainLine([...text.normalize('NFC')].slice(0, 240).join(''))
}

// Give all voices the same plain text while keeping the ticker untouched.
function spokenText(lang: Lang, call: Callout, rank: number) {
  if (typeof call.spoken === 'string') {
    const spoken = clippedLine(call.spoken)
    if (spoken) return spoken
  }
  if (typeof call.title !== 'string' || typeof call.body !== 'string') return
  const english = lang === 'en'
  function phrase(value: string) {
    const text = value
      .replace(/\p{Cf}/gu, '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/gu, ' ')
    if (english) return text.replace(/ *· */g, ', ')
    return text
      .replace(/ *[·,，:：;；] */g, '，')
      .replace(/ *[.。] */g, '。')
      .replace(/ *[!！] */g, '！')
      .replace(/ *[?？] */g, '？')
  }
  const title = phrase(call.title)
  const body = phrase(call.body)
  const stop = rank >= 3 ? (english ? '!' : '！') : english ? '.' : '，'
  const intro = title && !/[.!?,。！？，]$/.test(title) ? title + stop : title
  return clippedLine((intro + (english ? ' ' : '') + body).trim())
}

function validMood(value: unknown): value is Mood {
  return typeof value === 'string' && Object.hasOwn(prosody, value)
}

function cleanTurn(lang: Lang, turn?: VoiceTurn): VoiceTurn | undefined {
  if (
    !turn ||
    (turn.speaker !== 'lead' && turn.speaker !== 'cohost') ||
    typeof turn.text !== 'string' ||
    !validMood(turn.mood)
  )
    return
  const text = clippedLine(turn.text)
  if (!text) return
  const copy = { speaker: turn.speaker, mood: turn.mood, text }
  if (turn.clauses === undefined) return copy
  const clauses = readClauses(lang, turn.clauses, text)
  if (clauses) return { ...copy, clauses }
}

function script(lang: Lang, call: Callout, rank: number): Line | undefined {
  const info = { id: call.id, rank, at: performance.now(), peak: call.peak === true }
  const turns = Array.isArray(call.turns) ? Array.from(call.turns, (turn) => cleanTurn(lang, turn)) : []
  if (turns.length && turns.every((turn) => !!turn)) {
    let reply: Line | undefined
    for (let index = turns.length - 1; index >= 0; index--) {
      reply = { ...info, ...turns[index]!, index, reply }
    }
    reply!.reaction = cleanTurn(lang, call.reaction)
    return reply
  }
  const text = spokenText(lang, call, rank)
  const mood = validMood(call.mood) ? call.mood : undefined
  if (text) return { ...info, index: 0, text, mood, reaction: cleanTurn(lang, call.reaction) }
}

function fightLine({ call, clause }: FightBeat, rank: number): Line {
  return {
    id: call.id,
    rank,
    at: performance.now(),
    peak: !!call.peak,
    index: 0,
    speaker: 'lead',
    text: clause.text,
    mood: clause.mood,
  }
}

function systemVoice(synth: SpeechSynthesis, language: string, speaker: Speaker) {
  // Web Speech exposes names and locales, but no standard gender field.
  const male = /\b(male|david|daniel|alex|guy|mark|aaron)\b|yun(jhe|jian|xi|yang)|ting-wei|男/i
  const female = /\b(female|zira|samantha|victoria|karen|aria|jenny)\b|hsiao|xiao|mei-jia|ting-ting|女/i
  const preferred = speaker === 'lead' ? male : female
  const matches =
    synth.getVoices?.().filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === language.slice(0, 2)) ?? []
  const local = matches.filter((v) => v.lang.replace('_', '-').toLowerCase() === language.toLowerCase())
  return (
    local.find((v) => preferred.test(v.name)) ??
    matches.find((v) => preferred.test(v.name)) ??
    local[0] ??
    matches[0]
  )
}

// Use only the server to which the operator explicitly connected. A Pages
// install with no room server has no reason to send a POST to its own origin.
export function speechEndpoint(socket?: string) {
  if (!socket) return
  const url = new URL(socket)
  if (url.protocol !== 'wss:' && url.protocol !== 'ws:') return
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
  return new URL('/tts', url).href
}

export class CommentarySpeech {
  private synth?: SpeechSynthesis
  private active?: SpeechSynthesisUtterance
  private engine?: typeof AudioContext
  private audio?: AudioContext
  private mixer?: BoothMixer
  private unlockBuffer?: AudioBufferSourceNode
  private source?: Track
  private pickup?: Track
  private reaction?: AbortController
  private reply?: Line
  private buffered?: () => void
  private listening = false
  private controller?: AbortController
  private deadline?: ReturnType<typeof setTimeout>
  private breath?: ReturnType<typeof setTimeout>
  private generation = 0
  private current?: Line
  private fight?: FightChain
  private next?: Line
  private last = -Infinity
  private rank = -1
  private enabled = false
  private clips?: VoiceBuffer
  private ahead?: Preparation
  private prepareAt?: ReturnType<typeof setTimeout>
  private warmed = false
  private provider: SpeechMode = 'pending'

  get mode(): SpeechMode {
    if (this.pickup && this.audio!.currentTime >= this.pickup.start)
      return this.pickup.take.fish ? 'fish' : 'neural'
    return this.provider
  }

  constructor(
    private lang: Lang,
    server?: string,
  ) {
    const url = speechEndpoint(server)
    if (typeof window === 'undefined') return
    if (url) {
      this.clips = new VoiceBuffer(url, lang)
      this.engine =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    }
    try {
      if (typeof window.SpeechSynthesisUtterance === 'function') {
        const synth = window.speechSynthesis
        if (typeof synth?.speak === 'function' && typeof synth.cancel === 'function') this.synth = synth
      }
    } catch {
      /* Some webviews deny access to system voices. */
    }
  }

  get floor(): { id: number; speaker: Speaker; index: number; text?: string } | undefined {
    if (!this.playing) return
    if (this.fight) {
      const { call, clause } = this.fight.caption
      return { id: call.id, speaker: 'lead', index: 0, text: clause.text }
    }
    const line = this.pickup && this.audio!.currentTime >= this.pickup.start ? this.reply : this.current
    if (line) return { id: line.id, speaker: line.speaker ?? 'lead', index: line.index }
  }

  // Unplayed Opus samples on the 48 kHz stream clock, separately for each
  // on-air or scheduled caster. Playback stays authoritative across stalls.
  get watermark() {
    return this.mixer?.watermark() ?? { lead: { samples: 0, ms: 0 }, cohost: { samples: 0, ms: 0 } }
  }

  get available() {
    return !!(this.engine || this.synth)
  }
  // A suspended context can have a fully decoded line. Keep that line and
  // its provider while offering a gesture distinct from the mute switch.
  get needsGesture() {
    return !!(this.enabled && this.audio && this.audio.state !== 'running' && this.audio.state !== 'closed')
  }
  resumeFromGesture() {
    if (this.needsGesture) this.unlock()
  }
  get voice() {
    return this.enabled
  }
  private get playing() {
    return !!(this.source || this.active)
  }

  // Keep a queued or playing winner credit across a quick rematch. The
  // two-caster script puts the name first, so its aside can stay behind.
  nextRound() {
    if (this.fight) return this.silence()
    const rank = Math.max(this.current?.rank ?? 0, this.next?.rank ?? 0)
    if (rank < aceRank || (rank < victoryRank && (this.current?.speaker || this.reply || this.next?.speaker)))
      return this.silence()
    if (this.next?.rank === victoryRank) {
      this.next.reply = undefined
      this.next.reaction = undefined
    }
    if (this.reply && (!this.pickup || this.mixer!.cancelPickup(this.source!, this.pickup))) {
      this.pickup = this.reply = undefined
      this.dropAhead()
    }
    this.reaction?.abort()
    this.last = -Infinity
    if (this.next && this.next.rank < aceRank) {
      this.next = undefined
      this.dropAhead()
    }
    if (this.current && !this.playing && this.current.rank < aceRank) this.cancelPreparation()
  }

  // Drop the previous match or timebase without giving up the AudioContext
  // that the operator already unlocked by tapping the voice control.
  silence() {
    this.next = undefined
    this.dropAhead()
    this.last = -Infinity
    clearTimeout(this.breath)
    this.breath = undefined
    this.cancelPreparation()
    this.provider = this.audio ? 'pending' : 'system'
    this.source = this.pickup = this.reply = undefined
    this.reaction?.abort()
    this.reaction = undefined
    if (this.unlockBuffer) {
      this.unlockBuffer.onended = null
      try {
        this.unlockBuffer.stop?.()
        this.unlockBuffer.disconnect?.()
      } catch {
        /* Already released. */
      }
      this.unlockBuffer = undefined
    }
    this.mixer?.clear()
    this.clips?.clear()
    if (!this.active) return
    this.active.onend = this.active.onerror = null
    this.active = undefined
    try {
      this.synth?.cancel()
    } catch {
      this.synth = undefined
    }
  }

  // resume() may stay pending until a trusted gesture, or reject without
  // changing state. Keep an already decoded line outside the network deadline.
  private removeUnlock() {
    if (!this.listening) return
    this.listening = false
    window.removeEventListener?.('pointerdown', this.unlock, { capture: true })
    window.removeEventListener?.('keydown', this.unlock, { capture: true })
  }

  private monitor = () => {
    const audio = this.audio
    if (!this.enabled || !audio || audio.state === 'closed') return this.removeUnlock()
    if (audio.state === 'running') {
      this.removeUnlock()
      const play = this.buffered
      this.buffered = undefined
      play?.()
    } else if (!this.listening && typeof window.addEventListener === 'function') {
      this.listening = true
      window.addEventListener('pointerdown', this.unlock, { capture: true, once: true })
      window.addEventListener('keydown', this.unlock, { capture: true, once: true })
    }
  }

  private unlock = () => {
    this.removeUnlock()
    if (this.audio) void this.resume(this.audio)
  }

  private async resume(audio: AudioContext) {
    if (!this.enabled || this.audio !== audio) return
    this.monitor()
    try {
      await audio.resume?.()
    } catch {
      /* A gesture may be required. */
    }
    if (this.audio === audio) this.monitor()
  }

  setVoice(enabled: boolean) {
    if (this.enabled && enabled) return
    this.enabled = enabled && this.available
    if (!this.enabled) {
      this.silence()
      const mixer = this.mixer
      this.mixer = undefined
      const audio = this.audio
      this.removeUnlock()
      if (audio) audio.removeEventListener?.('statechange', this.monitor)
      this.audio = undefined
      const close = () => {
        void audio?.close?.()?.catch(() => {})
      }
      if (mixer) mixer.dispose(close)
      else close()
      return
    }
    // Unlock Web Audio in the button's activation handler (especially iOS).
    if (this.engine && !this.audio) {
      try {
        const audio = (this.audio = new this.engine())
        this.mixer = new BoothMixer(audio)
        this.clips?.prepare(audio)
        audio.addEventListener?.('statechange', this.monitor)
        void this.resume(audio)
        if (typeof audio.createBuffer === 'function') {
          const silent = (this.unlockBuffer = audio.createBufferSource())
          silent.buffer = audio.createBuffer(1, 1, audio.sampleRate)
          silent.connect(audio.destination)
          silent.onended = () => {
            if (this.unlockBuffer === silent) this.unlockBuffer = undefined
            silent.disconnect?.()
          }
          silent.start()
        }
      } catch {
        this.engine = undefined
        this.enabled = !!this.synth
      }
    }
    this.provider = this.audio ? 'pending' : 'system'
  }

  setTtsToken(token: string | undefined) {
    this.clips?.setTtsToken(token)
  }

  dispose() {
    this.setTtsToken(undefined)
    this.setVoice(false)
  }

  private dropAhead() {
    clearTimeout(this.prepareAt)
    this.ahead?.controller.abort()
    this.ahead = undefined
  }

  private warm(line: Line) {
    const controller = new AbortController()
    const take = this.clips!.get(line, controller.signal, this.audio!).catch(() => undefined)
    this.ahead = { line, controller, take }
    return take
  }

  // Scripted responses get the first prefetch slot. Only warm an unrelated
  // queued call close to the end, when it is less likely to be replaced.
  private prepareNext() {
    if (this.fight) return
    const { next, audio, clips, source, current } = this
    if (!source || !next || !audio || !clips || !current || this.reply || audio.state !== 'running') return
    const remaining = (source.end - audio.currentTime) * 1000
    if (
      next.peak &&
      next.rank >= 3 &&
      current.rank < 3 &&
      (current.mood === 'analytic' || (current.rank <= 1 && current.mood === 'calm')) &&
      (next.speaker ?? 'lead') !== source.speaker &&
      remaining >= 400
    ) {
      void this.warm(next).then(async (take) => {
        if (take?.live) await take.live.lengthKnown
        if (
          !take ||
          current.rank >= 3 ||
          this.source !== source ||
          this.next !== next ||
          audio.state !== 'running' ||
          !fresh(next, performance.now())
        )
          return
        const track = this.mixer!.interrupt(source, next.speaker ?? 'lead', take, this.ended)
        if (track) {
          this.next = undefined
          this.reaction?.abort()
          this.cancelPreparation()
          this.promote(next, track)
        }
      })
      return
    }
    if (
      !Number.isFinite(remaining) ||
      this.warmed ||
      !(remaining > 220 && fresh(next, performance.now() + remaining + breathMs))
    )
      return
    clearTimeout(this.prepareAt)
    this.prepareAt = setTimeout(
      () => {
        if (this.source !== source || next !== this.next || audio.state !== 'running' || !this.enabled) return
        if (!fresh(next, performance.now())) return
        this.warmed = true
        this.warm(next)
      },
      Math.max(180, remaining - 1700),
    )
  }

  private promote(line: Line, track: Track) {
    this.controller = this.ahead?.controller
    this.ahead = undefined
    this.begin(line)
    this.playingTake(track)
  }

  private playingTake(source: Track) {
    this.source = source
    this.provider = source.take.fish ? 'fish' : 'neural'
    this.warmed = false
    const { reply, current } = this
    const tail = source.take.live?.lengthKnown
    if (reply) {
      void this.warm(reply).then(async (take) => {
        if (tail) await tail
        if (take?.live) await take.live.lengthKnown
        if (!take || this.source !== source || this.reply !== reply) return
        this.pickup = this.mixer!.pickup(source, current?.mood, reply.speaker!, reply.mood, take, this.ended)
      })
    } else this.prepareNext()
    if (tail && !Number.isFinite(source.end))
      void tail.then(() => {
        if (this.source === source && !this.ahead) this.prepareNext()
      })
    const reaction = current?.reaction
    if (reaction && reaction.speaker !== source.speaker && source.take.voice) {
      const controller = (this.reaction = new AbortController())
      void this.react(source, reaction, controller.signal)
    }
  }

  private async react(source: Track, reaction: VoiceTurn, signal: AbortSignal) {
    try {
      // Skip optional synthesis if the line is too short or we already
      // passed the window for a natural interjection.
      if (source.take.live) await source.take.live.lengthKnown
      const length = duration(source.take)
      if (
        signal.aborted ||
        this.source !== source ||
        length < 1.8 ||
        this.audio!.currentTime > source.start + length * 0.65
      )
        return
      const take = await this.clips!.get(reaction, signal, this.audio!)
      if (take.live) await take.live.lengthKnown
      if (this.source === source && !signal.aborted && this.mixer!.reaction(source, reaction.speaker, take))
        return
      take.live?.stop()
    } catch {
      // Reactions are optional and never use Web Speech.
    }
  }

  private ended = (track: Track) => {
    if (track === this.pickup) {
      // Both end events can be delivered together after a background pause.
      this.pickup = this.reply = undefined
      return
    }
    if (track !== this.source) return
    this.source = undefined
    this.reaction?.abort()
    this.reaction = undefined
    clearTimeout(this.prepareAt)
    if (this.pickup && this.reply) {
      const pickup = this.pickup
      this.pickup = undefined
      this.promote(this.reply, pickup)
    } else this.finish(this.generation)
  }

  private cancelPreparation() {
    this.fight?.cancel()
    this.fight = undefined
    this.buffered = undefined
    this.generation++
    this.controller?.abort()
    this.controller = undefined
    clearTimeout(this.deadline)
    this.current = undefined
  }

  private finish(generation: number) {
    if (this.generation !== generation || !this.current) return
    clearTimeout(this.deadline)
    if (this.active) this.active.onend = this.active.onerror = null
    this.active = undefined
    this.controller = undefined
    this.current = undefined
    // Keep the slot live during the pause. A new headline can still win it,
    // and even a call arriving just after onended has to leave a breath.
    this.breath = setTimeout(() => {
      if (this.generation !== generation || !this.enabled) return
      this.breath = undefined
      if (this.fight) {
        const beat = this.fight.next()
        if (beat) return this.start(fightLine(beat, this.rank))
        this.fight.cancel()
        this.fight = undefined
      }
      if (this.reply) return this.start(this.reply)
      const waiting = this.next
      this.next = undefined
      if (waiting && fresh(waiting, performance.now())) this.start(waiting)
      else this.dropAhead()
    }, breathMs)
  }

  private system(line: Line, generation: number) {
    if (!this.enabled || this.generation !== generation) return
    this.fight?.fallback(true)
    this.provider = 'system'
    try {
      if (!this.synth || this.synth.speaking || this.synth.pending) return this.finish(generation)
      const speech = new window.SpeechSynthesisUtterance(line.text)
      speech.lang = locale[this.lang]
      const { rate, pitch } = prosody[line.mood ?? 'calm']
      speech.rate = rate
      speech.pitch = pitch + (line.speaker === 'cohost' ? 0.06 : 0)
      if (line.speaker) {
        try {
          const voice = systemVoice(this.synth, speech.lang, line.speaker)
          if (voice) speech.voice = voice
        } catch {
          /* Use the locale default when voice enumeration is blocked. */
        }
      }
      speech.onend = speech.onerror = () => this.finish(generation)
      this.active = speech
      // A locked phone can lose the end/error event. Recover only once the
      // engine is idle, even for a slow voice or a paused utterance.
      const checkEnd = () => {
        if (this.active !== speech || this.generation !== generation) return
        if (this.synth?.speaking || this.synth?.pending || this.synth?.paused)
          this.deadline = setTimeout(checkEnd, 1000)
        else this.finish(generation)
      }
      this.deadline = setTimeout(checkEnd, Math.min(40000, Math.max(12000, line.text.length * 220)))
      this.synth.speak(speech)
    } catch {
      this.synth = undefined
      this.active = undefined
      this.finish(generation)
      if (!this.engine) this.setVoice(false)
    }
  }

  private async neural(line: Line, generation: number, audio: AudioContext, edgeOnly = false) {
    const warm = this.ahead?.line === line ? this.ahead : undefined
    if (warm) this.ahead = undefined
    else this.dropAhead()
    const controller = (this.controller = warm?.controller ?? new AbortController())
    // This deadline covers both a stalled fetch and a stalled audio decoder.
    const resetDeadline = () => {
      if (generation !== this.generation || controller.signal.aborted) return
      clearTimeout(this.deadline)
      this.deadline = setTimeout(() => {
        if (generation !== this.generation) return
        controller.abort()
        this.system(line, generation)
      }, audioDeadline)
    }
    resetDeadline()
    try {
      const result = warm
        ? await warm.take
        : await this.clips!.get(line, controller.signal, audio, resetDeadline, edgeOnly, this.fight)
      if (controller.signal.aborted || this.generation !== generation) return
      if (!result) throw Error()
      clearTimeout(this.deadline)
      let blocked = audio.state !== 'running'
      const play = () => {
        if (!this.enabled || this.audio !== audio || this.generation !== generation) return
        if (blocked && !fresh(line, performance.now())) {
          result.live?.stop()
          this.fight?.cancel()
          this.fight = undefined
          this.reply = undefined
          return this.finish(generation)
        }
        const source = this.mixer!.play(line.speaker ?? 'lead', result, this.ended)
        if (source) this.playingTake(source)
        else if (audio.state === 'running' || audio.state === 'closed') {
          result.live?.stop()
          // A ready reply can lose its worklet while waiting for the floor
          // or an unlock gesture. Recover only if it never started.
          if (result.live && !edgeOnly && audio.state === 'running') {
            controller.abort()
            void this.neural(line, generation, audio, true)
          } else this.system(line, generation)
        } else {
          blocked = true
          this.buffered = play
          this.monitor()
        }
      }
      if (audio.state === 'closed') throw Error()
      this.buffered = play
      if (audio.state === 'running') this.monitor()
      else await this.resume(audio)
    } catch {
      if (controller.signal.aborted || this.generation !== generation) return
      clearTimeout(this.deadline)
      this.system(line, generation)
    }
  }

  private begin(line: Line) {
    this.current = line
    this.reply = line.reply
    ++this.generation
    this.last = performance.now()
    this.rank = line.rank
  }

  private start(line: Line) {
    this.begin(line)
    if (this.clips && this.audio) void this.neural(line, this.generation, this.audio)
    else this.system(line, this.generation)
  }

  // Let the selected feed extend a fight before headline throttling can
  // discard the middle of a burst. Never open a mutable take in prefetch.
  private steer(call: Callout, rank: number, events: readonly Callout[]) {
    if (rank >= victoryRank) {
      if (this.fight) this.silence()
      return false
    }
    if (this.fight) {
      if (this.fight.appendBatch(events, call)) {
        this.rank = Math.max(rank, this.rank)
        if (this.current) this.current.rank = this.rank
        return true
      }
      if (rank > this.rank && (rank >= aceRank || call.peak || call.mood === 'shock')) this.silence()
      else return false
    }
    if (!call.fight || this.playing || this.breath !== undefined) return false
    if (this.current && rank <= this.current.rank) return false
    const start = events.findIndex(
      (event) => event.fight?.open && event.time >= call.time - fightLimits.windowMs / 1000,
    )
    if (start < 0) return false
    const first = events[start]
    const opening = readClause(first.fight?.open)
    if (!opening) return false
    if (this.current) {
      this.cancelPreparation()
      this.dropAhead()
      this.next = undefined
    }
    const fight = (this.fight = new FightChain(first, opening))
    this.start(fightLine({ call: first, clause: opening }, rank))
    fight.appendBatch(events.slice(start + 1), call)
    return true
  }

  // Only a decoded peak can duck live analysis. Other headlines may drop
  // an unspoken response, but never truncate the sentence already on air.
  speak(call: Callout, rank: number, events: readonly Callout[] = [call]) {
    if (!this.enabled || rank < 0) return
    if (this.steer(call, rank, events)) return
    const line = script(this.lang, call, rank)
    if (!line) return
    const { text, at } = line
    if (this.current?.text === text && this.current.speaker === line.speaker) {
      this.rank = this.current.rank = Math.max(rank, this.current.rank)
      return
    }
    if (this.current && !this.playing && rank > this.current.rank) {
      this.cancelPreparation()
      this.dropAhead()
      this.next = undefined
    } else if (this.current || this.breath !== undefined) {
      const pending = this.next
      if (pending && fresh(pending, at)) {
        if (
          rank < pending.rank ||
          (rank === pending.rank && text === pending.text && pending.speaker === line.speaker)
        )
          return
      }
      if (
        this.reply &&
        rank >= this.reply.rank &&
        (rank >= aceRank || (rank === 3 && (line.peak || call.topic === 'steal')))
      ) {
        if (!this.pickup || this.mixer!.cancelPickup(this.source!, this.pickup)) {
          this.pickup = this.reply = undefined
          this.reaction?.abort()
        }
      }
      this.next = line
      if (!this.reply) {
        this.dropAhead()
        this.prepareNext()
      }
      return
    } else if (at - this.last < 950 && rank <= this.rank) return
    this.start(line)
  }
}
