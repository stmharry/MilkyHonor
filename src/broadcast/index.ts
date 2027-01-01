import type { Frame, Lang } from '../sim/types.ts'
import type { BuildMonitor } from '../build.ts'
import { icon } from '../ui/icons.ts'
import { tr, tx } from '../i18n.ts'
import type { Sfx } from '../view/sfx.ts'
import type { Soundtrack } from '../view/music.ts'
import type { Surface } from '../view/surface.ts'
import type { Room } from '../net/api.ts'
import { AccountAPI } from '../meta/account-api.ts'
import { bindRoomAccount } from '../net/room-auth.ts'
import { Watch } from '../net/watch.ts'
import { endpoint, isPages, lobbyEntry, roomCode, suppliedServer } from '../ui/lobby/address.ts'
import { words } from '../ui/lobby/words.ts'
import { initialBroadcastState, type BroadcastActions, type Delay, type Portrait, type Timeline } from './types.ts'
import { Desk, readBoothStyle, type DeskState } from './desk.ts'
import type { BroadcastHud, BroadcastReport, Director, Reporter } from './coverage.ts'
import { CommentarySpeech } from './speech.ts'

const key = 'honor-of-milky.server'
const page = () => new URL(location.href)
const blank = (): Timeline => ({ gold: [], events: [] })
const minReportSeconds = 1.5
type Sample = { code: string; frame: Frame; timeline: Timeline }

export class Broadcast {
  private readonly unlock = document.createElement('button')
  private socket?: string
  private speech?: CommentarySpeech
  private watch?: Watch
  private desk?: Desk
  private director?: Director
  private surface?: Surface
  private hud?: BroadcastHud
  private reporter?: Reporter
  private report?: BroadcastReport
  private reportAge = 0
  private pending?: { room?: Room; booth?: string; latest?: Sample }
  private coverage?: typeof import('./coverage.ts')
  private loading = false
  private waiting?: Sample
  private frame?: Frame
  private timeline = blank()
  private s: DeskState
  private state = initialBroadcastState()
  private actions: BroadcastActions
  private stopped = false

  constructor(
    private host: HTMLElement,
    private renderer: (ctor: typeof Surface) => Surface,
    private lang: Lang,
    private portrait: Portrait,
    private exit: () => void,
    direct: boolean,
    private readonly sound?: Sfx,
    private readonly updates?: BuildMonitor,
    private readonly music?: Soundtrack,
  ) {
    this.unlock.hidden = true
    this.unlock.type = 'button'
    this.unlock.dataset.voiceUnlock = ''
    this.unlock.innerHTML = icon('sound', 20) + tx(lang, '點一下開啟聲音', 'Tap for sound', '点一下开启声音')
    this.unlock.onclick = () => this.speech?.resumeFromGesture()
    const p = page()
    if (direct && isPages(p)) {
      const api = new AccountAPI(p)
      bindRoomAccount(api.origin, api.roomAccess())
    }
    const query = p.searchParams
    const supplied = suppliedServer(p)
    const custom = isPages(p) || supplied !== undefined
    let address = supplied ?? ''
    if (supplied === undefined && custom) {
      try {
        address = localStorage.getItem(key) ?? ''
      } catch {
        /* private mode */
      }
    }
    if (direct && query.get('voice') === '0') this.state.voice = false
    this.state.style = readBoothStyle()
    this.s = {
      pin: direct ? lobbyEntry(p).code || undefined : undefined,
      delay: this.state.delay,
      voice: this.state.voice,
      style: this.state.style,
      address,
      custom,
      status: 'idle',
    }
    this.actions = {
      exit,
      camera: (value) => {
        this.director?.setMode(value)
        this.refresh()
      },
      vision: (value) => {
        this.state.vision = value
        this.refresh()
      },
      delay: (value) => this.switchClock(value),
      style: (value) => {
        this.s.style = this.state.style = value
        this.reporter?.setStyle(value)
        this.refresh()
      },
      voice: (value) => {
        if (this.reporter) this.reporter.setVoice(value, true)
        else this.speech?.setVoice(value)
        this.s.voice = this.state.voice = this.speech?.voice ?? value
        this.desk?.update(this.s)
        this.refresh()
      },
      autoFollow: (value) => this.connect(value ? '' : this.state.code, this.s.address),
    }
    // Explicitly confirm destinations from links. A same-origin TV screen can
    // safely follow a new match on page load with no keyboard or controller.
    if (!custom) this.connect(this.s.pin ?? '', '')
    else this.showDesk()
  }

  private switchClock(delay: Delay) {
    this.s.delay = this.state.delay = delay
    if (this.watch) this.connect(this.s.pin ?? '', this.s.address)
    else this.showDesk()
  }

  private showDesk() {
    if (this.stopped || this.hud || this.report) return
    if (this.desk) this.desk.update(this.s)
    else
      this.desk = new Desk(this.host, this.lang, this.portrait, this.s, {
        exit: this.exit,
        voice: this.actions.voice,
        style: this.actions.style,
        delay: (value) => this.switchClock(value),
        watch: (code, address) => {
          // A second tap or Space on the focused Follow button should keep
          // the existing handshake, its audience token and any pending speech.
          if (
            this.watch &&
            (this.s.status === 'connecting' || this.s.status === 'connected') &&
            code === (this.s.pin ?? '') &&
            address === this.s.address
          )
            return
          this.connect(code, address)
        },
      }, this.unlock)
  }

  private fail(message: string) {
    this.watch?.dispose()
    this.watch = undefined
    if (this.report) return
    this.reset()
    this.s.status = 'idle'
    this.s.room = undefined
    this.s.error = message
    this.showDesk()
    this.updates?.playing(false)
  }

  private connect(pin: string, address: string, keepFinale = false) {
    this.watch?.dispose()
    this.watch = undefined
    if (this.stopped) return
    this.reset(keepFinale)
    this.s.socket = undefined
    this.s.address = address
    this.s.error = undefined
    if (pin && !roomCode(pin)) return this.fail(tr(this.lang, words.codeFormat))
    let url: string
    try {
      url = endpoint(page(), this.s.custom ? address : null)
    } catch (e) {
      return this.fail(
        tr(this.lang, e instanceof Error && e.message === 'secure' ? words.secure : words.address),
      )
    }
    this.s.pin = pin || undefined
    this.state.autoFollow = !pin
    this.s.room = undefined
    if (this.socket !== url) {
      this.speech?.dispose()
      this.socket = url
      this.speech = new CommentarySpeech(this.lang, url)
      this.speech.setVoice(this.state.voice)
    }
    const speech = this.speech
    this.watch = new Watch(url, this.s.pin, this.s.delay, {
      checkBuild: this.updates?.check,
      ttsToken: (token) => speech?.setTtsToken(token),
      status: (status) => {
        this.state.connected = status === 'connected'
        this.s.status = status
        this.showDesk()
        this.refresh()
      },
      error: (code) => {
        if (this.frame?.winner != null) return
        this.fail(tr(this.lang, Object.hasOwn(words, code) ? words[code] : words.invalid))
      },
      watch: (room, booth) => {
        this.s.socket = url
        if (this.s.custom) {
          try {
            localStorage.setItem(key, url)
          } catch {
            /* storage disabled */
          }
        }
        this.channel(room, booth)
      },
      play: (code, frame, timeline) => this.play(code, frame, timeline),
    })
  }

  private channel(room?: Room, booth?: string) {
    this.pending = undefined
    if (room?.code !== this.s.room?.code || room?.round !== this.s.room?.round) this.waiting = undefined
    if (
      this.frame &&
      (room?.code !== this.state.code || (room?.round ?? 1) !== (this.s.room?.round ?? 1))
    ) {
      // A background tab can receive the rematch before drawing the finale.
      // Keep only the latest decoded frame while the report catches up.
      if (this.frame.winner !== null && this.reportAge < minReportSeconds) {
        this.pending = { room, booth }
        return
      }
      this.reset(this.frame.winner !== null)
    }
    this.s.room = room
    this.speech?.setMatch(room?.phase === 'match', booth)
    this.state.code = room?.code ?? ''
    this.showDesk()
    if (!this.hud && !this.report) this.updates?.playing(room?.phase === 'match')
    if (room?.phase === 'match') this.loadCoverage()
  }

  private loadCoverage() {
    if (this.loading || this.coverage) return
    this.loading = true
    void import('./coverage.ts').then(
      (module) => {
        this.loading = false
        this.coverage = module
        const latest = this.waiting
        this.waiting = undefined
        if (latest && !this.stopped) this.play(latest.code, latest.frame, latest.timeline)
      },
      () => {
        this.loading = false
        if (this.stopped || (!this.waiting && this.s.room?.phase !== 'match')) return
        this.updates?.check('open')
        this.fail(tx(this.lang, '轉播載入失敗，請重試', 'Broadcast unavailable. Please retry.', '转播加载失败，请重试'))
      },
    )
  }

  private play(code: string, frame: Frame, timeline: Timeline) {
    if (this.stopped) return
    if (!this.coverage) {
      // The socket continues to validate and expand every delta during
      // the import. Never queue a backlog of obsolete animation frames.
      this.waiting = { code, frame, timeline }
      this.loadCoverage()
      return
    }
    if (this.pending) {
      this.pending.latest = { code, frame, timeline }
      return
    }
    if (this.frame && (this.state.code !== code || frame.tick < this.frame.tick))
      this.reset(this.frame.winner !== null)
    if (this.report) return
    if (!this.surface) {
      try {
        this.surface = this.renderer(this.coverage.Surface)
      } catch {
        return this.fail(tx(this.lang, '請啟用 WebGL 2 後重試', 'Enable WebGL 2 and retry', '请启用 WebGL 2 后重试'))
      }
    }
    this.desk?.dispose()
    this.desk = undefined
    this.state.code = code
    this.frame = frame
    this.timeline = timeline
    if (!this.director) {
      const { Director, Reporter, BroadcastHud, arenas } = this.coverage
      this.updates?.playing(true)
      this.music?.select(true)
      this.director = new Director(this.surface, arenas[frame.mode], this.lang, this.sound)
      const seed = timeline.seed ?? parseInt(code, /^\d+$/.test(code) ? 10 : 36)
      this.reporter = new Reporter(this.lang, this.speech, seed, this.state.style)
      this.state.speechAvailable = this.reporter.available
      this.reporter.setVoice(this.state.voice)
      this.hud = new BroadcastHud(this.host, this.lang, this.portrait, this.actions, this.unlock)
    }
    // The delayed viewer must never hear a live result early.
    if (frame.winner !== null) this.music?.finish(true, this.sound?.audible)
    this.state.calls = this.reporter!.update(frame, timeline)
    this.refresh()
  }

  private refresh(force = true) {
    if (this.frame && this.hud && this.director) {
      // Speech can hand off between snapshots, even if the connection stalls.
      // Keep one stable snapshot per turn so we only repaint on a change.
      const floor = this.reporter?.floor
      if (
        this.state.floor?.id !== floor?.id ||
        this.state.floor?.index !== floor?.index ||
        this.state.floor?.speaker !== floor?.speaker
      ) {
        this.state.floor = floor && { ...floor }
      } else if (!force && this.state.camera === this.director.mode) return
      this.state.voiceMode = this.reporter?.voiceMode
      this.s.voice = this.state.voice = !!this.reporter?.voice
      this.state.speechAvailable = !!this.reporter?.available
      this.state.camera = this.director.mode
      this.hud.update(this.frame, this.state)
    }
  }

  draw(dt: number) {
    const locked = !!this.speech?.needsGesture
    if (this.unlock.hidden === locked) this.unlock.hidden = !locked
    if (this.report) {
      this.reportAge += dt
      if (this.pending && this.reportAge >= minReportSeconds) {
        const { room, booth, latest } = this.pending
        this.channel(room, booth)
        if (latest) this.play(latest.code, latest.frame, latest.timeline)
      }
      return
    }
    const frame = this.frame
    if (!this.director || !frame) return
    const finished = this.director.draw(frame, dt, this.state.vision)
    this.refresh(false)
    if (!finished) return
    this.releaseField()
    // Pinned broadcasts stay subscribed for the next round in this room.
    this.report = new this.coverage!.BroadcastReport(
      this.host,
      this.lang,
      this.portrait,
      { code: this.state.code, frame, timeline: this.timeline, calls: this.state.calls },
      this.exit,
      () => this.connect('', this.s.address, true),
      this.state.autoFollow,
    )
    this.updates?.playing(false)
  }

  private releaseField() {
    this.director?.dispose()
    this.director = undefined
    this.hud?.dispose()
    this.hud = undefined
    // The report can replace the battlefield while the victory call is
    // still being fetched or played. The broadcast owns the audio lifetime.
    this.reporter = undefined
    this.state.floor = undefined
    this.surface?.gl.clear()
  }
  private reset(keepFinale = false) {
    this.music?.select(false)
    this.speech?.setMatch(false)
    if (keepFinale) this.speech?.nextRound()
    else this.speech?.silence()
    this.releaseField()
    this.report?.dispose()
    this.report = undefined
    this.reportAge = 0
    this.pending = undefined
    this.waiting = undefined
    this.timeline = blank()
    this.frame = undefined
    this.state.calls = []
  }
  dispose() {
    this.stopped = true
    this.watch?.dispose()
    this.desk?.dispose()
    this.reset()
    this.speech?.dispose()
    this.speech = undefined
  }
}
