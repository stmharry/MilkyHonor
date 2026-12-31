import { soloAI, saveSoloAI } from './solo-ai.ts'
import { picker, isPicker } from './fields.ts'
import { masteryLevel } from '../career.ts'
import { tr, tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import type { Meta } from '../meta/index.ts'
import { prefs } from '../prefs.ts'
import { aramRoster, changeAram, dealAram, type AramDeck } from '../sim/aram.ts'
import { heroes } from '../sim/heroes.ts'
import { items } from '../sim/items.ts'
import {
  LANES,
  SPELLS,
  type Difficulty,
  type HeroId,
  type Options,
  type PickConfig,
  type Spell,
} from '../sim/types.ts'
import type { Showcase } from '../view/showcase.ts'
import { skills } from './dialog.ts'
import { icon } from './icons.ts'
import { masteryCrest } from './mastery.ts'
import { modes, portrait, roles, spells } from './words.ts'
import './aram-draft.css'
import './draft-mastery.css'

interface Actions {
  exit: () => void
  play: (options: Options) => void
  click: () => void
  voice: (hero: HeroId) => void
}

const seat = LANES.indexOf('mid')
const die = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="12" cy="12" r="1.6"/>
    <circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/>
  </g>
</svg>`

export class AramDraft {
  private el = document.createElement('section')
  private seed: number
  private decks: [AramDeck, AramDeck]
  private spell: Spell
  private level: Difficulty
  private help?: HTMLDialogElement
  private editing = false

  constructor(
    host: HTMLElement,
    private meta: Meta,
    private stage: Showcase,
    private options: Options,
    private actions: Actions,
  ) {
    this.spell = options.players[0].spell
    this.level = options.difficulty ?? prefs.difficulty
    this.seed = options.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]
    let state = this.seed
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
    this.decks = [dealAram(random), dealAram(random)]
    // Two teammates roll once before the player sees the shared bench.
    const allies = this.decks[0]
    for (const slot of [0, 2]) changeAram(allies, slot, allies.hands[slot])

    this.el.className = 'aram-draft'
    this.el.addEventListener('click', this.click)
    this.el.addEventListener('change', this.change)
    window.addEventListener('keydown', this.key)
    host.append(this.el)
    this.draw()
    actions.voice(this.hero)
  }

  dispose() {
    window.removeEventListener('keydown', this.key)
    this.el.removeEventListener('click', this.click)
    this.el.removeEventListener('change', this.change)
    this.help?.close()
    if (this.editing) this.meta.dispose()
    this.el.remove()
    this.stage.hide()
  }

  private get hero() {
    return this.decks[0].hands[seat]
  }

  private start() {
    const player: PickConfig = {
      name: this.options.players[0].name,
      hero: this.hero,
      lane: 'mid',
      team: 0,
      bot: false,
      spell: this.spell,
      ...this.meta.loadout(this.hero, 'aram'),
    }
    this.actions.play({
      mode: 'aram',
      seed: this.seed,
      difficulty: this.level,
      ranked: false,
      players: aramRoster(this.decks, [player]),
    })
  }

  private key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.repeat || document.querySelector('dialog[open]'))
      return
    e.preventDefault()
    this.actions.exit()
  }

  private change = (e: Event) => {
    const field = e.target
    if (!isPicker(field)) return
    if (field.name === 'difficulty') this.level = saveSoloAI(field)
    if (field.name !== 'spell') return
    this.spell = field.value as Spell
    this.el.querySelector('.aram-spell svg')!.outerHTML = icon(this.spell)
  }

  private click = (e: MouseEvent) => {
    const button = e.target instanceof Element ? e.target.closest('button') : null
    if (!button || button.disabled) return
    this.actions.click()
    const data = button.dataset
    if ('aramBack' in data) return this.actions.exit()
    if ('aramStart' in data) return this.start()
    if ('aramSkills' in data) {
      this.help = skills(this.hero, button, this.decks[0].bench)
      return
    }
    if ('quickOpen' in data) {
      this.editing = true
      return this.meta.quickLook(this.hero, () => {
        this.editing = false
        this.stage.show(this.hero, this.meta.loadout(this.hero, 'aram'))
        button.focus({ preventScroll: true })
      })
    }
    if ('aramPrep' in data) {
      this.editing = true
      this.meta.open(
        'prep',
        this.hero,
        () => {
          this.editing = false
          this.draw()
          this.el.querySelector<HTMLButtonElement>('[data-aram-prep]')?.focus()
        },
        'aram',
      )
      return
    }
    const target = data.aramBench as HeroId | undefined
    if (!target && !('aramReroll' in data)) return
    const previous = this.hero
    const next = changeAram(this.decks[0], seat, previous, target)
    if (!next) return
    this.draw()
    this.actions.voice(next)
    if (e.detail === 0) {
      const focus =
        !target && this.decks[0].dice[seat] ? '[data-aram-reroll]' : `[data-aram-bench="${previous}"]`
      this.el.querySelector<HTMLButtonElement>(focus)?.focus()
    }
  }

  private card(id: HeroId, bench: boolean) {
    const hero = heroes[id]
    const name = tr(prefs.lang, hero.name)
    const label = name + ' · ' + tr(prefs.lang, roles[hero.role])
    // The first distinctive word fits a single line on a 480 px phone.
    const brief = prefs.lang === 'en' ? name.replace(/^Milky? /, '').split(' ')[0] : name.slice(0, 3)
    const tag = bench ? 'button' : 'div'
    return `<${tag} class="aram-card" ${bench ? `data-aram-bench="${id}" aria-label="${label}"` : `data-aram-ally="${id}"`}
        style="--aura:${hero.color}" title="${label}">
      <img src="${portrait(id)}" alt=""><span><i>${name}</i><i>${brief}</i></span>
    </${tag}>`
  }

  private draw() {
    const l = prefs.lang
    const t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
    const { hands, bench, dice } = this.decks[0]
    const id = this.hero
    const hero = heroes[id]
    const level = masteryLevel(account.career.mastery[id] ?? 0)
    const look = this.meta.loadout(id, 'aram')
    const rolls = dice[seat]
    const spell = t('召喚師技能', 'Summoner spell', '召唤师技能')
    const prep = t('備戰', 'Loadout', '备战')
    this.el.innerHTML = `
      <header class="aram-top">
        <button class="ui-btn ui-btn--ghost" data-aram-back aria-label="${t('返回大廳', 'Back to home', '返回大厅')}">${icon('back')}</button>
        <h1>${tr(l, modes.aram)}</h1>
        <b>5v5</b>
        ${soloAI(this.level)}
      </header>
      <section class="aram-hand" data-aram-hero="${id}">
        <div class="aram-title">
          <div aria-live="polite">
            <h2>${tr(l, hero.name)}</h2>
            <span>${tr(l, roles[hero.role])}<span data-draft-mastery="${id}">${masteryCrest(l, level)}</span></span>
          </div>
        </div>
        <button class="ui-btn ui-btn--secondary" data-aram-reroll ${rolls ? '' : 'disabled'}>
          ${die}${t('重抽', 'Reroll')}<b>${rolls} / 2</b>
        </button>
      </section>
      <section class="aram-board">
        <h3>${icon('room')}${t('電腦隊友', 'AI teammates', '电脑队友')}</h3>
        <div class="aram-row">
          ${hands
            .filter((_, i) => i !== seat)
            .map((ally) => this.card(ally, false))
            .join('')}
        </div>
        <h3>${icon('gallery')}${t('共享候補', 'Shared bench', '共享候补')}
          <small>${t('點選即可免費交換', 'Tap to swap for free', '点选即可免费交换')}</small>
        </h3>
        <div class="aram-row">
          ${bench.map((pick) => this.card(pick, true)).join('')}
          ${`<div class="aram-empty" aria-hidden="true">${die}</div>`.repeat(rolls)}
        </div>
        <div class="aram-rules">
          <b>${icon('tower')}${t('每隊 2 座塔', '2 towers per team', '每队 2 座塔')}
            ${icon('heal')}${t('4 座治療祭壇', '4 healing shrines', '4 座治疗祭坛')}</b>
          <p>${t('無法回城，泉水不提供額外回復。', 'No recall or bonus healing at the fountain.', '无法回城，泉水不提供额外回复。')}</p>
          <p>${t('僅能在離開基地前或陣亡時購買裝備。', 'Buy before leaving base or while dead.', '仅能在离开基地前或阵亡时购买装备。')}</p>
        </div>
      </section>
      <footer class="aram-bottom">
        <button class="ui-btn ui-btn--secondary" data-aram-skills aria-haspopup="dialog">${icon('info')}${t('技能', 'Skills')}</button>
        <button class="ui-btn ui-btn--secondary" data-aram-prep>
          ${icon('bag')}${prep}
          <span>${look.build.map((key) => `<i title="${tr(l, items[key].name)}">${icon('item-' + key)}</i>`).join('')}</span>
        </button>
        <button class="ui-btn ui-btn--secondary" data-quick-open aria-haspopup="dialog">${icon('wardrobe')}${t('造型', 'Looks')}</button>
        <label class="aram-spell">${icon(this.spell)}
          ${picker(
            spell,
            'name="spell"',
            SPELLS.map((value) => ({ value, label: tr(l, spells[value]), mark: icon(value, 26) })),
            this.spell,
          )}
        </label>
        <button class="ui-btn ui-btn--hero" data-aram-start>${t('開始戰鬥', 'Fight', '开始战斗')}${icon('right')}</button>
      </footer>`
    this.stage.show(id, look)
    this.stage.reframe()
  }
}
