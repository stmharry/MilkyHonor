import type { Bridge } from '../bridge.ts'
import { tr, tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import type { Frame, GameEvent, Signal, Unit } from '../sim/types.ts'
import { LAUNCH_BANNER_SECONDS, openingGate } from '../sim/rules.ts'
import { armed, boostTaps } from './boost.ts'
import { icon } from './icons.ts'
import { enableSound, lanes } from './words.ts'
import type { Sound } from '../view/audio.ts'
import { announcements, objectives } from './hud/events.ts'
import { clock, displayName, label, portrait } from './hud/markup.ts'
import { Clarity } from './hud/clarity.ts'
import { PracticeHud } from './hud/practice.ts'
import { Signals } from './hud/signals.ts'
import { Stickers } from './hud/stickers.ts'
import { STICKER_COOLDOWN, type StickerId } from '../sim/stickers.ts'
import { SignalBudget } from '../sim/signals.ts'
import { Minimap } from './hud/minimap.ts'
import { kda, scoreboard, skills, bindScores, bindSkills } from './hud/panels.ts'
import { bindAllies, teamSignal } from './hud/team-cues.ts'
import { VotePill } from './hud/vote.ts'
import { bindStats, liveStats } from './hud/live-stats.ts'
import { padMenuAction, PadShop } from './control/pad-shop.ts'
import { watchPage } from './control/foreground.ts'
import type { PadFrame } from './control/pad-driver.ts'
import { Shop } from './hud/shop.ts'
import { paintStacks } from './bridge-art.ts'
import { BridgeDraft } from './hud/bridge-draft.ts'
import './hud.css'
import './bridge-art.css'
import './hud/desktop.css'
import './bridge-stacks.css'
import './hud/score-awards.css'
import './hud/live-stats.css'
import './hud/team-cues.css'

type Panel = 'shop' | 'score' | 'skills'
type Notice = { team: number; html: string; expires: number }
export class Hud {
  private root = document.createElement('div')
  private eventsController = new AbortController()
  // These selectors address the permanent HUD shell, never panel or list contents.
  private nodes = new Map<string, HTMLElement>()
  private get(selector: string) {
    let node = this.nodes.get(selector)
    if (!node) {
      node = this.root.querySelector<HTMLElement>(selector)!
      this.nodes.set(selector, node)
    }
    return node
  }
  private map: Minimap
  private practice?: PracticeHud
  private signals?: Signals
  private stickers?: Stickers
  private stickerReady = 0
  private clarity: Clarity
  private signalBudget = new SignalBudget()
  private poll?: VotePill
  private changedSeat = false
  private lastSignal?: { html: string; expires: number }
  private draft?: BridgeDraft
  private shop: Shop
  private padShop?: PadShop
  private panel: HTMLElement
  private active?: Panel
  private allyUpdate?: ReturnType<typeof bindAllies>
  private scoreUpdate?: (frame: Frame) => void
  private infoUpdate?: ReturnType<typeof bindSkills>
  private miniUpdate?: ReturnType<typeof bindStats>
  private lastTick = -1
  private feed: Notice[] = []
  private pending: Notice[] = []
  private bannerUntil = 0
  private lastEvent = -1
  private targetList = new Map<number, { button: HTMLButtonElement; hp?: number; pressed?: boolean }>()
  private timerKey = ''
  private statusKey = ''
  private titles: Record<Panel, string>
  private previousFocus?: HTMLElement
  private tapClock = boostTaps('clock')
  private stopObservingAudio: () => void

  constructor(
    host: HTMLElement,
    private b: Bridge,
    sound: Sound,
  ) {
    const l = b.lang
    this.titles = {
      shop: tx(l, '裝備商店', 'Shop', '装备商店'),
      score: tx(l, '對戰情報', 'Scoreboard', '对战情报'),
      skills: tx(l, '技能詳情', 'Skills', '技能详情'),
    }
    const settings = tx(l, '設定', 'Settings', '设置')
    this.root.className = 'mh-root mh-' + b.mode
    this.root.innerHTML = `
      <div class="mh-left">
        <div class="mh-map"><canvas aria-label="${tx(l, '小地圖，輕點標記，拖曳查看', 'Minimap, tap to ping or drag to look around', '小地图，轻点标记，拖动查看')}"></canvas></div>
        <div class="mh-timers"></div>
        ${b.mode === 'duel' ? '' : `<div class="mh-allies" role="group" aria-label="${tx(l, '我方', 'Allies')}"></div>`}
        <div class="mh-supply">
          <button class="mh-wallet" data-open="shop" title="${this.titles.shop}" aria-label="${this.titles.shop}"${b.mode === 'aram' ? ' aria-describedby="mh-shop-window"' : ''}>
            ${icon('shop', 22)}<b></b>${icon('coin', 16)}
            ${b.mode === 'aram' ? '<small id="mh-shop-window" role="status"></small>' : ''}
          </button>
          <div class="mh-quick"></div>
        </div>
      </div>
      ${b.practice ? '' : `<button class="mh-score" data-open="score" aria-label="${this.titles.score}" title="${this.titles.score}">
        ${icon('score', 21)}
        <b class="mh-side-${b.team}"></b><time title=""></time><b class="mh-side-${1 - b.team}"></b>
        <span>${icon('sword', 16)}<strong></strong></span>
      </button>`}
      ${b.mode === 'aram' ? '<div class="ma-live" role="img"></div>' : ''}
      <div class="mh-tools">
        <button hidden class="audio-waiting" data-enable-sound title="${tr(l, enableSound)}" aria-label="${tr(l, enableSound)}">${icon('sound', 23)}</button>
        <button data-open="skills" title="${this.titles.skills}" aria-label="${this.titles.skills}">${icon('info', 23)}</button>
        <button data-menu="1" title="${settings}" aria-label="${settings}">${icon('settings', 23)}</button>
      </div>
      <div class="mh-locks"></div>
      <div class="mh-statuses" hidden></div>
      <div class="mh-opening" data-opening hidden role="timer"></div>
      <div class="mh-feed"></div>
      <div class="mh-announcement" role="status"></div>
      <div class="mh-shade" hidden>
        <section class="mh-dialog" role="dialog" aria-modal="true">
          <header>
            <button data-pad-panel="settings" aria-label="${settings}">${icon('settings', 22)}</button>
            <button data-pad-panel="skills" aria-label="${this.titles.skills}">${icon('info', 22)}</button>
            <h2></h2><button data-close="1" aria-label="${tx(l, '關閉', 'Close', '关闭')}">${icon('close', 24)}</button>
          </header>
          <div class="mh-content"></div>
        </section>
      </div>`
    this.panel = this.get('.mh-content')
    const speaker = this.get('[data-enable-sound]')
    this.stopObservingAudio = sound.observeActivation(() => {
      speaker.hidden = !sound.waitingForGesture
    })
    if (!b.practice) this.get('.mh-score time').classList.toggle('is-armed', armed())
    if (b.mode !== 'duel') this.allyUpdate = bindAllies(this.get('.mh-allies'), b)
    this.map = new Minimap(this.root.querySelector('canvas')!, b, this.sendSignal)
    if (!b.practice) {
      this.signals = new Signals(this.root, b, this.sendSignal, () => this.stickers?.release())
      this.stickers = new Stickers(
        this.root, b, this.sendSticker,
        () => Math.max(0, this.stickerReady - b.frame().time),
        () => this.signals?.release(),
      )
    }
    this.clarity = new Clarity(this.root, b)
    if (b.online && b.mode !== 'duel' && b.teamPlay) {
      this.poll = new VotePill(this.root, b)
      b.teamPlay.onChange = (id, change) => {
        const f = b.frame()
        const ally = f.roster.find(u => u.id === id && u.team === b.team)
        if (!ally || id === b.id || f.winner !== null) return
        const name = `<bdi>${displayName(b, ally)}</bdi>`
        const text = change === 'away'
          ? tx(l, name + ' 斷線，AI 已接管', name + ' disconnected — AI took over', name + ' 断线，AI 已接管')
          : change === 'idle'
            ? tx(l, name + ' 暫離，AI 已接管', name + ' is idle — AI took over', name + ' 暂离，AI 已接管')
            : change === 'active'
              ? tx(l, name + ' 已回到對戰', name + ' is back in control', name + ' 已回到对战')
              : tx(l, name + ' 已重新連線！', name + ' reconnected!', name + ' 已重新连接！')
        this.lastSignal = {
          html: `<div role="status" data-team-signal="seat" data-team-change="${change}">${portrait(b, ally)}<strong>${text}</strong></div>`,
          expires: f.time + 3,
        }
        this.changedSeat = true
      }
    }
    this.shop = new Shop(
      b,
      this.get('.mh-quick'),
      b.mode === 'aram' ? this.get('#mh-shop-window') : undefined,
    )
    if (b.practice) {
      this.root.classList.add('mh-practice')
      this.practice = new PracticeHud(this.root, b)
    }
    if (b.mode === 'aram') this.draft = new BridgeDraft(this.root, b, this.clarity)
    const { signal } = this.eventsController
    this.root.addEventListener('pointerdown', this.down, { signal })
    this.root.addEventListener('click', this.consumePress, { capture: true, signal })
    this.root.addEventListener('click', this.click, { signal })
    window.addEventListener('keydown', this.key, { capture: true, signal })
    watchPage(() => {
      this.map.release()
      this.signals?.release()
      this.stickers?.release()
      this.handlePad(null)
    }, signal)
    host.append(this.root)
    this.update()
  }

  readonly sendSignal = (signal: Signal) => {
    const b = this.b,
      f = b.frame()
    if (f.winner !== null || b.reconnecting) return
    // The scoreboard itself blocks field controls. Only its own spell
    // report can use the shared ping budget while the panel stays open.
    if (signal.id === 'enemySpell') {
      if (this.active !== 'score' || !b.online || b.reconnecting) return
      if (!f.roster.some((u) => u.id === signal.target && u.team === 1 - b.team && u.hero)) return
    } else if (b.blocked()) return
    if (!this.signalBudget.spend(f.time)) {
      const n = Math.ceil(this.signalBudget.wait(f.time))
      b.toast(tx(b.lang, `訊號冷卻 · ${n} 秒`, `Ping ready in ${n}s`, `信号冷却 · ${n} 秒`))
      return
    }
    b.send({ signal })
  }

  private sendSticker = (sticker: StickerId) => {
    const b = this.b, frame = b.frame()
    if (b.blocked() || b.reconnecting || b.me().hp <= 0 || frame.winner !== null ||
        frame.time < this.stickerReady || !prefs.stickerWheel.includes(sticker)) return false
    // Reserve immediately while the acknowledgement is in flight. A later
    // authoritative send time can extend the deadline, including auto-emotes.
    this.stickerReady = frame.time + STICKER_COOLDOWN
    b.send({ sticker })
    return true
  }

  private key = (e: KeyboardEvent) => {
    if (
      e.code === 'KeyC' && !e.repeat && !e.isComposing && !e.defaultPrevented &&
      !e.ctrlKey && !e.altKey && !e.metaKey && !this.active &&
      !(e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]')) &&
      !this.b.blocked() && this.b.frame().winner === null && !navigator.maxTouchPoints &&
      matchMedia('(min-width: 1152px) and (min-height: 680px) and (min-aspect-ratio: 4/3) and (pointer: fine)').matches
    ) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (this.miniUpdate) {
        this.root.querySelector('.mh-mini-stats')?.remove()
        this.miniUpdate = undefined
      } else {
        this.get('.mh-shade').insertAdjacentHTML('beforebegin', liveStats(this.b.lang, 'mini'))
        this.miniUpdate = bindStats(this.root.querySelector('.mh-mini-stats')!)
        this.miniUpdate(this.b.me().stats)
      }
      return
    }
    if (!this.active && this.draft?.keydown(e)) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (!this.active && e.key === 'Tab' && !e.repeat && !this.b.blocked()) {
      e.preventDefault()
      this.open('score')
      return
    }
    if (!this.active) return
    if (e.repeat && e.key === 'Enter' && e.target instanceof Element && e.target.closest('[data-enemy-spell]')) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.close()
    } else if (e.key === 'Tab' && this.active !== 'shop') {
      const buttons = [...this.root.querySelectorAll<HTMLButtonElement>('.mh-dialog button:enabled')].filter(
        (button) => button.getClientRects().length,
      )
      const first = buttons[0],
        last = buttons[buttons.length - 1]
      if (
        (e.shiftKey ? first : last) === document.activeElement ||
        !this.panel.parentElement!.contains(document.activeElement)
      ) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    }
  }

  // Use the real secondary contact, even when a browser suppresses its
  // compatibility click during a drag. Leave scrollable lists on click.
  private instant =
    '[data-augment],[data-reroll],[data-fold-hand],.mh-quick button,.mh-wallet,[data-lock],.mh-score,.mh-tools button,.mh-trade,.mh-order,[data-cancel-order],.mh-dialog [data-close]'
  // A touch may be re-targeted to a newly exposed tab or button at the
  // same coordinates. Consume its compatibility click even after reflow.
  private handledPress = false
  private down = (e: PointerEvent) => {
    this.handledPress = false
    if (e.button !== 0 || !(e.target instanceof Element)) return
    const button = e.target.closest<HTMLButtonElement>(this.instant)
    if (!button || button.disabled) return
    this.handledPress = true
    e.preventDefault()
    this.activate(e)
  }
  // Folding the deck can move the recap into the same spot before touchup.
  // Intercept that click before it reaches the recap's own target listener.
  private consumePress = (e: MouseEvent) => {
    if (e.detail === 0 || !this.handledPress) return
    this.handledPress = false
    e.preventDefault()
    e.stopPropagation()
  }
  private click = (e: MouseEvent) => {
    if (e.detail !== 0 && e.target instanceof Element && e.target.closest(this.instant)) return
    this.activate(e)
  }
  private activate(e: MouseEvent) {
    const b = this.b
    if (!(e.target instanceof Element)) return
    if (this.active && e.target === this.get('.mh-shade')) return this.close()
    const button = e.target.closest('button')
    if (!button || button.disabled) return
    if (this.active && !this.get('.mh-dialog').contains(button)) {
      if (this.active !== 'shop' || !b.shopOpen()) return
      if (button.dataset.open || button.dataset.menu) {
        this.close()
        if (button.dataset.open === 'shop') return
      }
    } else if (!this.active && b.blocked()) return
    if (!b.practice && e.target === this.get('.mh-score time')) {
      const enabled = this.tapClock(e)
      if (enabled !== undefined) {
        e.target.classList.toggle('is-armed', enabled)
        this.b.setBoost?.(enabled)
      }
      return
    }
    if (e.detail > 0) {
      button.blur()
      if (this.active === 'shop') {
        const focus = this.panel.querySelector('[data-attr][data-pad-focus]')
        focus?.querySelector('.pad-key')?.remove()
        focus?.removeAttribute('data-pad-focus')
      }
    }
    const d = button.dataset
    if (d.close || d.open || d.group || d.item || d.part || d.slot)
      b.sound(d.close ? 'back' : 'click')
    if (d.augment !== undefined || d.reroll !== undefined || d.foldHand !== undefined) {
      this.draft?.activate(d)
      return
    }
    if (d.enemySpell !== undefined) {
      this.sendSignal({ id: 'enemySpell', target: Number(d.enemySpell) })
    } else if (d.padPanel && this.active && this.active !== 'shop') {
      this.close()
      this.get(d.padPanel === 'skills' ? '[data-open="skills"]' : '[data-menu]').click()
    } else if (d.close) this.close()
    else if (d.menu) {
      this.map.release()
      this.signals?.release()
      this.stickers?.release()
      this.clarity.release()
      b.menu()
    } else if (d.open) this.open(d.open as Panel)
    else if (d.buy) this.shop.buy(d.buy, !!button.closest('.mh-quick'))
    else if (d.lock) {
      const id = Number(d.lock)
      const target = b.me().state.lock === id ? 0 : id
      b.sound(target ? 'lockOn' : 'click')
      b.send({ action: { type: 'lock', target } })
    } else if (this.active === 'shop') this.shop.handle(this.panel, d)
  }

  // A menu consumes its closing edge too. A held trigger never turns a
  // purchase into an attack when the user returns to the battlefield.
  handlePad(pad: PadFrame | null) {
    if (!pad) {
      this.padShop?.attach()
      this.draft?.pad(null)
      return false
    }
    const controls = (this.padShop ??= new PadShop(this.root, this.panel))
    controls.attach(pad.layout)
    const command = padMenuAction(pad, this.active)
    if (this.active) {
      if (command === 'close') this.get('[data-close]').click()
      else if (this.active === 'shop') controls.handle(pad)
      else if (pad.direction) {
        const scroll = this.panel.querySelector('.mh-board,.mh-skills')
        scroll?.scrollBy(0, pad.direction === 'up' || pad.direction === 'left' ? -75 : 75)
      }
      return true
    }
    if (this.b.blocked() || this.b.frame().winner !== null) return true
    if (command === 'shop' || command === 'board') {
      this.get(command === 'shop' ? '.mh-wallet' : '[data-open=score]').click()
      controls.paint()
      return true
    }
    const draft = this.draft?.pad(pad)
    if (draft) return draft
    if (command === 'first') controls.quickBuy(0)
    else if (command === 'second') controls.quickBuy(1)
    return false
  }

  private open(name: Panel) {
    this.map.release()
    this.signals?.release()
    this.stickers?.release()
    this.clarity.release()
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    this.scoreUpdate = undefined
    this.infoUpdate = undefined
    this.shop.close()
    this.active = name
    this.b.modal(true, name === 'shop')
    this.poll?.update()
    this.get('.mh-shade').hidden = false
    this.get('.mh-dialog').setAttribute('aria-modal', String(name !== 'shop'))
    this.get('.mh-dialog').setAttribute('aria-label', this.titles[name])
    this.get('.mh-dialog h2').innerHTML = icon(name === 'skills' ? 'info' : name, 24) + this.titles[name]
    if (name === 'shop') this.shop.open(this.panel)
    else if (name === 'skills') {
      this.panel.innerHTML = skills(this.b)
      this.infoUpdate = bindSkills(this.panel, this.b.practice?.zeroCd)
      this.infoUpdate(this.b.me())
    } else {
      this.panel.innerHTML = scoreboard(this.b)
      this.scoreUpdate = bindScores(this.panel, this.b)
      this.scoreUpdate(this.b.frame())
    }
    // Move focus once the full panel is in place so it needs only one layout.
    this.get('[data-close]').focus({ preventScroll: true })
  }

  private close() {
    if (!this.active) return
    this.scoreUpdate = undefined
    this.infoUpdate = undefined
    this.shop.close()
    this.active = undefined
    this.get('.mh-shade').hidden = true
    this.panel.replaceChildren()
    this.b.modal(false)
    this.poll?.update()
    this.previousFocus?.focus({ preventScroll: true })
  }

  private locks(f: Frame, me: Unit) {
    const locks = this.get('.mh-locks')
    if (!this.targetList.size) {
      // Load the public roster portraits during the opening gate. Keep each
      // button and its decoded image when enemies cross the edge of vision.
      const pool = document.createElement('div')
      pool.innerHTML = f.roster
        .filter((u) => u.team !== me.team)
        .map((u) => {
          const hint = tx(this.b.lang, '鎖定', 'Lock', '锁定') + ' ' + displayName(this.b, u)
          return `<button data-lock="${Number(u.id)}" title="${hint}" aria-label="${hint}">
          ${portrait(this.b, u)}${icon('lock', 15)}</button>`
        })
        .join('')
      for (const button of pool.querySelectorAll('button')) {
        button.remove()
        this.targetList.set(Number(button.dataset.lock), { button })
      }
    }
    let index = 0
    for (const u of f.roster) {
      const lock = this.targetList.get(u.id)
      if (!lock) continue
      // Both local and network frames redact an unseen opponent to (-1, -1).
      if (
        me.hp <= 0 ||
        u.hp <= 0 ||
        u.x < 0 ||
        u.z < 0 ||
        (u.buffs.untargetable?.until ?? 0) > f.time ||
        (u.buffs.stasis?.until ?? 0) > f.time
      ) {
        if (lock.button.parentNode) lock.button.remove()
        continue
      }
      if (!lock.button.parentNode) locks.insertBefore(lock.button, locks.children.item(index))
      index++
      const hp = Math.max(0, Math.min(100, Math.ceil((u.hp / u.stats.hp) * 100)))
      const pressed = me.state.lock === u.id
      if (lock.hp !== hp) {
        lock.hp = hp
        lock.button.style.setProperty('--hp', hp + '%')
      }
      if (lock.pressed !== pressed) {
        lock.pressed = pressed
        lock.button.setAttribute('aria-pressed', String(pressed))
      }
    }
  }

  private timers(f: Frame) {
    const timers = objectives(f, this.b.lang)
    const key = timers.join()
    if (this.timerKey !== key) {
      this.timerKey = key
      this.get('.mh-timers').innerHTML = timers.map((t) => `<span>${t}</span>`).join('')
    }
  }

  private statuses(f: Frame, u: Unit) {
    const wrap = this.get('.mh-statuses')
    const l = this.b.lang
    const effects: string[] = []
    if (f.mode === 'classic' && f.time < 8)
      effects.push(`<span>${icon(u.lane, 16)}${tr(l, lanes[u.lane])}</span>`)
    for (const key of ['red', 'blue', 'tyrant'] as const) {
      const buff = u.buffs[key]
      if (!buff || buff.until <= f.time) continue
      const title =
        key === 'red'
          ? tx(l, '灼燒', 'Burn', '灼烧')
          : key === 'blue'
            ? tx(l, '技能急速', 'Skill Haste')
            : tx(l, '暴君', 'Tyrant')
      effects.push(`<span class="mh-buff-${key}">${title} ${Math.ceil(buff.until - f.time)}s</span>`)
    }
    if (u.hero === 'veil' && (u.state.veilAmbush || u.state.veilReady > f.time))
      effects.push(`<span>${icon('veil-p', 17)}${tx(l, '破綻', 'Primed', '破绽')}</span>`)
    if (u.state.frogReady)
      effects.push(`<span>${icon('frog-p', 17)}${tx(l, '蓄勁', 'Charged', '蓄劲')}</span>`)
    const markup = effects.join('')
    const hidden = !effects.length || !u.hp
    if (wrap.hidden !== hidden) wrap.hidden = hidden
    if (this.statusKey !== markup) {
      this.statusKey = markup
      wrap.innerHTML = markup
    }
  }

  private notice(e: GameEvent, f: Frame) {
    const b = this.b,
      l = b.lang
    const source = f.roster.find((u) => u.id === e.source)
    const victim = f.roster.find((u) => u.id === e.target)
    const team = source?.team ?? e.team
    const who = (u: Unit) => `${portrait(b, u)}<bdi>${displayName(b, u)}</bdi>`
    const attacker = source
      ? who(source)
      : team === 2
        ? tx(l, '野怪', 'Camp')
        : tx(l, '防禦方', 'Defenders', '防御方')
    const object =
      e.tag === 'crystal'
        ? tx(l, '水晶', 'Crystal')
        : e.type === 'tower'
          ? tx(l, '防禦塔', 'Tower', '防御塔')
          : e.tag === 'tyrant'
            ? tx(l, '暴君', 'Tyrant')
            : tx(l, '主宰', 'Overlord')
    const target = victim ? who(victim) : e.type === 'kill' ? tx(l, '英雄', 'Hero') : object
    const sign = icon(e.type === 'tower' ? 'tower' : e.type === 'kill' ? 'sword' : 'jungle', 16)
    this.feed.push({ team, html: attacker + sign + target, expires: e.time + 4 })
    for (const [title, line] of announcements(e)) {
      this.pending.push({
        team,
        expires: e.time + 6,
        html: `
        ${source ? portrait(b, source) : icon('sword', 40)}
        <div><b>${tr(l, title)}</b>${f.mode === 'aram' ? '' : `<small>${tr(l, line)}</small>`}</div>`,
      })
    }
  }

  private events(f: Frame) {
    let dirty = this.changedSeat
    this.changedSeat = false
    for (const e of f.events) {
      if (e.id <= this.lastEvent) continue
      this.lastEvent = e.id
      if (e.type === 'sticker' && e.source === this.b.id)
        this.stickerReady = Math.max(this.stickerReady, e.time + STICKER_COOLDOWN)
      if (e.type === 'signal') {
        const html = teamSignal(this.b, f, e)
        if (html) {
          this.lastSignal = { html, expires: e.time + 2.4 }
          dirty = true
        }
      }
      if (
        e.type === 'kill' ||
        e.type === 'tower' ||
        (f.mode === 'classic' && e.type === 'objective' && (e.tag === 'overlord' || e.tag === 'tyrant'))
      ) {
        this.notice(e, f)
        dirty = true
      }
    }
    while (this.feed.length > 3 || this.feed[0]?.expires <= f.time) {
      this.feed.shift()
      dirty = true
    }
    if (this.lastSignal && this.lastSignal.expires <= f.time) {
      this.lastSignal = undefined
      dirty = true
    }
    if (dirty)
      this.get('.mh-feed').innerHTML =
        (this.lastSignal?.html ?? '') +
        this.feed.map((n) => `<div class="mh-side-${n.team}">${n.html}</div>`).join('')
    if (f.time < this.bannerUntil) return
    // Let the latest combo and ace take precedence in a rapid series of kills.
    while (this.pending.length > 3 || this.pending[0]?.expires <= f.time) this.pending.shift()
    const next = this.pending.shift()
    if (next || this.bannerUntil) {
      this.get('.mh-announcement').innerHTML = next
        ? `<div class="mh-side-${next.team}">${next.html}</div>`
        : ''
      this.bannerUntil = next ? f.time + (this.pending.length ? 1.3 : 2) : 0
    }
  }

  update() {
    const b = this.b,
      f = b.frame()
    // Drags, modal changes and seat takeovers can happen between ticks.
    this.map.update(f)
    this.allyUpdate?.(f)
    this.poll?.update()
    this.signals?.update(f)
    this.stickers?.update(f)
    this.clarity.update(f)
    this.draft?.update(!!(this.signals?.expanded || this.stickers?.expanded))
    this.practice?.update(b.blocked())
    if (this.lastTick === f.tick) {
      if (this.changedSeat || (f.events.at(-1)?.id ?? 0) > this.lastEvent) this.events(f)
      return
    }
    this.lastTick = f.tick
    const gate = this.get('[data-opening]')
    const remaining = openingGate(f.mode) - f.time
    const showGate = remaining > -LAUNCH_BANNER_SECONDS && f.winner === null
    if (gate.hidden === showGate) gate.hidden = !showGate
    if (showGate) {
      const count = Math.max(0, Math.ceil(remaining))
      if (gate.dataset.opening !== String(count)) {
        gate.dataset.opening = String(count)
        label(gate, count || tx(b.lang, '全軍出擊！', 'Battle begins!', '全军出击！'))
      }
    }
    const me = b.me()
    this.infoUpdate?.(me)
    this.miniUpdate?.(me.stats)
    if (this.draft) paintStacks(this.get('.ma-live'), me, b.lang)
    label(this.get('.mh-wallet b'), Math.floor(me.gold))
    if (!this.practice) {
      label(this.get('.mh-score time'), clock(f.time))
      label(this.get('.mh-score b:first-of-type'), f.kills[b.team])
      label(this.get('.mh-score b:last-of-type'), f.kills[1 - b.team])
      label(this.get('.mh-score strong'), kda(me))
      this.timers(f)
      this.locks(f, me)
    }
    const respawn = this.get('.mh-respawn')
    const hidden = me.hp > 0 || me.deadUntil <= f.time
    if (respawn.hidden !== hidden) respawn.hidden = hidden
    if (!hidden)
      label(respawn, tx(b.lang, '復活', 'Respawn', '复活') + ' · ' + Math.ceil(me.deadUntil - f.time) + 's')
    this.statuses(f, me)
    this.events(f)
    this.shop.updateQuick(f, me)
    if (this.active === 'shop') this.shop.update(this.panel)
    this.padShop?.paint()
    this.scoreUpdate?.(f)
  }

  dispose() {
    if (this.b.teamPlay) this.b.teamPlay.onChange = undefined
    this.stopObservingAudio()
    this.close()
    this.poll?.dispose()
    this.map.dispose()
    this.signals?.dispose()
    this.stickers?.dispose()
    this.practice?.dispose()
    this.clarity.dispose()
    this.eventsController.abort()
    this.root.remove()
  }
}
