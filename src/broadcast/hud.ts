import { paintLoadout } from '../ui/bridge-art.ts'
import '../ui/bridge-art.css'
import '../ui/bridge-stacks.css'
import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import { items } from '../sim/items.ts'
import { rallyRune } from '../sim/rules.ts'
import type { Frame, GameEvent, Lang, Team, Unit } from '../sim/types.ts'
import { showChoice } from '../ui/fields.ts'
import { announcements, bindBounty, bountyBadge, objectives } from '../ui/hud/events.ts'
import { clock, escapeText, label } from '../ui/hud/markup.ts'
import { icon } from '../ui/icons.ts'
import { broadcastMode } from './aram.ts'
import { bindStyle, stylePicker } from './desk.ts'
import { onAir } from './desk-lines.ts'
import type { BroadcastActions, BroadcastState, Callout, Portrait, Vision } from './types.ts'
import './hud.css'

function find<T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string) {
  return root.querySelector<T>(selector)!
}

function pressed(el: HTMLElement, value: boolean) {
  if (el.getAttribute('aria-pressed') !== String(value)) el.setAttribute('aria-pressed', String(value))
}

function playerName(l: Lang, u: Unit) {
  const name = u.hero && heroes[u.hero].name
  return name && name[0] === u.name ? tr(l, name) : u.name
}

function sideName(l: Lang, team: Team) {
  return team === 0 ? tx(l, '藍方', 'Blue', '蓝方') : tx(l, '紅方', 'Red', '红方')
}

function wing(l: Lang, team: Team) {
  return `<div class="bc-wing" data-bc-team="${team}">
    <b>${sideName(l, team)}</b>
    <span aria-label="${tx(l, '推塔', 'Towers taken')}">${icon('tower')}<strong data-bc-towers="${team}"></strong></span>
    <span class="bc-gold">${icon('coin')}<strong data-bc-gold="${team}"></strong></span>
    <em data-bc-kills="${team}"></em>
  </div>`
}

function layout(l: Lang) {
  const vision = (v: Vision, text: string) => `<button data-bc-vision="${v}">${text}</button>`
  const voice = tx(l, '語音播報', 'Voice', '语音播报')
  const follow = tx(l, '自動追賽', 'Auto-follow', '自动追赛')
  const director = tx(l, '自動導播', 'Auto-director', '自动导播')
  return `
    <div class="bc-channel">
      <span>#<b data-bc-room></b></span>
      <button data-bc-delay></button>
    </div>
    <div class="bc-board">
      <div class="bc-score">
        ${wing(l, 0)}<time data-bc-clock></time>${wing(l, 1)}
      </div>
      <div class="bc-balance"><i data-bc-balance></i></div>
      <div class="bc-objectives">
        <span data-bc-objective="tyrant">${tx(l, '暴君', 'Tyrant')} <b></b></span>
        <span data-bc-mode hidden></span>
        <strong data-bc-diff></strong>
        <span data-bc-objective="overlord">${tx(l, '主宰', 'Overlord')} <b></b></span>
        <span data-bc-objective="rune"></span>
        <span data-bc-objective="shrine" hidden></span>
      </div>
    </div>
    <div class="bc-session">
      <button data-bc-follow title="${follow}">${icon('classic')}${follow}</button>
      <button data-bc-exit aria-label="${tx(l, '離開觀戰', 'Exit broadcast', '离开观战')}">${icon('exit')}</button>
    </div>
    <div class="bc-roster" data-bc-team="0"></div>
    <div class="bc-roster" data-bc-team="1"></div>
    <div data-bc-feed></div>
    <div data-bc-banner hidden></div>
    <div data-bc-reconnecting hidden role="status">${tx(l, '重新連線中…', 'Reconnecting…', '重新连接中…')}</div>
    <div class="bc-bottom">
      <div class="bc-commentary">
        <button data-bc-history aria-expanded="false">${tx(l, '即時播報', 'Play by play', '即时播报')}${icon('right')}</button>
        <div data-bc-calls role="log" tabindex="0" aria-label="${tx(l, '播報紀錄', 'Commentary', '播报记录')}">
          <div data-bc-record></div>
          <div data-bc-live hidden><span><strong data-bc-speaker></strong> <bdi data-bc-line></bdi></span></div>
        </div>
      </div>
      <div class="bc-controls">
        <button data-bc-voice title="${voice}" aria-label="${voice}">${icon('sound')}${icon('mute')}<span>${voice}</span></button>
        ${stylePicker(l, 'data-bc-style')}
        <div class="bc-vision" role="group" aria-label="${tx(l, '視野', 'Vision', '视野')}">
          ${icon('eye')}${vision('full', tx(l, '全圖', 'Full', '全图'))}${vision(0, sideName(l, 0))}${vision(1, sideName(l, 1))}
        </div>
        <button data-bc-director title="${director}" aria-label="${director}">${icon('fullscreen')}<span>${director}</span></button>
      </div>
    </div>`
}

function heroCard(l: Lang, portrait: Portrait, actions: BroadcastActions, unit: Unit, key: number) {
  const button = document.createElement('button')
  const hero = heroes[unit.hero!]
  const name = playerName(l, unit)
  const shortcut = String(key % 10)
  button.className = 'bc-hero'
  button.dataset.bcHero = String(unit.id)
  button.setAttribute('aria-keyshortcuts', shortcut)
  button.setAttribute('aria-label', tx(l, '鎖定', 'Follow', '锁定') + ' ' + name)
  button.title = `${shortcut} · ${name} · ${tr(l, hero.name)}`
  button.innerHTML = `
    <span class="bc-face"><img alt="" draggable="false">
      <kbd>${shortcut}</kbd><b class="bc-level"></b><strong></strong><i data-bc-ult></i>
      ${bountyBadge}
    </span>
    <span class="bc-detail">
      <bdi></bdi>
      <span class="bc-bars"><i class="bc-hp" data-bc-hp></i><i class="bc-mp" data-bc-mp></i></span>
      <span class="bc-stats"><b data-bc-kda></b><span class="bc-gold">${icon('coin')}<span data-bc-earned></span></span></span>
      <span class="bc-gear">${'<i></i>'.repeat(6)}</span>
      ${unit.hats !== undefined ? '<span class="ma-loadout" role="img"></span>' : ''}
    </span>`
  find<HTMLImageElement>(button, 'img').src = portrait(hero.id)
  find(button, 'bdi').textContent = name
  button.onclick = () => actions.camera(unit.id)
  const hp = find(button, '.bc-hp'),
    mp = find(button, '.bc-mp')
  const level = find(button, '.bc-level'),
    revive = find(button, 'strong')
  const ult = find(button, '[data-bc-ult]')
  const bounty = bindBounty(button, l)
  const kda = find(button, '[data-bc-kda]'),
    gold = find(button, '[data-bc-earned]')
  const growth = button.querySelector<HTMLElement>('.ma-loadout')
  const slots = button.querySelectorAll<HTMLElement>('.bc-gear i')
  function update(u: Unit, time: number, selected: boolean) {
    pressed(button, selected)
    if (growth) paintLoadout(growth, u, l)
    const dead = u.hp <= 0
    button.classList.toggle('bc-dead', dead)
    label(revive, dead ? Math.max(0, Math.ceil(u.deadUntil - time)) : '')
    label(level, u.level)
    hp.style.width = Math.max(0, Math.min(100, (u.hp * 100) / u.stats.hp)) + '%'
    mp.style.width = Math.max(0, Math.min(100, (u.mp * 100) / u.stats.mp)) + '%'
    const ready = !dead && u.cd[2] <= 0 && u.mp >= hero.skills[2].cost
    if (ult.dataset.bcUlt !== String(ready)) {
      ult.dataset.bcUlt = String(ready)
      ult.title = ready
        ? tx(l, '大招就緒', 'Ultimate ready', '大招就绪')
        : tx(l, '大招未就緒', 'Ultimate unavailable', '大招未就绪')
    }
    const s = u.score
    label(kda, `${s.kills}/${s.deaths}/${s.assists}`)
    label(gold, Math.floor(s.earned))
    bounty(u)
    slots.forEach((slot, i) => {
      const id = u.items[i] ?? ''
      if (slot.dataset.bcItem === id) return
      slot.dataset.bcItem = id
      const item = Object.hasOwn(items, id) && id !== 'empty' ? items[id] : undefined
      slot.innerHTML = item ? icon('item-' + item.id) : ''
      slot.title = item ? tr(l, item.name) : ''
    })
  }
  return { button, update }
}

export class BroadcastHud {
  private root = document.createElement('section')
  private roster = ''
  private cards: ReturnType<typeof heroCard>[] = []
  private lastKill = 0
  private calls: HTMLElement
  private lastCall?: Callout
  private caption?: ReturnType<typeof onAir>
  private floor?: BroadcastState['floor']
  private pinned = true
  private resize: ResizeObserver
  private time = 0
  private room = ''
  private state!: BroadcastState

  constructor(
    host: HTMLElement,
    private lang: Lang,
    private portrait: Portrait,
    private actions: BroadcastActions,
    unlock: HTMLButtonElement,
  ) {
    const root = this.root
    root.className = 'bc-hud'
    root.dataset.bcHud = ''
    root.innerHTML = layout(lang)
    root.append(unlock)
    find(root, '[data-bc-delay]').onclick = () => actions.delay(this.state.delay ? 0 : 10)
    find(root, '[data-bc-follow]').onclick = () => actions.autoFollow(!this.state.autoFollow)
    find(root, '[data-bc-exit]').onclick = () => actions.exit()
    find(root, '[data-bc-director]').onclick = () => actions.camera('auto')
    find(root, '[data-bc-voice]').onclick = () => actions.voice(!this.state.voice)
    bindStyle(find(root, '[data-bc-style]'), actions.style)
    for (const v of ['full', 0, 1] as const) {
      find(root, `[data-bc-vision="${v}"]`).onclick = () => actions.vision(v)
    }
    const log = find(root, '[data-bc-calls]')
    this.calls = log
    const history = find(root, '[data-bc-history]')
    history.onclick = () => {
      const open = root.classList.toggle('bc-expanded')
      history.setAttribute('aria-expanded', String(open))
      if (!open) this.pinned = true
      if (this.pinned) log.scrollTop = log.scrollHeight
    }
    log.onscroll = () => {
      this.pinned = log.scrollHeight - log.clientHeight - log.scrollTop < 3
    }
    this.resize = new ResizeObserver(() => {
      if (this.pinned) log.scrollTop = log.scrollHeight
    })
    this.resize.observe(log)
    host.append(root)
  }

  private controls(s: BroadcastState) {
    const root = this.root,
      l = this.lang
    const voice = find<HTMLButtonElement>(root, '[data-bc-voice]')
    const unavailable = !s.speechAvailable
    const mode = s.voice ? (s.voiceMode ?? 'pending') : 'off'
    if (voice.disabled !== unavailable || voice.dataset.mode !== mode) {
      voice.disabled = unavailable
      voice.dataset.mode = mode
      const label = tx(l, '語音播報', 'Voice commentary', '语音播报')
      const source = {
        fish: 'Fish Audio',
        neural: tx(l, '神經語音', 'Neural', '神经语音'),
        system: tx(l, '系統語音', 'System', '系统语音'),
        pending: '',
        off: '',
      }[mode]
      voice.title = unavailable
        ? tx(l, '此裝置不支援語音', 'Voice unavailable', '此设备不支持语音')
        : source
          ? label + ' · ' + source
          : label
      voice.setAttribute('aria-label', voice.title)
      if (!unavailable) {
        const notice = tx(
          l,
          '播報暱稱可能傳給語音服務',
          'Voice services may receive player aliases',
          '播报昵称可能传给语音服务',
        )
        voice.setAttribute('aria-description', notice)
        voice.title += ' · ' + notice
      } else voice.removeAttribute('aria-description')
      voice.querySelector('span')!.textContent =
        mode === 'fish' ? 'Fish' : source || tx(l, '語音播報', 'Voice', '语音播报')
    }
    pressed(voice, s.voice)
    showChoice(find(root, '[data-bc-style]'), s.style ?? 'auto')
    pressed(find(root, '[data-bc-follow]'), s.autoFollow)
    pressed(find(root, '[data-bc-director]'), s.camera === 'auto')
    if (root.dataset.bcCamera !== String(s.camera)) root.dataset.bcCamera = String(s.camera)
    for (const v of ['full', 0, 1] as const) {
      pressed(find(root, `[data-bc-vision="${v}"]`), s.vision === v)
    }
    label(find(root, '[data-bc-room]'), s.code)
    const delay = find(root, '[data-bc-delay]')
    if (delay.dataset.bcDelay !== String(s.delay)) {
      delay.dataset.bcDelay = String(s.delay)
      label(delay, s.delay ? tx(l, '10s 延遲', '10s delay', '10s 延迟') : tx(l, '0s 直播', '0s Live'))
    }
    find(root, '[data-bc-reconnecting]').hidden = s.connected
  }

  private score(frame: Frame) {
    const root = this.root,
      l = this.lang
    label(find(root, '[data-bc-clock]'), clock(frame.time))
    const gold = [0, 0]
    const towers = [0, 0]
    for (const u of frame.roster) gold[u.team] += u.score.earned
    for (const u of frame.units) if (u.kind === 'tower' && u.hp <= 0) towers[1 - u.team]++
    for (const side of [0, 1]) {
      gold[side] = Math.floor(gold[side])
      label(find(root, `[data-bc-gold="${side}"]`), gold[side])
      label(find(root, `[data-bc-kills="${side}"]`), frame.kills[side])
      label(find(root, `[data-bc-towers="${side}"]`), towers[side])
    }
    const diff = find(root, '[data-bc-diff]')
    const lead = gold[0] - gold[1]
    diff.dataset.bcTeam = lead > 0 ? '0' : lead < 0 ? '1' : '2'
    label(diff, lead ? '+' + Math.abs(lead) : tx(l, '持平', 'Even'))
    const total = gold[0] + gold[1]
    find(root, '[data-bc-balance]').style.width = (total ? (100 * gold[0]) / total : 50) + '%'
    const timer = (until: number) =>
      until > frame.time ? clock(Math.ceil(until - frame.time)) : tx(l, '現身', 'Up', '现身')
    const duel = frame.mode === 'duel'
    const classic = frame.mode === 'classic'
    const mode = find(root, '[data-bc-mode]')
    mode.hidden = frame.mode !== 'aram'
    if (!mode.hidden) label(mode, broadcastMode(l, frame.mode))
    const shrine = find(root, '[data-bc-objective="shrine"]')
    shrine.hidden = mode.hidden
    if (!shrine.hidden) label(shrine, objectives(frame, l)[0])
    for (const kind of ['tyrant', 'overlord']) {
      const el = find(root, `[data-bc-objective="${kind}"]`)
      el.hidden = !classic
      if (!classic) continue
      const boss = frame.units.find((u) => u.kind === kind)
      label(find(el, 'b'), boss ? timer(boss.deadUntil) : '—')
    }
    const rune = find(root, '[data-bc-objective="rune"]')
    rune.hidden = !duel
    if (duel) {
      const name = rallyRune(frame) ? tx(l, '先鋒', 'Rally', '先锋') : tx(l, '符文', 'Rune')
      label(rune, name + ' ' + timer(Math.min(...frame.runes)))
    }
  }

  private lineup(f: Frame, state: BroadcastState) {
    const lineup = f.roster.filter((u) => u.team === 0).concat(f.roster.filter((u) => u.team === 1))
    const key = JSON.stringify(lineup.map((u) => [u.team, u.id, u.hero, u.name]))
    if (this.roster !== key) {
      this.roster = key
      const rails = this.root.querySelectorAll('.bc-roster')
      rails.forEach((rail) => rail.replaceChildren())
      this.cards = lineup.map((u, i) => {
        const card = heroCard(this.lang, this.portrait, this.actions, u, i + 1)
        rails[u.team].append(card.button)
        return card
      })
    }
    lineup.forEach((u, i) => this.cards[i].update(u, f.time, u.id === state.camera))
  }

  private kill(frame: Frame, event: GameEvent) {
    const l = this.lang
    const actor = frame.roster.find((u) => u.id === event.source)
    const target = frame.roster.find((u) => u.id === event.target)
    const face = (u?: Unit) =>
      u?.hero
        ? `<img src="${escapeText(this.portrait(u.hero))}" alt="${escapeText(playerName(l, u))}">`
        : icon('tower')
    const row = document.createElement('div')
    row.dataset.bcTeam = String(event.team)
    row.dataset.bcKill = String(event.id)
    row.dataset.time = String(event.time)
    row.innerHTML = `<time>${clock(event.time)}</time>${face(actor)}${icon('sword')}${face(target)}`
    const feed = find(this.root, '[data-bc-feed]')
    feed.append(row)
    if (feed.childElementCount > 3) feed.firstElementChild!.remove()

    const call = announcements(event).at(-1)
    const title = call ? tr(l, call[0]) : tx(l, '擊破', 'Elimination', '击破')
    const banner = find(this.root, '[data-bc-banner]')
    banner.dataset.bcTeam = String(event.team)
    banner.dataset.time = String(event.time)
    banner.innerHTML = `${face(actor)}<div><strong>${title}</strong><span><bdi></bdi>${icon('sword')}<bdi></bdi></span></div>${face(target)}`
    find(banner, 'bdi').textContent = actor ? playerName(l, actor) : sideName(l, event.team === 0 ? 0 : 1)
    find(banner, 'bdi:last-child').textContent = target ? playerName(l, target) : ''
  }

  private ticker({ calls, floor }: BroadcastState) {
    const last = calls.at(-1)
    if (last === this.lastCall && floor === this.floor) return
    this.floor = floor
    this.caption = onAir(this.lang, calls, floor, this.caption)
    const live = find(this.calls, '[data-bc-live]')
    live.hidden = !this.caption
    if (this.caption) {
      const badge = find(live, '[data-bc-speaker]')
      badge.dataset.bcSpeaker = this.caption.speaker
      label(badge, this.caption.badge)
      label(find(live, '[data-bc-line]'), this.caption.text)
    }
    if (last !== this.lastCall) this.record(calls)
    if (this.pinned) this.calls.scrollTop = this.calls.scrollHeight
  }

  private record(calls: readonly Callout[]) {
    const log = find(this.calls, '[data-bc-record]')
    const previous = calls.findIndex((c) => c.id === this.lastCall?.id)
    if (previous < 0) log.replaceChildren()
    for (const call of calls.slice(previous + 1)) {
      const row = document.createElement('p')
      row.dataset.bcCall = String(call.id)
      row.dataset.bcTeam = String(call.team)
      row.innerHTML = `<time>${clock(call.time)}</time><b></b> `
      find(row, 'b').textContent = call.title
      row.append(call.body)
      log.append(row)
    }
    while (log.childElementCount > calls.length) log.firstElementChild!.remove()
    this.lastCall = calls.at(-1)
  }

  update(frame: Frame, state: BroadcastState) {
    const feed = find(this.root, '[data-bc-feed]')
    const banner = find(this.root, '[data-bc-banner]')
    if (this.room !== state.code || frame.time < this.time) {
      this.room = state.code
      this.lastKill = 0
      feed.replaceChildren()
      banner.replaceChildren()
      delete banner.dataset.time
      find(this.calls, '[data-bc-record]').replaceChildren()
      find(this.calls, '[data-bc-live]').hidden = true
      this.caption = undefined
      this.floor = undefined
      this.pinned = true
      this.lastCall = undefined
    }
    this.time = frame.time
    this.state = state
    this.controls(state)
    this.score(frame)
    this.lineup(frame, state)
    for (const e of frame.events) {
      if (e.type !== 'kill' || e.id <= this.lastKill) continue
      this.lastKill = e.id
      this.kill(frame, e)
    }
    banner.hidden = !banner.dataset.time || frame.time - Number(banner.dataset.time) >= 2.6
    for (const row of feed.querySelectorAll<HTMLElement>('[data-bc-kill]')) {
      if (frame.time - Number(row.dataset.time) >= 9) row.remove()
    }
    this.ticker(state)
  }

  dispose() {
    this.resize.disconnect()
    this.root.remove()
  }
}
