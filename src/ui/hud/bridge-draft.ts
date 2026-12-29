import type { Clarity } from './clarity.ts'
import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { augments, pendingHands, ranks, type Augment, type Offer, type Rarity } from '../../sim/augments.ts'
import { canShop, openingGate } from '../../sim/rules.ts'
import type { Words } from '../../sim/types.ts'
import { sigil } from '../bridge-art.ts'
import { glyphs, menuKeys, single, type PadLayout } from '../control/pad.ts'
import type { PadFrame } from '../control/pad-driver.ts'
import { statText } from '../stat-text.ts'
import { extraQuick } from './bridge-quick.ts'
import { escapeText } from './markup.ts'

// The 320px-high field leaves about two lines below the card name.
// Keep the full effect on the accessible label even on the smallest phone.
const quick: Record<Augment, Words> = {
  ...extraQuick,
  goose: ['+500 金 · 收入 +45%', '+500 gold · +45% income', '+500 金 · 收入 +45%'],
  thorn: ['雙防 +45 · 反傷 18%', '+45 DEF · 18% reflect', '双防 +45 · 反伤 18%'],
  frost: ['受擊緩速 40%', '40% slow when hit', '受击减速 40%'],
  fountain: ['+400 魔 · 每秒回 5%', '+400 MP · +5% MP/s', '+400 蓝 · 每秒回 5%'],
  shredder: ['雙穿 +30', '+30 dual pen', '双穿 +30'],
  drift: ['+15% 速 · +20% 韌', '+15% speed +20% tenacity', '+15% 速 · +20% 韧'],
  cheer: ['群體攻速與移速', 'Team speed boost', '群体攻速与移速'],
  colossus: ['+32% 血 · 普攻加傷', '+32% HP · heavy hits', '+32% 血 · 普攻加伤'],
  micro: ['+20% 速 · 急速 +35', '+20% speed +35 haste', '+20% 速 · 急速 +35'],
  bomber: ['擊殺範圍真傷', 'Kills burst for true DMG', '击杀范围真伤'],
  surge: ['+30% 暴 · 技能暴擊', '+30% crit · skills crit', '+30% 暴 · 技能暴击'],
  overdrive: ['大招急速 +50 · 傷害 +20%', 'Ult +50 haste +20% DMG', '大招急速 +50 · 伤害 +20%'],
  chain: ['普攻再電 3 人', 'Zap 3 more targets', '普攻再电 3 人'],
  barrier: ['溢出吸血轉盾', 'Bank excess vamp', '溢出吸血转盾'],
  last: ['殘血增傷 30%', 'Low HP · +30% DMG', '残血增伤 30%'],
  tempo: ['攻速 +55%', '+55% attack speed', '攻速 +55%'],
  hatter: ['帽子翻倍 · 參殺 +1 帽', '2× stats · free hats', '帽子翻倍 · 参杀 +1 帽'],
  blood: ['吸血 +25% · 停止回血', '+25% vamp No regen', '吸血 +25% · 停止回血'],
  reload: ['30% 機率返還冷卻', 'Q/E refund chance', '30% 概率返还冷却'],
  phantom: ['每 3 擊追打一次', 'Double hit every 3rd', '每 3 击追打一次'],
  comet: ['技能附加 10% 生命傷害', 'Skills +10% max HP hit', '技能附加 10% 生命伤害'],
  refill: ['參殺回血 · 冷卻減半', 'Kill / assist heals + CDR', '参杀回血 · 冷却减半'],
  bunker: ['雙防 +50% · 殘血生盾', '+50% DEF · panic shield', '双防 +50% · 残血生盾'],
}

const fan = `<svg class="ma-fan" viewBox="0 0 36 30" aria-hidden="true">
  <g stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">
    <rect x="5" y="7" width="14" height="19" rx="2.4" transform="rotate(-24 12 17)" fill="var(--gem)"/>
    <rect x="17" y="7" width="14" height="19" rx="2.4" transform="rotate(24 24 17)" fill="var(--gem)"/>
    <rect x="10" y="3" width="16" height="22" rx="2.5" fill="#11283c"/>
  </g>
  <path fill="currentColor" d="M18 6.5 20 12 24 14 20 16 18 21.5 16 16 12 14 16 12Z"/>
</svg>`

const RESPAWN_GRACE = 6

/** A fresh hand or a new death can open the cards. Respawning and
 * leaving the fountain preserve the player's current choice of view. */
export class BridgeDraft {
  private stage = document.createElement('div')
  private root = document.createElement('section')
  private level = 0
  private roll = 0
  private rerolls = 0
  private count = 0
  private focus = 0
  private folded = true
  private dead = false
  private lifeChangedAt?: number
  private shopping = false
  private submitted = -1
  private notified = 0
  private layout?: PadLayout
  private stickAcross = false
  private openingPress = false
  private buttons: HTMLButtonElement[] = []

  constructor(
    host: HTMLElement,
    private b: Bridge,
    private recap: Pick<Clarity, 'expanded' | 'release'>,
  ) {
    this.root.className = 'ma-draft'
    this.root.hidden = true
    this.root.setAttribute('aria-label', tx(b.lang, '奶蛙強化', 'Naiwa Augments', '奶蛙强化'))
    // The same countdown and disclosure stay together above the hand.
    const stage = this.stage
    stage.className = 'ma-stage'
    stage.append(host.querySelector('.mh-recap')!, this.root)
    host.insertBefore(stage, host.querySelector('.mh-shade'))
  }

  private show(hand: Offer) {
    const l = this.b.lang
    this.level = hand.level
    this.roll = hand.roll ?? 0
    const revision = `${this.level}:${this.roll}`
    this.focus = 0
    this.submitted = -1
    const rank = augments[hand.choices[0]].rank
    this.root.dataset.rank = rank
    this.root.innerHTML = `
      <div class="ma-bar">
        <button type="button" data-fold-hand aria-controls="ma-options" aria-keyshortcuts="U">
          ${fan}<b class="ma-draw">${tx(l, '抽強化', 'Draw', '抽强化')}</b>
          <b class="ma-rank">${tr(l, ranks[rank])}<span> · Lv.${hand.level}</span></b>
          <span class="ma-quantity" role="status"></span><kbd></kbd>
          <svg class="ma-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>
        </button>
        <button type="button" data-reroll data-hand="${revision}" aria-controls="ma-options" aria-keyshortcuts="4">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
            <path d="M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6m6 5a9 9 0 0 1-16 4l-2-3m0 6v-6h6"/>
          </svg>
          <b></b><kbd></kbd>
        </button>
      </div>
      <div id="ma-options" class="ma-options">${hand.choices
        .map((id, i) => {
          const card = augments[id]
          const title = escapeText(tr(l, card.name))
          const text = tr(l, card.desc)
          const label = `${title} · ${escapeText(text)}`
          return `<button type="button" data-augment="${i}" data-hand="${revision}" data-card="${id}" aria-keyshortcuts="${i + 1}" title="${label}" aria-label="${label}">
            <kbd>${i + 1}</kbd>${sigil(id)}<b>${title}</b><span>${statText(text)}</span><small>${statText(tr(l, quick[id]))}</small></button>`
        })
        .join('')}</div>`
    this.buttons = [...this.root.querySelectorAll<HTMLButtonElement>('[data-augment]')]
  }

  private paint() {
    if (!this.level) return
    const head = this.root.querySelector<HTMLButtonElement>('[data-fold-hand]')!
    const pad = this.layout && glyphs(this.layout)
    const l = this.b.lang
    const command = this.folded
      ? tx(l, '抽強化', 'Draw augment', '抽强化')
      : tx(l, '收起強化', 'Fold augments', '收起强化')
    const rank = tr(l, ranks[this.root.dataset.rank as Rarity])
    const solo = this.layout && single(this.layout)
    const shortcut = !pad ? 'U' : !solo ? '←' : this.layout === 'right' ? 'ZR + ↔' : 'ZL + ↔'
    head.setAttribute('aria-expanded', String(!this.folded))
    head.setAttribute('aria-label', `${command} · ${rank} Lv.${this.level} ×${this.count}`)
    head.title = `${command} · ${rank} Lv.${this.level} (${this.folded ? shortcut : (pad?.back ?? 'U')})`
    head.querySelector('.ma-quantity')!.textContent = this.count > 1 ? '×' + this.count : ''
    head.querySelector('kbd')!.textContent = this.folded ? shortcut : pad ? '← → ' + pad.ok : 'U'
    const reroll = this.root.querySelector<HTMLButtonElement>('[data-reroll]')!
    const label = `${tx(l, '重抽', 'Reroll', '重抽')} (${this.rerolls})`
    const hint = tx(
      l,
      `重抽全部三張，本局剩餘 ${this.rerolls} 次`,
      `Replace all three cards · ${this.rerolls} left this match`,
      `重抽全部三张，本局剩余 ${this.rerolls} 次`,
    )
    reroll.querySelector('b')!.textContent = label
    reroll.querySelector('kbd')!.textContent = !pad ? '4' : this.focus === 3 ? pad.ok : '↔'
    reroll.setAttribute('aria-label', `${label} · ${hint}`)
    reroll.title = hint
    reroll.hidden = this.folded
    reroll.disabled = this.submitted >= 0 || !this.rerolls
    reroll.toggleAttribute('data-pointed', !!pad && this.focus === 3)
    this.root.dataset.count = String(this.count)
    this.root.toggleAttribute('data-pad', !!pad)
    this.root.toggleAttribute('data-folded', this.folded)
    this.root.toggleAttribute('data-dead', this.dead)
    this.buttons.forEach((btn, i) => {
      btn.toggleAttribute('data-pointed', !!pad && this.focus === i)
      btn.disabled = this.submitted >= 0
    })
  }

  update(signalsOpen: boolean) {
    const f = this.b.frame()
    const me = this.b.me()
    const hand = me.offer
    // Track both transitions even when there's no offer. While alive,
    // lifeChangedAt is the last respawn, undefined on the initial life.
    const dead = me.hp <= 0
    const lifeChanged = this.dead !== dead
    if (lifeChanged) {
      this.dead = dead
      this.lifeChangedAt = f.time
    }
    const shopping = this.b.shopOpen()
    const openedShop = shopping && !this.shopping
    this.shopping = shopping
    const covered = signalsOpen || this.b.blocked()
    this.stage.toggleAttribute('data-down', dead && !covered && f.winner === null)
    if (!hand || f.winner !== null) {
      if (!this.root.hidden) this.root.hidden = true
      this.level = 0
      return
    }
    const count = pendingHands(me)
    const fresh = this.level !== hand.level
    // A redraw replaces the three choices but never changes the player's
    // view, dismisses a recap or announces a newly earned hand.
    const redraw = this.roll !== (hand.roll ?? 0)
    const rerolls = me.rerolls ?? 0
    let dirty = fresh || redraw || lifeChanged || this.count !== count || this.rerolls !== rerolls
    if (fresh || redraw) this.show(hand)
    this.rerolls = rerolls
    if (!rerolls && this.focus === 3) this.focus = 0
    if (fresh || (lifeChanged && dead)) {
      const afterRespawn =
        !dead &&
        this.lifeChangedAt !== undefined &&
        f.time >= this.lifeChangedAt &&
        (f.time - this.lifeChangedAt < RESPAWN_GRACE || canShop(this.b.arena, me))
      this.folded = !(dead || afterRespawn || f.time < openingGate('aram'))
      if (!this.folded) this.recap.release()
    }
    if ((this.recap.expanded || openedShop) && !this.folded) {
      this.folded = true
      dirty = true
    }
    this.count = count
    if (this.submitted >= 0 && f.time - this.submitted >= 1.5) {
      this.submitted = -1
      dirty = true
    }
    if (dirty) this.paint()
    const hidden = covered || this.recap.expanded
    if (this.root.hidden !== hidden) this.root.hidden = hidden
    // One cue per newly earned threshold, never on folding or a shop close.
    const earned = (me.augments?.length ?? 0) + count
    if (!hidden && earned > this.notified) {
      this.notified = earned
      this.b.sound('draw')
    }
  }

  private available() {
    const me = this.b.me()
    return (
      !this.root.hidden &&
      !this.b.blocked() &&
      !this.recap.expanded &&
      me.offer?.level === this.level &&
      (me.offer.roll ?? 0) === this.roll &&
      me.hp <= 0 === this.dead &&
      this.b.frame().winner === null
    )
  }

  private toggle() {
    this.folded = !this.folded
    this.paint()
  }

  private submit(slot: number | 'reroll') {
    if (!this.available() || this.folded || this.submitted >= 0) return
    if (slot !== 'reroll' && slot !== 0 && slot !== 1 && slot !== 2) return
    if (slot === 'reroll' && (!this.rerolls || !this.b.me().rerolls)) return
    const { level, roll } = this
    this.submitted = this.b.frame().time
    this.b.send({
      action: slot === 'reroll' ? { type: 'reroll', level, roll } : { type: 'augment', level, roll, slot },
    })
    this.b.sound('click')
    this.paint()
  }

  activate(data: DOMStringMap) {
    if (data.hand !== undefined && data.hand !== `${this.level}:${this.roll}`) return
    if (data.reroll !== undefined) this.submit('reroll')
    else if (data.augment !== undefined) this.submit(Number(data.augment))
    else if (data.foldHand !== undefined && this.available()) this.toggle()
  }

  keydown(e: KeyboardEvent) {
    if (
      e.defaultPrevented ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.isComposing ||
      (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]')) ||
      !this.available()
    )
      return false
    if (e.code === 'KeyU' || (e.key === 'Escape' && !this.folded)) {
      if (!e.repeat) this.toggle()
      return true
    }
    if (this.folded || !['1', '2', '3', '4'].includes(e.key)) return false
    if (!e.repeat) this.submit(e.key === '4' ? 'reroll' : Number(e.key) - 1)
    return true
  }

  pad(pad: PadFrame | null) {
    if (this.layout !== pad?.layout) {
      this.layout = pad?.layout
      this.openingPress = this.stickAcross = false
      this.paint()
    }
    if (!pad) return false
    const solo = single(pad.layout)
    const tilt = !!pad.left && Math.abs(pad.left.x) > 0.53 && Math.abs(pad.left.x) > Math.abs(pad.left.y)
    const freshTilt = tilt && !this.stickAcross
    this.stickAcross = tilt
    if (!this.available()) return false
    const keys = menuKeys(pad.layout)
    // ARAM has no Recall. Its free D-pad Left can open the hand without
    // claiming D-pad Right (active item), A, B or plain movement.
    if (this.folded) {
      const open = solo
        ? freshTilt && pad.held.has(7) && pad.held.size === 1
        : pad.pressed.has(14) && pad.held.size === 1
      if (!open) return false
      this.openingPress = true
      this.toggle()
    } else if (pad.pressed.has(keys.back)) {
      this.toggle()
    } else {
      const horizontal = solo || pad.held.has(14) || pad.held.has(15)
      if (!(solo ? tilt : pad.held.has(14))) this.openingPress = false
      const move = pad.direction === 'right' ? 1 : pad.direction === 'left' ? -1 : 0
      if (!this.openingPress && horizontal && move) {
        // Left from card one reaches Reroll with the existing draft keys.
        // Skip it once spent, leaving the combat face buttons untouched.
        const targets = this.rerolls ? 4 : 3
        this.focus = (this.focus + move + targets) % targets
        this.paint()
      }
      if (pad.pressed.has(keys.ok)) this.submit(this.focus === 3 ? 'reroll' : this.focus)
    }
    return solo || 'draft'
  }
}
