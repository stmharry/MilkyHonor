const key = 'milky-install-dismissed'
type Kind = 'native' | 'ios' | undefined
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function canShowShareSteps({ userAgent, platform, maxTouchPoints }: Navigator) {
  // iPadOS in desktop mode identifies itself as a touch-capable Mac.
  const ipad = maxTouchPoints > 1 && (platform === 'MacIntel' || /Macintosh/.test(userAgent))
  if (!ipad && !/iPhone|iPad|iPod/i.test(userAgent)) return false
  if (/FBAN|FBAV|Instagram|MicroMessenger|Line\//i.test(userAgent)) return false
  const alternate = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(userAgent)
  if (alternate) {
    const version = /OS (\d+)[._](\d+)/.exec(userAgent)
    if (version && (+version[1] < 16 || (+version[1] === 16 && +version[2] < 4))) return false
  }
  // Bare WKWebViews omit the Safari token and normally lack a Share menu.
  return alternate || !/AppleWebKit.*Mobile\//.test(userAgent) || /Safari\//.test(userAgent)
}

/** Dismissal hides the Home invitation. Settings can still use any eligible offer. */
export class InstallOffer extends EventTarget {
  private readonly events = new AbortController()
  private readonly modes: MediaQueryList[]
  private readonly ios: boolean
  private pending?: InstallPrompt
  private prompting = false
  private installed = false
  private hidden = false
  private lastKind: Kind

  constructor(private readonly browser: Window = window) {
    super()
    this.ios = canShowShareSteps(browser.navigator)
    this.modes = ['standalone', 'fullscreen'].map((mode) => browser.matchMedia(`(display-mode: ${mode})`))
    try {
      this.hidden = browser.localStorage.getItem(key) === '1'
    } catch {
      // Private browsing can deny storage access.
    }
    this.lastKind = this.kind
    const options = { signal: this.events.signal }
    for (const mode of this.modes) mode.addEventListener('change', () => this.sync(), options)
    browser.addEventListener(
      'storage',
      (event) => {
        if (event.key === key || event.key === null) this.sync(event.newValue === '1')
      },
      options,
    )
    browser.addEventListener(
      'beforeinstallprompt',
      (event) => {
        if (this.installed || typeof (event as InstallPrompt).prompt !== 'function') return
        event.preventDefault()
        this.pending = event as InstallPrompt
        this.sync()
      },
      options,
    )
    browser.addEventListener('appinstalled', () => this.finish(), options)
  }

  get kind(): Kind {
    const nav = this.browser.navigator as Navigator & { standalone?: boolean }
    if (this.events.signal.aborted || this.installed || this.prompting) return
    if (nav.standalone || this.modes.some((mode) => mode.matches)) return
    return this.pending ? 'native' : this.ios ? 'ios' : undefined
  }

  get dismissed() {
    return this.hidden
  }

  private sync(hidden = this.hidden) {
    const kind = this.kind
    if (this.events.signal.aborted || (kind === this.lastKind && hidden === this.hidden)) return
    this.lastKind = kind
    this.hidden = hidden
    this.dispatchEvent(new Event('change'))
  }

  dismiss() {
    if (this.events.signal.aborted) return
    try {
      this.browser.localStorage.setItem(key, '1')
    } catch {
      // Keep the dismissal for this page even if persistence fails.
    }
    this.sync(true)
  }

  private finish() {
    if (this.installed) return
    this.installed = true
    this.pending = undefined
    this.dismiss()
  }

  async prompt(): Promise<void> {
    const event = this.pending
    if (!event || this.kind !== 'native') return
    this.pending = undefined
    this.prompting = true
    try {
      // Spend the gesture synchronously. A replacement event may arrive during the dialog.
      const result = Promise.all([event.prompt(), event.userChoice])
      this.sync()
      const [, choice] = await result
      if (this.installed || this.events.signal.aborted) return
      if (choice.outcome === 'accepted') this.finish()
      else this.dismiss()
    } catch {
      // A rejected or expired event is still single-use.
    } finally {
      this.prompting = false
      this.sync()
    }
  }

  dispose() {
    this.events.abort()
    this.pending = undefined
  }
}
