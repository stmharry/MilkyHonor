import { account } from '../meta/account.ts'
import { accountOrigin } from '../meta/account-api.ts'
import { Client } from '../net/client.ts'
import type { PartyReturn } from '../net/api.ts'
import type { QueueCommand, QueueEntry, QueueIssue, QueueMode, QueueReply } from '../net/queue-types.ts'
import type { CheckBuild } from '../build.ts'
import { prefs } from '../prefs.ts'
import type { Lane, PickConfig, Words } from '../sim/types.ts'
import { heroes } from '../sim/heroes.ts'
import { tr, tx } from '../i18n.ts'
import { nickname } from './lobby/address.ts'
import { rememberParty } from './lobby/share.ts'
import { Lobby } from './lobby.ts'
import { queuePill } from './queue-pill.ts'
import type { HubView, PillView, QueueChoices } from './queue-contract.ts'
import { rankedHub } from './ranked.ts'
import { portrait } from './words.ts'

const problems: Record<QueueIssue, Words> = {
  login: ['請先登入 Google', 'Sign in with Google first', '请先登录 Google'],
  cooldown: ['請稍候再配對', 'Wait before queuing again', '请稍候再匹配'],
  active: ['請先重連進行中的排位賽', 'Rejoin your ranked game first', '请先重连进行中的排位赛'],
  party: [
    '找不到這個隊伍，請確認代碼與模式',
    'Check the party code and mode',
    '找不到这个队伍，请确认代码与模式',
  ],
  full: ['隊伍已滿', 'Party full', '队伍已满'],
  busy: ['你已在配對或房間中', 'Already in a queue or room', '你已在匹配或房间中'],
  declined: ['已拒絕這場對戰', 'Match declined', '已拒绝这场对战'],
  expired: ['這場對戰已過期', 'Match offer expired', '这场对战已过期'],
  offline: ['無法連線配對，請稍後再試', 'Unable to connect. Try again.', '无法连线匹配，请稍后再试'],
}

function guestKey(): string {
  const key = 'honor-of-milky.queue-tab'
  try {
    const saved = sessionStorage.getItem(key)
    if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved
  } catch {
    // This tab still has an in-memory key if storage is blocked.
  }
  const value = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  try {
    sessionStorage.setItem(key, value)
  } catch {
    /* No storage. */
  }
  return value
}

export interface QueueLaunch {
  inviteCode?: string
  acceptedInvite?: string
  choices?: QueueChoices
  regroup?: string
}

interface Hooks {
  lane: () => Lane
  pick: (mode: QueueMode, lane: Lane) => PickConfig
  enter: (lobby: typeof Lobby, returning: PartyReturn) => void
  practice: () => void
  chime: () => void
  toast: (message: string) => void
  check: CheckBuild
  refresh: () => void
}

/** A waiting player can navigate freely. The lobby takes over the socket
 * synchronously so that even an immediate reconnect baseline has a receiver. */
export class Matchmaking {
  private client?: Client
  private hub?: HubView
  private pill?: PillView
  private unwatch?: () => void
  private url: string
  private anonymous?: string

  constructor(private hooks: Hooks) {
    const origin = accountOrigin(new URL(location.href))
    this.url = origin ? origin.replace(/^http/, 'ws') + '/ws' : ''
  }

  open(mode: QueueMode, party = false, resume = false, launch?: QueueLaunch) {
    if (this.client || this.hub) return this.hooks.toast(tr(prefs.lang, problems.busy))
    const { lang } = prefs
    const lane = this.hooks.lane()
    const entry = (choice: QueueChoices): QueueEntry => ({
      ...choice,
      mode,
      pick: this.hooks.pick(mode, choice.primary === 'fill' ? lane : choice.primary),
    })
    if (resume) return this.connect({ type: 'queue:resume' })
    const signedIn = !!account.state.user
    const replay = mode === 'aram' || signedIn ? launch?.choices : undefined
    if (replay && !party) return this.connect({ type: 'queue:join', ...entry(replay) })
    if (mode === 'aram' && !party) {
      this.connect({ type: 'queue:join', ...entry({ primary: 'fill', secondary: 'fill', allowBots: true }) })
      return
    }
    this.hub = rankedHub({
      mode,
      lang,
      lane,
      portrait,
      signedIn,
      inviteCode: launch?.inviteCode,
      choices: replay,
      authEnabled: account.state.enabled,
      status: () => account.rankedStatus(),
      leaderboard: () => account.leaderboard(),
      signIn: () => {
        if (launch?.inviteCode) rememberParty(launch.inviteCode)
        this.stop()
        account.signIn()
      },
      practice: () => {
        this.stop()
        this.hooks.practice()
      },
      resume: () => this.connect({ type: 'queue:resume' }),
      find: (choice) => this.connect({ type: 'queue:join', ...entry(choice) }),
      party: (choice, code) => this.connect({ type: 'queue:party', code, ...entry(choice) }),
      start: () => {
        document.body.toggleAttribute('data-queuing', true)
        this.hub?.busy(true)
        this.client?.queue({ type: 'queue:start' })
      },
      cancel: () => this.disconnect(),
      close: () => this.stop(),
    })
    if (signedIn && launch?.acceptedInvite) {
      const choice: QueueChoices = { primary: mode === 'ranked' ? lane : 'fill', secondary: 'fill', allowBots: true }
      this.connect({ type: 'queue:party', code: launch.acceptedInvite, ...entry(choice) })
    } else if (replay && launch?.regroup)
      this.connect({ type: 'queue:party', regroup: launch.regroup, ...entry(replay) })
  }

  private connect(command: Extract<QueueCommand, { type: 'queue:party' | 'queue:resume' | 'queue:join' }>) {
    if (this.client) return
    if (!this.url) return this.problem('offline')
    if ('pick' in command) {
      if (command.mode === 'aram' && !account.state.user) command.guestKey = this.anonymous ??= guestKey()
      const pick = command.pick
      pick.name = nickname(pick.name) || tr(prefs.lang, heroes[pick.hero].name)
    }
    if (command.type !== 'queue:party') document.body.toggleAttribute('data-queuing', true)
    this.hub?.busy(true)
    const user = account.state.user?.id
    const client = new Client(
      {
        waitForScene: true,
        status: (state) => {
          if (client !== this.client) return
          if (state === 'open') client.queue(command)
          else if (state === 'closed') this.problem('offline')
        },
        error: () => {
          if (client === this.client) this.problem('offline')
        },
        queue: (reply) => {
          if (client === this.client) this.receive(reply)
        },
        room: (room, key) => {
          if (client !== this.client) return
          const me = room.members.find((m) => m.key === key)
          const expected = command.type === 'queue:resume' ? 'ranked' : command.mode
          if (!me || !room.matchId || room.queue !== expected) return this.problem('offline')
          this.client = undefined
          this.stop()
          this.hooks.enter(Lobby, {
            client,
            url: this.url,
            name: me.name,
            mode: room.mode,
            code: room.code,
            matched: {
              room, key,
              choices: command.type === 'queue:resume'
                ? { primary: me.lane, secondary: 'fill', allowBots: true }
                : { primary: command.primary, secondary: command.secondary, allowBots: command.allowBots },
            },
          })
        },
        play: () => this.problem('offline'),
      },
      this.hooks.check,
    )
    this.client = client
    this.unwatch = account.subscribe((state) => {
      if (state.user?.id !== user || state.phase === 'signing-in') this.stop()
    })
    client.connect(this.url, 'queue')
  }

  private receive(message: QueueReply) {
    switch (message.type) {
      case 'queue:party':
        document.body.removeAttribute('data-queuing')
        this.hub?.party(message)
        break
      case 'queue:cancelled':
        this.disconnect()
        break
      case 'queue:error':
        return this.problem(message.reason, message.retryMs)
      case 'queue:found':
      case 'queue:status':
        // Invited members enter the queue when the host starts searching.
        document.body.toggleAttribute('data-queuing', true)
        this.hub?.dispose()
        this.hub = undefined
        this.pill ??= queuePill({
          lang: prefs.lang,
          cancel: () => this.stop(),
          chime: this.hooks.chime,
          ready: (matchId, accept) => this.client?.queue({ type: 'queue:ready', matchId, accept }),
        })
        this.pill.update(message)
    }
  }

  private problem(reason: QueueIssue, retryMs?: number) {
    this.disconnect()
    const seconds = retryMs ? Math.ceil(retryMs / 1000) : 0
    const text =
      tr(prefs.lang, problems[reason]) + (seconds ? ' · ' + seconds + tx(prefs.lang, ' 秒', 's') : '')
    if (this.hub) this.hub.error(text)
    else this.hooks.toast(text)
    if (reason === 'active' || reason === 'expired') this.hooks.refresh()
  }

  private disconnect() {
    document.body.removeAttribute('data-queuing')
    this.unwatch?.()
    this.unwatch = undefined
    this.pill?.dispose()
    this.pill = undefined
    const client = this.client
    this.client = undefined
    client?.dispose()
    this.hub?.busy(false)
  }

  stop() {
    this.disconnect()
    this.hub?.dispose()
    this.hub = undefined
  }
}
