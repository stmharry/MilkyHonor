import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { prefs, showFpsLabel } from '../../prefs.ts'
import { heroes } from '../../sim/heroes.ts'
import type { DamageCause, DamageRow, DeathRecap, Frame, Words } from '../../sim/types.ts'
import { heroNames } from '../../sim/units.ts'
import { icon } from '../icons.ts'
import { displayName, escapeText, label } from './markup.ts'
import './clarity.css'

const causes: Record<DamageCause, Words> = {
  basic: ['普攻', 'Basic attack', '普攻'],
  skill: ['技能', 'Skill', '技能'],
  tower: ['防禦塔', 'Tower', '防御塔'],
  minion: ['小兵', 'Minion', '小兵'],
  jungle: ['野怪', 'Monster', '野怪'],
  item: ['裝備', 'Item', '装备'],
  spell: ['召喚師技能', 'Spell', '召唤师技能'],
}

function damageRow(b: Bridge, f: Frame, row: DamageRow, total: number) {
  const { lang } = b
  const source = f.roster.find((u) => u.id === row.source)
  const hero = row.hero ?? source?.hero
  const kind = row.kind
  const cause = tr(lang, causes[row.via])
  const name = source
    ? displayName(b, source)
    : hero
      ? tr(lang, heroes[hero].name)
      : kind === 'hero' || kind === 'clone'
        ? tx(lang, '英雄', 'Hero')
        : tr(lang, heroNames[kind])
  const face = hero
    ? `<img alt="" draggable="false" src="${escapeText(b.portrait(hero))}">`
    : icon(row.via === 'tower' ? 'tower' : row.via === 'jungle' ? 'jungle' : 'sword')
  const skill =
    row.via === 'skill' && row.slot !== undefined && hero
      ? ' · ' + tr(lang, heroes[hero].skills[row.slot].name)
      : ''
  const share = Math.min(100, (100 * row.amount) / total)
  return `<div class="mh-damage" style="--share:${share}%">
    ${face}
    <div><bdi>${name}</bdi><small>${cause}${skill}</small></div>
    <div>${Math.round(row.amount)}<small>${share < 1 ? '&lt;1' : Math.round(share)}%</small></div>
  </div>`
}

export class Clarity {
  private telemetry?: HTMLElement
  private rtt?: HTMLElement
  private reconnect?: HTMLElement
  private retrying = false
  private restoredUntil = 0
  private fps?: HTMLElement
  private sampleStart = 0
  private draws = 0
  private shell = document.createElement('div')
  private toggle: HTMLButtonElement
  private panel: HTMLElement
  private death?: number

  constructor(
    private root: HTMLElement,
    private b: Bridge,
  ) {
    const l = b.lang
    if (b.online) {
      this.rtt = document.createElement('span')
      this.rtt.title = tx(l, '網路延遲', 'Round-trip latency', '网络延迟')
      this.reconnect = document.createElement('span')
      this.reconnect.dataset.reconnecting = ''
      this.reconnect.setAttribute('role', 'status')
      this.readout().append(this.rtt, this.reconnect)
      this.latency()
    }
    this.shell.className = 'mh-recap'
    this.shell.innerHTML = `
      <div class="mh-respawn" role="timer" hidden></div>
      <button type="button" data-recap-toggle aria-expanded="false" hidden>
        ${icon('score', 18)}<span>${tx(l, '死亡回顧', 'Death recap', '死亡回顾')} · 8s</span> <b></b>
      </button>
      <div data-recap role="region" aria-label="${tx(l, '承受傷害', 'Damage taken', '承受伤害')}" hidden></div>`
    this.toggle = this.shell.querySelector<HTMLButtonElement>('button')!
    this.panel = this.shell.querySelector<HTMLElement>('[data-recap]')!
    this.toggle.addEventListener('click', this.click)
    root.insertBefore(this.shell, root.querySelector('.mh-shade'))
  }

  private readout() {
    if (!this.telemetry) {
      // ARAM moves the recap into the draft stage. Keep telemetry on the HUD.
      this.telemetry = document.createElement('div')
      this.telemetry.dataset.telemetry = ''
      this.root.insertBefore(this.telemetry, this.root.querySelector('.mh-shade'))
    }
    return this.telemetry
  }

  private latency() {
    const badge = this.rtt
    if (!badge || !this.reconnect) return
    const retry = !!this.b.reconnecting
    // Confirm recovery in the same space. A central toast would hide the
    // objective timer and a quick-buy button on short phones.
    if (this.retrying && !retry) this.restoredUntil = performance.now() + 1200
    this.retrying = retry
    const restored = !retry && this.restoredUntil > 0 && performance.now() < this.restoredUntil
    if (!restored) this.restoredUntil = 0
    const notice = retry || restored
    if (badge.hidden !== notice) badge.hidden = notice
    if (this.reconnect.hidden === notice) this.reconnect.hidden = !notice
    const state = restored ? 'restored' : ''
    if (this.reconnect.dataset.reconnecting !== state) this.reconnect.dataset.reconnecting = state
    label(
      this.reconnect,
      retry
        ? tx(this.b.lang, '重新連線中…', 'Reconnecting…', '正在重连…')
        : restored
          ? tx(this.b.lang, '已重新連線', 'Reconnected', '已重新连线')
          : '',
    )
    const ms = retry ? undefined : this.b.rttMs
    const known = ms !== undefined && Number.isFinite(ms) && ms >= 0
    const status = !known ? 'unknown' : ms < 40 ? 'green' : ms <= 100 ? 'yellow' : 'red'
    if (badge.dataset.rtt !== status) badge.dataset.rtt = status
    label(badge, known ? Math.round(ms) + ' ms' : '— ms')
  }

  // HUD updates follow rendered frames, including draws of the same network tick.
  private frameRate() {
    if (!prefs.showFps || document.hidden) {
      if (this.fps) {
        this.fps.remove()
        this.fps = undefined
        if (!this.rtt) {
          this.telemetry?.remove()
          this.telemetry = undefined
        }
      }
      return
    }
    const now = performance.now()
    const elapsed = now - this.sampleStart
    const reset = !this.fps || elapsed > 1500
    if (!this.fps) {
      this.fps = document.createElement('span')
      this.fps.dataset.fps = ''
      this.fps.title = tr(this.b.lang, showFpsLabel)
      this.readout().append(this.fps)
    }
    this.draws++
    if (reset || elapsed >= 500) {
      const rate = reset ? '—' : Math.round((1000 * this.draws) / elapsed)
      label(this.fps, rate + ' FPS')
      this.sampleStart = now
      this.draws = 0
    }
  }

  get expanded() {
    return !this.panel.hidden
  }

  private click = () => {
    if (this.toggle.hidden || this.b.blocked()) return
    this.panel.hidden = !this.panel.hidden
    this.toggle.setAttribute('aria-expanded', String(!this.panel.hidden))
  }

  private render(f: Frame, recap: DeathRecap) {
    const total = Math.round(recap.total)
    label(this.toggle.querySelector('b')!, total)
    this.toggle.setAttribute(
      'aria-label',
      tx(
        this.b.lang,
        `死亡回顧 · 最後 8 秒承受 ${total} 點傷害`,
        `Death recap · ${total} damage taken in the last 8 seconds`,
        `死亡回顾 · 最后 8 秒承受 ${total} 点伤害`,
      ),
    )
    this.panel.innerHTML = recap.rows.map((row) => damageRow(this.b, f, row, recap.total)).join('')
    this.panel.scrollTop = 0
  }

  update(f: Frame) {
    this.latency()
    this.frameRate()
    const me = this.b.me()
    const recap = me.recap
    if (me.hp > 0 || me.deadUntil <= f.time || !recap?.rows.length || recap.total <= 0) {
      if (!this.toggle.hidden) {
        this.release()
        this.toggle.hidden = true
        this.death = undefined
      }
      return
    }
    // Online snapshots can recreate the same immutable recap every tick.
    if (this.death !== recap.at) {
      this.release()
      this.death = recap.at
      this.render(f, recap)
      this.toggle.hidden = false
    }
  }

  release() {
    this.panel.hidden = true
    this.toggle.setAttribute('aria-expanded', 'false')
  }

  dispose() {
    this.toggle.removeEventListener('click', this.click)
    this.shell.remove()
    this.telemetry?.remove()
  }
}
