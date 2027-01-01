import { broadcastMode } from './aram.ts'
import { tr, tx } from '../i18n.ts'
import type { Room } from '../net/api.ts'
import { heroes } from '../sim/heroes.ts'
import { LANES, type HeroId, type Lang, type Team, type Words } from '../sim/types.ts'
import { picker, showChoice } from '../ui/fields.ts'
import { icon } from '../ui/icons.ts'
import { escapeText as esc } from '../ui/hud/markup.ts'
import { bindRoomCode } from '../ui/lobby/address.ts'
import { words } from '../ui/lobby/words.ts'
import { lanes } from '../ui/words.ts'
import type { BoothStyle, Delay, Portrait } from './types.ts'
import './desk.css'
import '../ui/prestige/tv.css'
import { Halftime } from './halftime.ts'

const styleKey = 'milky-honor.booth-style.1'
const styles: Record<BoothStyle, Words> = {
  auto: ['自動', 'Auto', '自动'],
  balanced: ['均衡主播', 'Balanced', '均衡主播'],
  analyst: ['戰術分析', 'Analyst', '战术分析'],
  deadpan: ['冷面吐槽', 'Deadpan', '冷面吐槽'],
  storyteller: ['說書戲劇', 'Storyteller', '说书戏剧'],
}
const choices = Object.keys(styles) as BoothStyle[]

export function readBoothStyle(): BoothStyle {
  try {
    const saved = localStorage.getItem(styleKey)
    return choices.find((value) => value === saved) ?? 'auto'
  } catch {
    return 'auto'
  }
}

export function stylePicker(lang: Lang, attr: 'data-cast-style' | 'data-bc-style', style: BoothStyle = 'auto') {
  const label = tx(lang, '播報風格', 'Commentary style', '播报风格')
  return picker(
    label,
    `${attr} title="${label}"`,
    choices.map((value) => ({ value, label: tr(lang, styles[value]) })),
    style,
  )
}

export function bindStyle(button: HTMLButtonElement, change?: (style: BoothStyle) => void) {
  button.hidden = !change
  button.onchange = () => {
    const style = choices.find((value) => value === button.value)
    if (!style || !change) return
    try {
      localStorage.setItem(styleKey, style)
    } catch {
      // The current broadcast still keeps the choice across room changes.
    }
    change(style)
  }
}

export interface DeskState {
  socket?: string
  custom: boolean
  address: string
  pin?: string
  room?: Room
  voice: boolean
  style?: BoothStyle
  delay: Delay
  status: 'connecting' | 'connected' | 'retrying' | 'idle'
  error?: string
}
type Actions = {
  exit(): void
  watch(pin: string, address: string): void
  voice(value: boolean): void
  style?(value: BoothStyle): void
  delay(value: Delay): void
}

// A live draft can update while the operator is typing. Only replace its
// scoreboard, leaving the keyboard, input selection and focus alone.
export class Desk {
  private root = document.createElement('section')
  private t = (tw: string, en: string, cn = tw) => tx(this.lang, tw, en, cn)
  private party?: Halftime
  private code!: HTMLInputElement
  private address!: HTMLInputElement
  constructor(
    private host: HTMLElement,
    private lang: Lang,
    private portrait: Portrait,
    s: DeskState,
    actions: Actions,
    unlock: HTMLButtonElement,
  ) {
    const t = this.t,
      el = this.root
    el.className = 'bd-desk'
    el.innerHTML = `<div class="bd-dial">
      <header><button class="ui-btn--ghost" data-cast-exit>${icon('back', 21)} ${t('返回', 'Home')}</button>
      <h1>${t('觀戰 · 導播', 'Broadcast desk', '观战 · 导播')}</h1>
      <div class="bd-output">
        <button data-cast-voice aria-label="${t('語音播報','Voice commentary','语音播报')}"></button>
        ${stylePicker(lang, 'data-cast-style', s.style)}
        <button class="bd-delay" data-cast-delay></button>
      </div></header>
      <div class="bd-stage"></div>
      <div class="bd-status" role="status" data-cast-status></div>
      <form>
        <label class="bd-server" ${s.custom ? '' : 'hidden'}>${t('伺服器', 'Server', '服务器')} <input autocomplete="off" spellcheck="false" inputmode="url" placeholder="wss://…/ws" data-cast-server></label>
        <button class="bd-auto ui-btn--secondary" type="button" data-cast-auto>${icon('eye', 19)} ${t('自動跟場', 'Auto-follow', '自动跟场')}</button>
        <label>${t('房號', 'Code', '房号')} <input autocomplete="off" spellcheck="false" title="${tr(lang, words.byCode)}" data-cast-code></label>
        <button class="bd-pin ui-btn--primary" type="submit" data-cast-join>${t('進入觀戰', 'Watch', '进入观战')} ${icon('right', 16)}</button>
      </form>
    </div>`
    el.querySelector('h1')!.after(unlock)
    this.address = el.querySelector('[data-cast-server]')!
    this.address.value = s.address
    this.code = el.querySelector('[data-cast-code]')!
    bindRoomCode(this.code)
    this.code.value = s.pin ?? ''
    el.querySelector<HTMLButtonElement>('[data-cast-exit]')!.onclick = actions.exit
    el.querySelector<HTMLButtonElement>('[data-cast-voice]')!.onclick = () => actions.voice(!s.voice)
    bindStyle(el.querySelector('[data-cast-style]')!, actions.style)
    el.querySelector<HTMLButtonElement>('[data-cast-delay]')!.onclick = () =>
      actions.delay(s.delay === 10 ? 0 : 10)
    el.querySelector<HTMLButtonElement>('[data-cast-auto]')!.onclick = () => {
      this.code.value = ''
      actions.watch('', this.address.value)
    }
    el.querySelector('form')!.onsubmit = (e) => {
      e.preventDefault()
      actions.watch(this.code.value.trim(), this.address.value)
    }
    host.append(el)
    this.update(s)
  }
  private face(id: HeroId) {
    return `<img src="${esc(this.portrait(id))}" alt="${esc(tr(this.lang, heroes[id].name))}">`
  }
  private team(room: Room, side: Team) {
    const t = this.t
    const order = room.mode === 'duel' ? (['mid'] as const) : LANES
    const rows = order
      .map((lane, index) => {
        const seat = room.mode === 'aram' ? '#' + (index + 1) : tr(this.lang, lanes[lane])
        const m = room.members.find((u) => u.team === side && u.lane === lane)
        const status = m
          ? m.connected
            ? m.key === room.host
              ? 'ranked'
              : m.ready
                ? 'check'
                : 'clock'
            : 'exit'
          : ''
        return `<div class="bd-seat" data-cast-seat>
        ${m && !m.concealed ? this.face(m.hero) : `<i>${icon(room.mode === 'aram' ? 'mid' : lane, 26)}</i>`}
        <div><small>${seat}${m && !m.concealed ? `<span> · ${tr(this.lang, heroes[m.hero].name)}</span>` : ''}</small>
        <bdi>${m ? esc(m.name) : t('電腦補位', 'AI fill', '电脑补位')}</bdi></div>${m ? icon(status, 18) : ''}
      </div>`
      })
      .join('')
    return `<section data-side="${side}"><h2>${side === 0 ? t('藍方', 'Blue', '蓝方') : t('紅方', 'Red', '红方')}</h2>${rows}</section>`
  }
  update(s: DeskState) {
    const t = this.t,
      room = s.room
    const stage = this.root.querySelector<HTMLElement>('.bd-stage')!
    const online = s.status === 'connected'
    const waiting = room?.phase === 'match'
    const badge = this.root.querySelector<HTMLElement>('[data-cast-delay]')!
    const voice = this.root.querySelector<HTMLButtonElement>('[data-cast-voice]')!
    showChoice(this.root.querySelector('[data-cast-style]')!, s.style ?? 'auto')
    if (voice.getAttribute('aria-pressed') !== String(s.voice)) {
      voice.setAttribute('aria-pressed', String(s.voice))
      voice.innerHTML = icon(s.voice ? 'sound' : 'mute', 19)
      voice.title = s.voice
        ? t('關閉播報，暱稱可能傳至語音服務', 'Mute commentary. Names may reach voice providers.', '关闭播报，昵称可能传至语音服务')
        : t('開啟語音播報', 'Enable voice commentary', '开启语音播报')
    }
    badge.dataset.castDelay = String(s.delay)
    badge.textContent = s.delay ? t('10s 延遲', '10s delay', '10s 延迟') : t('0s 直播', '0s Live')
    this.root.querySelector('[data-cast-auto]')!.setAttribute('aria-pressed', String(!s.pin && online))
    const status = this.root.querySelector<HTMLElement>('.bd-status')!
    status.classList.toggle('bd-alert', !!s.error)
    status.textContent =
      s.error ||
      (s.status === 'retrying'
        ? t('重新連線中…', 'Reconnecting…', '重新连接中…')
        : s.status === 'connecting'
          ? t('連線中…', 'Connecting…', '连接中…')
          : !online
            ? t(
                '請指定房間伺服器，再選擇自動跟場或輸入房號。',
                'Enter a server, then follow a match or use a code.',
                '请指定房间服务器，再选择自动跟场或输入房号。',
              )
            : waiting
              ? t(
                  '準備畫面中。比賽開始後，訊號會依設定延遲送達。',
                  'Preparing the feed. Play begins after the selected delay.',
                  '准备画面中。比赛开始后，信号会依设置延迟送达。',
                )
              : !s.delay
                ? t(
                    '即時畫面會顯示雙方位置，請勿讓選手看到。',
                    'Live vision reveals both teams. Keep this screen away from players.',
                    '即时画面会显示双方位置，请勿让选手看到。',
                  )
                : !room
                  ? t(
                      '保持此頁開啟，下一局將自動播出。',
                      'Leave this screen open to catch the next game.',
                      '保持此页开启，下一局将自动播出。',
                    )
                  : t(
                      '選角即時播出，進場後延遲十秒。',
                      'Picks are live. Action follows ten seconds later.',
                      '选角即时播出，进场后延迟十秒。',
                    ))
    const phase = waiting
      ? t('準備開播', 'Stand by', '准备开播')
      : room?.mode === 'aram'
        ? t('隨機選角', 'Random picks', '随机选角')
        : t('徵召中', 'Draft', '征召中')
    stage.classList.toggle('bd-teams', !!room)
    stage.innerHTML = room
      ? `${this.team(room, 0)}
      <div class="bd-center">
        <small>${broadcastMode(this.lang, room.mode)} · ${phase}</small>
        <strong data-cast-room>${room.code}</strong>
        <div class="bd-versus">VS</div>
        ${room.mode !== 'aram' && room.banned.length ? `<small>${t('禁用', 'Bans')}</small><div data-cast-bans>${room.banned.map((id) => this.face(id)).join('')}</div>` : ''}
      </div>${this.team(room, 1)}`
      : `<div class="bd-center bd-idle"><img src="./app-192.png" alt=""><small>HONOR OF NAIWA</small>
        <strong>${online ? t('等待下一場', 'On standby', '等待下一场') : t('奶蛙轉播台', 'Honor of Naiwa TV', '奶蛙转播台')}</strong></div>`
    const socket = online && !waiting && !room?.draft ? s.socket : undefined
    if (socket !== this.party?.socket) {
      this.party?.dispose()
      this.party = socket ? new Halftime(this.host, this.root, this.lang, this.portrait, socket) : undefined
    }
    this.party?.update(room?.code)
  }
  dispose() {
    this.party?.dispose()
    this.root.remove()
  }
}
