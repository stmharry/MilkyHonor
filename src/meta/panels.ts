import { picker, isPicker, toggle } from '../ui/fields.ts'
import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import { buildPresets, itemList, items, type Item } from '../sim/items.ts'
import { HERO_IDS, LOOK_SLOTS, RECALLS, RUNES, SKINS, SLOT_ITEMS, SLOTS } from '../sim/types.ts'
import type { HeroId, Lane, Lang, Look, Mode, Rune, Words } from '../sim/types.ts'
import { copyLook, lookItems, sameLook, signatureOf } from '../sim/looks.ts'
import { giftable } from '../social.ts'
import type { MatchHonors } from '../net/team-play.ts'
import {
  type Cosmetic,
  isPremium,
  isReward,
  lookNames,
  lookTabs,
  type LookTab,
  outfits,
  owns,
  prices,
  randomLook,
  rarity,
  rarityNames,
  setPiece,
  slotNames,
} from './cosmetics.ts'
import { icon } from '../ui/icons.ts'
import { awardBadges, crownBadge } from '../ui/awards.ts'
import { bindCard, cardButton } from '../ui/share-card.ts'
import { itemDetails } from '../ui/item-details.ts'
import { rankCrest } from '../ui/rank-crest.ts'
import { resultSocial } from '../ui/result-social.ts'
import { socialIcon } from '../ui/social-art.ts'
import { statText } from '../ui/stat-text.ts'
import { cosmeticIcon, pin, radar, tint } from './graphics.ts'
import { rewardHint, seasonRewards } from './season-rewards.ts'
import {
  comparison,
  goldPlot,
  measure,
  metricNames,
  metrics,
  percent,
  recentForm,
  type Metric,
} from './charts.ts'
import type { Standing } from './report.ts'
import { defaults, presets, Profile, progress, ranks, tier, validBuild } from './profile.ts'
import type { Match, Receipt } from './profile.ts'
import { masteryGain } from './mastery-gain.ts'
import { account } from './account.ts'

export type Tab = 'rank' | 'prep' | 'wardrobe'
const titles: Record<Tab, Words> = {
  rank: ['對戰紀錄', 'Match history', '对战记录'],
  prep: ['備戰', 'Loadout', '备战'],
  wardrobe: ['造型間', 'Wardrobe', '造型间'],
}
const practice: Words = ['排位練習', 'Ranked practice', '排位练习']
const starProtection: Words = ['保星值', 'Star protection', '保星值']
const groups: Record<Item['group'] | 'all', Words> = {
  all: ['全部裝備', 'All items', '全部装备'],
  boots: ['鞋子', 'Boots', '鞋子'],
  physical: ['物攻', 'Attack', '物攻'],
  magic: ['法術', 'Magic', '法术'],
  defense: ['防禦', 'Defense', '防御'],
  jungle: ['打野', 'Jungle', '打野'],
  support: ['輔助', 'Support', '辅助'],
  parts: ['零件', 'Parts', '零件'],
}
const runeNames: Record<Rune, Words> = {
  force: ['物攻 +5', 'AD +5', '物攻 +5'],
  magic: ['法強 +8', 'AP +8', '法强 +8'],
  health: ['生命 +65', 'HP +65', '生命 +65'],
  speed: ['移速 +0.12 米/秒', 'Speed +0.12 m/s', '移速 +0.12 米/秒'],
  haste: ['技能急速 +8', 'Skill Haste +8', '技能急速 +8'],
  guard: ['物防、魔防 +4', 'Armor & MR +4', '物防、魔防 +4'],
}
const runeIcons: Record<Rune, string> = {
  force: 'sword',
  magic: 'crystal',
  health: 'heart',
  speed: 'roam',
  haste: 'clock',
  guard: 'shield',
}
const presetNames: Words[] = [
  ['強攻', 'Striker', '强攻'],
  ['法師', 'Caster', '法师'],
  ['坦克', 'Tank', '坦克'],
  ['遊走', 'Roamer', '游走'],
]
const axes: Words[] = [
  ['輸出', 'Damage', '输出'],
  ['承傷', 'Taken', '承伤'],
  ['參團', 'Teamfight', '参团'],
  ['發育', 'Gold', '发育'],
  ['推塔', 'Towers', '推塔'],
  ['KDA', 'KDA', 'KDA'],
]
const escapeHtml = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const time = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
const kda = (m: Pick<Match, 'kills' | 'deaths' | 'assists'>) => [m.kills, m.deaths, m.assists].join(' / ')
const coins = (n: number, plus = false) => `<b class="coin">${icon('coin', 18)}${plus ? '+' : ''}${n}</b>`
const pressed = (selected: boolean) => `aria-pressed="${selected}"`
const guest = () => account.state.enabled && !account.state.user
const google = '<img src="./google-g.svg" alt="" width="20" height="20">'

export class Panels {
  private root: HTMLDialogElement
  private actions: (() => void)[] = []
  private secondary = false
  private rankTab?: 'online' | 'practice'
  private resultTab: 'report' | 'charts' | 'teams' = 'report'
  private metric: Metric = 'damage'
  private slot = 0
  private group: keyof typeof groups = 'all'
  private look: Look = {}
  private lookSlot: LookTab = 'skin'
  private ownedOnly = false
  private unlocking = false
  private unlockFailed = false
  private stopAccount?: () => void
  private social?: ReturnType<typeof resultSocial>

  constructor(
    host: HTMLElement,
    private profile: Profile,
    private language: () => Lang,
    private portrait: (id: HeroId) => string,
    private preview: (id: HeroId, look: Look) => void,
    private tab: Tab | 'result',
    private hero: HeroId,
    private close: () => void,
    private receipt?: Receipt,
    private rematch?: () => void,
    private arena: Mode = 'classic',
    private seat?: { hero: HeroId; lane: Lane },
    private stageControls?: {
      rotate(radians: number): void
      salute(): void
      previewVFX?(): void
      previewRecall?(): void
    },
    private queued = !!receipt?.onlineId,
    private giftToFriend?: (item: Cosmetic) => void,
    honors?: MatchHonors,
  ) {
    this.root = host.ownerDocument.createElement('dialog')
    host.append(this.root)
    if (receipt && honors) this.social = resultSocial(this.root, receipt, honors, this.language)
    this.root.className = 'ui-modal mh-meta mh-' + tab
    this.root.addEventListener('cancel', (e) => {
      e.preventDefault()
      this.close()
    })
    this.root.onclick = (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-act]')
      if (button && !button.disabled) this.actions[Number(button.dataset.act)]?.()
    }
    if (tab === 'wardrobe') {
      this.root.onkeydown = (e) => {
        if (!(e.target instanceof HTMLButtonElement) || !e.target.hasAttribute('data-look-slot')) return
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        const slots = [...this.root.querySelectorAll<HTMLButtonElement>('[data-look-slot]')]
        const step = e.key === 'ArrowRight' ? 1 : -1
        const next = slots[(slots.indexOf(e.target) + step + slots.length) % slots.length]
        next.focus()
        next.click()
      }
    }
    this.root.onchange = (e) => {
      const el = e.target
      if (el instanceof HTMLButtonElement && el.hasAttribute('data-look-owned'))
        this.filterOwned(el.getAttribute('aria-checked') === 'true')
      if (isPicker(el)) {
        if (el.name === 'hero') this.choose(el.value as HeroId)
        if (el.name === 'group') {
          this.group = el.value as keyof typeof groups
          this.render(true)
        }
      }
    }
  }

  mount() {
    this.choose(this.hero)
    if (this.tab !== 'prep') {
      // A sync can replace the save or settle this game while the panel is open.
      // Ignore unrelated notifications so a drag or picker keeps its capture.
      const access = () => (guest() ? account.state.phase : undefined)
      const season = () => (this.tab !== 'result' && account.state.user ? account.ranked : undefined)
      const online = () => (this.tab !== 'result' && account.state.user ? account.online : undefined)
      const data = () =>
        this.tab === 'result'
          ? [this.receipt?.onlineId && account.lastRanked?.id, this.receipt?.resultKey && account.lastMastery?.id].join('/')
          : this.profile.save
      let previousAccess = access()
      let previousData = data()
      let previousSeason = season()
      let previousOnline = online()
      let previousUser = account.state.user?.id
      this.stopAccount = account.subscribe(({ user }) => {
        if (user?.id !== previousUser) {
          this.rankTab = undefined
          previousUser = user?.id
        } else if (
          access() === previousAccess &&
          data() === previousData &&
          season() === previousSeason &&
          online() === previousOnline
        )
          return
        previousAccess = access()
        previousData = data()
        previousSeason = season()
        previousOnline = online()
        if (this.root.open && !this.unlocking) this.render()
      })
    }
    this.root.showModal()
  }
  dispose() {
    this.stopAccount?.()
    this.social?.dispose()
    this.root.close()
    this.root.remove()
  }
  private choose(hero: HeroId) {
    this.hero = hero
    this.slot = 0
    this.group = 'all'
    if (this.tab === 'wardrobe') {
      this.unlockFailed = false
      this.look = copyLook(this.profile.loadout(hero))
      this.preview(hero, this.look)
      this.stageEffect()?.play()
    }
    this.render(true)
  }
  private w = (words: Words) => tr(this.language(), words)
  private t = (tw: string, en: string, cn = tw) => tx(this.language(), tw, en, cn)
  private img(id: HeroId) {
    return `<img class="face" draggable="false" alt="" src="${escapeHtml(this.portrait(id))}">`
  }
  private googleSignIn() {
    const label = account.state.phase === 'signing-in'
      ? this.t('登入中…', 'Signing in…', '登录中…')
      : this.t('使用 Google 帳戶登入', 'Sign in with Google', '使用 Google 账号登录')
    return google + label
  }
  private button(label: string, act: () => void, css = '', attrs = '') {
    const key = this.actions.push(act) - 1
    return `<button type="button" class="${css}" data-act="${key}" ${attrs}>${label}</button>`
  }
  private heroSelect() {
    return picker(
      this.t('英雄', 'Hero'),
      'name="hero"',
      HERO_IDS.map((value) => ({ value, label: this.w(heroes[value].name), mark: this.img(value) })),
      this.hero,
    )
  }
  private tabs(first: string, second: string) {
    return `<div class="tabs ui-tabs-bar" role="group" aria-label="${this.w(titles.prep)}">${[first, second]
      .map((s, i) =>
        this.button(
          s,
          () => {
            this.secondary = !!i
            this.slot = 0
            this.render(true)
          },
          '',
          pressed(this.secondary === !!i),
        ),
      )
      .join('')}</div>`
  }
  render(reset = false) {
    const previous = this.root.querySelector<HTMLElement>('[data-scroll]')
    const top = previous?.scrollTop ?? 0
    const left = previous?.scrollLeft ?? 0
    // Short phones may scroll the editor itself to reach the catalog.
    const editorTop = this.root.querySelector('.catalog')?.closest('.surface')?.scrollTop
    const focus = this.root.querySelector<HTMLElement>(':focus')
    const action = ['data-act', 'data-like', 'data-friend-seat'].find((name) => focus?.hasAttribute(name))
    const control = action && focus
      ? `[${action}="${focus.getAttribute(action)}"]`
      : isPicker(focus)
        ? `.game-picker[name="${focus.getAttribute('name')}"]`
        : focus?.matches('[data-look-owned]')
          ? '[data-look-owned]'
          : ''
    this.actions = []
    const { tab, t, w, receipt: r } = this
    const title =
      tab === 'result'
        ? this.resultTab !== 'report'
          ? this.outcome(r!.won)
          : t('結算', 'Results', '结算')
        : w(titles[tab])
    const symbol = { rank: 'ranked', prep: 'bag', wardrobe: 'wardrobe', result: 'score' }[tab]
    const owned = t('僅看已擁有', 'Owned only', '仅看已拥有')
    const tools = r
      ? this.resultTabs()
      : tab === 'prep'
        ? this.heroSelect()
        : tab === 'wardrobe'
          ? `<label class="owned-filter">${owned}${toggle(owned, 'data-look-owned', this.ownedOnly)}</label>`
          : ''
    const warning =
      this.profile.status === 'saved'
        ? ''
        : this.profile.status === 'memory'
          ? t('無法儲存，進度僅暫存於記憶體。', 'Storage unavailable. Progress is temporary.', '无法保存，进度仅暂存于内存。')
          : t('無法讀取存檔，新進度僅暫存於記憶體。', 'Unreadable save. New progress is temporary.', '无法读取存档，新进度仅暂存于内存。')
    const header = `<header><h2 class="${r && !r.won ? 'loss' : ''}">${icon(symbol)}${title}</h2>
      ${tools}${!r && !guest() ? coins(this.profile.save.coins) : ''}
      ${r ? '' : this.button(icon('close', 21), this.close, 'close ui-close', `aria-label="${t('關閉', 'Close', '关闭')}"`)}
    </header>`
    const stage = tab === 'wardrobe' ? this.wardrobeStage() : ''
    const body =
      tab === 'rank'
        ? this.record()
        : tab === 'prep'
          ? this.prep()
          : tab === 'wardrobe'
            ? this.wardrobe()
            : this.result(r!)
    this.root.setAttribute('aria-label', title)
    this.root.lang = this.language() === 'en' ? 'en' : this.language() === 'tw' ? 'zh-Hant' : 'zh-Hans'
    this.root.innerHTML = `${stage}<div class="surface">${header}${warning ? `<div class="warning" role="status">${warning}</div>` : ''}${body}</div>`
    if (stage) this.bindStage()
    if (r) bindCard(this.root, r, this.language())
    if (this.resultTab === 'teams') this.social?.refresh()
    const scroll = this.root.querySelector<HTMLElement>('[data-scroll]')
    if (editorTop && scroll) scroll.closest('.surface')!.scrollTop = editorTop
    if (scroll && previous && !reset) {
      scroll.scrollTop = top
      scroll.scrollLeft = left
    }
    if (control && this.root.open) {
      const target = this.root.querySelector<HTMLElement>(control)
      // Applying an outfit disables the purchase button. Keep keyboard focus inside the wardrobe.
      if (stage && target?.matches(':disabled'))
        this.root.querySelector<HTMLElement>('[data-look-slot][aria-pressed=true]')?.focus()
      else target?.focus({ preventScroll: true })
    }
  }

  private outcome(won: boolean) {
    return won ? this.t('勝利', 'Victory', '胜利') : this.t('落敗', 'Defeat', '落败')
  }
  private mode(m: Match) {
    return (
      (m.ranked ? this.w(practice) + ' · ' : '') +
      (m.mode === 'duel' ? '1v1' : m.mode === 'aram' ? this.t('大亂鬥', 'ARAM', '大乱斗') : '5v5')
    )
  }
  private change(m: Pick<Match, 'protected' | 'delta'>) {
    if (m.protected) return icon('shield', 18) + this.t('保星', 'Protected')
    return (m.delta > 0 ? '+' : '') + m.delta + icon('star', 17)
  }
  private rankSummary() {
    const { t, w } = this
    const { enabled, user, phase } = account.state
    const season = user ? account.ranked : undefined
    const selected = this.rankTab ?? (season ? 'online' : 'practice')
    const tab = (key: 'online' | 'practice', label: string) =>
      this.button(
        label,
        () => {
          this.rankTab = key
          this.render()
        },
        '',
        `data-rank-tab="${key}" ${pressed(selected === key)}`,
      )
    const tabs = enabled
      ? `<div class="tabs ui-segmented" role="group" aria-label="${t('段位', 'Rank')}">
          ${tab('online', t('線上賽季', 'Online season', '在线赛季'))}
          ${tab('practice', w(practice))}
        </div>`
      : `<small>${w(practice)}</small>`
    const online = enabled && selected === 'online'
    const rank = online ? season : this.profile.save
    if (!rank) {
      if (user)
        return tabs + `<small role="status">${t('暫無賽季資料', 'Season data unavailable', '暂无赛季数据')}</small>`
      const disabled = phase === 'signing-in' ? 'disabled' : ''
      return `${tabs}<small>${t('登入參加第 1 賽季', 'Sign in for Season 1', '登录参加第 1 赛季')}</small>
        ${this.button(this.googleSignIn(), () => account.signIn(), 'ui-google-btn', disabled)}`
    }

    const { stars, protection } = rank
    const level = tier(stars),
      count = progress(stars)
    const top = level === ranks.length - 1
    const details =
      online && season
        ? `S${season.season} · ${season.wins}${t('勝', 'W', '胜')} ${season.losses}${t('敗', 'L', '负')} · ${season.mvps} MVP`
        : t(
            '練習勝 +25、敗 +10。集滿 100 抵銷一次掉星。',
            'Practice wins add 25, losses add 10. At 100, keep your next lost star.',
            '练习胜 +25、败 +10。集满 100 抵消一次掉星。',
          )
    return `${tabs}
        ${rankCrest(level, 'record')}
        <h3>${w(ranks[level])}</h3>
        <div class="stars" role="img" aria-label="${count} ${t('星', 'stars')}">${
          top
            ? icon('star') + count
            : Array.from(
                { length: 5 },
                (_, i) => `<span class="${i < count ? '' : 'dim'}">${icon('star')}</span>`,
              ).join('')
        }</div>
        ${top ? '' : `<small>${t('再贏', 'Win', '再赢')} ${5 - count} ${t('場晉級', 'to reach', '场晋级')} ${w(ranks[level + 1])}</small>`}
        <div class="shield">${icon('shield', 20)} ${w(starProtection)} ${protection}/100</div>
        <div class="protection" role="meter" aria-label="${w(starProtection)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${protection}"><i style="width:${protection}%"></i></div>
        <small>${details}</small>`
  }

  private record() {
    const { t, w } = this
    // Only practice deltas are persisted. The recent list and its stats span every mode.
    const { history, owned } = this.profile.save
    const { user } = account.state
    const rewards = seasonRewards(
      this.language(),
      user ? account.ranked : undefined,
      user ? account.online : undefined,
      owned,
    )
    const winRate = history.length
      ? Math.round((history.filter((m) => m.won).length / history.length) * 100) + '%'
      : '—'
    const rows = history
      .map((m) => {
        const date = new Date(m.at)
        return `<div class="match">
        ${this.img(m.hero)}
        <div><strong>${w(heroes[m.hero].name)}</strong><small>${this.mode(m)}</small></div>
        <div><b class="${m.won ? 'win' : 'loss'}">${this.outcome(m.won)}</b> ${this.crown(m.mode === 'duel' ? m.won ? 'winner' : '' : m.medal)}
        <small>${kda(m)}</small></div>
        <div><span>${m.ranked ? this.change(m) : ''}</span>${guest() ? '' : `<small>${coins(m.reward, true)}</small>`}</div>
        <div><span>${time(m.seconds)}</span><small>${date.getMonth() + 1}/${date.getDate()}</small></div>
      </div>`
      })
      .join('')
    return `<main class="record">
      <section class="ladder">${this.rankSummary()}</section>
      <section class="history">
        <div class="scroll" data-scroll>
          ${rewards}
          <h4>${icon('clock', 19)} ${t('近期戰績（全部模式）', 'Recent games (all modes)', '近期战绩（全部模式）')} · ${history.length}
          <small>${t('勝率', 'Win rate', '胜率')} ${winRate}</small></h4>
          ${recentForm(this.language(), history)}${
            rows ||
            `<div class="empty">${icon('classic', 42)}
            ${t('完成第一場對戰，留下你的紀錄。', 'Finish a match to start your record.', '完成第一场对战，留下你的记录。')}</div>`
          }
        </div>
      </section>
    </main>`
  }

  private buildPicker() {
    const { hero, profile, t, w } = this
    const active = profile.presetIndex(hero)
    const plan = (name: string, index: number) =>
      this.button(
        `<span aria-hidden="true">${index === active ? icon('check', 14) : ''}</span>${name}`,
        () => {
          if (index !== active && profile.choosePreset(hero, index)) this.render()
        },
        '',
        `data-preset="${index}" ${pressed(index === active)}`,
      )
    const choices = buildPresets(hero, this.arena).map(({ name }, i) => plan(w(name), i))
    if (profile.hasCustom(hero)) choices.push(plan(t('自訂', 'Custom', '自定义'), -1))
    return `<div class="build-picker ui-segmented" role="group" aria-label="${t('出裝方案', 'Item builds', '出装方案')}">${choices.join('')}</div>`
  }

  private prep() {
    const { w, t, hero, slot } = this
    const { build, runes } = this.profile.loadout(hero, this.arena, this.seat?.hero === hero ? this.seat.lane : undefined)
    const reset = () => {
      if (this.secondary) this.profile.prepareRunes(hero, defaults(hero).runes)
      else this.profile.choosePreset(hero, 0)
      this.slot = 0
      this.group = 'all'
      this.render(true)
    }
    const mode =
      this.arena === 'duel' ? '1v1' : this.arena === 'aram' ? t('大亂鬥', 'ARAM', '大乱斗') : '5v5'
    const context = this.secondary
      ? t('全模式共用', 'All modes', '全模式共用')
      : t(`推薦出裝：${mode}`, `${mode} presets`, `推荐出装：${mode}`)
    const hints = []
    if (!this.secondary) hints.push(t('點選方案立即套用', 'Tap a build to equip', '点击方案立即应用'))
    if (this.profile.status === 'saved') hints.push(t('自動儲存', 'Auto-save', '自动保存'))
    const tools = `<div class="tools prep-tools">${this.img(hero)}
      ${this.tabs(icon('bag', 17) + t('出裝', 'Build', '出装'), icon('rune', 17) + t('銘文', 'Arcana', '铭文'))}
      <small>${context}<span>${hints.map((hint) => ' · ' + hint).join('')}</span></small>
      ${this.button(t('恢復推薦', 'Reset', '恢复推荐'), reset, 'ui-btn--ghost')}
    </div>`
    const select = (i: number) => () => {
      this.slot = i
      this.render()
    }
    const rune = (id: Rune) => icon(runeIcons[id], 22) + `<span>${statText(w(runeNames[id]))}</span>`
    if (this.secondary) {
      const presetList = presets
        .map((p, i) =>
          this.button(
            w(presetNames[i]),
            () => {
              this.profile.prepareRunes(hero, p)
              this.render()
            },
            'ui-btn--secondary',
            pressed(p.every((id, j) => runes[j] === id)),
          ),
        )
        .join('')
      const choices = RUNES.map((id) =>
        this.button(
          rune(id),
          () => {
            runes[slot] = id
            this.profile.prepareRunes(hero, runes)
            this.render()
          },
          'rune',
          pressed(id === runes[slot]),
        ),
      ).join('')
      return (
        tools +
        `<main class="scroll rune-page">
        <div class="three">${runes.map((id, i) => this.button(`<b>${i + 1}</b>${rune(id)}`, select(i), 'rune', pressed(i === slot))).join('')}</div>
        <div class="tools">${t('預設', 'Preset', '预设')} ${presetList}</div>
        <small>${t('選擇欄位後點選銘文，可重複裝備。', 'Choose a slot, then an Arcana bonus. Duplicate bonuses stack.', '选择栏位后点击铭文，可重复装备。')}</small>
        <div class="three">${choices}</div>
      </main>`
      )
    }
    const shift = (by: number) => {
      const next = slot + by
      const label = by > 0 ? t('延後', 'Move later', '延后') : t('提前', 'Move earlier')
      return this.button(
        icon(by > 0 ? 'right' : 'left', 18),
        () => {
          if (next < 0 || next >= build.length) return
          ;[build[slot], build[next]] = [build[next], build[slot]]
          this.profile.prepare(hero, build, runes)
          this.slot = next
          this.render()
        },
        'shift ui-btn--secondary',
        `data-shift="${by}" title="${label}" aria-label="${label}" ${next < 0 || next >= build.length ? 'disabled' : ''}`,
      )
    }
    const chosen = items[build[slot]]
    const slots = build
      .map((id, i) =>
        this.button(
          `<b>${i + 1}</b>${icon('item-' + id, 38)}<span>${w(items[id].name)}</span>`,
          select(i),
          'slot',
          pressed(i === slot) + ' data-slot-id="' + id + '"',
        ),
      )
      .join('')
    const options = Object.entries(groups).map(([value, label]) => ({ value, label: w(label) }))
    const catalog = itemList
      .filter((it) => it.id !== 'empty' && (this.group === 'all' || it.group === this.group))
      .map((it) => {
        const plan = build.slice()
        plan[slot] = it.id
        const allowed = validBuild(plan)
        return this.button(
          `${icon('item-' + it.id, 32)}<span>${w(it.name)}<small>${allowed ? coins(it.price) : icon('lock', 14) + t('裝備衝突', 'Conflict', '装备冲突')}</small></span>`,
          () => {
            if (it !== chosen && this.profile.prepare(hero, plan, runes)) this.render()
          },
          'item',
          pressed(it === chosen) + ' data-gear="' + it.id + '"' + (allowed ? '' : ' disabled'),
        )
      })
      .join('')
    const detail = `<div class="detail">
        ${picker(t('分類', 'Category', '分类'), 'name="group"', options, this.group)}
        ${shift(-1)}${shift(1)}
        <div class="scroll" tabindex="0" role="region" aria-labelledby="prep-item-name">
          <strong id="prep-item-name">${slot + 1} · ${w(chosen.name)}</strong>
          ${itemDetails(chosen, this.language())}
        </div>
      </div>`
    // Register the optional Custom button last so editing keeps the same focus target.
    return (
      tools +
      this.buildPicker() +
      `<div class="six">${slots}</div>
      <div class="gear-browser">
        ${detail}
        <small class="build-hint">${t('選擇欄位，用箭頭排序或點裝備替換。修改會存為所有模式共用的自訂方案。', 'Select a slot, then move it or replace its item. Edits save to Custom for all modes.', '选择栏位，用箭头排序或点击装备替换。修改会存为所有模式共用的自定义方案。')}</small>
        <main class="scroll catalog" data-scroll>${catalog}</main>
      </div>`
    )
  }

  private filterOwned(checked: boolean) {
    this.unlockFailed = false
    this.ownedOnly = checked
    // A filtered-out item must never be part of a purchase. Keep any owned pieces being tried on.
    if (checked) {
      const current = this.profile.loadout(this.hero)
      for (const slot of LOOK_SLOTS) {
        const piece = this.look[slot]
        if (piece && !this.profile.save.owned.includes(piece))
          this.look = setPiece(this.look, slot, current[slot] ?? (slot === 'skin' ? 'classic' : 'none'))
      }
      this.preview(this.hero, this.look)
    }
    this.render(true)
  }

  private stageEffect() {
    const { t, stageControls } = this
    if (this.lookSlot === 'recall' && stageControls?.previewRecall)
      return {
        label: t('預覽回城', 'Preview Recall', '预览回城'),
        attr: 'data-preview-recall',
        play: () => stageControls.previewRecall?.(),
      }
    if (this.lookSlot === 'signature' && this.look.signature && stageControls?.previewVFX)
      return {
        label: t('預覽特效', 'Preview VFX', '预览特效'),
        attr: 'data-preview-vfx',
        play: () => stageControls.previewVFX?.(),
      }
  }

  private wardrobeStage() {
    const { t, stageControls } = this
    const action = this.stageEffect() ?? {
      label: t('擺姿勢', 'Pose', '摆姿势'),
      attr: 'data-wardrobe-pose',
      play: () => stageControls?.salute(),
    }
    const turn = (step: number, label: string) =>
      this.button(
        icon(step < 0 ? 'left' : 'right', 18),
        () => stageControls?.rotate((step * Math.PI) / 4),
        'ui-btn--secondary',
        `aria-label="${label}"`,
      )
    return `<div class="fitting">
      ${this.heroSelect()}
      <div data-wardrobe-stage aria-hidden="true" title="${t('拖曳旋轉 360°', 'Drag to rotate 360°', '拖动旋转 360°')}"></div>
      <div class="pose-controls">
        ${turn(-1, t('向左轉', 'Rotate left', '向左转'))}
        ${this.button(action.label, action.play, 'ui-btn--secondary', action.attr)}
        ${turn(1, t('向右轉', 'Rotate right', '向右转'))}
      </div>
    </div>`
  }

  private bindStage() {
    const stage = this.root.querySelector<HTMLElement>('[data-wardrobe-stage]')
    const controls = this.stageControls
    if (!stage || !controls) return
    let drag: { id: number; x: number; y: number; moved: boolean } | undefined
    stage.onpointerdown = (e) => {
      if (drag || e.button !== 0) return
      stage.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
    }
    stage.onpointermove = (e) => {
      if (!drag || e.pointerId !== drag.id) return
      const dx = e.clientX - drag.x
      if (!drag.moved && Math.hypot(dx, e.clientY - drag.y) < 6) return
      drag.moved = true
      drag.x = e.clientX
      controls.rotate((dx * 2 * Math.PI) / stage.clientWidth)
    }
    stage.onpointerup = (e) => {
      if (drag?.id !== e.pointerId) return
      if (!drag.moved) {
        const effect = this.stageEffect()
        if (effect) effect.play()
        else controls.salute()
      }
      drag = undefined
    }
    stage.onlostpointercapture = (e) => {
      if (drag?.id === e.pointerId) drag = undefined
    }
  }

  private offer(look: Look) {
    const missing = lookItems(look).filter((id) => !this.profile.save.owned.includes(id))
    const current = this.lookSlot === 'presets' ? undefined : look[this.lookSlot]
    return {
      current,
      count: missing.length,
      cost: this.profile.cost(look),
      reward: current && isReward(current) && missing.includes(current) ? current : missing.find(isReward),
      offline: !account.state.enabled && missing.some(isPremium),
      login: missing.length > 0 && guest(),
    }
  }

  private async applyLook(hero: HeroId, look: Look) {
    if (this.unlocking) return
    const { cost, reward, offline, login } = this.offer(look)
    if (login) return account.signIn()
    if (reward || offline || !Number.isFinite(cost)) return
    if (!cost || !account.state.enabled) {
      if (this.profile.equip(hero, look)) this.render()
      return
    }

    this.unlocking = true
    this.unlockFailed = false
    this.render()
    let unlocked = false
    try {
      unlocked = await account.unlock(hero, look)
    } catch {
      // Leave the preview available to retry. Never spend from the local cache.
    } finally {
      this.unlocking = false
      this.unlockFailed = !unlocked && hero === this.hero && sameLook(look, this.look)
      if (this.root.open) this.render()
    }
  }

  private wardrobe() {
    const { t, w, hero, look, profile, lookSlot, ownedOnly } = this
    const { owned } = profile.save
    const tryOn = (next: Look) => {
      this.unlockFailed = false
      this.look = next
      this.preview(hero, next)
      this.stageEffect()?.play()
      this.render()
    }
    const signature = signatureOf(hero)
    const slots = lookTabs
      .map((slot) => {
        const mark =
          slot === 'presets'
            ? icon('star', 18)
            : slot === 'recall' && (!look.recall || look.recall === 'classic')
              ? icon('recall', 18)
              : slot === 'signature' && !look.signature
                ? icon('rune', 18)
                : cosmeticIcon(look[slot] ?? (slot === 'skin' ? 'classic' : 'none'))
        const label = w(slotNames[slot])
        const short =
          this.language() === 'en' && (slot === 'skin' || slot === 'back' || slot === 'presets')
            ? { skin: 'Color', back: 'Back', presets: 'Sets' }[slot]
            : label
        return this.button(
          `<span class="slot-art">${mark}</span>${short === label ? label : `<span class="slot-full">${label}</span><span class="slot-short">${short}</span>`}`,
          () => {
            this.lookSlot = slot
            this.stageEffect()?.play()
            this.render(true)
          },
          '',
          `data-look-slot="${slot}" aria-label="${label}" ${pressed(lookSlot === slot)}`,
        )
      })
      .join('')
    const price = (cost: number) =>
      cost ? coins(cost) : `<small class="win">${icon('check', 14)}${t('已擁有', 'Owned', '已拥有')}</small>`
    const presetCards = () =>
      outfits
        .filter(({ look }) => !ownedOnly || owns(owned, look))
        .map(({ id, name, look: next }) => {
          const pieces = lookItems(next)
            .map((piece) => w(lookNames[piece]))
            .join(' · ')
          const art = tint(next.skin ?? 'classic') + SLOTS.map((slot) => pin(next[slot] ?? 'none')).join('')
          return this.button(
            `<span class="set-art">${art}</span>${w(name)}${price(profile.cost(next))}`,
            () => tryOn(next),
            'outfit',
            `data-look-item="${id}" ${pressed(sameLook(look, next))} title="${escapeHtml(pieces)}"`,
          )
        })
        .join('')
    const pieceCards = (slot: Exclude<LookTab, 'presets'>) => {
      const selected = look[slot] ?? (slot === 'skin' || slot === 'recall' ? 'classic' : 'none')
      const card = (id: Cosmetic | 'none') => {
        const unlocked = id === 'none' || owned.includes(id)
        if (ownedOnly && !unlocked) return ''
        const grade = id === 'none' ? '' : rarity[id]
        const badge = grade ? `<span class="grade">${w(rarityNames[grade])}</span>` : ''
        const reward = id !== 'none' && isReward(id)
        const { user } = account.state
        const hint = reward
          ? rewardHint(
              id,
              this.language(),
              user ? account.ranked : undefined,
              user ? account.online : undefined,
            )
          : ''
        const status = unlocked
          ? price(0)
          : reward
            ? `<small class="locked">${icon('lock', 14)}${t('未解鎖', 'Locked', '未解锁')}</small>`
            : price(prices[id])
        const art = slot === 'recall' && id === 'classic' ? icon('recall') : cosmeticIcon(id)
        const name = w(lookNames[id])
        const title =
          slot === 'signature' && id !== 'none'
            ? `<small class="signature-owner">${w(heroes[hero].name)}</small><strong>${name}</strong>`
            : name
        return this.button(
          `<span class="piece-art">${art}</span>
           <span>${title}<span class="piece-info">${badge}${status}</span>
           ${hint ? `<small class="reward-hint">${hint}</small>` : ''}</span>`,
          () => tryOn(setPiece(look, slot, id)),
          'piece',
          `data-look-item="${id}" data-rarity="${grade}" ${pressed(selected === id)}`,
        )
      }
      if (slot === 'skin') return SKINS.map(card).join('')
      if (slot === 'recall') return RECALLS.map(card).join('')
      if (slot === 'signature') {
        if (!signature) {
          const names = HERO_IDS.filter(signatureOf)
            .map((id) => w(heroes[id].name))
            .join(' · ')
          return `<p>${t('切換英雄，試穿專屬造型', 'Switch heroes to try a Signature', '切换英雄，试穿专属造型')}<br>${names}</p>`
        }
        const skin = card(signature)
        return skin
          ? skin + card('none')
          : `<p>${t('尚未擁有此英雄的專屬造型', 'No Signature owned for this hero yet', '尚未拥有此英雄的专属造型')}</p>`
      }
      return ['none' as const, ...SLOT_ITEMS[slot]].map(card).join('')
    }

    const equipped = sameLook(profile.loadout(hero), look)
    const { current, cost, count, reward, offline, login } = this.offer(look)
    const enough = profile.save.coins >= cost
    const signingIn = login && account.state.phase === 'signing-in'
    const label = () => {
      if (this.unlocking) return t('解鎖中…', 'Unlocking…', '解锁中…')
      if (login) return this.googleSignIn()
      if (equipped) return t('已裝備', 'Equipped', '已装备')
      if (offline) return t('需連線登入', 'Online only', '需联网登录')
      if (reward) return t('未解鎖', 'Locked', '未解锁')
      if (!enough) return t('金幣不足', 'Need coins', '金币不足')
      if (this.unlockFailed && cost) return t('重試解鎖', 'Retry unlock', '重试解锁')
      return cost ? t('解鎖並裝備', 'Unlock & equip', '解锁并装备') : t('裝備', 'Equip', '装备')
    }
    const summary = reward
      ? `<small class="locked">${icon('lock', 16)} ${w(lookNames[reward])}</small>`
      : cost
        ? `<small>${t(`共 ${count} 件`, count === 1 ? '1 item' : `${count} items`, `共 ${count} 件`)}</small>${coins(cost)}`
        : `<small>${look.signature ? w(lookNames[look.signature]) : t('解鎖後全英雄共用', 'Unlocks for all heroes', '解锁后全英雄共用')}</small>`
    const sync =
      login && !reward ? `<small>${t('跨裝置保存', 'Unlock & sync looks', '跨设备保存')}</small>` : ''
    const die = `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
      <g transform="rotate(-12 12 12)">
        <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
        <path stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M8 8h0M16 8h0M12 12h0M8 16h0M16 16h0"/>
      </g></svg>`
    // Register the persistent actions before the variable-length catalogue for stable pad focus.
    const disabled = this.unlocking || signingIn || equipped || (!login && (offline || !!reward || !enough))
    const applyAttrs =
      'data-look-apply aria-describedby="wardrobe-total"' +
      (login ? ' data-look-login' : '') +
      (disabled ? ' disabled' : '')
    const randomLabel = t('隨機造型', 'Random', '随机造型')
    const random = this.button(
      `${die}<span>${randomLabel}</span>`,
      () => tryOn(randomLook(ownedOnly ? owned : undefined, hero)),
      'ui-btn--secondary',
      `data-look-random aria-label="${randomLabel}" title="${randomLabel}"`,
    )
    const apply = this.button(
      label(),
      () => void this.applyLook(hero, look),
      login ? 'ui-google-btn' : 'primary ui-btn--primary',
      applyAttrs,
    )
    const cards = lookSlot === 'presets' ? presetCards() : pieceCards(lookSlot)
    // Register the optional action last so trying on a piece preserves its catalogue focus.
    const giftLabel = t('贈送好友', 'Gift to Friend', '赠送好友')
    const gift = giftable(current)
      ? this.button(
          `${socialIcon('gift')}<span class="gift-full">${giftLabel}</span><span class="gift-short">${t('送禮', 'Gift', '送礼')}</span>`,
          () => this.giftToFriend?.(current),
          'ui-btn--secondary',
          `data-look-gift="${current}" aria-label="${giftLabel}" title="${giftLabel}" aria-haspopup="dialog"`,
        )
      : ''
    const footer = `<footer>
      ${gift ? `<div class="ui-footer-aux look-tools">${random}${gift}</div>` : random}
      <div class="look-total" id="wardrobe-total" role="status">${summary}${sync}</div>
      ${apply}
    </footer>`
    return `<div class="tabs ui-tabs-bar" role="group" aria-label="${w(titles.wardrobe)}">${slots}</div>
      <main class="scroll boutique" data-catalogue="${lookSlot}" data-scroll aria-label="${w(slotNames[lookSlot])}">
        ${cards || `<p>${t('尚未擁有完整套裝', 'No complete outfits owned yet', '尚未拥有完整套装')}</p>`}
      </main>${footer}`
  }

  private resultTabs() {
    const { t } = this
    const labels = {
      report: t('戰報', 'Report', '战报'),
      charts: t('圖表', 'Charts', '图表'),
      teams: t('全場', 'Teams', '全场'),
    }
    return `<div class="tabs ui-tabs-bar" role="group" aria-label="${t('結算', 'Results', '结算')}">${(['report', 'charts', 'teams'] as const)
      .map((key) =>
        this.button(
          labels[key],
          () => {
            this.resultTab = key
            this.render(true)
          },
          '',
          `data-result-tab="${key}" ${pressed(this.resultTab === key)}`,
        ),
      )
      .join('')}</div>`
  }

  private crown(key: Standing['medal'] | 'winner') {
    return key ? crownBadge(this.language(), key) : ''
  }

  private isBot(p: Standing) {
    // The terminal frame also marks humans under temporary AI control as bots.
    return p.bot && !this.social?.isHuman(p.id)
  }

  private playerName(p: Standing) {
    return this.isBot(p) || !p.name ? this.w(heroes[p.hero].name) : escapeHtml(p.name)
  }

  private playerChart(r: Receipt) {
    const { t, w, metric } = this
    const { totals, max } = measure(r.players, metric)
    const pills = metrics
      .map((key) =>
        this.button(
          w(metricNames[key]),
          () => {
            this.metric = key
            this.render()
          },
          '',
          `data-metric="${key}" ${pressed(metric === key)}`,
        ),
      )
      .join('')
    const sides = [r.me.team, 1 - r.me.team]
      .map((side, i) => {
        const label = i ? t('敵方', 'Enemies', '敌方') : t('我方', 'Allies')
        const total = totals[side]
        const rows = r.players
          .filter((p) => p.team === side)
          .map((p) => {
            const n = Math.round(p.score[metric])
            const name = this.playerName(p)
            const self = r.me.id === p.id
            return `<div class="player-bar${self ? ' personal' : ''}" data-standing="${p.id}">
          ${this.img(p.hero)}
          <div class="bar-id"><bdi title="${name}">${name}</bdi>${this.crown(p.winner ? 'winner' : p.medal)}</div>
          <div class="bar-gauge" aria-hidden="true"><i style="width:${percent(n, max)}%"></i></div>
          <strong>${n}</strong><small>${+percent(n, total).toFixed(1)}%</small>
        </div>`
          })
          .join('')
        return `<section class="${i ? 'foes' : 'allies'}"><h4>${label} <span>${total}</span></h4>${rows}</section>`
      })
      .join('')
    return `<main class="player-charts"><div role="group" aria-label="${w(metricNames[metric])}" class="chart-controls ui-segmented">${pills}</div>
      <div class="chart-teams scroll" data-scroll>${sides}</div></main>`
  }

  private rewardOffer(reward: number) {
    const { t } = this
    const busy = account.state.phase === 'signing-in'
    const label = busy
      ? t('登入中…', 'Signing in…', '登录中…')
      : t('Google 登入領取', 'Claim with Google', 'Google 登录领取')
    return `<aside class="reward-offer">
      <div id="reward-terms">
        <span>${t('本場可領', 'Reward', '本场可领')} ${coins(reward, true)}</span>
        <small>${t('首次登入再送 +300 金幣', 'First sign-in +300', '首次登录再送 +300 金币')}</small>
      </div>
      ${this.button(google + label, () => account.claimAndSignIn(), 'ui-google-btn', 'data-claim-reward aria-describedby="reward-terms"' + (busy ? ' disabled' : ''))}
    </aside>`
  }

  private rankResult({ onlineId, match }: Receipt) {
    const { t, w } = this
    if (!onlineId && !match.ranked) return ''
    const change = onlineId && account.lastRanked?.id === onlineId ? account.lastRanked : undefined
    if (onlineId && !change)
      return `<small role="status">${t('等待排位結算…', 'Rank update pending…', '等待排位结算…')}</small>`

    const rank = onlineId ? account.ranked : this.profile.save
    const tierName = rank ? `${w(ranks[tier(rank.stars)])} ${progress(rank.stars)}` : ''
    const bonus = change?.bonus ? `<b class="win">+${change.bonus}</b>` : ''
    const afk = change?.afk ? `<b class="loss">${t('掛機', 'AFK', '挂机')}</b>` : ''
    return `<div class="rank-result" role="status">
      <div class="shield">${icon('ranked', 18)} ${tierName} <span>${this.change(change ?? match)}</span></div>
      <small>${w(starProtection)} ${rank ? rank.protection + '/100' : ''} ${bonus}${afk}</small>
    </div>`
  }

  private result(r: Receipt) {
    const { match: m, me } = r
    const { t, w } = this
    const confirmed = account.lastMastery
    const gain = r.gain ?? (confirmed && confirmed.id === r.resultKey && confirmed.hero === me.hero ? confirmed : undefined)
    const mode = r.onlineId ? t('排位賽', 'Ranked', '排位赛') : this.mode(m)
    const title = `<div class="summary"><b>${mode}</b>
      <span class="win">${r.kills[me.team]}</span> / <span class="loss">${r.kills[1 - me.team]}</span>
      ${icon('clock', 16)} ${time(m.seconds)} ${guest() ? '' : coins(m.reward, true)}
      ${cardButton(this.language())}</div>`
    const again = this.queued
      ? t('再次配對', 'Queue again', '再次匹配')
      : t('再來一局', 'Play again', '再来一局')
    const actions = `
      ${this.button(icon('exit', 18) + t('回大廳', 'Back to Home', '回大厅'), this.close, 'ui-btn--secondary', 'data-back')}
      ${this.button(icon('play', 18) + again, this.rematch!, 'primary ui-btn--primary', 'data-rematch')}`
    const footer = `<footer>${guest() ? this.rewardOffer(m.reward) : ''}${actions}</footer>`
    if (this.resultTab === 'charts') return title + this.playerChart(r) + footer
    if (this.resultTab === 'teams') {
      const scales = new Map(metrics.map((key) => [key, measure(r.players, key).max]))
      const cell = (p: Standing, key: Metric) => {
        const n = Math.round(p.score[key])
        return `<td data-stat="${key}" style="--share:${percent(n, scales.get(key)!)}%">${n}</td>`
      }
      const social = this.social
      const rows = [me.team, 1 - me.team]
        .map((side, i) => {
          const team = r.players.filter((p) => p.team === side)
          const label = i ? t('敵方', 'Enemies', '敌方') : t('我方', 'Allies')
          return `<tbody class="${i ? 'foes' : 'allies'}">
          <tr class="team-label"><td colspan="${social ? 10 : 9}">${label} · ${r.kills[side]}</td></tr>${team
            .map(
              (p) =>
                `<tr class="${p.id === me.id ? 'personal' : ''}"><td><div>${this.img(p.hero)}
            <span><bdi>${this.playerName(p)}</bdi><small>${this.isBot(p) ? 'AI' : p.name ? w(heroes[p.hero].name) : p.id === me.id ? t('你', 'You') : t('玩家', 'Player')}</small></span>
            ${awardBadges(this.language(), p)}</div></td>
            ${social ? `<td class="result-social" data-result-seat="${p.id}"></td>` : ''}<td>${kda(p.score)}</td>
            ${cell(p, 'damage')}${cell(p, 'taken')}<td>${p.values[2]}%</td>
            ${cell(p, 'earned')}${cell(p, 'towers')}${cell(p, 'healed')}<td>${p.score.lastHits}</td></tr>`,
            )
            .join('')}</tbody>`
        })
        .join('')
      return (
        title +
        (social ? '<div class="warning" role="status" data-social-error hidden></div>' : '') +
        `<main class="scroll board" data-scroll><table>
        <thead><tr><th>${t('玩家', 'Player')}</th>${social ? `<th class="result-social">${t('互動', 'Social', '互动')}</th>` : ''}<th>K / D / A</th>
        ${axes
          .slice(0, 5)
          .map((label) => `<th>${w(label)}</th>`)
          .join('')}
        <th>${t('治療', 'Heals', '治疗')}</th><th>${t('尾刀', 'CS')}</th></tr></thead>
        ${rows}</table></main>` +
        footer
      )
    }
    return (
      title +
      `<main class="overview scroll" data-scroll>
      ${gain ? masteryGain(this.language(), gain) : ''}
      <section class="hero-result">
        <b class="verdict${r.won ? '' : ' loss'}">${this.outcome(r.won)}</b>
        ${this.img(me.hero)}
        <h3>${w(heroes[me.hero].name)}</h3>
        ${awardBadges(this.language(), me, 'full')}
        <strong>${kda(m)}</strong>${this.rankResult(r)}
      </section>
      ${radar(axes.map(w), me.values, me.axes)}
      <div class="team-summary">
        ${comparison(this.language(), r.players, me.team)}
        ${goldPlot(this.language(), r.gold, me.team)}
      </div>
      </main>` +
      footer
    )
  }
}
