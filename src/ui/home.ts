import { isPicker, showChoice } from './fields.ts'
import type { CheckBuild } from '../build.ts'
import type { InstallOffer } from '../install-offer.ts'
import type { LobbyEntry, RoomSetup } from '../net/api.ts'
import type { QueueMode } from '../net/queue-types.ts'
import {
  battlefield,
  defaultPlayMode,
  duelMark,
  entries,
  fieldActions,
  fieldOptions,
  rankContent,
  rankInfo,
  type PlayMode,
} from './battlefields.ts'
import { bindHeroCarousel, heroCarousel } from './hero-carousel.ts'
import { dailyMissions, masteryLevel } from '../career.ts'
import { masteryCrest } from './mastery.ts'
import { watchRankedQueue } from './prestige/queue.ts'
import { observeRooms } from './lobby/discovery.ts'
import { saveSoloAI } from './solo-ai.ts'
import { tr, tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { milestone, pool, version } from '../release.ts'
import { heroes } from '../sim/heroes.ts'
import {
  MODES,
  type HeroId,
  type Lane,
  type Mode,
  type Options,
  type PickConfig,
  type Spell,
} from '../sim/types.ts'
import type { Showcase } from '../view/showcase.ts'
import type { Sound } from '../view/audio.ts'
import type { Surface } from '../view/surface.ts'
import type { Meta } from '../meta/index.ts'
import { account } from '../meta/account.ts'
import { social } from '../meta/social.ts'
import { bindPortrait, portrait, status } from './account.ts'
import { showInvitation } from './social/invites.ts'
import { openSocial } from './social.ts'
import { socialIcon } from './social-art.ts'
import { openHandleWelcome } from './handle.ts'
import { armed, boostTaps } from './boost.ts'
import { icon } from './icons.ts'
import { roster } from './roster.ts'
import { enableSound, lanes, roles } from './words.ts'
import { skills } from './dialog.ts'
import { settings, type SettingsTab } from './settings.ts'
import './home.css'
import './portrait-home.css'
import './home-mastery.css'
import { installBanner, installSettings, startInstall } from './install.ts'

const flower = `<svg class="flower" viewBox="-50 -50 100 100" fill="currentColor" aria-hidden="true">
  <path d="M0-49C-2-18-16-3-47 0-16 3-2 17 0 49 2 17 16 3 47 0 16-3 2-18 0-49Z"/>
  <path d="M0-34 34 0 0 34-34 0Z" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle r="5" fill="#fffce0"/></svg>`
type Hooks = {
  install: InstallOffer
  play: (o: Options) => void
  practice: (o: Options) => void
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
  private carousel?: ReturnType<typeof bindHeroCarousel>
  private playMode: PlayMode = 'solo'
  private unwatch?: () => void
  private stopQueueCount?: () => void
  private stopAccount?: () => void
  private welcomed?: string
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
      if (d.mode) this.choose(d.mode as Mode)
      else if (d.playMode) this.choosePlayMode(d.playMode as PlayMode)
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
            this.host.querySelector<HTMLElement>('[data-act=battlefields]')?.focus({ preventScroll: true })
            break
          case 'create':
            this.hooks.rooms(
              { mode: prefs.mode, lane: this.lane, spell: prefs.spell, difficulty: prefs.difficulty },
              this.entry,
            )
            this.entry = undefined
            break
          case 'play':
            this.hooks.play(this.options())
            break
          case 'practice':
            if (prefs.mode === 'duel' && this.playMode === 'solo') this.hooks.practice(this.options())
            break
          case 'sound':
            this.sound.toggle(e)
            this.speaker()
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
          case 'social':
            openSocial()
            break
          case 'settings':
            this.openSettings()
            break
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
      if (
        e.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        this.host.hidden ||
        e.target instanceof HTMLInputElement ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return
      if (this.inHub && e.key === 'Escape') {
        e.preventDefault()
        this.host.querySelector<HTMLElement>('[data-back]')?.click()
        return
      }
      if (isPicker(e.target)) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const step = e.key === 'ArrowLeft' ? -1 : 1
        if (e.target instanceof HTMLElement && e.target.dataset.playMode) {
          const choices = [...this.host.querySelectorAll<HTMLButtonElement>('[data-play-mode]')]
          choices[
            (choices.indexOf(e.target as HTMLButtonElement) + step + choices.length) % choices.length
          ].click()
        } else if (this.inHub) {
          const next = MODES[(MODES.indexOf(prefs.mode) + step + MODES.length) % MODES.length]
          this.choose(next)
          this.host.querySelector<HTMLElement>(`[data-mode="${next}"]`)?.focus({ preventScroll: true })
        } else this.offset(step)
        e.preventDefault()
      }
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement) && !e.repeat) {
        e.preventDefault()
        this.host
          .querySelector<HTMLElement>(this.inHub ? '.hub-actions .launch' : '[data-act=battlefields]')
          ?.click()
      }
    })
  }
  get inHub() {
    return document.body.dataset.page === 'battlefields'
  }
  openSettings(initialTab: SettingsTab = 'account') {
    if (document.querySelector('dialog.preferences[open]')) return
    const lang = prefs.lang
    const panel = settings(this.surface, this.sound, { initialTab, offlineReady: this.offline })
    installSettings(panel, this.hooks.install)
    panel.addEventListener('close', () => {
      if (this.host.hidden) return
      if (prefs.lang === lang) this.speaker()
      else {
        this.draw()
        this.host.querySelector<HTMLElement>('[data-act=settings]')?.focus({ preventScroll: true })
      }
    })
  }
  hide() {
    this.carousel?.dispose()
    this.carousel = undefined
    this.stopAccount?.()
    this.stopAccount = undefined
    this.unwatch?.()
    this.unwatch = undefined
    this.stopQueueCount?.()
    this.stopQueueCount = undefined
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
      book.insertAdjacentHTML(
        'afterbegin',
        `<button class="entry" data-act="resume" data-queue-resume>${icon('ranked', 22)}${label}</button>`,
      )
    } else if (!active && button) {
      if (document.activeElement === button)
        book.querySelector<HTMLElement>('.entry-rank')?.focus({ preventScroll: true })
      button.remove()
    }
  }
  private roomBadge(count: number) {
    this.roomCount = count
    const badge = this.host.querySelector<HTMLElement>('[data-room-count]')
    if (!badge) return
    badge.hidden = !count
    badge.textContent = String(count)
    badge.setAttribute(
      'aria-label',
      tx(prefs.lang, `${count} 間可加入`, `${count} open rooms`, `${count} 间可加入`),
    )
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
    this.playMode = defaultPlayMode(mode, !!this.hooks.queue)
    this.refreshFields()
  }
  private choosePlayMode(mode: PlayMode) {
    if (mode !== this.playMode) {
      this.playMode = mode
      this.refreshFields()
    }
    this.host
      .querySelector<HTMLElement>('[data-play-mode][aria-pressed=true]')
      ?.focus({ preventScroll: true })
  }
  private refreshFields() {
    this.host.querySelector('.hub-options')!.innerHTML = fieldOptions(
      this.lane,
      !!this.hooks.queue,
      this.playMode,
    )
    this.host.querySelector('.hub-actions')!.innerHTML = fieldActions(this.playMode)
  }
  hub(entry?: LobbyEntry) {
    this.hide()
    this.stage.hide()
    delete this.host.dataset.hero
    this.profile.lang = prefs.lang
    document.body.dataset.page = 'battlefields'
    // Retain the surface so a controller returns to the loadout, room or
    // draft action it opened, even if that screen changed a preference.
    const hub = this.host.querySelector('.battlefields')
    if (entry) {
      this.entry = entry
      this.playMode = 'custom'
    } else if (!hub) this.playMode = defaultPlayMode(prefs.mode, !!this.hooks.queue)
    if (hub) this.refreshFields()
    else this.host.innerHTML = battlefield(this.lane, !!this.hooks.queue, this.playMode)
    this.host.hidden = false
    this.host.querySelector<HTMLElement>('[data-mode][aria-pressed=true]')!.focus({ preventScroll: true })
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
    this.select(pool[(pool.indexOf(prefs.hero) + pool.length + n) % pool.length], undefined, n)
  }
  select(id: HeroId, lane?: Lane, direction = 0) {
    this.sound.heroes.select(id)
    this.carousel?.sync(id)
    if (prefs.hero === id && (!lane || lane === this.lane)) {
      if (this.host.dataset.hero !== id) this.paintHero(id)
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
    if (this.host.dataset.hero !== id) this.paintHero(id, direction)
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
    for (const badge of document.querySelectorAll<HTMLElement>('#prefs-account [data-account-offline]'))
      badge.hidden = !this.offline
    const el = this.host.querySelector('.release')
    if (!el) return
    const l = prefs.lang
    el.innerHTML = `<i class="${this.offline ? 'ready' : ''}"></i>${this.offline ? tx(l, '可離線遊玩', 'Offline ready', '可离线游玩') + ' · ' : ''}v${version}`
    el.querySelector('i')?.classList.toggle('is-armed', armed())
  }

  // Leave the reel, its pointer capture and controller focus intact during
  // a preview. Selection alone changes the saved loadout, lane and voice.
  private paintHero(id: HeroId, direction = 0) {
    const l = prefs.lang
    const h = heroes[id]
    const all = tx(l, '全部英雄', 'All heroes')
    const view = tx(l, '查看技能', 'View abilities', '查看技能')
    const host = this.host.querySelector<HTMLElement>('.hero-copy')!
    const focus = host.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset
      : null
    this.host.dataset.hero = id
    host.innerHTML = `
        <div class="hero-label" aria-live="polite" aria-atomic="true">
          <div class="home-hero-title">
            <h2 title="${tr(l, h.title)}">${tr(l, h.name)}</h2>
            <span data-home-mastery></span>
          </div>
          <div class="hero-role">${icon(h.lanes[0], 18)}${tr(l, roles[h.role])}<span> · ${tr(l, lanes[h.lanes[0]])}</span></div>
        </div>
        <button class="gallery" data-act="roster" title="${all}" aria-label="${all}" aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 1 5 5-5 5-5-5ZM1 12l5-5 5 5-5 5Zm12 0 5-5 5 5-5 5Zm-1 1 5 5-5 5-5-5Z"/></svg>
        </button>
        <div class="moves"><button data-act="skills" aria-label="${view}" aria-haspopup="dialog">
          ${[h.passive, ...h.skills]
            .map(
              (skill, i) =>
                `<span class="medallion" title="${tr(l, skill.name)}">${icon(id + '-' + (i ? i - 1 : 'p'), 50)}</span>`,
            )
            .join('')}
        </button></div>`
    this.paintMastery(id)
    this.showModel(id, direction)
    if (focus?.act)
      host.querySelector<HTMLElement>(`[data-act="${focus.act}"]`)?.focus({ preventScroll: true })
  }

  private paintMastery(id: HeroId) {
    const slot = this.host.querySelector<HTMLElement>('[data-home-mastery]')!
    const level = masteryLevel(account.career.mastery[id] ?? 0)
    if (slot.firstElementChild?.getAttribute('data-mastery-level') !== String(level))
      slot.innerHTML = masteryCrest(prefs.lang, level)
  }

  private showModel(hero: HeroId, direction = 0) {
    const lane = hero === prefs.hero ? this.lane : heroes[hero].lanes[0]
    this.stage.show(hero, milestone >= 4 ? this.profile.loadout(hero, prefs.mode, lane) : {}, direction)
  }

  draw() {
    this.carousel?.dispose()
    this.stopAccount?.()
    this.stopQueueCount?.()
    this.entry = undefined
    const l = prefs.lang
    const t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
    this.profile.lang = l
    const rank = rankInfo(this.hooks.onlineStars?.(), this.activeRanked)
    const shortcuts = [t('戰績', 'Record', '战绩'), t('備戰', 'Loadout', '备战'), t('造型', 'Looks')]
    document.documentElement.lang = l === 'tw' ? 'zh-Hant' : l === 'cn' ? 'zh-Hans' : 'en'
    document.body.dataset.page = 'home'
    this.host.hidden = false
    const title = l === 'cn' ? '奶蛙荣耀' : '奶蛙榮耀'
    this.host.innerHTML = `
      <div class="horizon"></div>
      <div class="home-head">
        <header class="brand" aria-label="${title} · Honor of Naiwa">
          <div class="sun">${flower}</div>
          <h1 data-copy="${title}">${title}</h1>
          <span>Honor of Naiwa</span>
        </header>
        <div class="install-space" hidden></div>
        <nav class="utility">
          ${milestone >= 4 ? `<button class="funds" data-meta="wardrobe" hidden>${icon('coin', 21)}<span></span></button>` : ''}
          <button class="round" data-act="sound"></button>
          <button class="round" data-act="social" aria-haspopup="dialog">
            ${socialIcon('friends')}<span data-social-badge aria-hidden="true" hidden></span>
          </button>
          <button class="round" data-act="settings" aria-haspopup="dialog">
            ${portrait}<span class="account-status" aria-hidden="true"></span>
            <span class="account-gear" aria-hidden="true">${icon('settings')}</span>
          </button>
        </nav>
        ${
          milestone >= 4
            ? `<nav class="tools">${(['rank', 'prep', 'wardrobe'] as const)
                .map((k, i) => {
                  const label = shortcuts[i]
                  return `<button data-meta="${k}" aria-label="${label}" title="${label}">${icon(['ranked', 'bag', 'wardrobe'][i], 23)}<span>${label}</span></button>`
                })
                .join('')}</nav>`
            : ''
        }
      </div>
      <div class="home-stage"><section class="hero-copy"></section>${heroCarousel()}</div>
      ${entries(rank)}
      <div class="release"></div>
    `
    this.carousel = bindHeroCarousel(
      this.host,
      prefs.hero,
      (id) => this.paintHero(id),
      (id, step) => this.select(id, undefined, step),
    )
    this.paintHero(prefs.hero)
    this.reconnect(this.activeRanked)
    this.bindAccount(rank)
    this.stopQueueCount = watchRankedQueue(this.host, l)
    installBanner(this.host, this.hooks.install)
    this.speaker()
    this.status()
    this.roomBadge(this.roomCount)
    this.unwatch ??= observeRooms((count) => this.roomBadge(count), this.hooks.checkBuild)
    // WebKit can retarget a tap on inert text to Play.
    this.host
      .querySelector('.release')!
      .addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
  }
  private paintRank(button: HTMLButtonElement, rank: ReturnType<typeof rankInfo>) {
    const queue = button.querySelector('.rank-queue')
    button.disabled = rank.rejoin
    button.title = rank.title
    button.setAttribute('aria-description', rank.title)
    button.innerHTML = rankContent(rank)
    if (queue && !rank.rejoin) button.querySelector('.entry-copy')?.append(queue)
  }
  private bindAccount(rank: ReturnType<typeof rankInfo>) {
    const { lang } = prefs
    const label = tx(lang, '帳號與設定', 'Account & Settings', '账号与设置')
    const button = this.host.querySelector<HTMLButtonElement>('[data-act=settings]')!
    const showPortrait = bindPortrait(button)
    const friends = this.host.querySelector<HTMLButtonElement>('[data-act=social]')!
    const badge = friends.querySelector<HTMLElement>('[data-social-badge]')!
    const stopSocial = social.subscribe((state = social.current) => {
      showInvitation(this.host, state)
      const count = social.unread(state)
      badge.hidden = !count
      badge.textContent = count ? String(count) : ''
      friends.title = count
        ? tx(lang, `好友 · ${count} 則未讀`, `Friends · ${count} unread`, `好友 · ${count} 条未读`)
        : tx(lang, '好友', 'Friends')
      friends.setAttribute('aria-label', friends.title)
    })
    const funds = this.host.querySelector<HTMLElement>('.funds')
    const ranked = this.host.querySelector<HTMLButtonElement>('.entry-rank')!
    const welcome = () => {
      const { user, phase, needsHandle } = account.state
      if (!user || this.welcomed === user.id || !needsHandle || phase !== 'synced') return
      if (
        this.host.hidden ||
        !button.isConnected ||
        document.body.dataset.page !== 'home' ||
        document.querySelector('dialog[open]')
      )
        return
      this.welcomed = user.id
      openHandleWelcome(prefs.lang)
    }
    // A login return opens Settings in the same turn. Wait for it or any other dialog to close.
    document.addEventListener('close', welcome, true)
    const stopProfile = account.subscribe((state) => {
      const { user } = state
      button.dataset.phase = state.phase
      button.toggleAttribute('data-signed-in', !!user)
      showPortrait(user)
      button.title = user
        ? [label, state.handle || user.name, status(lang, state)].filter(Boolean).join(' · ')
        : label
      button.setAttribute('aria-label', button.title)
      const { daily } = account.career
      const ready = dailyMissions(daily.day).some(
        ({ id, target }) => !daily.claimed.includes(id) && (daily.progress[id] ?? 0) >= target,
      )
      button.toggleAttribute('data-daily-ready', ready)
      if (ready)
        button.setAttribute(
          'aria-description',
          tx(lang, '每日任務獎勵可領取', 'Daily mission reward available', '每日任务奖励可领取'),
        )
      else button.removeAttribute('aria-description')
      if (!user) this.welcomed = undefined
      else if (state.needsHandle) queueMicrotask(welcome)
      const { coins } = this.profile
      if (funds) {
        funds.hidden = !user
        funds.classList.toggle('wide-funds', !funds.hidden && coins >= 10000)
        funds.querySelector('span')!.textContent = String(coins)
      }
      const next = rankInfo(this.hooks.onlineStars?.(), this.activeRanked)
      if (
        rank.level !== next.level ||
        rank.protection !== next.protection ||
        rank.online !== next.online ||
        rank.rejoin !== next.rejoin
      ) {
        rank = next
        this.paintRank(ranked, rank)
      }
      const hero = (this.host.dataset.hero as HeroId) ?? prefs.hero
      this.paintMastery(hero)
      this.showModel(hero)
    })
    this.stopAccount = () => {
      document.removeEventListener('close', welcome, true)
      stopSocial()
      stopProfile()
    }
  }
}
