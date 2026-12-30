import type { Bridge } from '../../bridge.ts'
import { tx } from '../../i18n.ts'
import { icon } from '../icons.ts'
import { statIcon } from '../stat-icons.ts'
import { clock, label } from './markup.ts'
import './practice.css'

const tones = { physical: 'ad', magic: 'ap', true: 'true' } as const
const commands = ['gold', 'level', 'max', 'zeroCd', 'reset', 'dummy'] as const
const defenses = [0, 100, 200] as const

type Command = (typeof commands)[number]
type Defense = (typeof defenses)[number]

export class PracticeHud {
  private bar = document.createElement('section')
  private toggle: HTMLButtonElement
  private panel: HTMLElement
  private started: number
  private levelBadge: HTMLElement
  private elapsed: HTMLElement
  private dps: HTMLElement
  private total: HTMLElement
  private last: HTMLElement
  private zeroCd: HTMLButtonElement
  private level: HTMLButtonElement
  private max: HTMLButtonElement
  private choices: HTMLButtonElement[]
  private previousType?: keyof typeof tones | null
  private types: Record<keyof typeof tones, string>

  constructor(
    root: HTMLElement,
    private b: Bridge,
  ) {
    const l = b.lang
    this.started = b.frame().time
    const training = tx(l, '訓練工具', 'Training tools', '训练工具')
    const defense = tx(l, '木樁護甲與魔防', 'Dummy Armor and MR', '木桩护甲与魔防')
    this.types = {
      physical: tx(l, '物理傷害', 'Physical damage', '物理伤害'),
      magic: tx(l, '魔法傷害', 'Magic damage', '魔法伤害'),
      true: tx(l, '真實傷害', 'True damage', '真实伤害'),
    }
    const action = (key: Command, name: string, face: string) =>
      `<button type="button" class="ui-btn--secondary" data-practice="${key}" aria-label="${name}" title="${name}">${face}</button>`
    this.bar.className = 'mh-practice-bar'
    this.bar.setAttribute('aria-label', training)
    this.bar.innerHTML = `
      <div data-practice-meter>
        <button type="button" class="mh-practice-level" data-open="score" aria-label="${tx(l, '對戰情報', 'Scoreboard', '对战情报')}">
          <b></b><time></time>
        </button>
        <div>DPS<output aria-live="off" aria-label="${tx(l, '每秒傷害', 'Damage per second', '每秒伤害')}" data-practice-stat="dps"></output></div>
        <div>${tx(l, '連招', 'Combo', '连招')}<output aria-live="off" aria-label="${tx(l, '連招總傷害', 'Combo total', '连招总伤害')}" data-practice-stat="total"></output></div>
        <div><span>${tx(l, '上次', 'Last hit')}<i></i></span><output aria-live="off" data-practice-stat="last"></output></div>
        <button type="button" data-practice-toggle aria-label="${training}" title="${training}" aria-expanded="false" aria-controls="mh-practice-panel">
          ${icon('last', 22)}${icon('right', 14)}
        </button>
      </div>
      <div id="mh-practice-panel" data-practice-panel hidden>
        ${action('gold', tx(l, '+5,000 蛙幣', '+5,000 gold', '+5,000 蛙币'), icon('coin', 17) + '+5,000')}
        ${action('level', tx(l, '等級 +1', 'Level +1', '等级 +1'), tx(l, '等級', 'Level', '等级') + '<b>+1</b>')}
        ${action('max', tx(l, '滿級 15', 'Max Lv15', '满级 15'), tx(l, '滿級', 'Max', '满级') + '<b>Lv15</b>')}
        ${action('zeroCd', tx(l, '零冷卻與無限法力', 'Zero CD & infinite mana', '零冷却与无限法力'), tx(l, '零冷卻', '0 CD', '零冷却') + '<b>∞ MP</b>')}
        ${action('reset', tx(l, '重置英雄', 'Reset hero'), tx(l, '重置', 'Reset') + '<b>' + tx(l, '英雄', 'Hero') + '</b>')}
        ${action('dummy', tx(l, '重置木樁', 'Reset dummy', '重置木桩'), tx(l, '重置', 'Reset') + '<b>' + tx(l, '木樁', 'Dummy', '木桩') + '</b>')}
        <span>${tx(l, '護甲<br>魔防', 'Armor<br>+ MR', '护甲<br>魔防')}</span>
        <div class="ui-segmented" role="group" aria-label="${defense}">
          ${defenses.map((n) => `<button type="button" data-defense="${n}" aria-label="${defense} ${n}">${n}</button>`).join('')}
        </div>
      </div>`
    const get = (key: Command) => this.bar.querySelector<HTMLButtonElement>(`[data-practice="${key}"]`)!
    this.toggle = this.bar.querySelector('[data-practice-toggle]')!
    this.panel = this.bar.querySelector('[data-practice-panel]')!
    this.levelBadge = this.bar.querySelector('.mh-practice-level b')!
    this.elapsed = this.bar.querySelector('time')!
    this.dps = this.bar.querySelector('[data-practice-stat="dps"]')!
    this.total = this.bar.querySelector('[data-practice-stat="total"]')!
    this.last = this.bar.querySelector('[data-practice-stat="last"]')!
    this.zeroCd = get('zeroCd')
    this.level = get('level')
    this.max = get('max')
    this.choices = Array.from(this.panel.querySelectorAll('[data-defense]'))
    this.toggle.onclick = () => {
      if (b.blocked() || this.bar.hidden) return
      b.sound(this.panel.hidden ? 'click' : 'back')
      this.expand(!!this.panel.hidden)
      this.update(false)
    }
    for (const key of commands) get(key).onclick = () => this.command(key)
    defenses.forEach((n, i) => (this.choices[i].onclick = () => this.command(n)))
    // A second finger can tap a tool while the primary touch holds the stick.
    // Browsers only synthesize the compatibility click for the primary touch.
    this.bar.onpointerdown = (e) => {
      if (e.pointerType !== 'touch' || e.isPrimary || !(e.target instanceof Element)) return
      const button = e.target.closest('button')
      if (!button) return
      e.preventDefault()
      button.click()
    }
    root.insertBefore(this.bar, root.querySelector('.mh-shade'))
    window.addEventListener('keydown', this.key, true)
    this.update(false)
  }

  private command(action: Command | Defense) {
    if (this.panel.hidden || this.b.blocked()) return
    this.b.sound('click')
    this.b.practice!.command(action)
    this.update(false)
  }

  private expand(open: boolean) {
    this.panel.hidden = !open
    this.toggle.setAttribute('aria-expanded', String(open))
  }

  private key = (e: KeyboardEvent) => {
    if (this.bar.hidden || e.defaultPrevented || e.isComposing || this.b.blocked()) return
    // Let Tab navigate the training controls while the field is active.
    if (e.key === 'Tab') e.stopImmediatePropagation()
    if (e.repeat && e.key === 'Enter' && e.target instanceof Node && this.bar.contains(e.target))
      e.preventDefault()
    if (e.key !== 'Escape' || this.panel.hidden) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (this.panel.contains(document.activeElement)) this.toggle.focus({ preventScroll: true })
    this.expand(false)
    this.b.sound('back')
  }

  update(obscured: boolean) {
    const hide = obscured || this.b.blocked() || this.b.shopOpen()
    if (this.bar.hidden !== hide) this.bar.hidden = hide
    if (hide) {
      if (!this.panel.hidden) this.expand(false)
      return
    }

    const { meter, zeroCd, defense } = this.b.practice!
    label(this.levelBadge, 'Lv.' + this.b.me().level)
    label(this.elapsed, clock(this.b.frame().time - this.started))
    label(this.dps, Math.round(meter.dps))
    label(this.total, Math.round(meter.total))
    label(this.last, Math.round(meter.last))
    const type = meter.last ? meter.type : null
    if (this.previousType !== type) {
      this.previousType = type
      const tone = type ? tones[type] : 'true'
      const hit = tx(this.b.lang, '上次傷害', 'Last hit', '上次伤害')
      this.last.dataset.stat = tone
      this.last.title = type ? this.types[type] : ''
      this.last.setAttribute('aria-label', type ? hit + ' · ' + this.types[type] : hit)
      this.bar.querySelector('i')!.innerHTML = type ? statIcon(tone, 13) : ''
    }
    if (this.panel.hidden) return
    const capped = this.b.me().level >= 15
    if (this.level.disabled !== capped) this.level.disabled = this.max.disabled = capped
    if (this.zeroCd.ariaPressed !== String(zeroCd)) this.zeroCd.ariaPressed = String(zeroCd)
    for (const choice of this.choices) {
      const pressed = String(choice.dataset.defense === String(defense))
      if (choice.ariaPressed !== pressed) choice.ariaPressed = pressed
    }
  }

  dispose() {
    window.removeEventListener('keydown', this.key, true)
    this.bar.remove()
  }
}
