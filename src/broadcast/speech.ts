import type { Lang } from '../sim/types.ts'
import type { Callout, Mood } from './types.ts'
import { isMood, plainLine } from './voice-line.ts'

const locale = { tw: 'zh-TW', en: 'en-US', cn: 'zh-CN' }
const prosody: Record<Mood, { rate: number; pitch: number }> = {
  hype: { rate: 1.18, pitch: 1.14 },
  shock: { rate: 1.14, pitch: 1.16 },
  tense: { rate: 1.12, pitch: 1.06 },
  playful: { rate: 1.06, pitch: 1.08 },
  calm: { rate: 1, pitch: 0.98 },
}
export const aceRank = 4
export const victoryRank = 5
const maxWait = 7500
const breathMs = 150
const audioDeadline = 5600 // Server allows 5.2s for Fish and Edge, plus client transfer and decode.
type Line = { text: string; mood?: Mood; rank: number; at: number }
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
  private source?: AudioBufferSourceNode
  private buffered?: () => void
  private listening = false
  private controller?: AbortController
  private deadline?: ReturnType<typeof setTimeout>
  private breath?: ReturnType<typeof setTimeout>
  private generation = 0
  private current?: Line
  private next?: Line
  private last = -Infinity
  private rank = -1
  private enabled = false
  private url?: string
  mode: SpeechMode = 'pending'

  constructor(
    private lang: Lang,
    server?: string,
  ) {
    this.url = speechEndpoint(server)
    if (typeof window === 'undefined') return
    if (this.url) {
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

  get available() {
    return !!(this.engine || this.synth)
  }
  get voice() {
    return this.enabled
  }
  private get playing() {
    return !!(this.source || this.active)
  }

  // The live view can move on while the last sentence and its MVP call
  // finish. Don't bring routine commentary from the old match with them.
  nextRound() {
    this.last = -Infinity
    if (this.next && this.next.rank < aceRank) this.next = undefined
    if (this.current && !this.playing && this.current.rank < aceRank) this.cancelPreparation()
  }

  // Drop the previous match or timebase without giving up the AudioContext
  // that the operator already unlocked by tapping the voice control.
  silence() {
    this.next = undefined
    this.last = -Infinity
    clearTimeout(this.breath)
    this.breath = undefined
    this.cancelPreparation()
    this.mode = this.audio ? 'pending' : 'system'
    this.releaseSource(true)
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
    window.removeEventListener('pointerdown', this.unlock, { capture: true })
    window.removeEventListener('keydown', this.unlock, { capture: true })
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
    await audio.resume().catch(() => {})
    if (this.audio === audio) this.monitor()
  }

  setVoice(enabled: boolean) {
    if (this.enabled && enabled) return
    this.enabled = enabled && this.available
    if (!this.enabled) {
      this.silence()
      const audio = this.audio
      this.removeUnlock()
      if (audio) audio.removeEventListener?.('statechange', this.monitor)
      this.audio = undefined
      if (audio) void audio.close().catch(() => {})
      return
    }
    // Unlock Web Audio in the button's activation handler (especially iOS).
    if (this.engine && !this.audio) {
      try {
        const audio = (this.audio = new this.engine())
        audio.addEventListener?.('statechange', this.monitor)
        void this.resume(audio)
        const silent = audio.createBufferSource()
        silent.buffer = audio.createBuffer(1, 1, audio.sampleRate)
        silent.connect(audio.destination)
        silent.onended = () => silent.disconnect()
        silent.start()
      } catch {
        this.engine = undefined
        this.enabled = !!this.synth
      }
    }
    this.mode = this.audio ? 'pending' : 'system'
  }

  private releaseSource(interrupted: boolean) {
    const source = this.source
    if (!source) return
    this.source = undefined
    source.onended = null
    try {
      if (interrupted) source.stop()
      source.disconnect()
    } catch {
      /* The audio device was already released. */
    }
  }

  private cancelPreparation() {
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
    this.releaseSource(false)
    this.controller = undefined
    this.current = undefined
    // Keep the slot live during the pause. A new headline can still win it,
    // and even a call arriving just after onended has to leave a breath.
    this.breath = setTimeout(() => {
      if (this.generation !== generation || !this.enabled) return
      this.breath = undefined
      const waiting = this.next
      this.next = undefined
      if (waiting && fresh(waiting, performance.now())) this.start(waiting)
    }, breathMs)
  }

  private system(line: Line, generation: number) {
    if (!this.enabled || this.generation !== generation) return
    this.mode = 'system'
    try {
      if (!this.synth || this.synth.speaking || this.synth.pending) return this.finish(generation)
      const speech = new window.SpeechSynthesisUtterance(line.text)
      speech.lang = locale[this.lang]
      const { rate, pitch } = prosody[line.mood ?? 'calm']
      speech.rate = rate
      speech.pitch = pitch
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

  private async neural(line: Line, generation: number, audio: AudioContext) {
    const controller = (this.controller = new AbortController())
    // This deadline covers both a stalled fetch and a stalled audio decoder.
    this.deadline = setTimeout(() => {
      if (generation !== this.generation) return
      controller.abort()
      this.system(line, generation)
    }, audioDeadline)
    try {
      if (window.navigator?.onLine === false) throw Error()
      const response = await fetch(this.url!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ lang: this.lang, text: line.text, mood: line.mood }),
        signal: controller.signal,
      })
      if (controller.signal.aborted || this.generation !== generation) return
      if (
        !response.ok ||
        response.headers.get('content-type')?.split(';')[0] !== 'audio/mpeg' ||
        Number(response.headers.get('content-length')) > 524288
      )
        throw Error()
      const fish = response.headers.get('x-voice')?.startsWith('fish:')
      const data = await response.arrayBuffer()
      if (!data.byteLength || data.byteLength > 524288 || controller.signal.aborted) throw Error()
      const decoded = await audio.decodeAudioData(data)
      if (!(decoded.duration > 0 && decoded.duration <= 75)) throw Error()
      if (controller.signal.aborted || this.generation !== generation) return
      clearTimeout(this.deadline)
      let blocked = audio.state !== 'running'
      const play = () => {
        if (!this.enabled || this.audio !== audio || this.generation !== generation) return
        // The TV can wait minutes for its first tap. Retire a stale call
        // before creating a source, never a sentence that has started.
        if (blocked && !fresh(line, performance.now())) return this.finish(generation)
        try {
          const source = (this.source = audio.createBufferSource())
          source.buffer = decoded
          source.connect(audio.destination)
          source.onended = () => this.finish(generation)
          source.start()
          this.mode = fish ? 'fish' : 'neural'
        } catch {
          this.releaseSource(false)
          if (audio.state === 'running' || audio.state === 'closed') this.system(line, generation)
          else {
            blocked = true
            this.buffered = play
            this.monitor()
          }
        }
      }
      if (audio.state === 'closed') throw Error()
      this.buffered = play
      if (audio.state === 'running') this.monitor()
      else await this.resume(audio)
    } catch {
      if (controller.signal.aborted || this.generation !== generation) return
      clearTimeout(this.deadline)
      this.releaseSource(false)
      this.system(line, generation)
    }
  }

  private start(line: Line) {
    this.current = line
    const generation = ++this.generation
    this.last = performance.now()
    this.rank = line.rank
    if (this.url && this.audio) void this.neural(line, generation, this.audio)
    else this.system(line, generation)
  }

  // Replace silent preparation only. Once either engine starts, let it
  // finish and keep one fresh follow-up, breaking priority ties by recency.
  speak(call: Callout, rank: number) {
    if (!this.enabled || rank < 0) return
    const text = spokenText(this.lang, call, rank)
    if (!text) return
    if (this.current?.text === text) {
      // A later event may confirm the same words as a bigger play.
      this.rank = this.current.rank = Math.max(rank, this.current.rank)
      return
    }
    const at = performance.now()
    const { mood } = call
    const line = { text, mood: isMood(mood) ? mood : undefined, rank, at }
    if (this.current && !this.playing && rank > this.current.rank) {
      this.cancelPreparation()
      this.next = undefined
    } else if (this.current || this.breath !== undefined) {
      const pending = this.next
      if (pending && fresh(pending, at)) {
        if (rank < pending.rank || (rank === pending.rank && text === pending.text)) return
      }
      this.next = line
      return
    } else if (at - this.last < 950 && rank <= this.rank) return
    this.start(line)
  }
}
