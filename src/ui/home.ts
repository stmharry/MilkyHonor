import { isPicker, picker, showChoice } from './fields.ts'
import type { CheckBuild } from '../build.ts'
import type { InstallOffer } from '../install-offer.ts'
import type { LobbyEntry, RoomSetup } from '../net/api.ts'
import type { QueueMode } from '../net/queue-types.ts'
import { aramActions, battlefield, duelMark, entries, fieldOptions, launchClass, rankContent, rankInfo, startLabel } from './battlefields.ts'
import { observeRooms } from './lobby/discovery.ts'
import { saveSoloAI } from './solo-ai.ts'
import { tr, tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { milestone, pool, version } from '../release.ts'
import { items } from '../sim/items.ts'
import { heroes } from '../sim/heroes.ts'
import { MODES, type HeroId, type Lane, type Mode, type Options, type PickConfig, type Spell } from '../sim/types.ts'
import type { Showcase } from '../view/showcase.ts'
import type { Sound } from '../view/audio.ts'
import type { Surface } from '../view/surface.ts'
import type { Meta } from '../meta/index.ts'
import { account } from '../meta/account.ts'
import { accountBadge } from './account.ts'
import { armed, boostTaps } from './boost.ts'
import { icon } from './icons.ts'
import { roster } from './roster.ts'
import { enableSound, lanes, portrait, roles } from './words.ts'
import { help, skills } from './dialog.ts'
import { settings } from './settings.ts'
import './home.css'
import './portrait-home.css'
import { installBanner, installSettings, startInstall } from './install.ts'

const flower = `<svg class="flower" viewBox="-50 -50 100 100" fill="currentColor" aria-hidden="true">
  <path d="M0-49C-2-18-16-3-47 0-16 3-2 17 0 49 2 17 16 3 47 0 16-3 2-18 0-49Z"/>
  <path d="M0-34 34 0 0 34-34 0Z" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle r="5" fill="#fffce0"/></svg>`
type Hooks = {
  install: InstallOffer
  play: (o: Options) => void
  rooms: (setup?: RoomSetup, entry?: LobbyEntry) => void
  checkBuild: CheckBuild
  spectate: () => void
  meta: (name: 'rank' | 'prep' | 'wardrobe') => void
  draft: () => void
  queue?: (mode: QueueMode, party?: boolean) => void
  resume?: () => void
  onlineStars?: () => { stars: number; protection: number } | undefined
}
export class Home {
  lane: Lane = 'clash'
  offline = false
  private scroll = 0
  private unwatch?: () => void
  private stopAccount?: () => void
  private roomCount = 0
  private activeRanked = false
  private entry?: LobbyEntry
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
    this.lane = prefs.lane ?? heroes[prefs.hero].lanes[0]
    sound.observeActivation(() => this.speaker())
    const updateOffer = () => installBanner(host, hooks.install)
    hooks.install.addEventListener('change', updateOffer)
    document.addEventListener('visibilitychange', updateOffer)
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
        this.choose(d.mode as Mode)
      } else if (d.lang) {
        prefs.lang = d.lang as 'tw' | 'cn' | 'en'
        this.draw()
      } else if (d.step) this.offset(Number(d.step))
      else if ('quickOpen' in d)
        this.profile.quickLook(prefs.hero, () => button.focus({ preventScroll: true }))
      else if (d.meta) this.hooks.meta(d.meta as 'rank' | 'prep' | 'wardrobe')
      else
        switch (d.act) {
          case 'battlefields':
            this.hub()
            break
          case 'home':
            this.draw()
            this.host.querySelector<HTMLElement>('[data-act=battlefields]')?.focus({preventScroll:true})
            break
          case 'create':
            this.hooks.rooms({mode: prefs.mode, lane: this.lane, spell: prefs.spell, difficulty: prefs.difficulty}, this.entry)
            this.entry = undefined
            break
          case 'play':
            this.hooks.play(this.options())
            break
          case 'sound':
            this.sound.toggle(e)
            this.speaker()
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
          case 'install':
            startInstall(this.hooks.install)
            break
          case 'dismiss-install':
            this.hooks.install.dismiss()
            break
          case 'settings': {
            const lang = prefs.lang
            const panel = settings(this.surface, this.sound)
            installSettings(panel, this.hooks.install)
            panel.addEventListener('close', () => {
              if (this.host.hidden) return
              if (prefs.lang === lang) this.speaker()
              else {
                this.draw()
                this.host.querySelector<HTMLElement>('[data-act=settings]')?.focus({ preventScroll: true })
              }
            })
            break
          }
          case 'spectate':
            this.hooks.spectate()
            break
          case 'rooms':
            this.hooks.rooms(undefined, this.entry ?? (this.roomCount ? { address: null } : undefined))
            this.entry = undefined
            break
          case 'draft':
            if (this.activeRanked) break
            if (this.hooks.queue) this.hooks.queue('ranked')
            else this.hooks.draft()
            break
          case 'queue-aram':
            this.hooks.queue?.('aram')
            break
          case 'party-aram':
            this.hooks.queue?.('aram', true)
            break
          case 'resume':
            if (this.activeRanked) this.hooks.resume?.()
            break
        }
      savePrefs()
    })
    host.addEventListener('change', (e) => {
      const select = e.target
      if (!isPicker(select)) return
      if (select.name === 'home-language') {
        prefs.lang = select.value as typeof prefs.lang
        this.draw()
        savePrefs()
        return
      }
      if (select.name === 'duel-hero' || select.name === 'opponent') {
        const hero = pool.find((id) => id === select.value)
        if (select.name === 'duel-hero') {
          if (!hero) return
          this.sound.heroes.select(hero)
          prefs.hero = hero
          prefs.lane = this.lane = heroes[hero].lanes[0]
        } else prefs.duelOpponent = hero
        // Patch only the badge. The shared picker retains pad and keyboard focus.
        select.parentElement!.querySelector('i')!.innerHTML = duelMark(hero)
        savePrefs()
        return
      }
      if (select.name === 'difficulty') {
        saveSoloAI(select)
        return
      }
      if (select.name === 'lane') {
        if (this.lane === 'jungle' && select.value !== 'jungle' && prefs.spell === 'smite')
          prefs.spell = 'flash'
        prefs.lane = this.lane = select.value as Lane
        if (this.lane === 'jungle') prefs.spell = 'smite'
        const spell = this.host.querySelector<HTMLButtonElement>('[name=spell]')!
        showChoice(spell, prefs.spell)
        this.markField(spell)
      }
      if (select.name === 'spell') prefs.spell = select.value as Spell
      this.markField(select)
      savePrefs()
    })
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || document.querySelector('dialog[open]') || this.host.hidden ||
          e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey) return
      if (this.inHub && e.key === 'Escape') {
        e.preventDefault()
        this.host.querySelector<HTMLElement>('[data-back]')?.click()
        return
      }
      if (isPicker(e.target)) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const step = e.key === 'ArrowLeft' ? -1 : 1
        if (this.inHub) {
          const next = MODES[(MODES.indexOf(prefs.mode) + step + MODES.length) % MODES.length]
          this.choose(next)
          this.host.querySelector<HTMLElement>(`[data-mode="${next}"]`)?.focus({preventScroll:true})
        } else this.offset(step)
        e.preventDefault()
      }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement) && !e.repeat) {
        e.preventDefault()
        this.host.querySelector<HTMLElement>(this.inHub ? '[data-act=play]' : '[data-act=battlefields]')?.click()
      }
    })
  }
  get inHub() {
    return document.body.dataset.page === 'battlefields'
  }
  hide() {
    this.stopAccount?.()
    this.stopAccount = undefined
    this.unwatch?.()
    this.unwatch = undefined
    this.roomCount = 0
    this.host.hidden = true
  }
  reconnect(active: boolean): void {
    this.activeRanked = active
    const book = this.host.querySelector('.playbook')
    if (!book || this.host.hidden || !this.hooks.resume) return
    const button = book.querySelector('[data-queue-resume]')
    const ranked = book.querySelector<HTMLButtonElement>('.entry-rank')!
    if (ranked.disabled !== active) {
      this.paintRank(ranked, rankInfo(this.hooks.onlineStars?.(), active))
      if (active && document.activeElement === ranked) ranked.blur()
    }
    if (active && !button) {
      const label = tx(prefs.lang, '重連進行中的排位賽', 'Rejoin ranked match', '重连进行中的排位赛')
      book.insertAdjacentHTML('afterbegin', `<button class="entry" data-act="resume" data-queue-resume>${icon('ranked', 22)}${label}</button>`)
    } else if (!active && button) {
      if (document.activeElement === button) book.querySelector<HTMLElement>('.entry-rank')?.focus({ preventScroll: true })
      button.remove()
    }
  }
  private roomBadge(count: number) {
    this.roomCount = count
    const badge = this.host.querySelector<HTMLElement>('[data-room-count]')
    if (!badge) return
    badge.hidden = !count
    badge.textContent = String(count)
    badge.setAttribute('aria-label', tx(prefs.lang, `${count} 間可加入`, `${count} open rooms`, `${count} 间可加入`))
  }
  private markField(control: HTMLButtonElement) {
    const slot = control.parentElement?.querySelector('i')
    if (slot) slot.innerHTML = icon(control.value, 28)
  }
  private choose(mode: Mode) {
    if (prefs.mode === mode) return
    prefs.mode = mode
    savePrefs()
    // Keep the painted cards and focus in place as the configuration changes.
    for (const card of this.host.querySelectorAll<HTMLElement>('[data-mode]'))
      card.setAttribute('aria-pressed', String(card.dataset.mode === mode))
    this.host.querySelector('.hub-options')!.innerHTML = fieldOptions(this.lane)
    const queue = this.host.querySelector('.aram-actions')
    if (queue) queue.innerHTML = aramActions()
    this.host.querySelector('.launch')!.className = launchClass(!!queue)
    this.host.querySelector('.launch b')!.textContent = startLabel(!!queue)
  }
  hub(entry?: LobbyEntry) {
    if (entry) this.entry = entry
    const rail = this.host.querySelector('.scrollcast')
    if (rail) this.scroll = rail.scrollLeft
    this.hide()
    this.stage.hide()
    this.profile.lang = prefs.lang
    document.body.dataset.page = 'battlefields'
    // Retain the surface so a controller returns to the loadout, room or
    // draft action it opened, even if that screen changed a preference.
    const hub = this.host.querySelector('.battlefields')
    if (hub) hub.querySelector('.hub-options')!.innerHTML = fieldOptions(this.lane)
    else this.host.innerHTML = battlefield(this.lane, !!this.hooks.queue)
    this.host.hidden = false
    this.host.querySelector<HTMLElement>('[data-mode][aria-pressed=true]')!.focus({preventScroll:true})
  }
  options(): Options {
    const player: PickConfig = {
      hero: prefs.hero,
      team: 0,
      name: prefs.name,
      lane: prefs.mode === 'classic' ? this.lane : 'mid',
      spell: prefs.spell,
      ...(milestone >= 4 ? this.profile.loadout(prefs.hero, prefs.mode, this.lane) : {}),
    }
    return {
      mode: prefs.mode,
      players: [player],
      ...(prefs.mode === 'duel' && prefs.duelOpponent ? { opponent: prefs.duelOpponent } : {}),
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
    prefs.lane = this.lane = lane ?? heroes[id].lanes[0]
    if (prefs.mode !== 'aram' && previous === 'jungle' && this.lane !== 'jungle' && prefs.spell === 'smite')
      prefs.spell = 'flash'
    if (prefs.mode === 'classic' && this.lane === 'jungle') prefs.spell = 'smite'
    savePrefs()
    this.draw()
  }
  private speaker() {
    const button = this.host.querySelector<HTMLButtonElement>('[data-act=sound]')
    if (!button) return
    const waiting = this.sound.waitingForGesture
    const label = waiting ? tr(prefs.lang, enableSound) : tx(prefs.lang, '音效', 'Sound')
    button.classList.toggle('audio-waiting', waiting)
    button.title = label
    button.setAttribute('aria-label', label)
    const glyph = prefs.muted ? 'mute' : 'sound'
    if (button.dataset.glyph !== glyph) {
      button.dataset.glyph = glyph
      button.innerHTML = icon(glyph)
    }
  }
  status() {
    const el = this.host.querySelector('.release')
    if (!el) return
    const l = prefs.lang
    el.innerHTML = `<i class="${this.offline ? 'ready' : ''}"></i>${this.offline ? tx(l, '可離線遊玩', 'Offline ready', '可离线游玩') + ' · ' : ''}v${version}`
    el.querySelector('i')?.classList.toggle('is-armed', armed())
  }
  draw() {
    this.stopAccount?.()
    this.entry = undefined
    const p = prefs,
      l = p.lang,
      id = p.hero,
      h = heroes[id]
    const t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
    this.profile.lang = l
    const rank = rankInfo(this.hooks.onlineStars?.(), this.activeRanked)
    const shortcuts = [t('對戰紀錄', 'Match history', '对战记录'), t('備戰', 'Loadout', '备战'), t('造型', 'Looks')]
    const languages = [
      { value: 'tw', label: '繁', lang: 'zh-Hant' },
      { value: 'en', label: 'EN', lang: 'en' },
      { value: 'cn', label: '简', lang: 'zh-Hans' },
    ]
    document.documentElement.lang = l === 'tw' ? 'zh-Hant' : l === 'cn' ? 'zh-Hans' : 'en'
    document.body.dataset.page = 'home'
    this.host.hidden = false
    const old = this.host.querySelector('.scrollcast')
    if (old) this.scroll = old.scrollLeft
    const round = (act: string, svg: string, label: string) =>
      `<button class="round" data-act="${act}" title="${label}" aria-label="${label}">${icon(svg)}</button>`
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
      <div class="home-head">
      <header class="brand" aria-label="奶蛙榮耀 · Honor of Naiwa">
        <div class="sun">${flower}</div>
        <h1 data-copy="${l === 'cn' ? '奶蛙荣耀' : '奶蛙榮耀'}">${l === 'cn' ? '奶蛙荣耀' : '奶蛙榮耀'}</h1>
        <span>Honor of Naiwa</span>
      </header>
      ${milestone >= 4 ? `<nav class="tools">${(['rank', 'prep', 'wardrobe'] as const).map((k, i) => {
        const label = shortcuts[i]
        const short = k === 'rank' ? t('戰績', 'Record', '战绩') : label
        return `<button data-meta="${k}" aria-label="${label}" title="${label}" data-short="${short}">${icon(['ranked', 'bag', 'wardrobe'][i], 23)}<span>${label}</span></button>`
      }).join('')}</nav>` : ''}
      <div class="install-space" hidden></div>
      <nav class="utility">
        <button type="button" data-account-chip hidden></button>
        ${milestone >= 4 ? `<button class="funds" data-meta="wardrobe">${icon('coin', 21)} <span></span></button>` : ''}
        <div class="locales" aria-label="Language">${languages.map(({ value, label }) => `<button data-lang="${value}" aria-pressed="${l === value}">${label}</button>`).join('')}</div>
        ${picker(t('語言', 'Language', '语言'), 'name="home-language"', languages, l)}
        <button class="round" data-act="sound"></button>
        ${round('help', 'help', t('戰場指南', 'Field guide', '战场指南'))}
        ${round('settings', 'settings', t('設定', 'Settings', '设置'))}
      </nav>
      </div>
      <section class="hero-copy">
        <div class="epithet">${flower}${tr(l, h.title)}</div>
        <h2 class="${id === 'sigma' ? 'wide-name' : ''}">${tr(l, h.name)}</h2>
        <div class="hero-role">${icon(h.lanes[0], 18)} ${h.lanes.map((r) => tr(l, lanes[r])).join(' / ')}<i></i>${tr(l, roles[h.role])}</div>
        <div class="moves"><button data-act="skills" aria-label="${t('查看技能', 'View abilities', '查看技能')}">${[h.passive, ...h.skills].map((s, i) => `<span class="medallion" title="${tr(l, s.name)}">${icon(id + '-' + (i ? i - 1 : 'p'), 50)}</span>`).join('')}</button></div>
        <button data-meta="prep" class="hero-build" aria-label="${t('編輯出裝', 'Edit build', '编辑出装')}"></button>
      </section>
      <section class="cast" aria-label="${t('英雄', 'Heroes')}">
        <button class="gallery" data-act="roster" title="${t('全部英雄', 'All heroes')}" aria-label="${t('全部英雄', 'All heroes')}">${icon('gallery')}</button>
        <button data-step="-1"  aria-label="${t('上一位', 'Previous')}">${icon('left')}</button>
        <div class="scrollcast">${portraitList}</div>
        <button data-step="1" aria-label="${t('下一位', 'Next')}">${icon('right')}</button>
      </section>
      ${entries(rank)}
      <div class="release"></div>
    `
    this.reconnect(this.activeRanked)
    this.bindAccount(id, rank)
    installBanner(this.host, this.hooks.install)
    this.speaker()
    this.status()
    this.roomBadge(this.roomCount)
    this.unwatch ??= observeRooms((count) => this.roomBadge(count), this.hooks.checkBuild)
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
  }
  private paintRank(button: HTMLButtonElement, rank: ReturnType<typeof rankInfo>) {
    button.disabled = rank.rejoin
    button.title = rank.title
    button.setAttribute('aria-description', rank.title)
    button.innerHTML = rankContent(rank)
  }
  private bindAccount(id: HeroId, rank: ReturnType<typeof rankInfo>) {
    // The first notification paints the local save. Later cloud updates keep
    // the same controls, keyboard focus and portrait scroll position.
    const { lang, mode } = prefs
    const stopBadge = accountBadge(this.host.querySelector<HTMLButtonElement>('[data-account-chip]')!, lang)
    const funds = this.host.querySelector<HTMLElement>('.funds')
    const build = this.host.querySelector<HTMLElement>('.hero-build')!
    const ranked = this.host.querySelector<HTMLButtonElement>('.entry-rank')!
    let plan = ''
    const stopProfile = account.subscribe(() => {
      const { coins } = this.profile
      if (funds) {
        funds.hidden = account.state.enabled && !account.state.user
        funds.classList.toggle('wide-funds', !funds.hidden && coins >= 10000)
        funds.querySelector('span')!.textContent = String(coins)
      }
      const next = rankInfo(this.hooks.onlineStars?.(), this.activeRanked)
      if (rank.level !== next.level || rank.protection !== next.protection || rank.online !== next.online || rank.rejoin !== next.rejoin) {
        rank = next
        this.paintRank(ranked, rank)
      }
      const loadout = this.profile.loadout(id, mode, this.lane)
      const nextPlan = loadout.build.join(',')
      if (plan !== nextPlan) {
        plan = nextPlan
        build.innerHTML = loadout.build.map(
          (k) => `<span data-plan="${k}" title="${tr(lang, items[k].name)}">${icon('item-' + k, 24)}</span>`,
        ).join('') + icon('right', 17)
      }
      this.stage.show(id, milestone >= 4 ? loadout : {})
    })
    this.stopAccount = () => {
      stopBadge()
      stopProfile()
    }
  }
}
