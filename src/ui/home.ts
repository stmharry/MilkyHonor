import { picker, isPicker } from './fields.ts'
import { tr, tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { milestone, pool, version } from '../release.ts'
import { items } from '../sim/items.ts'
import { heroes } from '../sim/heroes.ts'
import { LANES, type HeroId, type Lane, type Mode, type Options, type PickConfig } from '../sim/types.ts'
import type { Showcase } from '../view/showcase.ts'
import type { Sound } from '../view/audio.ts'
import type { Surface } from '../view/surface.ts'
import type { Meta } from '../meta/index.ts'
import { armed, boostTaps } from './boost.ts'
import { icon } from './icons.ts'
import { roster } from './roster.ts'
import {
  difficulty,
  difficultyBonus,
  difficultyDetails,
  lanes,
  modes,
  portrait,
  roles,
  spells,
} from './words.ts'
import { chooseSpell, help, skills } from './dialog.ts'
import { settings } from './settings.ts'
import './home.css'

const flower = `<svg class="flower" viewBox="-50 -50 100 100" fill="currentColor" aria-hidden="true">
  <path d="M0-49C-2-18-16-3-47 0-16 3-2 17 0 49 2 17 16 3 47 0 16-3 2-18 0-49Z"/>
  <path d="M0-34 34 0 0 34-34 0Z" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle r="5" fill="#fffce0"/></svg>`
const die = `<svg viewBox="0 0 32 32" aria-hidden="true">
  <g transform="rotate(-15 16 16)">
    <rect x="4" y="5" width="24" height="25" rx="5" fill="#bc863e"/>
    <rect x="4" y="3" width="24" height="24" rx="5" fill="currentColor"/>
    <g fill="#19394a">
      <circle cx="10" cy="9" r="2"/><circle cx="22" cy="9" r="2"/>
      <circle cx="16" cy="15" r="2.4"/>
      <circle cx="10" cy="21" r="2"/><circle cx="22" cy="21" r="2"/>
    </g>
  </g></svg>`
type Hooks = {
  play: (o: Options) => void
  rooms: () => void
  spectate: () => void
  meta: (name: 'rank' | 'prep' | 'wardrobe' | 'backup') => void
  draft: () => void
}
export class Home {
  lane: Lane = 'clash'
  offline = false
  private scroll = 0
  constructor(
    private host: HTMLElement,
    private surface: Surface,
    private stage: Showcase,
    private sound: Sound,
    private profile: Meta,
    private hooks: Hooks,
  ) {
    if (!pool.includes(prefs.hero)) prefs.hero = 'frog'
    if (milestone < 2) prefs.mode = 'duel'
    this.lane = heroes[prefs.hero].lanes[0]
    const tapBrand = boostTaps('home')
    host.addEventListener('pointerdown', (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('.brand')) return
      e.preventDefault()
      const enabled = tapBrand(e)
      if (enabled !== undefined) host.querySelector('.release i')?.classList.toggle('is-armed', enabled)
    })
    host.addEventListener('click', (e) => {
      if (!(e.target instanceof Element)) return
      const button = e.target.closest('button')
      if (!button || button.disabled) return
      const d = button.dataset
      this.sound.effects.play('click')
      if (d.pick) this.select(d.pick as HeroId)
      else if (d.mode) {
        prefs.mode = d.mode as Mode
        this.draw()
      } else if (d.lang) {
        prefs.lang = d.lang as 'tw' | 'cn' | 'en'
        this.draw()
      } else if (d.step) this.offset(Number(d.step))
      else if (d.meta) this.hooks.meta(d.meta as 'rank' | 'prep' | 'wardrobe' | 'backup')
      else
        switch (d.act) {
          case 'play':
            this.hooks.play(this.options())
            break
          case 'sound':
            this.sound.toggle()
            this.draw()
            break
          case 'help':
            help()
            break
          case 'roster':
            roster((id, lane) => this.select(id, lane))
            break
          case 'skills':
            this.stage.salute()
            skills(prefs.hero)
            break
          case 'spell':
            chooseSpell(() => this.draw())
            break
          case 'settings':
            settings(this.surface, this.sound).addEventListener('close', () => {
              if (!this.host.hidden) this.draw()
            })
            break
          case 'spectate':
            this.hooks.spectate()
            break
          case 'rooms':
            this.hooks.rooms()
            break
          case 'draft':
            this.hooks.draft()
            break
        }
      savePrefs()
    })
    host.addEventListener('change', (e) => {
      const select = e.target
      if (!isPicker(select)) return
      if (select.name === 'lane') {
        if (this.lane === 'jungle' && select.value !== 'jungle' && prefs.spell === 'smite')
          prefs.spell = 'flash'
        this.lane = select.value as Lane
        if (this.lane === 'jungle') prefs.spell = 'smite'
        this.draw()
      }
      if (select.name === 'difficulty') {
        prefs.difficulty = select.value as typeof prefs.difficulty
        this.updateDifficulty()
      }
      savePrefs()
    })
    window.addEventListener('keydown', (e) => {
      if (
        document.querySelector('dialog[open]') ||
        this.host.hidden ||
        isPicker(e.target) ||
        e.target instanceof HTMLInputElement ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        this.offset(e.key === 'ArrowLeft' ? -1 : 1)
        e.preventDefault()
      }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement) && !e.repeat)
        this.hooks.play(this.options())
    })
  }
  private updateDifficulty() {
    const select = this.host.querySelector<HTMLButtonElement>('[name="difficulty"]')!
    const bonus = this.host.querySelector<HTMLElement>('[data-difficulty-bonus]')!
    const details = difficultyDetails(prefs.lang, prefs.difficulty)
    select.title = details
    select.setAttribute('aria-description', details)
    bonus.title = details
    bonus.textContent =
      prefs.difficulty === 'normal' ? '100%' : difficultyBonus(prefs.lang, prefs.difficulty)
  }
  options(): Options {
    const player: PickConfig = {
      hero: prefs.hero,
      team: 0,
      name: prefs.name,
      lane: prefs.mode === 'classic' ? this.lane : 'mid',
      spell: prefs.spell,
      ...(milestone >= 4 ? this.profile.loadout(prefs.hero, prefs.mode) : {}),
    }
    return {
      mode: prefs.mode,
      players: [player],
      difficulty: prefs.difficulty,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
      pool: [...pool],
    }
  }
  private offset(n: number) {
    this.select(pool[(pool.indexOf(prefs.hero) + pool.length + n) % pool.length])
  }
  select(id: HeroId, lane?: Lane) {
    this.sound.heroes.select(id)
    if (prefs.hero === id && (!lane || lane === this.lane)) {
      this.stage.salute()
      return
    }
    prefs.hero = id
    const previous = this.lane
    this.lane = lane ?? heroes[id].lanes[0]
    if (prefs.mode !== 'aram' && previous === 'jungle' && this.lane !== 'jungle' && prefs.spell === 'smite')
      prefs.spell = 'flash'
    if (prefs.mode === 'classic' && this.lane === 'jungle') prefs.spell = 'smite'
    savePrefs()
    this.draw()
  }
  status() {
    const el = this.host.querySelector('.release')
    if (!el) return
    const l = prefs.lang
    el.innerHTML = `<i class="${this.offline ? 'ready' : ''}"></i>${this.offline ? tx(l, '可離線遊玩', 'Offline ready', '可离线游玩') + ' · ' : ''}v${version}`
    el.querySelector('i')?.classList.toggle('is-armed', armed())
  }
  draw() {
    const p = prefs,
      l = p.lang,
      id = p.hero,
      h = heroes[id]
    const t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
    this.profile.lang = l
    document.documentElement.lang = l === 'tw' ? 'zh-Hant' : l === 'cn' ? 'zh-Hans' : 'en'
    document.body.dataset.page = 'home'
    this.host.hidden = false
    const old = this.host.querySelector('.scrollcast')
    if (old) this.scroll = old.scrollLeft
    const round = (act: string, svg: string, label: string) =>
      `<button class="round" data-act="${act}" title="${label}" aria-label="${label}">${icon(svg)}</button>`
    const roll = t('擲骰選角', 'Roll a hero', '掷骰选角')
    const aramInfo = t(
      '隨機抽取英雄，十人齊聚中路。',
      'Random heroes. All ten players fight in mid.',
      '随机抽取英雄，十人齐聚中路。',
    )
    const mode = (m: Mode) => `<button data-mode="${m}" aria-pressed="${p.mode === m}" class="mode ${m}"
      ${m === 'aram' ? `title="${aramInfo}" aria-description="${aramInfo}"` : ''}>
      <span class="vista"></span>
      <span class="label">
        <b>${m === 'aram' ? die : icon(m)}${m === 'duel' ? '1v1' : '5v5'}</b>
        <strong>${tr(l, modes[m])}</strong>
      </span>
      <i>${icon('check', 16)}</i></button>`
    const portraitList = pool
      .map(
        (
          pid,
        ) => `<button data-pick="${pid}" aria-label="${tr(l, heroes[pid].name)}" aria-pressed="${id === pid}" title="${tr(l, heroes[pid].name)}">
      <span style="--team:${heroes[pid].color}"><img draggable="false" src="${portrait(pid)}" alt=""></span></button>`,
      )
      .join('')
    this.host.innerHTML = `
      <div class="horizon"></div>
      <header class="brand" aria-label="奶蛙榮耀 · Honor of Milky">
        <div class="sun">${flower}</div>
        <h1 data-copy="${l === 'cn' ? '奶蛙荣耀' : '奶蛙榮耀'}">${l === 'cn' ? '奶蛙荣耀' : '奶蛙榮耀'}</h1>
        <span>Honor of Milky</span>
      </header>
      <nav class="utility">
        ${milestone >= 4 ? `<button class="funds" data-meta="wardrobe">${icon('coin', 21)} ${this.profile.coins}</button>` : ''}
        <div class="locales" aria-label="Language">${(['tw', 'en', 'cn'] as const).map((k, i) => `<button data-lang="${k}" aria-pressed="${l === k}">${['繁', 'EN', '简'][i]}</button>`).join('')}</div>
        ${round('sound', p.muted ? 'mute' : 'sound', t('音效', 'Sound'))}
        ${round('help', 'help', t('戰場指南', 'Field guide', '战场指南'))}
        ${round('settings', 'settings', t('設定', 'Settings', '设置'))}
      </nav>
      <section class="hero-copy">
        <div class="epithet">${flower}${tr(l, h.title)}</div>
        <h2 class="${id === 'sigma' ? 'wide-name' : ''}">${tr(l, h.name)}</h2>
        <div class="hero-role">${icon(h.lanes[0], 18)} ${h.lanes.map((r) => tr(l, lanes[r])).join(' / ')}<i></i>${tr(l, roles[h.role])}</div>
        <div class="moves"><button data-act="skills" aria-label="${t('查看技能', 'View abilities', '查看技能')}">${[h.passive, ...h.skills].map((s, i) => `<span class="medallion" title="${tr(l, s.name)}">${icon(id + '-' + (i ? i - 1 : 'p'), 50)}</span>`).join('')}</button></div>
        <button data-meta="prep" class="hero-build" aria-label="${t('編輯出裝', 'Edit build', '编辑出装')}">
          ${this.profile
            .loadout(id, p.mode)
            .build.map(
              (k) =>
                `<span data-plan="${k}" title="${tr(l, items[k].name)}">${icon('item-' + k, 24)}</span>`,
            )
            .join('')}${icon('right', 17)}
        </button>
      </section>
      <section class="cast" aria-label="${t('英雄', 'Heroes')}">
        <button class="gallery" data-act="roster" title="${t('全部英雄', 'All heroes')}" aria-label="${t('全部英雄', 'All heroes')}">${icon('gallery')}</button>
        <button data-step="-1"  aria-label="${t('上一位', 'Previous')}">${icon('left')}</button>
        <div class="scrollcast">${portraitList}</div>
        <button data-step="1" aria-label="${t('下一位', 'Next')}">${icon('right')}</button>
      </section>
      <section class="playbook ${milestone === 1 ? 'one' : 'trio'}">
        <div class="mode-heading">${flower}${t('選擇模式', 'Game mode', '选择模式')}${flower}</div>
        ${milestone >= 2 ? mode('classic') + mode('aram') : ''}${mode('duel')}
        <div class="rules">
          <div class="rule-controls">
            <button data-act="spell" title="${t('召喚師技能', 'Summoner spell', '召唤师技能')}">${icon(p.spell, 33)}<span>${tr(l, spells[p.spell])}</span></button>
            ${
              p.mode === 'classic'
                ? `<label>${icon(this.lane, 19)}${picker(
                    t('分路', 'Lane'),
                    'name="lane"',
                    LANES.map((value) => ({ value, label: tr(l, lanes[value]), mark: icon(value, 24) })),
                    this.lane,
                  )}</label>`
                : ''
            }
            ${p.mode === 'aram' ? `<span class="all-mid">${icon('mid', 19)}${t('全員中路', 'All mid', '全员中路')}</span>` : ''}
            <label><em>AI</em>${picker(
              t('難度', 'Difficulty', '难度'),
              'name="difficulty"',
              Object.entries(difficulty).map(([value, v]) => ({ value, label: tr(l, v) })),
              p.difficulty,
            )}</label>
          </div>
          <div class="rule-stats"><span class="stat-label">${t('屬性倍率', 'Stat scaling', '属性倍率')}</span><span data-difficulty-bonus role="status"></span></div>
        </div>
        ${milestone >= 4 ? `<div class="battle-nav"><button data-act="draft">${icon('ranked', 25)}${t('排位賽', 'Ranked', '排位赛')}</button>${milestone >= 5 ? `<button data-act="rooms">${icon('room', 25)}${t('多人房間', 'Rooms', '多人房间')}</button><button data-act="spectate" title="${t('觀戰 · 導播', 'Watch a broadcast', '观战 · 导播')}">${icon('eye', 25)}${t('觀戰', 'Watch', '观战')}</button>` : ''}</div>` : ''}
        <button class="launch" data-act="play"><span>${flower}${p.mode === 'aram' ? roll : t('開始對戰', 'Play now', '开始对战')}${flower}</span></button>
      </section>
      ${milestone >= 4 ? `<nav class="tools">${(['rank', 'prep', 'wardrobe', 'backup'] as const).map((k, i) => `<button data-meta="${k}">${icon(['ranked', 'bag', 'wardrobe', 'save'][i], 23)}<span>${[this.profile.rank(), t('備戰', 'Loadout', '备战'), t('造型', 'Looks'), t('存檔', 'Save', '存档')][i]}</span></button>`).join('')}</nav>` : ''}
      <div class="release"></div>
    `
    this.updateDifficulty()
    this.status()
    // Keep a touch on inert text from being retargeted to Play by WebKit.
    this.host.querySelector('.release')!.addEventListener(
      'touchstart',
      (event) => {
        event.preventDefault()
      },
      { passive: false },
    )
    const rail = this.host.querySelector<HTMLElement>('.scrollcast')!
    rail.scrollLeft = this.scroll
    let snapTimer = 0
    rail.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
        // Let fine vertical wheel deltas accumulate between portrait stops.
        // Horizontal swipes and trackpad scrolls already do this natively.
        if (snapTimer || getComputedStyle(rail).scrollSnapType !== 'none') {
          rail.style.scrollSnapType = 'none'
          clearTimeout(snapTimer)
          snapTimer = window.setTimeout(() => {
            rail.style.removeProperty('scroll-snap-type')
            snapTimer = 0
          }, 100)
        }
        rail.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 25 : 1)
        e.preventDefault()
      },
      { passive: false },
    )
    const selected = rail.querySelector<HTMLElement>('[aria-pressed="true"]')!
    if (
      selected.offsetLeft < rail.scrollLeft + 2 ||
      selected.offsetLeft + selected.offsetWidth > rail.scrollLeft + rail.clientWidth - 2
    )
      rail.scrollLeft = selected.offsetLeft - (rail.clientWidth - selected.offsetWidth) / 2
    this.stage.show(id, milestone >= 4 ? this.profile.loadout(id) : {})
  }
}
