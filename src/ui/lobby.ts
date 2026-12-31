import { renderSVG } from 'uqr'
import { discoverLan } from './lobby/discovery.ts'
import { masteryLevel } from '../career.ts'
import { tr, tx } from '../i18n.ts'
import { roomSocket } from './lobby/origin.ts'
import { account } from '../meta/account.ts'
import { lookNames } from '../meta/cosmetics.ts'
import { cosmeticIcon } from '../meta/graphics.ts'
import type { LobbyOptions, Member, PartyReturn, Room, RoomClient, RoomEvents } from '../net/api.ts'
import { Client } from '../net/client.ts'
import { externalRoom } from '../net/room-auth.ts'
import { prefs } from '../prefs.ts'
import { heroes } from '../sim/heroes.ts'
import { copyLook, lookItems, sameLook, validLook } from '../sim/looks.ts'
import { DIFFICULTIES, HERO_IDS, LANES, MODES, SPELLS } from '../sim/types.ts'
import type { HeroId, Lane, Look, Mode, PickConfig, Team } from '../sim/types.ts'
import { skills } from './dialog.ts'
import { openHandleWelcome } from './handle.ts'
import { icon } from './icons.ts'
import { masteryCrest, masteryTitle } from './mastery.ts'
import { isPicker, picker } from './fields.ts'
import { openInviteFriends } from './social.ts'
import { socialIcon } from './social-art.ts'
import { difficultyBonus, difficultyDetails, modes, roles } from './words.ts'
import {
  inviteLink,
  lobbyEntry,
  localMachine,
  nickname,
  roomCode,
  type Lan,
} from './lobby/address.ts'
import { joinLink, shareInvite } from './lobby/share.ts'
import { words, type Label } from './lobby/words.ts'
import { canChoose, canStart, chooseHero, partyRules, validParty } from './lobby/party.ts'
import { hostTool, manageSeat, waitingForReady } from './lobby/host.ts'
import './lobby.css'
import './lobby/party.css'
import './lobby/aram.css'
import './lobby/matched.css'
import './prestige/rooms.css'
import './draft-mastery.css'
import './lobby/social.css'
import './lobby/host.css'

type Connection = Parameters<RoomEvents['status']>[0]
type Request = 'create' | 'join'
type Transition = 'creating' | 'joining' | 'returning'
const sizes = { duel: '1v1', classic: '5v5', aram: '5v5' }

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

// During reconnect the last room is still useful for reading abilities.
function disableRoomActions(grid: HTMLElement, loading = false) {
  for (const b of grid.querySelectorAll('button')) {
    if (loading || (!('lobbySkills' in b.dataset) && !('draftHero' in b.dataset))) b.disabled = true
  }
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
  private readonly page = new URL(location.href)
  private code = ''
  private mode: Mode = 'classic'
  private stopAccount: () => void
  private status?: Connection
  private transition?: Transition
  private issue?: Label
  private retry?: Request
  private client?: RoomClient
  private inviteUser?: string
  private timer?: number
  private countdown?: number
  private deadline = 0
  private management?: ReturnType<typeof manageSeat>
  private nudgeUntil = 0
  private nudgeTimer?: number
  private pulseTimer?: number
  private room?: Room
  private editing?: Look & { hero: HeroId }
  private key = ''
  private banning = false
  private selectedHero?: HeroId
  private skillDialog?: HTMLDialogElement
  private draftPending = false
  private sharing?: ReturnType<typeof shareInvite>
  private link?: HTMLInputElement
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
    const { returning, setup, friendInvite } = options
    this.code = returning?.code ?? friendInvite?.code ?? (setup ? '' : options.inviteCode ?? lobbyEntry(this.page).code)
    this.mode = returning?.mode ?? friendInvite?.mode ?? setup?.mode ?? 'classic'
    this.stopAccount = account.subscribe(({ user }) => {
      if (this.inviteUser && this.inviteUser !== user?.id) {
        this.inviteUser = undefined
        this.root.querySelector('[data-invite-friends]')?.remove()
      }
    })
    this.root.lang = { en: 'en', cn: 'zh-Hans', tw: 'zh-Hant' }[options.lang]
    host.append(this.root)
    if (returning) {
      this.transition = 'returning'
      this.attach('join', returning.name, returning)
      return
    }
    // A confirmed friend invitation or battlefield choice already expresses intent.
    // URL invitations only prefill the code, including on a returning guest's device.
    if (friendInvite && account.state.user && this.playerName()) void this.connect('join', true)
    else if (setup && this.playerName()) void this.connect('create', true)
    else {
      this.render()
      void this.discover()
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.stopAccount()
    this.disconnect()
    this.root.replaceChildren()
    this.root.remove()
  }

  back() {
    this.root.querySelector<HTMLButtonElement>('[data-cancel-connection], .ml-head .ml-back')?.click()
  }

  private disconnect() {
    this.clearDraftChoice()
    this.skillDialog?.close()
    this.closeLook()
    this.management?.dialog.close()
    this.management = undefined
    this.nudgeUntil = 0
    window.clearTimeout(this.nudgeTimer)
    window.clearTimeout(this.pulseTimer)
    this.pulseTimer = undefined
    window.clearTimeout(this.timer)
    window.clearTimeout(this.countdown)
    window.clearTimeout(this.refresh)
    this.discovery?.abort()
    this.discovery = undefined
    this.root.querySelector('dialog')?.close()
    this.qr = undefined
    const client = this.client
    this.client = undefined
    if (client && (this.room?.phase === 'match' || this.room?.queue)) this.options.playing?.(false)
    if (this.room) client?.leave()
    client?.dispose()
    this.room = undefined
    this.status = this.transition = undefined
    this.sharing = this.link = undefined
    this.banning = false
  }

  private clearDraftChoice() {
    this.selectedHero = undefined
    this.draftPending = false
  }

  /** Poll only at the entrance. A slow response must never interrupt typing or block joining. */
  private async discover() {
    window.clearTimeout(this.refresh)
    this.discovery?.abort()
    if (this.disposed) return
    const controller = new AbortController()
    this.discovery = controller
    const lan = await discoverLan(controller, this.options.checkBuild)
    if (this.discovery !== controller || this.disposed) return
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
    if (info && this.lan) this.refresh = window.setTimeout(() => this.discover(), 6000)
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

  private async connect(request: Request, automatic = false) {
    if (this.client || this.disposed || this.transition) return
    const name = this.playerName()
    if (!name) return this.chooseName()
    const code = this.code
    if (request === 'join' && !roomCode(code)) return this.report('digits')
    if (automatic) {
      this.transition = request === 'create' ? 'creating' : 'joining'
      this.render()
    }
    // Deep links can open before sign-in finishes. If the identity
    // changed while waiting for the account, ask the player to confirm again.
    const userId = account.state.user?.id
    await this.options.identityReady
    if (this.client || this.disposed || (request === 'join' && code !== this.code)) return
    if (userId !== account.state.user?.id || name !== this.playerName()) return this.reset()
    this.attach(request, name)
  }

  private attach(request: Request, name: string, returning?: PartyReturn) {
    const url = roomSocket(this.page)
    // A cached offline identity or a login after connecting cannot authenticate this socket.
    const { user, phase } = account.state
    this.inviteUser = (phase === 'synced' || phase === 'syncing') && !externalRoom(url) ? user?.id : undefined
    const hero = this.options.hero
    const requestedMode = this.mode
    const setup = request === 'create' ? this.options.setup : undefined
    const requestedLane = requestedMode === 'duel' ? 'mid' : (setup?.lane ?? heroes[hero].lanes[0])
    this.issue = this.retry = undefined
    let sent = !!returning
    let hand: HeroId | undefined
    const failed = (issue: Label) => {
      if (this.client !== client) return
      if (returning?.matched) {
        // An internal match cannot be rejoined through the room code form.
        this.dispose()
        this.options.exit()
        this.options.toast(this.t(issue))
        return
      }
      const retry = this.room ? 'join' : request
      this.disconnect()
      this.status = 'closed'
      this.report(issue, retry)
      void this.discover()
    }
    const events: RoomEvents = {
      waitForScene: true,
      kicked: () => {
        if (this.client !== client || returning?.matched || this.room?.queue) return
        // The server already released the seat. Don't send a second leave.
        this.room = undefined
        this.dispose()
        this.options.exit()
        this.options.toast(tx(this.options.lang, '房主已將你移出房間。', 'The host removed you from the room.', '房主已将你移出房间。'))
      },
      nudge: () => {
        const room = this.room
        const me = room?.members.find((m) => m.key === this.key)
        if (this.client !== client || this.status !== 'open' || !room || !me || !waitingForReady(room, me)) return
        this.options.chime?.()
        this.options.toast(tx(this.options.lang, '房主提醒你準備。', 'The host asks you to ready up.', '房主提醒你准备。'))
        const ready = '[data-room-action="ready"]'
        this.root.querySelector(ready)?.classList.add('ml-nudged')
        window.clearTimeout(this.pulseTimer)
        this.pulseTimer = window.setTimeout(() => {
          this.pulseTimer = undefined
          this.root.querySelector(ready)?.classList.remove('ml-nudged')
        }, 2400)
      },
      status: (status) => {
        if (this.client !== client) return
        if (status === 'closed') return failed('offline')
        if (status !== 'open') {
          this.closeLook()
          this.clearDraftChoice()
          // Wait for the resumed room before accepting input on the old turn.
          if (this.room?.draft) this.deadline = 0
        }
        this.status = status
        this.render()
        // A reopened socket resumes its own membership. Never replay the original command.
        if (status === 'open' && !sent) {
          // An account change during the handshake needs a fresh confirmation.
          if (user?.id !== account.state.user?.id || name !== this.playerName()) return this.reset()
          sent = true
          const pick: PickConfig = {
            ...this.options.loadout(hero, requestedMode, requestedLane),
            name,
            hero,
            team: 0,
            lane: requestedLane,
            spell: setup?.spell ?? 'flash',
          }
          if (request === 'create') client.create(this.mode, pick, setup?.difficulty)
          else client.join(this.code, pick)
        }
      },
      error: (code) => {
        if (this.client !== client) return
        this.clearDraftChoice()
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
          (returning && (room.code !== returning.code || (!this.room && room.mode !== returning.mode))) ||
          room.queue !== returning?.matched?.room.queue ||
          (returning?.matched && (!room.queue || !room.matchId || room.matchId !== returning.matched.room.matchId)) ||
          !Array.isArray(room.banned) ||
          !validParty(room) ||
          !Array.isArray(room.members) ||
          !room.members.some((m) => m?.key === key) ||
          room.members.some(
            (m) =>
              !m || !HERO_IDS.includes(m.hero) || !SPELLS.includes(m.spell) ||
              typeof m.name !== 'string' || !validLook(m),
          )
        )
          return failed('invalid')
        window.clearTimeout(this.timer)
        const first = !this.room
        const changed = this.room && this.room.mode !== room.mode
        if (first && room.queue && room.matchId) {
          this.options.matched?.(room.queue, room.matchId)
        } else if (first) {
          window.clearTimeout(this.refresh)
          if (!this.discovery && !this.lan) void this.discover()
        }
        const me = room.members.find((m) => m.key === key)!
        if (this.pulseTimer !== undefined && !waitingForReady(room, me)) {
          window.clearTimeout(this.pulseTimer)
          this.pulseTimer = undefined
        }
        const moved = room.mode === 'classic' && !room.queue && room.phase === 'lobby' && !room.draft &&
          me.connected && !me.pending && !me.ready && this.room?.members.some((m) => m.key === key && m.lane !== me.lane)
        const previous = this.room?.draft
        if (this.skillDialog && (changed || room.phase !== 'lobby')) this.skillDialog.close()
        // A read-only preview may survive a same-turn room update. Never carry
        // that choice into another player's turn or a newly actionable seat.
        if (this.selectedHero && (
          room.round !== this.room?.round || key !== this.key ||
          room.draft?.key !== previous?.key || !me.connected || me.pending ||
          room.draft?.turn !== previous?.turn || room.draft?.stage !== previous?.stage ||
          room.draft?.lane !== previous?.lane || room.phase !== 'lobby' ||
          (canChoose(room, me, this.selectedHero) && (
            this.deadline <= performance.now() || !this.room ||
            !canChoose(this.room, this.room.members.find((m) => m.key === key)!, this.selectedHero)
          ))
        )) this.clearDraftChoice()
        if (this.editing && (
          changed || room.code !== this.code || room.round !== this.room?.round ||
          room.phase !== 'lobby' || room.draft || (room.mode === 'aram' && !room.aram) ||
          key !== this.key || this.editing.hero !== me.hero || !me.connected || me.pending
        )) this.closeLook()
        this.transition = undefined
        this.room = room
        // The room announces the start before the first authoritative
        // frame. Protect that handoff as well as the running match.
        this.options.playing?.(room.phase === 'match' || (!!room.queue && room.phase === 'lobby'))
        this.key = key
        this.code = room.code
        this.mode = room.mode
        this.issue = undefined
        this.deadline = performance.now() + (room.draft?.remainingMs ?? room.draftRemainingMs ?? 0)
        if (changed || room.host !== key || room.draft || partyRules(room).draft) this.banning = false
        if (room.mode === 'aram') {
          // A deal clears saved builds even if it assigns the placeholder hero.
          // Remember it before sending, through echoes, team changes and resumes.
          if (!room.aram) hand = undefined
          else if (
            hand !== me.hero &&
            room.phase === 'lobby' &&
            me.connected &&
            !me.pending &&
            this.status === 'open'
          ) {
            hand = me.hero
            if (room.queue || !me.ready) this.pick(me, {})
            this.options.voice?.(me.hero)
          }
        } else if (changed || (first && !returning && (me.hero !== hero || me.lane !== requestedLane || room.mode !== requestedMode))) {
          // Refresh local equipment after a map switch or a reassigned hero or lane.
          hand = undefined
          this.pick(me, {})
        } else if (moved) {
          // A shuffle can change the lane. A manual move already sent the correct preset.
          const { build } = this.options.loadout(me.hero, room.mode, me.lane)
          if (build.length !== me.build?.length || build.some((id, i) => me.build?.[i] !== id)) this.pick(me, {})
        }
        this.render()
      },
      play: (session) => {
        if (this.client !== client) return
        // The live session now owns the transport, including reconnects.
        this.client = undefined
        this.dispose()
        this.options.play(session)
      },
    }
    const client: RoomClient = returning?.client ?? new Client(events, this.options.checkBuild)
    this.client = client
    if (this.transition) this.render()
    this.timer = window.setTimeout(() => failed('offline'), 15000)
    try {
      if (returning) {
        this.status = 'open'
        if (returning.matched) {
          client.adopt!(events, returning.matched.room, returning.matched.key)
        } else {
          this.render()
          client.rematch(events)
        }
      } else client.connect(url, request === 'create' ? 'create' : { room: this.code })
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
    return inviteLink(this.page, room.code, this.lan)
  }

  private invitation(room: Room) {
    const url = this.invite(room)
    // Very long custom routes can exceed QR capacity. Sharing remains available.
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
    // Prefer a line break after the complete host and port. A soft break
    // leaves the actual link unchanged when the player selects and copies it.
    const path = url.indexOf('/', url.indexOf('://') + 3)
    return el(
      'aside',
      'ml-invitation',
      el('strong', '', this.t('scan')),
      open,
      el('bdi', 'ml-url', url.slice(0, path), document.createElement('wbr'), url.slice(path)),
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

  private async share(room: Room) {
    if (this.sharing || this.room?.code !== room.code) return
    const url = joinLink(this.page, room.code, this.lan)
    const request = shareInvite(this.options.lang, room.code, url)
    this.sharing = request
    const result = await request
    // Room updates rebuild the header. Disconnect invalidates even a same-code rejoin.
    if (this.sharing !== request) return
    this.sharing = undefined
    if (this.room?.code !== room.code || result === 'cancelled') return
    if (result === 'manual') {
      const link = field(this.t('copy'), url, () => {})
      link.readOnly = true
      link.onclick = () => link.select()
      this.link = link
      this.render()
      link.focus()
      link.select()
      return
    }
    if (this.link) {
      this.link = undefined
      this.render()
    }
    if (result === 'copied') this.options.toast(this.t('copied'))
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
          if (room && !this.options.setup) return this.reset()
          this.dispose()
          this.options.exit()
        },
        glyph(room ? 'exit' : 'back'),
        el('span', '', t(back)),
      ),
    )
    if (room) {
      const share = button('ml-btn ml-invite', t('invite'), () => this.share(room), glyph('share'), t('invite'))
      share.dataset.shareInvite = ''
      // Avoid sharing localhost while discovery is still resolving the LAN address.
      share.disabled = !this.lan && !!this.discovery && localMachine(this.page)
      head.append(
        this.battlefield(room),
        el('span', 'ml-code', el('span', '', t('code')), el('b', '', room.code)),
        share,
      )
      if (
        this.inviteUser && this.status === 'open' && room.phase === 'lobby' &&
        !room.draft && !room.aram && room.members.length < (room.mode === 'duel' ? 2 : 10)
      ) {
        const label = tx(this.options.lang, '邀請好友', 'Invite friends', '邀请好友')
        const invite = button('ml-btn ui-btn--secondary', label, () => {
          if (this.room === room && this.inviteUser) openInviteFriends('room', room.code)
        })
        invite.dataset.inviteFriends = 'room'
        invite.setAttribute('aria-haspopup', 'dialog')
        invite.innerHTML = socialIcon('friends', 22)
        invite.append(el('span', '', label))
        head.append(invite)
      }
      if (this.qr) {
        const scan = button('ml-btn ml-qr-open', t('expand'), () => this.expand(room), 'QR')
        scan.setAttribute('aria-haspopup', 'dialog')
        head.append(scan)
      }
    } else head.append(el('strong', 'ml-title', glyph('room'), t(this.createSetup ? 'create' : 'joinRoom')))
    if (this.status) {
      const status = el('span', 'ml-status', t(this.status))
      status.dataset.status = this.status
      status.setAttribute('role', 'status')
      head.append(status)
    }
    return head
  }

  private battlefield(room: Room) {
    if (room.host !== this.key || room.draft || room.aram || room.phase !== 'lobby')
      return el('strong', 'ml-mode', glyph(room.mode === 'aram' ? 'mid' : room.mode), this.modeLabel(room.mode))
    const wrap = el('div', 'ml-battlefield')
    // Only trusted catalogue labels and known mode IDs go into the picker.
    const choices = MODES.map((mode) => ({
      value: mode,
      label: this.t(mode),
      detail: sizes[mode],
      mark: icon(mode === 'aram' ? 'mid' : mode, 24),
    }))
    const disabled = this.status !== 'open' || room.members.some((m) => !m.connected || m.pending)
    wrap.innerHTML = picker(this.t('battlefield'), 'name="battlefield"' + (disabled ? ' disabled' : ''),
      choices, room.mode)
    wrap.onchange = (event) => {
      const control = event.target
      if (!isPicker(control) || this.room !== room || disabled) return
      const mode = MODES.find((m) => m === control.value)
      if (mode && mode !== room.mode) {
        if (mode === 'duel' && room.members.length > 2) return this.report('duelFull')
        this.client?.battlefield(mode)
      }
    }
    return wrap
  }

  private modeLabel(mode: Mode) {
    return mode === 'aram' ? this.t(mode) : sizes[mode]
  }

  private localInfo() {
    const t = this.t
    const info = el('div', 'ml-local-info')
    const available = this.lan?.rooms
    if (!available?.length) {
      info.hidden = true
      return info
    }
    const rooms = el('div', 'ml-nearby')
    rooms.setAttribute('role', 'group')
    rooms.setAttribute('aria-label', t('available'))
    for (const { code, mode, players } of available) {
      const seats = players + '/' + (mode === 'duel' ? 2 : 10)
      const join = button(
        'ml-btn ml-shortcut',
        [t('join'), code, t(mode), seats].join(' · '),
        () => {
          if (!this.playerName()) return this.chooseName()
          this.code = code
          this.mode = mode
          void this.connect('join', true)
        },
        el('b', '', code),
        this.modeLabel(mode),
        el('span', '', seats),
        glyph('right'),
      )
      join.dataset.room = code
      rooms.append(join)
    }
    info.append(el('strong', 'ml-label', t('available')), rooms)
    return info
  }

  private playerName() {
    const { user, handle, needsHandle } = account.state
    if (user) return needsHandle ? '' : handle ?? ''
    return nickname(prefs.name) || tr(this.options.lang, heroes[this.options.hero].name)
  }

  private chooseName() {
    if (account.state.user && account.state.needsHandle) openHandleWelcome(this.options.lang)
    else this.options.toast(tx(this.options.lang, '請先在帳號設定暱稱', 'Set a name in Account', '请先在账号设置昵称'))
  }

  private get createSetup() {
    return this.retry === 'join' ? undefined : this.options.setup
  }

  private setup() {
    const t = this.t
    const busy = !!this.client
    const actions = el('div', 'ml-setup ml-actions')
    const setup = this.createSetup
    if (setup) {
      const summary = el('div', 'ml-choice',
        el('strong', '', sizes[setup.mode] + ' ' + tr(this.options.lang, modes[setup.mode])),
        el('span', '', t('ai') + ' · ' + t(setup.difficulty)),
      )
      summary.dataset.battlefield = setup.mode
      actions.append(summary, button('ml-btn ml-gold', t('create'), () => this.connect('create'), glyph('plus'), t('create')))
    } else {
      const code = field(t('code'), this.code, (value) => (this.code = value))
      code.id = 'ml-room-code'
      code.placeholder = '0000'
      code.inputMode = 'numeric'
      code.enterKeyHint = 'go'
      code.maxLength = 4
      code.dir = 'ltr'
      code.onkeydown = (event) => {
        if (event.key === 'Enter' && !event.repeat && !event.isComposing) void this.connect('join')
      }
      const label = el('label', 'ml-key', t('byCode'))
      label.htmlFor = code.id
      if (roomCode(this.code)) actions.classList.add('ml-invited')
      actions.append(
        label,
        el('div', 'ml-join', code, button('ml-btn ml-jade', t('join'), () => this.connect('join'), t('join'), glyph('right'))),
        this.localInfo(),
        button('ml-btn ml-to-hub', t('hostMap'), this.options.battlefields, glyph('plus'), t('hostMap')),
      )
    }
    if (busy)
      actions.querySelectorAll('button, input').forEach((control) => control.setAttribute('disabled', ''))
    const panel = el('section', 'ml-panel ml-entry', this.header(), actions)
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
    const text = this.room?.queue && this.issue === 'invalid'
      ? tx(this.options.lang, '請重新選擇。', 'Please choose again.', '请重新选择。')
      : this.t(this.issue ?? status)
    const message = el('span', this.issue ? 'ml-error' : 'ml-note', text)
    message.setAttribute('role', this.issue ? 'alert' : 'status')
    return message
  }

  private pick(me: Member, change: Partial<PickConfig>, previousLook?: Look) {
    if (this.room?.phase !== 'lobby' || this.room.draft || this.status !== 'open') return
    if (this.room.queue && performance.now() >= this.deadline) return
    const { name, lane, team, spell } = me
    const hero = change.hero ?? me.hero
    const loadout = this.options.loadout(hero, this.mode, change.lane ?? lane)
    // Every pick clears ready. Closing without changing the saved outfit must be a no-op.
    if (previousLook && sameLook(previousLook, loadout)) return
    this.client?.pick({ name, hero, lane, team, spell, ...change, ...loadout })
  }

  private closeLook() {
    if (!this.editing) return
    this.editing = undefined
    this.options.closeLook?.()
  }

  private addLook(parent: HTMLElement, room: Room, me: Member) {
    const { quickLook } = this.options
    if (!quickLook) return
    const label = this.t('look')
    const open = button('ml-btn ml-look', label, () => {
      if (this.editing || this.room !== room || this.status !== 'open') return
      const before = { hero: me.hero, ...copyLook(this.options.loadout(me.hero, room.mode, me.lane)) }
      this.editing = before
      quickLook(me.hero, () => {
        if (this.editing !== before) return
        this.editing = undefined
        // Other players' updates replace the panel. Use the latest seat, spell and trigger.
        const current = this.room?.members.find((m) => m.key === this.key)
        if (current) this.pick(current, {}, before)
        this.root.querySelector<HTMLButtonElement>('[data-quick-open]')?.focus({ preventScroll: true })
      })
    }, glyph('wardrobe'), label)
    open.dataset.quickOpen = ''
    open.setAttribute('aria-haspopup', 'dialog')
    parent.append(open)
  }

  private canManage(room: Room) {
    return this.room === room && !room.queue && room.phase === 'lobby' && room.host === this.key &&
      this.status === 'open' && !!this.client?.host && room.members.some((m) => m.key === this.key && m.connected && !m.pending)
  }

  private manage(room: Room, seat: Member, position: string) {
    if (!this.canManage(room) || this.management?.dialog.open || seat.key === this.key) return
    const panel = manageSeat(this.options.lang, seat, position, (action) => {
      const current = this.room
      const target = current?.members.find((m) => m.key === seat.key)
      if (!current || !this.canManage(current) || !target || target.key === this.key) return
      if (action === 'transfer' && (!target.connected || target.pending)) return
      this.client?.host?.(action, target.key)
    })
    this.management = panel
    panel.dialog.addEventListener('close', () => {
      if (this.management !== panel) return
      this.management = undefined
      // The browser can only restore focus if the original opener is still mounted.
      const seats = this.root.querySelectorAll<HTMLButtonElement>('[data-host-seat]')
      const back = [...seats].find((b) => b.dataset.hostSeat === seat.key)
      back?.focus({ preventScroll: true })
    }, { once: true })
  }

  private hostTools(room: Room, bar: HTMLElement) {
    if (!this.canManage(room) || room.draft) return
    if (!room.aram) {
      const shuffle = hostTool(this.options.lang, 'shuffle', () => {
        if (this.canManage(room) && !shuffle.disabled) this.client?.host?.('shuffle')
      })
      shuffle.disabled = room.members.filter((m) => m.connected).length < 2 || room.members.some((m) => m.pending)
      bar.append(shuffle)
    }
    const nudge = hostTool(this.options.lang, 'nudge', () => {
      if (!this.canManage(room) || nudge.disabled || performance.now() < this.nudgeUntil) return
      this.nudgeUntil = performance.now() + 5000
      tick()
      this.client?.host?.('nudge')
    })
    // Keep the deadline through room updates. Only patch this button while it counts down.
    const tick = () => {
      const ms = this.nudgeUntil - performance.now()
      nudge.disabled = ms > 0 || !room.members.some((m) => waitingForReady(room, m))
      if (ms <= 0) {
        delete nudge.dataset.cooldown
        return
      }
      const seconds = Math.ceil(ms / 1000)
      nudge.dataset.cooldown = seconds + 's'
      this.nudgeTimer = window.setTimeout(tick, Math.ceil(ms - (seconds - 1) * 1000))
    }
    tick()
    bar.append(nudge)
  }

  private settings(room: Room, host: boolean) {
    const t = this.t
    const { lang } = this.options
    const rules = partyRules(room)
    const round = el('strong', 'ml-round', t('round'), el('b', '', String(room.round ?? 1)))
    const bonus = el('span', 'ml-bonus', difficultyBonus(lang, rules.difficulty))
    bonus.dataset.difficultyBonus = ''
    bonus.title = difficultyDetails(lang, rules.difficulty)
    bonus.setAttribute('role', 'status')
    bonus.setAttribute('aria-label', t(rules.difficulty) + ' · ' + bonus.title)
    const bar = el('div', 'ml-configure')
    if (host && !room.draft && !room.aram) {
      const difficulty = el('div', 'ml-tiers', el('span', 'ml-ai', t('ai')))
      difficulty.setAttribute('role', 'group')
      difficulty.setAttribute('aria-label', t('difficulty'))
      for (const tier of DIFFICULTIES) {
        const choice = button(
          'ml-btn',
          t('difficulty') + ' · ' + t(tier),
          () => {
            if (rules.difficulty !== tier) this.client?.configure({ ...rules, difficulty: tier })
          },
          t(tier),
        )
        choice.dataset.tier = tier
        choice.title = difficultyDetails(lang, tier)
        choice.setAttribute('aria-pressed', String(rules.difficulty === tier))
        difficulty.append(choice)
      }
      bar.append(difficulty)
    } else {
      bar.append(el('span', 'ml-rule', t('ai') + ' · ' + t(rules.difficulty)))
    }
    if (room.mode === 'classic') {
      if (host) {
        const label = t(room.draft ? 'cancelDraft' : 'draft')
        const toggle = button(
          'ml-btn ml-toggle',
          label,
          () => {
            this.client?.configure({ ...rules, draft: !room.draft && !rules.draft })
          },
          glyph(room.draft ? 'close' : rules.draft ? 'check' : 'duel'),
          label,
        )
        toggle.dataset.partyDraft = ''
        if (!room.draft) toggle.setAttribute('aria-pressed', String(rules.draft))
        bar.append(toggle)
      } else bar.append(el('span', 'ml-rule', t(rules.draft ? 'draft' : 'freePick')))
    }
    if (host && !room.draft && !room.aram) {
      const swap = button('ml-btn ml-swap', t('swap'), () => this.client?.swap(), t('swap'))
      swap.dataset.swap = ''
      bar.append(swap)
    }
    this.hostTools(room, bar)
    return el('div', 'ml-party', el('div', 'ml-summary', round, bonus), bar)
  }

  private mastery(hero: HeroId, mine: boolean, verified?: Member['mastery']) {
    // Custom hosts can send invalid values. Only index artwork with a known tier.
    const tier = verified === 1 || verified === 2 || verified === 3 || verified === 4 ? verified : undefined
    const level = mine && (!account.state.user || !tier)
      ? masteryLevel(account.career.mastery[hero] ?? 0)
      : tier ?? 1
    const badge = el('span', '')
    badge.dataset.draftMastery = hero
    badge.title = masteryTitle(this.options.lang, level)
    badge.innerHTML = masteryCrest(this.options.lang, level)
    return badge
  }

  private seatPortrait(hero: HeroId, badge?: HTMLElement, outfit?: Member) {
    const portrait = this.portrait(hero)
    if (!badge && !outfit) return portrait
    const avatar = el('span', 'ml-avatar', portrait)
    if (badge) avatar.append(badge)
    if (outfit) {
      const pieces = el('span', 'ml-pieces')
      pieces.setAttribute('aria-hidden', 'true')
      pieces.innerHTML = lookItems(outfit).map(cosmeticIcon).join('')
      avatar.append(pieces)
    }
    return avatar
  }

  private team(room: Room, me: Member, team: Team) {
    const t = this.t
    const side = team === 0 ? 'blue' : 'red'
    const aram = room.mode === 'aram'
    const lanes: readonly Lane[] = room.mode === 'duel' ? ['mid'] : LANES
    const count = room.members.filter((m) => m.team === team).length
    const panel = el(
      'div',
      'ml-team ml-' + side,
      el('div', 'ml-banner', glyph('crystal'), t(side),
        el('span', '', room.queue ? t('ai') + ' × ' + (lanes.length - count) : count + ' / ' + lanes.length)),
    )
    for (const [index, lane] of lanes.entries()) {
      const member = room.members.find((m) => m.team === team && m.lane === lane)
      const draft = room.draft
      const slot = draft?.slots.find((s) => s.team === team && s.lane === lane)
      const hand = team === me.team ? room.aram?.hands[index] : undefined
      // The public slot replaces the pre-draft preference, even when its owner
      // remains concealed. An empty slot must never fall back to the member.
      const pick = draft ? slot : member?.concealed ? undefined : member
      const hero = aram ? hand : pick?.hero
      const active = draft && draft.stage !== 'locked' && !!member && draft.key === member.key
      const isHost = member?.key === room.host
      const position = aram ? t('seat') + ' ' + (index + 1) : t(lane)
      const title = [t(side), position, member?.name ?? t('ai')]
      const seatLabel = hand ? tr(this.options.lang, heroes[hand].name) : position
      const seat = el(
        'div',
        'ml-seat-info',
        el('span', 'ml-lane', aram ? '' : glyph(lane), member?.pending ? t('pending') : seatLabel),
        el('bdi', '', member?.name ?? t('ai')),
      )
      const placeholder = room.aram ? 'lock' : draft ? lane : aram && member ? 'help' : 'plus'
      // During a timed draft the member still holds their pre-draft preference until lock.
      const outfit = member && !member.concealed && hero === member.hero &&
        (!draft || draft.stage === 'locked') && !sameLook(member, {}) ? member : undefined
      const badge = hero && member && !member.bot && pick?.hero === hero && pick.key === member.key && (member === me || pick.mastery)
        ? this.mastery(hero, member === me, pick.mastery)
        : undefined
      const face = hero ? this.seatPortrait(hero, badge, outfit) : glyph(placeholder)
      const body = [face, seat]
      if (hero) title.push(tr(this.options.lang, heroes[hero].name))
      if (badge) title.push(badge.title)
      if (member) {
        if (member === me) title.push(t('you'))
        if (member.pending || !member.connected) {
          title.push(t(member.pending ? 'pending' : 'closed'))
          body.push(glyph('clock'))
        } else if (!room.queue && !draft && (isHost || member.ready)) {
          title.push(t(isHost ? 'owner' : 'ready'))
          body.push(glyph(isHost ? 'ranked' : 'check'))
        }
      }
      if (draft && (!member || (member.connected && !member.pending))) {
        if (hero) body.push(glyph('check'))
        else if (active) body.push(glyph('play'))
      }
      const b = button('ml-seat', title.join(' · '), () => this.pick(me, { team, lane }), ...body)
      b.disabled = !!room.queue || !!member || !!draft || !!room.aram
      if (hand && member !== me) b.dataset.aramAlly = hand
      b.classList.toggle('ml-mine', member === me)
      b.classList.toggle('ml-away', !!member && !member.connected)
      b.classList.toggle('ml-pending', !!member?.pending)
      b.classList.toggle('ml-acting', !!active)
      const manage = member && member !== me && this.canManage(room)
      if (!outfit && !manage) {
        panel.append(b)
        continue
      }
      // Keep occupied seats unavailable for picking. The portrait can still inspect a look.
      b.setAttribute('aria-hidden', 'true')
      const wrap = el('div', outfit ? 'ml-outfit' : '', b)
      if (outfit) {
        const pieces = lookItems(outfit).map((item) => tr(this.options.lang, lookNames[item]))
        const description = [tr(this.options.lang, heroes[outfit.hero].name), ...pieces].join(' · ')
        const preview = button('ml-inspect', [...title, t('look'), ...pieces].join(' · '),
          () => this.options.toast(description))
        wrap.append(preview)
      }
      if (manage) {
        const label = tx(this.options.lang, '管理玩家', 'Manage player')
        const open = button('ml-manage', [label, ...title].join(' · '),
          () => this.manage(room, member, t(side) + ' · ' + position))
        open.dataset.hostSeat = member.key
        open.setAttribute('aria-haspopup', 'dialog')
        wrap.classList.add('ml-managed')
        wrap.append(open)
      }
      panel.append(wrap)
    }
    return panel
  }

  private prep(room: Room, me: Member) {
    const label = this.t('build')
    return button(
      'ml-btn ml-prep',
      label,
      () => {
        this.options.prep(me.hero, room.mode, () => {
          const member = this.room?.members.find((m) => m.key === this.key)
          if (!this.disposed && this.room?.phase === 'lobby' && member) this.pick(member, {})
        }, me.lane)
      },
      glyph('bag'),
      label,
    )
  }

  private spells(me: Member) {
    const t = this.t
    const spells = el('div', 'ml-spells')
    for (const spell of SPELLS) {
      const b = button('ml-spell', t(spell), () => this.pick(me, { spell }), glyph(spell))
      b.setAttribute('aria-pressed', String(me.spell === spell))
      spells.append(b)
    }
    return [el('span', 'ml-spell-label', t('spell') + ' · ' + t(me.spell)), spells]
  }

  private skillButton(hero: () => HeroId, alternatives?: readonly HeroId[]) {
    const label = this.t('skills')
    const open = button('ml-btn ml-skills', label, () => {
      const dialog = this.skillDialog = skills(hero(), open, alternatives)
      // Room broadcasts can replace the opener while the player is reading.
      dialog.addEventListener('close', () => {
        if (this.skillDialog !== dialog) return
        this.skillDialog = undefined
        if (!open.isConnected && !this.disposed && document.activeElement === document.body)
          this.root.querySelector<HTMLButtonElement>('.ml-skills')?.focus({ preventScroll: true })
      }, { once: true })
    }, glyph('info'), label)
    open.setAttribute('aria-haspopup', 'dialog')
    return open
  }

  private aram(room: Room, me: Member) {
    const t = this.t
    const { lang } = this.options
    const deal = room.aram
    if (room.phase !== 'lobby') return el('div', 'ml-aram-guide', t('loading'))
    if (!deal) {
      return el(
        'div',
        'ml-aram-guide',
        el('strong', '', glyph('mid'), '5v5 · ' + t('aram')),
        el('div', '', glyph('room'), t('aramDraw')),
        el('div', '', glyph('gallery'), t('aramSwap')),
        el('div', '', glyph('tower'), t('aramRules')),
      )
    }

    const hero = heroes[me.hero]
    const name = tr(lang, hero.name)
    const identity = el(
      'div',
      'ml-aram-name',
      el('strong', '', name),
      el('span', '', tr(lang, roles[hero.role])),
    )
    identity.setAttribute('role', 'status')
    const skill = this.skillButton(() => me.hero, deal.bench)
    skill.dataset.aramSkills = ''
    skill.dataset.lobbySkills = ''
    const prep = this.prep(room, me)
    prep.dataset.aramPrep = ''
    const card = el('div', 'ml-aram-card', this.portrait(me.hero), identity, skill, prep)
    card.append(this.mastery(me.hero, true, me.mastery))
    this.addLook(card, room, me)
    card.dataset.aramHero = me.hero

    const change = (target?: HeroId) => {
      if (this.room !== room || this.status !== 'open') return
      if (room.queue && performance.now() >= this.deadline) return
      if (target) this.client?.aram(me.hero, target)
      else this.client?.aram(me.hero)
    }
    const count = deal.dice + '/2'
    const reroll = button(
      'ml-btn ml-jade',
      t('reroll') + ' ' + count,
      () => change(),
      el('span', 'ml-die'),
      t('reroll'),
      el('b', '', count),
    )
    reroll.dataset.aramReroll = ''
    reroll.disabled = deal.dice === 0
    const actions = el(
      'div',
      'ml-aram-actions',
      el('strong', '', t('bench')),
      el('span', '', t('benchSwap')),
      reroll,
    )
    const bench = el('div', 'ml-bench')
    bench.setAttribute('role', 'group')
    bench.setAttribute('aria-label', t('bench'))
    if (!deal.bench.length) bench.append(el('span', 'ml-note', t('benchEmpty')))
    for (const id of deal.bench) {
      const label = tr(lang, heroes[id].name)
      const swap = button(
        'ml-reserve',
        t('benchSwap') + ' · ' + label,
        () => change(id),
        this.portrait(id),
        el('span', '', label),
      )
      swap.dataset.aramBench = id
      bench.append(swap)
    }
    if (deal.bench.length) {
      for (let i = deal.bench.length; i % 5; i++) {
        const slot = el('span', 'ml-vacancy')
        slot.setAttribute('aria-hidden', 'true')
        bench.append(slot)
      }
    }
    return el('div', 'ml-aram-hand', card, actions, bench, ...this.spells(me))
  }

  private draft(room: Room, me: Member) {
    const t = this.t
    const host = room.host === me.key
    const max = room.mode === 'classic' ? 2 : 1
    const name = this.banning
      ? t(room.banned.length >= max ? 'removeBan' : 'chooseBan')
      : tr(this.options.lang, heroes[me.hero].name)
    const title = el('div', 'ml-draft-title', el('strong', '', name))
    const skill = this.skillButton(() => me.hero, HERO_IDS.filter((id) => id !== me.hero))
    skill.dataset.lobbySkills = ''
    title.append(skill)
    if (!this.banning) {
      title.append(this.prep(room, me))
      this.addLook(title, room, me)
    }
    const bans = t('ban') + ' ' + room.banned.length + '/' + max
    if (partyRules(room).draft) title.append(el('span', 'ml-count', t('draft')))
    else if (host) {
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
      const selected = id === me.hero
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
          } else {
            if (!selected) this.pick(me, { hero: id })
            this.options.voice?.(id)
          }
        },
        this.portrait(id),
      )
      b.classList.toggle('ml-banned', banned)
      b.setAttribute('aria-pressed', String(selected))
      b.disabled = this.banning
        ? taken || (!banned && room.banned.length >= max)
        : banned || (taken && !selected)
      if (banned || taken) b.append(glyph(banned ? 'lock' : selected ? 'check' : 'room'))
      if (selected && !this.banning) b.append(this.mastery(id, true, me.mastery))
      roster.append(b)
    }

    return el(
      'div',
      'ml-draft' + (this.banning ? ' ml-banning' : ''),
      title,
      roster,
      ...this.spells(me),
    )
  }

  private turnTimer(roster: HTMLElement, expire?: () => void) {
    const clock = el('span', 'ml-clock')
    clock.setAttribute('role', 'timer')
    const tick = () => {
      const ms = Math.max(0, this.deadline - performance.now())
      const seconds = Math.ceil(ms / 1000)
      clock.textContent = seconds + 's'
      clock.classList.toggle('ml-urgent', seconds <= 5)
      if (ms > 0) this.countdown = window.setTimeout(tick, ms - (seconds - 1) * 1000 + 1)
      else {
        if (expire) expire()
        else roster.querySelectorAll('button').forEach((b) => {
          if (!('aramSkills' in b.dataset)) b.disabled = true
        })
      }
    }
    tick()
    return clock
  }

  private draftActions(room: Room, me: Member, roster: HTMLElement, footer: HTMLElement) {
    const { lang, quickLook } = this.options
    const draft = room.draft!
    const ban = draft.stage === 'ban'
    const action = this.t(ban ? 'ban' : 'lockIn')
    const name = el('strong', '')
    const role = el('span', '')
    const identity = el('div', 'ml-draft-selection', name, role)
    identity.setAttribute('role', 'status')
    const available = (id: HeroId) =>
      this.room === room && this.status === 'open' && !this.draftPending &&
      performance.now() < this.deadline && canChoose(room, me, id)

    const skill = this.skillButton(() => this.selectedHero ?? me.hero)
    skill.className = 'ui-btn--secondary ml-skills'
    skill.dataset.draftTool = 'skills'
    const tool = (key: 'loadout' | 'looks', mark: string, open: (id: HeroId) => void) => {
      const label = this.t(key)
      const b = button('ui-btn--secondary', label, () => {
        const id = this.selectedHero
        if (id && available(id)) open(id)
      }, glyph(mark), label)
      b.dataset.draftTool = key
      b.setAttribute('aria-haspopup', 'dialog')
      return b
    }
    const restore = (key: string) => () =>
      this.root.querySelector<HTMLButtonElement>(`[data-draft-tool="${key}"]`)?.focus({ preventScroll: true })
    // These editors only change local preferences. Confirmation reads the latest loadout.
    const tools: HTMLButtonElement[] = []
    if (room.queue === 'ranked') {
      tools.push(tool('loadout', 'bag', (id) => this.options.prep(id, room.mode, restore('loadout'), me.lane)))
    }
    if (room.queue === 'ranked' && quickLook) {
      const looks = tool('looks', 'wardrobe', (id) => quickLook(id, restore('looks')))
      looks.dataset.quickOpen = ''
      tools.push(looks)
    }
    const confirm = button(ban ? 'ui-btn--danger' : 'ui-btn--hero', action, () => {
      const id = this.selectedHero
      if (!this.client || !id || !available(id)) return
      this.draftPending = true
      refresh()
      chooseHero(this.client, room, me, id, this.options.loadout)
    })
    confirm.dataset.draftConfirm = ''
    confirm.dataset.confirm = draft.stage // Shared controller primary action.
    footer.append(identity, skill, ...tools)
    if (draft.stage !== 'locked') footer.append(confirm)

    // Patch in place so focus and the browser's double-click target survive selection.
    const refresh = () => {
      const id = this.selectedHero ?? me.hero
      const enabled = !!this.selectedHero && available(id)
      const label = tr(lang, heroes[id].name)
      name.textContent = label
      role.textContent = tr(lang, roles[heroes[id].role])
      if (!ban) role.append(this.mastery(id, true, id === me.hero ? me.mastery : undefined))
      confirm.textContent = confirm.title = enabled ? action + ' · ' + label : action
      confirm.setAttribute('aria-label', confirm.title)
      confirm.disabled = !enabled
      for (const b of tools) b.disabled = !enabled
      for (const b of roster.querySelectorAll('button')) {
        const hero = b.dataset.draftHero as HeroId
        b.setAttribute('aria-pressed', String(hero === this.selectedHero))
        if (available(hero)) delete b.dataset.unavailable
        else b.dataset.unavailable = ''
      }
    }
    const select = (id: HeroId) => {
      if (this.room !== room || this.selectedHero === id) return
      this.selectedHero = id
      refresh()
      if (!ban && available(id)) this.options.voice?.(id)
    }
    const shortcuts = (b: HTMLButtonElement, id: HeroId) => {
      b.onkeydown = (event) => {
        if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing) return
        event.preventDefault()
        if (event.repeat) return
        if (this.selectedHero === id && available(id)) confirm.click()
        else b.click()
      }
      // Touch can synthesize dblclick too, including on laptops with a mouse.
      let mouse = false
      b.onpointerdown = (event) => {
        mouse = event.pointerType === 'mouse'
        if (mouse) b.focus({ preventScroll: true })
      }
      b.ondblclick = () => {
        if (mouse && this.selectedHero === id && available(id)) confirm.click()
      }
    }
    const expire = () => {
      this.clearDraftChoice()
      refresh()
    }
    return { select, shortcuts, refresh, expire }
  }

  private turns(room: Room, me: Member, footer: HTMLElement, rankedHead?: HTMLElement) {
    const draft = room.draft!
    const t = this.t
    const roster = el('div', 'ml-roster')
    const ban = draft.stage === 'ban'
    const locked = draft.stage === 'locked'
    const title = el('div', 'ml-turn-title ml-' + (draft.team === 0 ? 'blue' : 'red'))
    const prompt = el('strong', '')
    prompt.setAttribute('role', 'status')
    if (locked) prompt.append(glyph('lock'), t('locked'))
    else if (draft.key === me.key) {
      prompt.classList.add('ml-your-turn')
      prompt.append(t(ban ? 'yourBan' : 'yourPick'))
      if (draft.lane) prompt.append(glyph(draft.lane), t(draft.lane))
    } else {
      const actor = room.members.find((m) => m.key === draft.key)
      prompt.append(t(ban ? 'ban' : 'pick'), el('bdi', '', actor?.name ?? t('ai')))
    }
    title.append(prompt)
    const actions = this.draftActions(room, me, roster, footer)
    for (const id of HERO_IDS) {
      const slot = draft.slots.find((s) => s.hero === id)
      const banned = room.banned.includes(id)
      const label = [tr(this.options.lang, heroes[id].name)]
      if (banned) label.push(t('banned'))
      if (slot) label.push(t(slot.team === 0 ? 'blue' : 'red'), t(slot.lane))
      const choice = button(
        'ml-hero',
        label.join(' · '),
        () => actions.select(id),
        this.portrait(id),
      )
      choice.dataset.draftHero = id
      actions.shortcuts(choice, id)
      if (rankedHead) {
        const name = label[0]
        // Keep the three-word English label to two lines in compact cards.
        // The button's accessible name and selection summary remain complete.
        const caption = this.options.lang === 'en' ? name.replace('Little Milky Frog', 'Little Frog') : name
        const strip = el('strong', '', el('span', '', caption))
        strip.dataset.short = this.options.lang === 'en' ? name.replace(/^Milky? /, '').split(' ')[0] : name.slice(0, 3)
        choice.append(strip)
      }
      if (banned) {
        choice.classList.add('ml-banned')
        choice.append(glyph('lock'))
      } else if (slot) {
        choice.classList.add('ml-claimed', slot.team === 0 ? 'ml-blue' : 'ml-red')
        choice.append(glyph('check'))
      }
      roster.append(choice)
    }
    actions.refresh()
    if (!locked) title.append(this.turnTimer(roster, actions.expire))
    const picks = draft.slots.filter((s) => s.hero).length
    const bans = el('b', '', t('ban') + ' ' + room.banned.length + '/2')
    const tally = el('div', 'ml-tally', bans)
    for (const hero of room.banned) {
      const image = this.portrait(hero)
      image.alt = tr(this.options.lang, heroes[hero].name)
      tally.append(image)
    }
    const picked = el('span', '', t('pick') + ' ' + picks + '/' + draft.slots.length)
    tally.append(picked)
    const center = el('div', 'ml-draft ml-turns' + (ban ? ' ml-banning' : ''), title, roster)
    if (rankedHead) {
      const phase = ban ? bans : picked
      phase.setAttribute('aria-current', 'step')
      rankedHead.append(tally)
    } else center.append(tally)
    return center
  }

  private hint(room: Room, me: Member): Label {
    if (this.banning) return 'banHelp'
    const draft = room.draft
    if (draft && draft.stage !== 'locked') {
      if (draft.key !== me.key) return 'draftWait'
      return draft.stage === 'ban' ? 'selectBan' : 'selectPick'
    }
    if (room.members.some((m) => m.pending)) return 'settling'
    if (room.members.some((m) => !m.connected)) return 'disconnected'
    if (draft) return room.host === me.key ? 'locked' : 'lockedHelp'
    if (room.host === me.key && !canStart(room)) return 'not-ready'
    if (room.mode === 'aram') {
      if (!room.aram) return me.ready && room.host !== me.key ? 'aramWait' : 'aramSeats'
      if (room.host === me.key) return 'aramRules'
      return me.ready ? 'lockedHelp' : 'aramReady'
    }
    return partyRules(room).draft ? 'draftHelp' : 'seats'
  }

  private matchedTable(room: Room, me: Member) {
    const { lang } = this.options
    const aram = room.queue === 'aram'
    const label = aram
      ? tx(lang, '線上單中大亂鬥', 'Online ARAM', '在线单中大乱斗')
      : tx(lang, '排位賽', 'Ranked', '排位赛') + ' · ' + this.t(me.lane)
    const title = el('strong', 'ml-title', glyph(aram ? 'mid' : 'ranked'), label)
    const head = el('div', 'ml-head', title)
    const panel = el('section', 'ml-panel ml-room ml-matched', head)
    panel.dataset.queueDraft = room.queue
    // The server clears the draft when it starts play. Never fall back to free picks.
    if (room.phase !== 'lobby' || (aram ? !room.aram : !room.draft)) {
      panel.append(el('div', 'ml-entering', this.message('loading')))
      return panel
    }
    head.append(this.message(aram ? 'aramSwap' : this.hint(room, me)))
    const footer = el('footer', 'ml-draft-actions')
    const center = aram ? this.aram(room, me) : this.turns(room, me, footer, head)
    const grid = el('div', 'ml-table ml-' + room.mode, this.team(room, me, 0), center, this.team(room, me, 1))
    if (this.status !== 'open' || me.pending || !me.connected) disableRoomActions(grid)
    if (aram) {
      head.append(el('div', 'ml-auto-start',
        tx(lang, '自動開戰', 'Match starts in', '自动开战'), this.turnTimer(center)))
    }
    panel.append(grid)
    if (!aram) panel.append(footer)
    return panel
  }

  private table(room: Room, me: Member) {
    if (room.queue) return this.matchedTable(room, me)
    const t = this.t
    const host = room.host === me.key
    const loading = room.phase !== 'lobby'
    const settings = this.settings(room, host)
    const footer = el('div', 'ml-foot', this.message(this.hint(room, me)))
    if (room.draft) footer.classList.add('ml-draft-actions')
    const grid = el(
      'div',
      'ml-table ml-' + room.mode,
      this.team(room, me, 0),
      room.mode === 'aram' ? this.aram(room, me) : room.draft ? this.turns(room, me, footer) : this.draft(room, me),
      this.team(room, me, 1),
    )
    const busy = this.status !== 'open' || loading || !!me.pending || !me.connected
    if (busy) {
      settings.querySelectorAll('button').forEach((b) => (b.disabled = true))
      disableRoomActions(grid, loading)
    }
    grid.setAttribute('aria-description', t(this.hint(room, me)))
    if (!room.draft || (host && room.draft.stage === 'locked')) {
      const deal = room.mode === 'aram' && !room.aram && !loading
      const start = deal ? 'deal' : partyRules(room).draft && !room.draft ? 'startDraft' : 'start'
      const label = t(loading ? 'loading' : host ? start : me.ready ? 'unready' : 'ready')
      const action = button(
        'ml-btn ml-gold',
        label,
        () => {
          // A second start on a solo host would skip the newly dealt hand.
          if (host && deal) action.disabled = true
          if (host) this.client?.start()
          else this.client?.ready(!me.ready)
        },
        host && deal ? el('span', 'ml-die') : glyph(host ? 'play' : me.ready ? 'close' : 'check'),
        label,
      )
      if (host && deal) action.dataset.aramDeal = ''
      action.dataset.roomAction = host ? 'start' : me.ready ? 'unready' : 'ready'
      action.disabled = busy || (host && !canStart(room))
      if (!busy && !host && !me.ready && this.pulseTimer !== undefined) action.classList.add('ml-nudged')
      footer.append(action)
    }
    if (this.link) {
      footer.classList.add('ml-share')
      footer.replaceChildren(
        t('copy'),
        this.link,
        button(
          'ml-btn',
          t('back'),
          () => {
            this.link = undefined
            this.render()
            this.root.querySelector<HTMLButtonElement>('[data-share-invite]')?.focus({ preventScroll: true })
          },
          glyph('close'),
        ),
      )
    }
    const invitation = this.invitation(room)
    const panel = el('section', 'ml-panel ml-room', this.header(room), settings, grid)
    if (invitation) {
      panel.classList.add('ml-with-qr')
      panel.append(invitation)
    }
    panel.append(footer)
    return panel
  }

  private connecting(transition: Transition) {
    const t = this.t
    const message = transition === 'creating'
      ? tx(this.options.lang, '建立房間中…', 'Creating room…', '创建房间中…')
      : transition === 'joining'
        ? tx(this.options.lang, '加入房間中…', 'Joining room…', '加入房间中…')
        : tx(this.options.lang, '返回房間中…', 'Returning to room…', '返回房间中…')
    // The battlefield of a scanned code is unknown until the first packet.
    const unknown = transition === 'joining' && !this.lan?.rooms.some((r) => r.code === this.code)
    const badge = unknown
      ? el('strong', 'ml-mode', glyph('room'), t('code') + ' ' + this.code)
      : el('strong', 'ml-mode', glyph(this.mode === 'aram' ? 'mid' : this.mode), sizes[this.mode] + ' ' + t(this.mode))
    const title = el('h2', '', message)
    title.setAttribute('role', 'status')
    const cancel = button('ui-btn ui-btn--secondary', t('cancel'), () => {
      this.dispose()
      this.options.exit()
    }, t('cancel'))
    cancel.dataset.cancelConnection = ''
    cancel.dataset.back = ''
    const panel = el('section', 'ml-connecting', badge, title, cancel)
    panel.dataset.transition = transition
    return panel
  }

  private render() {
    if (this.disposed) return
    window.clearTimeout(this.countdown)
    window.clearTimeout(this.nudgeTimer)
    if (this.management?.dialog.open) {
      const target = this.room && this.canManage(this.room)
        ? this.room.members.find((m) => m.key === this.management?.key) : undefined
      this.management.update(target)
    }
    const member = this.room?.members.find((m) => m.key === this.key)
    const previous = this.root.contains(document.activeElement) ? document.activeElement : null
    const oldHand = this.root.querySelector<HTMLElement>('[data-aram-hero]')?.dataset.aramHero
    // Reuse the same cancel target through connecting → open. A held tap
    // must never be retargeted to the control that replaces it.
    if (this.transition && this.root.firstElementChild?.classList.contains('ml-connecting')) return
    const panel = this.room && member ? this.table(this.room, member) :
      this.transition ? this.connecting(this.transition) : this.setup()
    // Keep an expanded QR in the top layer as other players join and change picks.
    if (this.root.firstElementChild) this.root.firstElementChild.replaceWith(panel)
    else this.root.append(panel)
    if (this.link && previous === this.link) {
      this.link.focus({ preventScroll: true })
      this.link.select()
    } else if (previous instanceof HTMLButtonElement) {
      let next = [...panel.querySelectorAll('button')].find((b) =>
        previous.dataset.hostSeat ? b.dataset.hostSeat === previous.dataset.hostSeat :
          previous.name ? b.name === previous.name : b.title === previous.title)
      const handAction = 'aramReroll' in previous.dataset || 'aramBench' in previous.dataset
      if (handAction && oldHand && oldHand !== member?.hero) {
        const reroll = 'aramReroll' in previous.dataset && this.room?.aram?.dice
        const target = reroll ? '[data-aram-reroll]' : `[data-aram-bench="${oldHand}"]`
        next = panel.querySelector<HTMLButtonElement>(target) ?? next
      }
      next?.focus({ preventScroll: true })
    }
  }
}
