import { soloAI, saveSoloAI } from './solo-ai.ts'
import { picker, isPicker, type Choice } from './fields.ts'
import { tx, tr } from '../i18n.ts'
import { draftBans, matchSeats, rankPicks } from '../meta/draft.ts'
import type { Meta } from '../meta/index.ts'
import { lookNames } from '../meta/panels.ts'
import { prefs } from '../prefs.ts'
import { heroes } from '../sim/heroes.ts'
import { items } from '../sim/items.ts'
import {
  ACCESSORIES,
  HERO_IDS,
  LANES,
  SKINS,
  SPELLS,
  type Accessory,
  type HeroId,
  type Lane,
  type Look,
  type Options,
  type PickConfig,
  type Skin,
  type Spell,
  type Team,
} from '../sim/types.ts'
import type { Showcase } from '../view/showcase.ts'
import { popups, skills } from './dialog.ts'
import { icon } from './icons.ts'
import { heroGrid, laneFilters, type Filter } from './roster.ts'
import { lanes, portrait, roles, spells } from './words.ts'
import './draft.css'

type Phase = 'ban' | 'pick' | 'ready'
interface Actions {
  exit: () => void
  play: (o: Options) => void
  click: () => void
  voice?: (id: HeroId) => void
}

export class Draft {
  private el = document.createElement('section')
  private seed = crypto.getRandomValues(new Uint32Array(1))[0]
  private phase: Phase = 'ban'
  private selected?: HeroId
  private lane: Lane
  private banned: HeroId[] = []
  private filter: Filter = 'all'
  private spell: Spell
  private look: Look = {}
  private t = (tw: string, en: string, cn = tw) => tx(prefs.lang, tw, en, cn)

  constructor(
    host: HTMLElement,
    private meta: Meta,
    private stage: Showcase,
    lane: Lane,
    private actions: Actions,
  ) {
    this.lane = lane
    this.spell = lane === 'jungle' ? 'smite' : prefs.spell
    this.el.className = 'bp'
    this.el.addEventListener('click', this.click)
    this.el.addEventListener('change', this.change)
    window.addEventListener('keydown', this.key)
    host.append(this.el)
    this.draw()
  }
  dispose() {
    window.removeEventListener('keydown', this.key)
    this.el.remove()
  }

  private key = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.key !== 'Escape' || popups.open || document.querySelector('dialog[open]'))
      return
    e.preventDefault()
    if (this.phase === 'ready') {
      this.phase = 'pick'
      this.draw()
    } else this.actions.exit()
  }

  private canPlay(id: HeroId, lane: Lane) {
    return !!matchSeats(this.seed, this.banned, id, lane)
  }
  private select(id: HeroId, preferred?: Lane) {
    const hero = heroes[id]
    const lane =
      preferred && this.canPlay(id, preferred) ? preferred : hero.lanes.find((l) => this.canPlay(id, l))
    if (!lane) return
    if (this.lane === 'jungle' && lane !== 'jungle' && this.spell === 'smite') this.spell = 'flash'
    this.lane = lane
    if (lane === 'jungle') this.spell = 'smite'
    if (this.selected !== id) {
      const { skin, accessory } = this.meta.loadout(id)
      this.look = { skin, accessory }
    }
    this.selected = id
  }
  private player(): PickConfig {
    const id = this.selected!
    return {
      hero: id,
      team: 0,
      lane: this.lane,
      name: prefs.name,
      spell: this.spell,
      ...this.meta.loadout(id, 'classic', this.lane),
      ...this.look,
    }
  }
  private get lineup() {
    return rankPicks(this.seed, this.banned, this.player())
  }

  private change = (e: Event) => {
    const target = e.target
    if (!isPicker(target)) return
    if (target.name === 'difficulty') {
      saveSoloAI(target)
      return
    }
    if (target.name === 'spell') this.spell = target.value as Spell
    if (target.name === 'skin') this.look.skin = target.value as Skin
    if (target.name === 'accessory')
      this.look.accessory = target.value === 'none' ? undefined : (target.value as Accessory)
    this.draw()
  }
  private click = (e: MouseEvent) => {
    const btn = e.target instanceof Element ? e.target.closest('button') : null
    if (!btn || btn.disabled) return
    const d = btn.dataset
    this.actions.click()
    if (d.exit) return this.actions.exit()
    if (d.help) {
      skills(this.selected ?? prefs.hero)
      return
    }
    if (d.edit && this.selected) return this.meta.open('prep', this.selected, () => this.draw())
    if (d.switch) {
      this.phase = 'pick'
      this.filter = 'all'
    }
    if (d.filter) {
      const filter = (this.filter = d.filter as Filter)
      if (filter !== 'all' && this.phase === 'pick') {
        const choice =
          this.selected && this.canPlay(this.selected, filter)
            ? this.selected
            : HERO_IDS.find((id) => this.canPlay(id, filter))
        if (choice) this.select(choice, filter)
      }
    }
    if (d.card) {
      const id = d.card as HeroId
      if (this.phase === 'ban') this.selected = id
      else if (this.phase === 'pick') {
        this.select(id, this.filter === 'all' ? this.lane : this.filter)
        if (this.selected === id) this.actions.voice?.(id)
      }
    }
    if (d.confirm && this.selected) {
      if (this.phase === 'ban') {
        this.banned = draftBans(this.seed, this.selected, prefs.hero)
        this.filter = 'all'
        this.phase = 'pick'
        const preferred = this.canPlay(prefs.hero, this.lane)
          ? prefs.hero
          : HERO_IDS.find((id) => this.canPlay(id, this.lane))!
        this.select(preferred, this.lane)
      } else if (this.phase === 'pick') {
        this.phase = 'ready'
      } else {
        return this.actions.play({
          mode: 'classic',
          seed: this.seed,
          ranked: true,
          banned: this.banned,
          players: this.lineup,
          difficulty: prefs.difficulty,
        })
      }
    }
    this.draw()
  }

  private teams() {
    const l = prefs.lang,
      t = this.t,
      players = this.lineup
    const side = (team: Team) => `<div class="bp-side bp-side-${team}">
      <h3>${team ? t('紅隊', 'Red', '红队') : t('藍隊', 'Blue', '蓝队')}<span>5 / 5</span></h3>
      ${LANES.map((lane) => {
        const p = players.find((p) => p.lane === lane && p.team === team)!
        return `<div class="bp-seat" data-hero="${p.hero}" ${!p.bot ? 'aria-current="true"' : ''}>
          <img alt="" src="${portrait(p.hero)}">
          <div><strong>${tr(l, heroes[p.hero].name)}</strong><small>${icon(lane, 16)} ${tr(l, lanes[lane])} · ${p.bot ? 'AI' : t('你', 'You')}</small></div>
          ${icon(p.spell, 24)}
        </div>`
      }).join('')}
    </div>`
    const owned = this.meta.owned
    const look = this.look
    const gear = (label: string, name: string, glyph: string, options: Choice[], value: string) =>
      `<label title="${label}">${icon(glyph, 22)}${picker(label, `name="${name}"`, options, value)}</label>`
    return `<div class="bp-teams">${side(0)}${side(1)}</div>
      <div class="bp-ready">
        ${gear(
          t('召喚師技能', 'Summoner spell', '召唤师技能'),
          'spell',
          this.spell,
          SPELLS.map((value) => ({ value, label: tr(l, spells[value]), mark: icon(value, 26) })),
          this.spell,
        )}
        ${gear(
          t('造型', 'Skin'),
          'skin',
          'wardrobe',
          SKINS.filter((id) => owned.includes(id)).map((value) => ({
            value,
            label: tr(l, lookNames[value]),
          })),
          look.skin ?? 'classic',
        )}
        ${gear(t('配件', 'Accessory'), 'accessory', 'star', [{ value: 'none', label: tr(l, lookNames.none) }, ...ACCESSORIES.filter((id) => owned.includes(id)).map((value) => ({ value, label: tr(l, lookNames[value]) }))], look.accessory ?? 'none')}
      </div>`
  }

  private board() {
    if (this.phase === 'ready') return this.teams()
    const l = prefs.lang
    const reserved =
      this.phase === 'pick' && this.filter !== 'all'
        ? HERO_IDS.filter((id) => !this.banned.includes(id) && !this.canPlay(id, this.filter as Lane))
        : []
    return (
      laneFilters(l, this.filter) +
      `<div class="bp-scroll">${heroGrid(l, this.selected, this.filter, this.banned, [], reserved)}</div>`
    )
  }

  private draw() {
    const l = prefs.lang,
      t = this.t,
      phase = this.phase
    const id = this.selected ?? prefs.hero
    const h = heroes[id]
    const ban = phase === 'ban',
      ready = phase === 'ready'
    const steps = [t('禁用', 'Ban'), t('選角', 'Pick', '选角'), t('整備', 'Prepare', '整备')]
    const action = ban
      ? t('確認禁用', 'Ban hero', '确认禁用')
      : ready
        ? t('進入峽谷', 'Enter canyon', '进入峡谷')
        : t('鎖定英雄', 'Lock in', '锁定英雄')
    const note = ban
      ? t('雙方各禁用一位英雄', 'Each team bans one hero', '双方各禁用一位英雄')
      : t('我走', 'My lane', '我走') + ' · ' + tr(l, lanes[this.lane])
    const back = t('返回大廳', 'Back to home', '返回大厅')
    const detail = t('技能', 'Abilities')
    const plan = this.meta.loadout(id, 'classic', this.lane).build
    const history = this.banned
      .map((k, i) => `<span class="bp-ban-${i}">${icon('lock', 15)}${tr(l, heroes[k].name)}</span>`)
      .join('')
    this.el.dataset.phase = phase
    this.el.innerHTML = `
      <header class="bp-top">
        <button data-exit="1" aria-label="${back}">${icon('back', 23)}</button>
        <strong>${t('排位徵召', 'Ranked draft', '排位征召')}</strong>
        <nav>${steps.map((v, i) => `<span ${phase === ['ban', 'pick', 'ready'][i] ? 'aria-current="step"' : ''}><i>${i + 1}</i>${v}</span>`).join('')}</nav>
        <b>${icon('ranked', 24)}${this.meta.rank()}</b>
        ${soloAI()}
      </header>
      <div class="bp-board">${this.board()}</div>
      <aside class="bp-caption" aria-live="polite">
        <strong>${!this.selected ? t('選擇禁用英雄', 'Choose a ban', '选择禁用英雄') : tr(l, h.name)}</strong>
        <small>${this.selected ? tr(l, h.title) + ' · ' + tr(l, roles[h.role]) : t('本機對戰 · 5v5', 'Offline · 5v5', '本机对战 · 5v5')}</small>
      </aside>
      <button data-help="1" aria-label="${detail}">${icon('info', 25)}</button>
      <footer class="bp-bottom">
        ${
          ready
            ? `<button data-edit="1"><b>${t('出裝', 'Build', '出装')}</b>${plan.map((k) => `<span data-plan="${k}" title="${tr(l, items[k].name)}">${icon('item-' + k, 28)}</span>`).join('')}${icon('right', 16)}</button>
          <button data-switch="1">${t('改選', 'Switch', '改选')}</button>`
            : `<div class="bp-call">${icon(ban ? 'lock' : this.lane, 22)}<strong>${note}</strong></div>
          <div class="bp-bans">${history}</div>`
        }
        <button data-confirm="${phase}" ${this.selected ? '' : 'disabled'}>${action}</button>
      </footer>`
    this.stage.show(id, ban ? this.meta.loadout(id) : this.look)
    this.stage.reframe()
  }
}
