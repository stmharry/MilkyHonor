import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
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
  private rtt?: HTMLElement
  private shell = document.createElement('div')
  private toggle: HTMLButtonElement
  private panel: HTMLElement
  private death?: number

  constructor(
    root: HTMLElement,
    private b: Bridge,
  ) {
    const l = b.lang
    if (b.online) {
      this.rtt = document.createElement('div')
      this.rtt.title = tx(l, '網路延遲', 'Round-trip latency', '网络延迟')
      root.insertBefore(this.rtt, root.querySelector('.mh-shade'))
      this.latency()
    }
    this.shell.className = 'mh-recap'
    this.shell.innerHTML = `
      <button type="button" data-recap-toggle aria-expanded="false" hidden>
        ${icon('score', 18)}<span>${tx(l, '死亡回顧', 'Death recap', '死亡回顾')} · 8s</span> <b></b>
      </button>
      <div data-recap role="region" aria-label="${tx(l, '承受傷害', 'Damage taken', '承受伤害')}" hidden></div>`
    this.toggle = this.shell.querySelector<HTMLButtonElement>('button')!
    this.panel = this.shell.querySelector<HTMLElement>('[data-recap]')!
    this.toggle.addEventListener('click', this.click)
    root.insertBefore(this.shell, root.querySelector('.mh-shade'))
  }

  private latency() {
    const badge = this.rtt
    if (!badge) return
    const ms = this.b.rttMs
    const known = ms !== undefined && Number.isFinite(ms) && ms >= 0
    const status = !known ? 'unknown' : ms < 45 ? 'green' : ms <= 110 ? 'yellow' : 'red'
    if (badge.dataset.rtt !== status) badge.dataset.rtt = status
    label(badge, known ? Math.round(ms) + ' ms' : '— ms')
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
    this.rtt?.remove()
  }
}
