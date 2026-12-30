import { Interjections } from './copy/interject.ts'
import { BoothMixer, type Track } from './booth-mixer.ts'
import { duration, VoiceBuffer, type Copy, type Take } from './voice-buffer.ts'
import { FightChain, type FightBeat } from './fight-chain.ts'
import type { Lang } from '../sim/types.ts'
import type { Callout, Mood, Speaker, VoiceClause, VoiceTurn } from './types.ts'
import { fightLimits, joinClauses, plainLine, readClause, readClauses } from './voice-line.ts'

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
  event?: Callout
  caption?: string
}
type PreparedLead = { open: boolean; clause: VoiceClause }
type Preparation = { line: Line; controller: AbortController; take: Promise<Take | undefined> }
export type SpeechMode = 'fish' | 'neural' | 'system' | 'pending'

function fresh(line: Line, now: number) {
  return line.rank >= aceRank || now - line.at <= (line.rank < 2 && !line.index ? 1500 : maxWait)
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
  // Keep the previous sentence audible while resolving the new voice. Its
  // drain can no longer advance the queue or tear down the incoming take.
  private retiring?: { track: Track; line: Line }
  private interjections: Interjections
  private pendingBeat?: FightBeat
  private aside?: Track
  private match = false
  private booth?: string
  private pickup?: Track
  private reaction?: AbortController
  private reactionAt?: ReturnType<typeof setTimeout>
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
    this.interjections = new Interjections(lang)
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
    if (!this.playing) {
      const old = this.retiring?.line
      if (old) return { id: old.id, speaker: old.speaker ?? 'lead', index: old.index }
      return
    }
    if (this.fight) {
      const { call, clause } = this.fight.caption
      return { id: call.id, speaker: 'lead', index: 0, text: clause.text }
    }
    const line = this.pickup && this.audio!.currentTime >= this.pickup.start ? this.reply : this.current
    if (line)
      return {
        id: line.id,
        speaker: line.speaker ?? 'lead',
        index: line.index,
        ...(line.caption ? { text: line.caption } : {}),
      }
  }

  // Unplayed Opus samples on the 48 kHz stream clock, separately for each
  // on-air or scheduled caster. Playback stays authoritative across stalls.
  get watermark() {
    return this.mixer?.watermark() ?? { lead: { samples: 0, ms: 0 }, cohost: { samples: 0, ms: 0 } }
  }

  get delayed() {
    return !!this.booth
  }

  setMatch(active: boolean, booth?: string) {
    this.match = active
    this.booth = active ? booth : undefined
    if (!active) this.clips?.leaveMatch()
    else if (this.enabled && this.audio) this.warmSocket(this.audio)
  }

  private warmSocket(audio: AudioContext) {
    // Prime the transport while locked. Do not buy speculative calls until
    // the audio clock runs, even if a TV sits on the unlock prompt for hours.
    if (this.match) this.clips?.preconnect(audio, audio.state === 'running' ? this.booth : undefined)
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
    this.interjections.reset()
    if (
      this.fight ||
      this.retiring ||
      this.source?.take.live ||
      this.pickup?.take.live ||
      this.aside ||
      this.current?.index
    )
      return this.silence()
    const rank = Math.max(this.current?.rank ?? 0, this.next?.rank ?? 0)
    if (rank < aceRank || (rank < victoryRank && (this.current?.speaker || this.reply || this.next?.speaker)))
      return this.silence()
    if (this.next?.rank === victoryRank) {
      this.next.reply = undefined
      this.next.reaction = undefined
    }
    if (this.reply) {
      // Once the partner is audible, end both parts of the previous round.
      if (this.pickup && !this.mixer!.cancelPickup(this.source!, this.pickup)) return this.silence()
      this.pickup = this.reply = undefined
      this.dropAhead()
    }
    this.stopReaction()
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
    this.interjections.reset()
    this.retiring = this.pendingBeat = undefined
    this.next = undefined
    this.dropAhead()
    this.last = -Infinity
    clearTimeout(this.breath)
    this.breath = undefined
    this.cancelPreparation()
    this.provider = this.audio ? 'pending' : 'system'
    this.source = this.pickup = this.reply = undefined
    this.stopReaction()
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
    if (this.audio === audio) {
      if (audio.state === 'running') this.warmSocket(audio)
      this.monitor()
    }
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
        this.warmSocket(audio)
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
    this.prepareAt = undefined
    this.ahead?.controller.abort()
    this.ahead = undefined
  }

  private warm(line: Line) {
    const controller = new AbortController()
    const take = this.clips!.get(line, controller.signal, this.audio!).catch(() => undefined)
    this.ahead = { line, controller, take }
    return take
  }

  // Hold only one warm handoff. A streaming source has no reliable end time
  // until its last packet, but the worklet knows how much it can still play.
  private prepareNext() {
    const { next, audio, clips, source } = this
    if (!source || !next || !audio || !clips || this.reply || this.ahead || audio.state !== 'running') return
    const remaining = source.take.live
      ? this.watermark[source.speaker].ms
      : (source.end - audio.currentTime) * 1000
    if (!fresh(next, performance.now())) return
    if (!Number.isFinite(remaining)) return
    // An open stream may have just one packet left, so prepare urgent
    // speech immediately. A decoded clip has a known tail and can coalesce
    // several queued updates before spending a request.
    const urgent = next.rank >= 2
    const leadMs = urgent ? 1700 : 800
    if (!fresh(next, performance.now() + remaining + (urgent ? 0 : breathMs))) return
    if ((urgent && source.take.live) || remaining <= leadMs + 50) {
      this.warm(next)
      return
    }
    clearTimeout(this.prepareAt)
    this.prepareAt = setTimeout(() => {
      if (source === this.source && next === this.next) this.prepareNext()
    }, remaining - leadMs)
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
    const { current, pendingBeat } = this
    this.pendingBeat = undefined
    if (pendingBeat && source.take.live) this.exclaim(pendingBeat.call, !!pendingBeat.reversal)
    else if (current?.event) this.exclaim(current.event, false)
    const reply = this.reply
    if (reply) {
      void this.warm(reply).then((take) => {
        if (!take || this.source !== source || this.reply !== reply) return
        this.pickup = this.mixer!.pickup(source, current?.mood, reply.speaker!, reply.mood, take, this.ended)
      })
    } else this.prepareNext()
    const reaction = current?.reaction
    if (reaction && !this.reaction && reaction.speaker !== source.speaker && source.take.voice) {
      const controller = (this.reaction = new AbortController())
      void this.react(source, reaction, controller.signal)
    }
  }

  private escalated = (beat: FightBeat) => {
    // More than one escalation can arrive while the opener is decoding.
    // A co-host only accompanies beats accepted by the open live stream.
    if (!this.source) this.pendingBeat = beat
    else if (this.source.take.live) this.exclaim(beat.call, !!beat.reversal, true)
  }

  private exclaim(call: Callout, reversal: boolean, escalation = false) {
    const { source, audio } = this
    if (!audio || !source || source.speaker !== 'lead' || !source.take.voice || this.reaction) return
    const turn = this.interjections.reaction(call, reversal, audio.currentTime * 1000)
    if (!turn) return
    // An exclamation replaces the unspoken scripted aside. Never order both.
    this.dropReply()
    const controller = (this.reaction = new AbortController())
    const live = source.take.live
    const position = live ? live.playedSamples + live.remainingSamples : 0
    // The already-submitted PCM precedes the appended beat. If the opener is
    // still arriving, leave room for the lead's first few syllables.
    const offset = escalation ? Math.max(0.28, position / 48000) : 0.34
    void this.react(source, turn, controller.signal, offset)
  }

  private async react(source: Track, reaction: VoiceTurn, signal: AbortSignal, offset?: number) {
    const audio = this.audio!
    const live = source.take.live
    try {
      if (offset === undefined && duration(source.take) < 1.8) return
      const take = await this.clips!.get(reaction, signal, audio, undefined, false, undefined, !!live)
      if (signal.aborted || this.source !== source || audio.state !== 'running') return take.live?.stop()
      if (offset === undefined) {
        this.aside = this.mixer!.reaction(source, reaction.speaker, take)
        if (!this.aside) take.live?.stop()
        return
      }
      // Use decoded, actually played samples to schedule across network
      // stalls. Poll only this short window, never from the real-time worklet.
      const schedule = () => {
        if (signal.aborted || source !== this.source || audio.state !== 'running') return take.live?.stop()
        const elapsed = live ? live.playedSamples / 48000 : audio.currentTime - source.start
        const wait = offset - elapsed
        if (wait < -0.55) return take.live?.stop()
        if (live && (wait > 0.09 || this.watermark.lead.ms < Math.max(0, wait * 1000))) {
          if (audio.currentTime - source.start > offset + 1) return take.live?.stop()
          this.reactionAt = setTimeout(schedule, Math.min(80, Math.max(16, wait * 650)))
          return
        }
        this.aside = this.mixer!.peakReaction(source, take, audio.currentTime + Math.max(0, wait))
        if (!this.aside) take.live?.stop()
      }
      schedule()
    } catch {
      // Reactions are optional and never use Web Speech.
    }
  }

  private stopReaction() {
    clearTimeout(this.reactionAt)
    this.reactionAt = undefined
    this.reaction?.abort()
    this.reaction = undefined
    if (this.aside) this.mixer?.cancel(this.aside)
    this.aside = undefined
  }

  private dropReply() {
    if (!this.reply) return
    if (this.pickup && !this.mixer!.cancelPickup(this.source!, this.pickup)) return
    this.pickup = this.reply = undefined
    this.dropAhead()
  }

  private ended = (track: Track) => {
    if (track === this.retiring?.track) {
      this.retiring = undefined
      return
    }
    if (track === this.pickup) {
      // Both end events can be delivered together after a background pause.
      this.pickup = this.reply = undefined
      return
    }
    if (track !== this.source) return
    this.source = undefined
    this.stopReaction()
    clearTimeout(this.prepareAt)
    if (this.pickup && this.reply) {
      const pickup = this.pickup
      this.pickup = undefined
      this.promote(this.reply, pickup)
    } else this.finish(this.generation)
  }

  private cancelPreparation() {
    this.fight?.cancel()
    this.fight = this.pendingBeat = undefined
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
    if ((this.next && this.next.rank >= 2) || this.fight) return this.handoff()
    this.breath = setTimeout(() => {
      if (this.generation !== generation || !this.enabled) return
      this.handoff()
    }, breathMs)
  }

  private handoff() {
    clearTimeout(this.breath)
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
  }

  private system(line: Line, generation: number) {
    if (!this.enabled || this.generation !== generation) return
    this.fight?.fallback(true)
    if (this.retiring) {
      this.mixer?.cancel(this.retiring.track)
      this.retiring = undefined
    }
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
      const play = () => {
        if (!this.enabled || this.audio !== audio || this.generation !== generation) return
        if (!fresh(line, performance.now())) {
          result.live?.stop()
          this.fight?.cancel()
          this.fight = undefined
          this.reply = undefined
          return this.finish(generation)
        }
        const previous = this.retiring?.track
        const role = line.speaker ?? 'lead'
        const source = previous
          ? this.mixer!.interrupt(previous, role, result, this.ended)
          : this.mixer!.play(role, result, this.ended)
        if (source) this.retiring = undefined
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

  // A routine analyst can keep talking until the replacement is decoded.
  // Cancel only the remote preparation and the still-unspoken partner here.
  private yieldFloor() {
    if (this.source && this.current) this.retiring = { track: this.source, line: this.current }
    this.source = undefined
    if (this.active) {
      this.active.onend = this.active.onerror = null
      this.active = undefined
      try {
        this.synth?.cancel()
      } catch {
        this.synth = undefined
      }
    }
    this.stopReaction()
    this.dropAhead()
    this.cancelPreparation()
    this.reply = this.next = undefined
    clearTimeout(this.breath)
    this.breath = undefined
  }

  private interruption(peak: boolean) {
    const track = this.source
    if (!peak || track?.speaker !== 'cohost' || !this.audio) return
    const now = this.audio.currentTime
    const elapsed = track.take.live ? track.take.live.playedSamples / 48 : (now - track.start) * 1000
    return this.interjections.prefix(elapsed, now * 1000)
  }

  private prefix(line: Line, cue: VoiceClause) {
    const clauses = line.clauses ?? [{ text: line.text, mood: line.mood ?? 'tense' }]
    const copy =
      clauses.length < 3
        ? [cue, ...clauses]
        : [
            { ...clauses[0], text: joinClauses(this.lang, [cue, clauses[0]]), cue: cue.cue },
            ...clauses.slice(1),
          ]
    const clean = readClauses(this.lang, copy)
    if (clean) {
      line.clauses = clean
      line.text = line.caption = joinClauses(this.lang, clean)
    }
  }

  // Start steering on the selected feed even if the analyst is still
  // audible. Only an accepted, decoded replacement takes over the floor.
  private openFight(call: Callout, rank: number, events: readonly Callout[], cue?: VoiceClause) {
    const start = events.findIndex(
      (event) => event.fight?.open && event.time >= call.time - fightLimits.windowMs / 1000,
    )
    if (start < 0) return false
    const first = events[start]
    let opening = readClause(first.fight?.open)
    if (!opening) return false
    if (cue) {
      const text = joinClauses(this.lang, [cue, opening])
      opening = readClause({ ...opening, text, cue: cue.cue }) ?? opening
    }
    const fight = (this.fight = new FightChain(first, opening, this.escalated))
    this.start(fightLine({ call: first, clause: opening }, rank))
    fight.appendBatch(events.slice(start + 1), call)
    return true
  }

  speak(call: Callout, rank: number, events: readonly Callout[] = [call], prepared?: PreparedLead) {
    if (!this.enabled || rank < 0) return
    if (this.fight && rank < victoryRank && this.fight.appendBatch(events, call)) {
      this.rank = Math.max(rank, this.rank)
      if (this.current) this.current.rank = this.rank
      return
    }
    const line = script(this.lang, call, rank)
    if (!line) return
    const urgent = rank >= 2
    const peak = line.peak || rank >= aceRank
    const { at } = line
    const hats = call.topic === 'hats' && call.priority > 0
    if (prepared) {
      line.text = line.caption = prepared.clause.text
      line.mood = prepared.clause.mood
      line.clauses = undefined
    }
    if (peak || hats || prepared || (urgent && line.speaker && this.current && this.current.rank < 2)) {
      // Legacy plain calls already resolve to the lead. Keep their wire
      // shape and deduplication identity when a rank is upgraded.
      if (line.speaker || prepared) line.speaker = 'lead'
      if (line.reply) line.reply.speaker = 'cohost'
      line.event = call
      line.reaction = undefined
    }
    if (this.current?.text === line.text && this.current.speaker === line.speaker) {
      this.rank = this.current.rank = Math.max(rank, this.current.rank)
      return
    }
    const pending = this.next
    if (
      pending &&
      fresh(pending, at) &&
      (rank < pending.rank ||
        (rank === pending.rank && line.text === pending.text && pending.speaker === line.speaker))
    )
      return
    if (urgent && this.reply && this.current?.rank !== victoryRank) this.dropReply()
    const previous = this.current
    const replaceFight =
      this.fight && (rank >= victoryRank || (rank > this.rank && (peak || call.mood === 'shock')))
    const interrupt =
      previous &&
      urgent &&
      !this.pickup &&
      (previous.rank < 2 || (peak && previous.rank < 3 && previous.speaker === 'cohost')) &&
      (this.source?.gain || (this.active && (call.turns || call.fight)))
    let prefix
    if (replaceFight || interrupt || (previous && !this.playing && rank > previous.rank)) {
      if (!prepared) prefix = this.interruption(peak)
      this.yieldFloor()
    } else if (this.breath !== undefined && urgent && !previous) {
      this.yieldFloor()
    } else if (previous || this.breath !== undefined) {
      this.next = line
      if (!this.reply) {
        this.dropAhead()
        this.prepareNext()
      }
      return
    } else if (!urgent && at - this.last < 950 && rank <= this.rank) return
    if (
      call.fight &&
      rank < victoryRank &&
      (!prepared || prepared.open) &&
      this.openFight(call, rank, prepared ? [call] : events, prefix)
    )
      return
    if (prefix) this.prefix(line, prefix)
    this.start(line)
  }
}
