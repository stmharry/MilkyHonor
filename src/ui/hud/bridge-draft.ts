import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { augments, CHOICE_SECONDS, ranks, type Augment, type Offer } from '../../sim/augments.ts'
import type { Words } from '../../sim/types.ts'
import { sigil } from '../bridge-art.ts'
import { glyphs, menuKeys, single, type PadLayout } from '../control/pad.ts'
import type { PadFrame } from '../control/pad-driver.ts'

// The 320px-high field leaves about two lines below the card name.
// Keep the full effect on the accessible label even on the smallest phone.
const quick: Record<Augment, Words> = {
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

/** Match time is the only clock, including after an offline pause or rejoin. */
export class BridgeDraft {
  private root = document.createElement('section')
  private key = ''
  private level = 0
  private focus = 0
  private folded = false
  private submitted = -1
  private layout?: PadLayout
  private clock?: HTMLElement
  private remaining = -1
  private buttons: HTMLButtonElement[] = []
  constructor(
    host: HTMLElement,
    private b: Bridge,
  ) {
    this.root.className = 'ma-draft'
    this.root.hidden = true
    this.root.setAttribute('aria-label', tx(b.lang, '海克斯奶蛙強化', 'Milky Augments', '海克斯奶蛙强化'))
    host.append(this.root)
  }

  private show(hand: Offer) {
    const l = this.b.lang
    this.focus = 0
    this.level = hand.level
    this.submitted = -1
    this.folded = false
    this.remaining = -1
    this.root.removeAttribute('data-folded')
    const rank = augments[hand.choices[0]].rank
    this.root.dataset.rank = rank
    const label = tx(l, '奶蛙強化', 'Augment', '奶蛙强化')
    this.root.innerHTML = `
      <button data-fold-hand aria-expanded="true">
        <b>${tr(l, ranks[rank])}<span> · ${label}</span></b><span>Lv.${hand.level}</span>
        <kbd></kbd><time></time>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>
      </button>
      <div class="ma-options">${hand.choices
        .map((id, i) => {
          const card = augments[id]
          const title = tr(l, card.name),
            text = tr(l, card.desc)
          return `<button data-augment="${i}" data-card="${id}" aria-keyshortcuts="${i + 1}" title="${title} · ${text}" aria-label="${title} · ${text}">
          <kbd>${i + 1}</kbd>${sigil(id)}<b>${title}</b><span>${text}</span><small>${tr(l, quick[id])}</small></button>`
        })
        .join('')}</div>`
    this.buttons = [...this.root.querySelectorAll<HTMLButtonElement>('[data-augment]')]
    this.clock = this.root.querySelector('time')!
    this.paint()
  }
  private paint() {
    const head = this.root.querySelector<HTMLButtonElement>('[data-fold-hand]')
    if (!head) return
    const pad = this.layout && glyphs(this.layout)
    head.setAttribute('aria-expanded', String(!this.folded))
    const solo = this.layout && single(this.layout)
    head.querySelector('kbd')!.textContent = !pad
      ? ''
      : this.folded
        ? solo
          ? (this.layout === 'right' ? 'ZR' : 'ZL') + ' + ← →'
          : '← →'
        : '← → ' + pad.ok
    this.root.toggleAttribute('data-folded', this.folded)
    this.buttons.forEach((btn, i) => {
      btn.toggleAttribute('data-pointed', !!pad && this.focus === i)
      btn.disabled = this.submitted >= 0
    })
  }
  update(signalsOpen: boolean) {
    const f = this.b.frame()
    const hand = this.b.me().offer
    // A signal temporarily takes the tray. Keep the card focus, folded state
    // and server deadline so closing the wheel restores the same offer.
    const show = !!hand && !signalsOpen && f.winner === null && !this.b.blocked()
    if (this.root.hidden === show) this.root.hidden = !show
    if (!hand) {
      this.key = ''
      this.level = 0
      return
    }
    if (!show) return
    const key = hand.level + ':' + hand.choices.join()
    if (key !== this.key) {
      this.key = key
      this.show(hand)
    }
    if (this.submitted >= 0 && f.time - this.submitted >= 1.5) {
      this.submitted = -1
      this.paint()
    }
    const left = Math.max(0, hand.until - f.time)
    if (this.remaining === Math.ceil(left)) return
    this.remaining = Math.ceil(left)
    this.clock!.textContent = this.remaining + 's'
    this.root.style.setProperty('--left-time', Math.min(1, this.remaining / CHOICE_SECONDS) * 100 + '%')
    this.root.toggleAttribute('data-urgent', this.remaining <= 4)
  }
  private choose(slot: number) {
    if (
      this.root.hidden ||
      this.b.blocked() ||
      this.submitted >= 0 ||
      this.b.me().offer?.level !== this.level ||
      (slot !== 0 && slot !== 1 && slot !== 2)
    )
      return
    this.submitted = this.b.frame().time
    this.b.send({ action: { type: 'augment', level: this.level, slot } })
    this.b.sound('click')
    this.paint()
  }
  activate(data: DOMStringMap) {
    if (data.augment !== undefined) this.choose(Number(data.augment))
    else if (data.foldHand !== undefined) {
      this.folded = !this.folded
      this.paint()
    }
  }
  keydown(e: KeyboardEvent) {
    if (
      this.root.hidden ||
      this.b.blocked() ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.isComposing ||
      !(e.key === '1' || e.key === '2' || e.key === '3')
    )
      return false
    if (!e.repeat) this.choose(Number(e.key) - 1)
    return true
  }
  pad(pad: PadFrame | null) {
    if (this.layout !== pad?.layout) {
      this.layout = pad?.layout
      this.paint()
    }
    if (!pad || this.root.hidden || this.b.blocked()) return false
    const keys = menuKeys(pad.layout)
    const solo = single(pad.layout)
    // With two sticks, leave movement and combat available throughout the hand.
    // A sideways Joy-Con uses Z + stick to reopen without stealing a walk.
    const horizontal = solo || pad.held.has(14) || pad.held.has(15)
    const move = !horizontal ? 0 : pad.direction === 'right' ? 1 : pad.direction === 'left' ? -1 : 0
    if (this.folded) {
      if (!move || (solo && !pad.held.has(7))) return false
      this.folded = false
    } else if (pad.pressed.has(keys.back)) {
      this.folded = true
      this.paint()
      return solo || 'draft'
    }
    if (move) {
      this.focus = (this.focus + move + 3) % 3
      this.paint()
    }
    if (pad.pressed.has(keys.ok)) this.choose(this.focus)
    return solo || 'draft'
  }
}
