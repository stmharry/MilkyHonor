import { renderSVG } from 'uqr'
import { tr } from '../i18n.ts'
import type { LobbyOptions, Member, Room, RoomClient, RoomEvents } from '../net/api.ts'
import { Client } from '../net/client.ts'
import { heroes } from '../sim/heroes.ts'
import { HERO_IDS, LANES, SPELLS } from '../sim/types.ts'
import type { HeroId, Lane, Mode, PickConfig, Team } from '../sim/types.ts'
import { icon } from './icons.ts'
import {
  endpoint,
  inviteLink,
  isPages,
  lanHost,
  lobbyEntry,
  localMachine,
  nickname,
  parseLan,
  roomCode,
  type Lan,
} from './lobby/address.ts'
import { words, type Label } from './lobby/words.ts'
import './lobby.css'

type Connection = Parameters<RoomEvents['status']>[0]
type Request = 'create' | 'join'
const serverKey = 'honor-of-milky.server'
const nameKey = 'honor-of-milky.nickname'
const sizes = { duel: '1v1', classic: '5v5' }

function saved(key: string) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, classes: string, ...children: (Node | string)[]) {
  const node = document.createElement(tag)
  node.className = classes
  node.append(...children)
  return node
}

function glyph(id: string) {
  const wrap = el('span', 'ml-icon')
  wrap.setAttribute('aria-hidden', 'true')
  wrap.innerHTML = icon(id, 28)
  return wrap
}

function button(classes: string, label: string, click: () => void, ...children: (Node | string)[]) {
  const b = el('button', classes, ...children)
  b.type = 'button'
  b.title = label
  b.setAttribute('aria-label', label)
  b.onclick = click
  return b
}

function field(title: string, value: string, update: (value: string) => void) {
  const input = el('input', 'ml-input')
  input.setAttribute('aria-label', title)
  input.autocomplete = 'off'
  input.spellcheck = false
  input.value = value
  input.oninput = () => update(input.value)
  return input
}

export class Lobby {
  private root = el('div', 'ml-lobby')
  private page = new URL(location.href)
  private pages = isPages(this.page)
  private address = ''
  private custom = false
  private code = ''
  private mode: Mode = 'classic'
  private name: string
  private status?: Connection
  private issue?: Label
  private retry?: Request
  private client?: RoomClient
  private timer?: number
  private room?: Room
  private key = ''
  private banning = false
  private link = ''
  private lan?: Lan
  private discovery?: AbortController
  private refresh?: number
  private qr?: { url: string; image: HTMLElement }
  private disposed = false
  private t = (label: Label) => tr(this.options.lang, words[label])

  constructor(
    host: HTMLElement,
    private options: LobbyOptions,
  ) {
    const entry = lobbyEntry(this.page, saved(serverKey))
    this.code = entry.code
    this.address = entry.address
    this.custom = entry.custom
    this.name =
      nickname(options.name) ||
      nickname(saved(nameKey)) ||
      (this.custom ? '' : tr(options.lang, heroes[options.hero].name))
    this.root.lang = { en: 'en', cn: 'zh-Hans', tw: 'zh-Hant' }[options.lang]
    host.append(this.root)
    this.render()
    void this.discover()
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.disconnect()
    this.root.replaceChildren()
    this.root.remove()
  }

  private disconnect() {
    window.clearTimeout(this.timer)
    window.clearTimeout(this.refresh)
    this.discovery?.abort()
    this.discovery = undefined
    this.root.querySelector('dialog')?.close()
    this.qr = undefined
    const client = this.client
    this.client = undefined
    if (this.room) client?.leave()
    client?.dispose()
    this.room = undefined
    this.status = undefined
    this.link = ''
    this.banning = false
  }

  /** Poll only at the entrance. A slow response must never interrupt typing or block joining. */
  private async discover() {
    window.clearTimeout(this.refresh)
    this.discovery?.abort()
    if (this.custom || this.disposed) return
    const controller = new AbortController()
    this.discovery = controller
    const timeout = window.setTimeout(() => controller.abort(), 4000)
    let lan: Lan | undefined
    try {
      const response = await fetch('/lan', {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        signal: controller.signal,
      })
      if (response.ok) lan = parseLan(await response.json())
    } catch {
      // Older hosts support direct room codes without discovery.
    } finally {
      window.clearTimeout(timeout)
    }
    if (this.discovery !== controller || this.custom || this.disposed) return
    this.discovery = undefined
    if (lan) this.lan = lan
    else if (this.lan) this.lan.rooms = []
    if (this.room) {
      if (this.invite(this.room) !== this.qr?.url) this.render()
      return
    }
    if (this.client) return
    const info = this.root.querySelector('.ml-local-info')
    if (info && !info.contains(document.activeElement)) {
      const scroll = info.querySelector('.ml-nearby')?.scrollLeft
      const next = this.localInfo()
      info.replaceWith(next)
      const list = next.querySelector('.ml-nearby')
      if (list && scroll) list.scrollLeft = scroll
    }
    if (this.lan) this.refresh = window.setTimeout(() => this.discover(), 6000)
  }

  private reset() {
    this.disconnect()
    this.issue = this.retry = undefined
    this.render()
    void this.discover()
  }

  private report(issue: Label, retry?: Request) {
    this.issue = issue
    this.retry = retry
    this.render()
  }

  private connect(request: Request) {
    if (this.client || this.disposed) return
    const name = nickname(this.name)
    if (!name) return this.report('name')
    if (request === 'join' && !roomCode(this.code)) return this.report('digits')
    let url: string
    try {
      url = endpoint(this.page, this.custom ? this.address : null)
    } catch (error) {
      return this.report(error instanceof Error && error.message === 'secure' ? 'secure' : 'address')
    }
    const hero = this.options.hero
    const requestedMode = this.mode
    const pick: PickConfig = {
      ...this.options.loadout(hero, this.mode),
      name,
      hero,
      team: 0,
      lane: this.mode === 'duel' ? 'mid' : heroes[hero].lanes[0],
      spell: 'flash',
    }
    this.issue = this.retry = undefined
    let sent = false
    const failed = (issue: Label) => {
      if (this.client !== client) return
      const retry = this.room ? 'join' : request
      this.disconnect()
      this.status = 'closed'
      this.report(issue, retry)
      void this.discover()
    }
    const client: RoomClient = new Client({
      status: (status) => {
        if (this.client !== client) return
        if (status === 'closed') return failed('offline')
        this.status = status
        this.render()
        // A reopened socket resumes its own membership. Never replay the original command.
        if (status === 'open' && !sent) {
          sent = true
          if (request === 'create') client.create(this.mode, pick)
          else client.join(this.code, pick)
        }
      },
      error: (code) => {
        if (this.client !== client) return
        const issue = Object.hasOwn(words, code) ? (code as Label) : 'invalid'
        if (
          !this.room ||
          this.status === 'retrying' ||
          ['expired', 'version', 'offline', 'not-found'].includes(code)
        )
          failed(issue)
        else this.report(issue)
      },
      room: (room, key) => {
        if (this.client !== client) return
        if (
          !room ||
          !roomCode(room.code) ||
          !Object.hasOwn(sizes, room.mode) ||
          !Array.isArray(room.banned) ||
          !Array.isArray(room.members) ||
          !room.members.some((m) => m?.key === key) ||
          room.members.some(
            (m) =>
              !m || !HERO_IDS.includes(m.hero) || !SPELLS.includes(m.spell) || typeof m.name !== 'string',
          )
        )
          return failed('invalid')
        window.clearTimeout(this.timer)
        const first = !this.room
        if (first) {
          try {
            localStorage.setItem(nameKey, name)
            if (this.custom) localStorage.setItem(serverKey, url)
          } catch {
            /* storage disabled */
          }
          window.clearTimeout(this.refresh)
          if (!this.discovery && !this.lan) void this.discover()
        }
        this.room = room
        this.key = key
        this.code = room.code
        this.mode = room.mode
        this.issue = undefined
        if (room.host !== key) this.banning = false
        // An occupied or banned first choice can produce a different hero on join.
        const me = room.members.find((m) => m.key === key)
        if (first && me && (me.hero !== hero || room.mode !== requestedMode) && room.phase === 'lobby')
          this.pick(me, {})
        this.render()
      },
      play: (session) => {
        if (this.client !== client) return
        // The live session now owns the transport, including reconnects.
        this.client = undefined
        this.dispose()
        this.options.play(session)
      },
    })
    this.client = client
    this.timer = window.setTimeout(() => failed('offline'), 15000)
    try {
      client.connect(url)
    } catch {
      failed('offline')
    }
  }

  private portrait(id: HeroId) {
    const image = el('img', 'ml-portrait')
    image.alt = ''
    image.draggable = false
    image.src = this.options.portrait(id)
    return image
  }

  private invite(room: Room) {
    return inviteLink(this.page, room.code, this.custom ? this.address : null, this.lan)
  }

  private invitation(room: Room) {
    const url = this.invite(room)
    // Very long custom routes can exceed QR capacity. Copy remains available.
    if (url.length > 1024 || localMachine(new URL(url))) return
    if (this.qr?.url !== url) {
      const image = el('span', 'ml-qr')
      image.setAttribute('role', 'img')
      image.setAttribute('aria-label', this.t('scan') + ' · ' + room.code)
      // uqr emits only an SVG rectangle and module paths, never the encoded text.
      image.innerHTML = renderSVG(url, { border: 4, ecc: 'M', pixelSize: 1 })
      this.qr = { url, image }
    }
    const open = button('ml-qr-zoom', this.t('expand'), () => this.expand(room), this.qr.image)
    open.setAttribute('aria-haspopup', 'dialog')
    return el(
      'aside',
      'ml-invitation',
      el('strong', '', this.t('scan')),
      open,
      el('bdi', 'ml-url', url),
      el('span', 'ml-note', glyph('fullscreen'), this.t('expand')),
    )
  }

  private expand(room: Room) {
    if (!this.qr) return
    const dialog = el('dialog', 'ml-qr-dialog')
    dialog.setAttribute('aria-label', this.t('scan') + ' · ' + room.code)
    dialog.append(
      this.qr.image.cloneNode(true),
      el(
        'div',
        'ml-qr-details',
        el('strong', '', this.t('scan')),
        el('b', '', room.code),
        el('bdi', 'ml-url', this.qr.url),
        button('ml-btn', this.t('close'), () => dialog.close(), glyph('close'), this.t('close')),
      ),
    )
    dialog.onclose = () => dialog.remove()
    this.root.append(dialog)
    dialog.showModal()
  }

  private async copy(room: Room) {
    const link = this.invite(room)
    // Unencrypted LAN pages often lack Clipboard API access.
    try {
      if (!navigator.clipboard?.writeText) throw Error('clipboard')
      await navigator.clipboard.writeText(link)
    } catch {
      if (this.disposed || this.room?.code !== room.code) return
      this.link = link
      this.render()
      const input = this.root.querySelector<HTMLInputElement>('.ml-share input')!
      input.focus()
      input.select()
      try {
        if (!document.execCommand('copy')) return
      } catch {
        return
      }
      this.link = ''
      this.render()
    }
    if (!this.disposed && this.room?.code === room.code) this.options.toast(this.t('copied'))
  }

  private header(room?: Room) {
    const t = this.t
    const back = room ? 'leave' : 'back'
    const head = el(
      'div',
      'ml-head',
      button(
        'ml-btn ml-back',
        t(back),
        () => {
          if (room) return this.reset()
          this.dispose()
          this.options.exit()
        },
        glyph(room ? 'exit' : 'back'),
        el('span', '', t(back)),
      ),
    )
    if (room) {
      const copy = button('ml-btn ml-invite', t('invite'), () => this.copy(room), glyph('room'), t('invite'))
      // Avoid copying localhost while discovery is still resolving the LAN address.
      copy.disabled = !this.custom && !this.lan && !!this.discovery && localMachine(this.page)
      head.append(
        el('strong', 'ml-mode', glyph(room.mode), sizes[room.mode]),
        el('span', 'ml-code', el('span', '', t('code')), el('b', '', room.code)),
        copy,
      )
      if (this.qr) {
        const scan = button('ml-btn ml-qr-open', t('expand'), () => this.expand(room), 'QR')
        scan.setAttribute('aria-haspopup', 'dialog')
        head.append(scan)
      }
    } else head.append(el('strong', 'ml-title', glyph('room'), t('title')))
    const status = el('span', 'ml-status', this.status ? t(this.status) : 'LAN  /  Tailscale')
    status.dataset.status = this.status ?? ''
    status.setAttribute('role', 'status')
    head.append(status)
    return head
  }

  private localInfo() {
    const t = this.t
    const host = lanHost(this.page, this.lan) ?? this.page.host
    const info = el('div', 'ml-local-info', el('div', 'ml-label', t('server'), el('bdi', 'ml-local', host)))
    if (!this.lan?.rooms.length) {
      info.append(el('span', 'ml-note', t('localHelp')))
      return info
    }
    const rooms = el('div', 'ml-nearby')
    rooms.setAttribute('role', 'group')
    rooms.setAttribute('aria-label', t('available'))
    for (const { code, mode, players } of this.lan.rooms) {
      const seats = players + '/' + (mode === 'classic' ? 10 : 2)
      const join = button(
        'ml-btn ml-shortcut',
        [t('join'), code, t(mode), seats].join(' · '),
        () => {
          this.code = code
          this.mode = mode
          this.connect('join')
        },
        el('b', '', code),
        sizes[mode],
        el('span', '', seats),
        glyph('right'),
      )
      join.dataset.room = code
      rooms.append(join)
    }
    info.append(rooms)
    return info
  }

  private setup() {
    const t = this.t
    const busy = !!this.client
    const player = field(t('player'), this.name, (value) => (this.name = value))
    player.maxLength = 24
    const privacy = el('span', 'ml-note', t('voiceNotice'))
    privacy.id = 'ml-voice-notice'
    player.setAttribute('aria-describedby', privacy.id)
    const left = el(
      'div',
      'ml-side ml-settings',
      el('div', 'ml-player', this.portrait(this.options.hero), el('label', 'ml-label', t('player'), player)),
      privacy,
    )
    if (this.pages) {
      left.append(el('span', 'ml-network', glyph('lock'), t('pages')))
    } else {
      const toggle = el('div', 'ml-switch')
      for (const type of ['local', 'custom'] as const) {
        const choice = button(
          'ml-btn',
          t(type),
          () => {
            this.custom = type === 'custom'
            this.issue = this.retry = undefined
            this.render()
            void this.discover()
          },
          t(type),
        )
        choice.setAttribute('aria-pressed', String(this.custom === (type === 'custom')))
        toggle.append(choice)
      }
      left.append(toggle)
    }
    if (this.custom) {
      const address = field(t('server'), this.address, (value) => (this.address = value))
      address.inputMode = 'url'
      address.autocapitalize = 'off'
      address.dir = 'ltr'
      const scheme = this.page.protocol === 'https:' || this.pages ? 'WSS' : 'WS / WSS'
      left.append(
        el('label', 'ml-label', t('server') + ' · ' + scheme, address),
        el('span', 'ml-note', t('hostHelp')),
      )
    } else {
      left.append(this.localInfo())
    }

    const modes = el('div', 'ml-modes')
    for (const mode of ['duel', 'classic'] as const) {
      const label = sizes[mode] + ' ' + t(mode)
      const choice = button(
        'ml-btn ml-arena',
        label,
        () => {
          this.mode = mode
          this.render()
        },
        glyph(mode),
        el('span', '', el('b', '', sizes[mode]), t(mode)),
      )
      choice.setAttribute('aria-pressed', String(this.mode === mode))
      modes.append(choice)
    }
    const code = field(t('code'), this.code, (value) => (this.code = value))
    code.inputMode = 'numeric'
    code.enterKeyHint = 'go'
    code.maxLength = 4
    code.dir = 'ltr'
    code.onkeydown = (e) => {
      if (e.key === 'Enter') this.connect('join')
    }
    const right = el(
      'div',
      'ml-side ml-actions',
      modes,
      button('ml-btn ml-gold', t('create'), () => this.connect('create'), glyph('plus'), t('create')),
      el('span', 'ml-or', t('or')),
      el(
        'div',
        'ml-join',
        code,
        button('ml-btn ml-jade', t('join'), () => this.connect('join'), t('join'), glyph('right')),
      ),
    )
    if (roomCode(this.code)) right.classList.add('ml-invited')
    const grid = el('div', 'ml-setup', left, right)
    if (busy)
      grid.querySelectorAll('button, input').forEach((control) => control.setAttribute('disabled', ''))
    const panel = el('section', 'ml-panel ml-entry', this.header(), grid)
    if (this.issue || busy) {
      const footer = el('div', 'ml-foot', this.message('entering'))
      if (busy) footer.append(button('ml-btn', t('cancel'), () => this.reset(), t('cancel')))
      const retry = this.retry
      if (retry)
        footer.append(button('ml-btn', t('retry'), () => this.connect(retry), glyph('recall'), t('retry')))
      panel.append(footer)
    }
    return panel
  }

  private message(fallback: Label = 'connecting') {
    const status = this.status === 'open' ? fallback : (this.status ?? fallback)
    const message = el('span', this.issue ? 'ml-error' : 'ml-note', this.t(this.issue ?? status))
    message.setAttribute('role', this.issue ? 'alert' : 'status')
    return message
  }

  private pick(me: Member, change: Partial<PickConfig>) {
    const { name, lane, team, spell } = me
    const hero = change.hero ?? me.hero
    this.client?.pick({ name, hero, lane, team, spell, ...change, ...this.options.loadout(hero, this.mode) })
  }

  private team(room: Room, me: Member, team: Team) {
    const t = this.t
    const side = team === 0 ? 'blue' : 'red'
    const lanes: readonly Lane[] = room.mode === 'classic' ? LANES : ['mid']
    const count = room.members.filter((m) => m.team === team).length
    const panel = el(
      'div',
      'ml-team ml-' + side,
      el('div', 'ml-banner', glyph('crystal'), t(side), el('span', '', count + ' / ' + lanes.length)),
    )
    for (const lane of lanes) {
      const member = room.members.find((m) => m.team === team && m.lane === lane)
      const isHost = member?.key === room.host
      const title = [t(side), t(lane), member?.name ?? t('ai')]
      const seat = el(
        'div',
        'ml-seat-info',
        el('span', 'ml-lane', glyph(lane), t(lane)),
        el('bdi', '', member?.name ?? t('ai')),
      )
      const body = [member ? this.portrait(member.hero) : glyph('plus'), seat]
      if (member) {
        title.push(tr(this.options.lang, heroes[member.hero].name))
        if (member === me) title.push(t('you'))
        if (!member.connected || isHost || member.ready) {
          title.push(t(!member.connected ? 'closed' : isHost ? 'owner' : 'ready'))
          body.push(glyph(!member.connected ? 'clock' : isHost ? 'ranked' : 'check'))
        }
      }
      const b = button('ml-seat', title.join(' · '), () => this.pick(me, { team, lane }), ...body)
      b.disabled = !!member
      b.classList.toggle('ml-mine', member === me)
      b.classList.toggle('ml-away', !!member && !member.connected)
      panel.append(b)
    }
    return panel
  }

  private draft(room: Room, me: Member) {
    const t = this.t
    const host = room.host === me.key
    const max = room.mode === 'classic' ? 2 : 1
    const name = this.banning
      ? t(room.banned.length >= max ? 'removeBan' : 'chooseBan')
      : tr(this.options.lang, heroes[me.hero].name)
    const title = el('div', 'ml-draft-title', el('strong', '', name))
    if (!this.banning)
      title.append(
        button(
          'ml-btn ml-prep',
          t('build'),
          () => {
            this.options.prep(me.hero, room.mode, () => {
              const member = this.room?.members.find((m) => m.key === this.key)
              if (!this.disposed && this.room?.phase === 'lobby' && member) this.pick(member, {})
            })
          },
          glyph('bag'),
          t('build'),
        ),
      )
    const bans = t('ban') + ' ' + room.banned.length + '/' + max
    if (host) {
      const toggle = button(
        'ml-btn ml-ban',
        this.banning ? t('cancel') : bans,
        () => {
          this.banning = !this.banning
          this.issue = undefined
          this.render()
        },
        glyph(this.banning ? 'close' : 'lock'),
        this.banning ? t('cancel') : bans,
      )
      toggle.setAttribute('aria-pressed', String(this.banning))
      title.append(toggle)
    } else title.append(el('span', 'ml-count', bans))

    const roster = el('div', 'ml-roster')
    for (const id of HERO_IDS) {
      const taken = room.members.some((m) => m.hero === id)
      const banned = room.banned.includes(id)
      const label = tr(this.options.lang, heroes[id].name)
      const b = button(
        'ml-hero',
        banned ? label + ' · ' + t('banned') : label,
        () => {
          if (this.banning) {
            this.banning = false
            this.render()
            this.client?.ban(id)
          } else this.pick(me, { hero: id })
        },
        this.portrait(id),
      )
      b.classList.toggle('ml-banned', banned)
      b.setAttribute('aria-pressed', String(id === me.hero))
      b.disabled = taken || (this.banning ? !banned && room.banned.length >= max : banned)
      if (banned || taken) b.append(glyph(banned ? 'lock' : id === me.hero ? 'check' : 'room'))
      roster.append(b)
    }

    const spells = el('div', 'ml-spells')
    for (const spell of SPELLS) {
      const b = button('ml-spell', t(spell), () => this.pick(me, { spell }), glyph(spell))
      b.setAttribute('aria-pressed', String(me.spell === spell))
      spells.append(b)
    }
    return el(
      'div',
      'ml-draft' + (this.banning ? ' ml-banning' : ''),
      title,
      roster,
      el('span', 'ml-spell-label', t('spell') + ' · ' + t(me.spell)),
      spells,
    )
  }

  private table(room: Room, me: Member) {
    const t = this.t
    const host = room.host === me.key
    const waiting = host && room.members.some((m) => m !== me && (!m.connected || !m.ready))
    const loading = room.phase !== 'lobby'
    const grid = el(
      'div',
      'ml-table ml-' + room.mode,
      this.team(room, me, 0),
      this.draft(room, me),
      this.team(room, me, 1),
    )
    const label = t(loading ? 'loading' : host ? 'start' : me.ready ? 'unready' : 'ready')
    const action = button(
      'ml-btn ml-gold',
      label,
      () => {
        if (host) this.client?.start()
        else this.client?.ready(!me.ready)
      },
      glyph(host ? 'play' : me.ready ? 'close' : 'check'),
      label,
    )
    if (this.status !== 'open' || loading) {
      grid.querySelectorAll('button').forEach((b) => (b.disabled = true))
      action.disabled = true
    }
    action.disabled ||= waiting
    const hint = this.banning ? 'banHelp' : waiting ? 'not-ready' : 'seats'
    const footer = el('div', 'ml-foot', this.message(hint), action)
    if (this.link) {
      const link = field(t('copy'), this.link, () => {})
      link.readOnly = true
      link.onclick = () => link.select()
      footer.classList.add('ml-share')
      footer.replaceChildren(
        t('copy'),
        link,
        button(
          'ml-btn',
          t('back'),
          () => {
            this.link = ''
            this.render()
          },
          glyph('close'),
        ),
      )
    }
    const invitation = this.invitation(room)
    const panel = el('section', 'ml-panel ml-room', this.header(room), grid)
    if (invitation) {
      panel.classList.add('ml-with-qr')
      panel.append(invitation)
    }
    panel.append(footer)
    return panel
  }

  private render() {
    if (this.disposed) return
    const member = this.room?.members.find((m) => m.key === this.key)
    const previous = this.root.contains(document.activeElement) ? document.activeElement : null
    const panel = this.room && member ? this.table(this.room, member) : this.setup()
    // Keep an expanded QR in the top layer as other players join and change picks.
    if (this.root.firstElementChild) this.root.firstElementChild.replaceWith(panel)
    else this.root.append(panel)
    if (previous instanceof HTMLButtonElement) {
      const next = [...panel.querySelectorAll('button')].find((b) => b.title === previous.title)
      next?.focus({ preventScroll: true })
    }
  }
}
