import { tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { gamepads, PadReader, rumble, type PadFrame } from './control/pad-driver.ts'
import type { PadLayout } from './control/pad.ts'
import { currentSurface } from './control/pad-surface.ts'
import { PadNavigation } from './pad-nav.ts'
import { PadCheck } from './pad-check.ts'
import { padName } from './pad-guide.ts'
import './pad.css'

const icon =
  '<svg viewBox="0 0 32 24" width="26" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 4h16q4 0 5 7l1 7c0 4-4 4-7 0l-2-2H11l-2 2c-3 4-7 4-7 0l1-7q1-7 5-7Z"/><path d="M7 10h6m-3-3v6"/><circle cx="21" cy="11" r="1" fill="currentColor"/><circle cx="25" cy="8" r="1" fill="currentColor"/></svg>'

export class PadUI {
  private nav = new PadNavigation()
  private waitNeutral = false
  private reader = new PadReader()
  private check?: PadCheck
  private connected?: PadFrame
  private badge = document.createElement('button')
  private page = ''
  private lang = ''
  private next = 0
  game: PadFrame | null = null
  constructor(
    private notice: (text: string) => void,
    private onPress?: () => void,
  ) {
    this.badge.type = 'button'
    this.badge.className = 'pad-badge'
    this.badge.addEventListener('click', (e) => {
      e.stopPropagation()
      if (!this.connected || this.check?.panel.open) return
      const check = (this.check = new PadCheck(this.connected))
      check.panel.addEventListener(
        'close',
        () => {
          if (this.check === check) this.check = undefined
          this.reader.reset()
        },
        { once: true },
      )
    })
  }
  get motor() {
    try {
      return !!this.connected?.devices.some((p) => typeof p.vibrationActuator?.playEffect === 'function')
    } catch {
      return false
    }
  }
  pulse(strength: number, duration: number) {
    if (this.game) rumble(this.game.devices, strength, duration)
  }
  reset() {
    this.nav.reset()
    this.game = null
    this.reader.reset()
    this.next = 0
  }
  private label(layout: PadLayout) {
    const l = (this.lang = prefs.lang)
    const name = padName(layout, this.connected?.devices[0].id)
    this.badge.dataset.layout = layout
    this.badge.title = name + ' · ' + tx(l, '手把指南', 'Button guide', '手柄指南')
    this.badge.setAttribute('aria-label', this.badge.title)
    const caption = name.startsWith('Joy-Con') && !['left', 'right'].includes(layout) ? 'Joy-Con' : name
    this.badge.innerHTML = icon + '<span>' + caption + '</span>'
  }
  private attach(page: string, meta: boolean) {
    this.badge.remove()
    this.page = page
    if (meta) {
      const header = document.querySelector('dialog.mh-meta[open] .surface > header')
      if (header) header.insertBefore(this.badge, header.querySelector('.close'))
    } else if (page === 'home') document.querySelector('#menu .utility')?.prepend(this.badge)
    else if (page === 'battlefields') document.querySelector('.hub-utility')?.append(this.badge)
    else if (page === 'lobby') document.querySelector('.ml-head .ml-back')?.after(this.badge)
    else if (page === 'battle') document.querySelector('.mh-root .mh-left')?.append(this.badge)
    else if (page === 'draft') document.querySelector('.bp-top [data-exit]')?.after(this.badge)
    else if (page === 'aram-draft')
      document.querySelector('.aram-top [data-aram-back]')?.after(this.badge)
    else if (page === 'broadcast')
      document
        .querySelector('.br-report header nav,.bc-hud .bc-session,.bd-desk:not([hidden]) .bd-output')
        ?.prepend(this.badge)
  }
  tick(time: number, reconnect: boolean) {
    if (!reconnect && time < this.next) return
    const pad = this.reader.read(gamepads(), time, prefs),
      old = this.connected
    this.connected = pad ?? undefined
    this.game = null
    if (!pad) {
      this.next = time + 500
      if (old) {
        this.nav.reset()
        this.badge.remove()
        this.check?.panel.close()
        this.notice(tx(prefs.lang, '手把已中斷連線', 'Controller disconnected', '手柄已断开连接'))
      }
      return
    }
    this.next = 0
    // PadReader filters held buttons and identity changes. A reconnect can
    // reuse the same slot between polls, so skip that sample too.
    if (!reconnect && pad.pressed.size) {
      try {
        this.onPress?.()
      } catch {
        // Audio activation may fail. Still deliver the input.
      }
    }
    const page = document.body.dataset.page || ''
    if (old?.identity !== pad.identity) {
      this.notice(
        padName(pad.layout, pad.devices[0].id) + ' ' + tx(prefs.lang, '已連線', 'connected', '已连接'),
      )
    }
    if (old?.identity !== pad.identity || prefs.lang !== this.lang) this.label(pad.layout)
    const root = currentSurface(page)
    const meta = !!document.querySelector('dialog.mh-meta[open]')
    if (
      page !== this.page ||
      !this.badge.isConnected ||
      meta !== !!this.badge.closest('.mh-meta') ||
      this.badge.closest('[hidden],[inert]')
    )
      this.attach(page, meta)
    if (this.check && this.check.panel === root && this.check.paint(pad)) {
      this.nav.suspend(true)
      return
    }
    const held = !!(pad.held.size || pad.left || pad.right)
    if (root) {
      this.waitNeutral = held
      this.nav.tick(root, pad, time)
      return
    }
    this.nav.suspend(held)
    // Returning to a fight with a menu key or stick still held must never
    // create an attack, movement, quick buy, or a second menu action.
    if (!held) this.waitNeutral = false
    if (page === 'battle' && !this.waitNeutral) this.game = pad
  }
}
