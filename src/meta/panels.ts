import { picker, isPicker } from '../ui/fields.ts'
import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import { buildPresets, itemList, items, type Item } from '../sim/items.ts'
import { ACCESSORIES, HERO_IDS, RUNES, SKINS } from '../sim/types.ts'
import type { Accessory, HeroId, Lane, Lang, Look, Mode, Rune, Skin, Words } from '../sim/types.ts'
import { icon } from '../ui/icons.ts'
import { crest, pin, radar, tint } from './graphics.ts'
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
import {
  decode,
  defaults,
  MAX_BYTES,
  presets,
  prices,
  Profile,
  progress,
  ranks,
  tier,
  validBuild,
} from './profile.ts'
import type { Match, Receipt } from './profile.ts'

export type Tab = 'rank' | 'prep' | 'wardrobe' | 'backup'
const titles: Record<Tab, Words> = {
  rank: ['排位紀錄', 'Ranked record', '排位记录'],
  prep: ['備戰', 'Loadouts', '备战'],
  wardrobe: ['造型間', 'Wardrobe', '造型间'],
  backup: ['本機存檔', 'Local save', '本机存档'],
}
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
  haste: ['冷卻縮減 +3%', 'Cooldown −3%', '冷却缩减 +3%'],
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
export const lookNames: Record<Accessory | Skin | 'none', Words> = {
  classic: ['原味', 'Original', '原味'],
  mint: ['薄荷', 'Mint', '薄荷'],
  peach: ['蜜桃', 'Peach', '蜜桃'],
  sky: ['晴空', 'Sky', '晴空'],
  lilac: ['丁香', 'Lilac', '丁香'],
  none: ['不配戴', 'None', '不佩戴'],
  frame: ['《蒙娜麗蛙》畫框', 'Mona Froga frame', '《蒙娜丽蛙》画框'],
  exam: ['奶蛙學 100 分試卷帽', 'Perfect score hat', '奶蛙学 100 分试卷帽'],
  shades: ['全脂黑墨鏡', 'Full-fat shades', '全脂黑墨镜'],
  boba: ['頭頂珍奶杯', 'Boba crown', '头顶珍奶杯'],
  chain: ['西格瑪大金鍊', 'Sigma gold chain', '西格玛大金链'],
  sticker: ['過期折扣貼紙', 'Expired sticker', '过期折扣贴纸'],
  pacifier: ['超大奶嘴', 'Giant pacifier', '超大奶嘴'],
}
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
const medal = (name: string) => (name ? `<b class="medal">${name}</b>` : '')
const coins = (n: number, plus = false) => `<b class="coin">${icon('coin', 18)}${plus ? '+' : ''}${n}</b>`
const pressed = (selected: boolean) => `aria-pressed="${selected}"`

export class Panels {
  private root: HTMLDialogElement
  private actions: (() => void)[] = []
  private secondary = false
  private resultTab: 'report' | 'charts' | 'teams' = 'report'
  private metric: Metric = 'damage'
  private slot = 0
  private group: keyof typeof groups = 'all'
  private look: Look = {}
  private pending = ''
  private message?: Words
  private fileRead = 0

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
  ) {
    this.root = host.ownerDocument.createElement('dialog')
    host.append(this.root)
    this.root.className = 'mh-meta mh-' + tab
    this.root.addEventListener('cancel', (e) => {
      e.preventDefault()
      this.close()
    })
    this.root.onclick = (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-act]')
      if (button && !button.disabled) this.actions[Number(button.dataset.act)]?.()
    }
    this.root.onchange = (e) => {
      const el = e.target
      if (isPicker(el)) {
        if (el.name === 'hero') this.choose(el.value as HeroId)
        if (el.name === 'group') {
          this.group = el.value as keyof typeof groups
          this.render(true)
        }
      }
      if (el instanceof HTMLInputElement && el.files?.length) void this.read(el.files[0])
    }
  }

  mount() {
    this.choose(this.hero)
    this.root.showModal()
  }
  dispose() {
    this.fileRead++
    this.root.close()
    this.root.remove()
  }
  private choose(hero: HeroId) {
    this.hero = hero
    this.slot = 0
    this.group = 'all'
    if (this.tab === 'wardrobe') {
      const { skin, accessory } = this.profile.loadout(hero)
      this.look = { skin, accessory }
      this.preview(hero, this.look)
    }
    this.render(true)
  }
  private w = (words: Words) => tr(this.language(), words)
  private t = (tw: string, en: string, cn = tw) => tx(this.language(), tw, en, cn)
  private img(id: HeroId) {
    return `<img class="face" draggable="false" alt="" src="${escapeHtml(this.portrait(id))}">`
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
    return `<div class="tabs">${[first, second]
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
    const previous = this.root.querySelector<HTMLElement>('[data-scroll]')?.scrollTop ?? 0
    const focus = this.root.querySelector<HTMLElement>(':focus')
    const control = focus?.dataset.act
      ? `[data-act="${focus.dataset.act}"]`
      : isPicker(focus)
        ? `.game-picker[name="${focus.getAttribute('name')}"]`
        : ''
    this.actions = []
    const { tab, t, w, receipt: r } = this
    const title =
      tab === 'result'
        ? this.resultTab !== 'report'
          ? this.outcome(r!.won)
          : t('結算', 'Results', '结算')
        : w(titles[tab])
    const symbol = { rank: 'ranked', prep: 'bag', wardrobe: 'wardrobe', backup: 'save', result: 'score' }[
      tab
    ]
    const tools = r ? this.resultTabs() : tab === 'prep' || tab === 'wardrobe' ? this.heroSelect() : ''
    const warning =
      this.profile.status === 'saved'
        ? ''
        : this.profile.status === 'memory'
          ? t(
              '無法儲存，離開前請匯出存檔。',
              'Storage unavailable. Export before leaving.',
              '无法保存，离开前请导出存档。',
            )
          : t(
              '存檔損毀，暫存於記憶體。匯入有效備份即可修復。',
              'Unreadable save. Import a valid backup to resume saving.',
              '存档损坏，暂存于内存。导入有效备份即可修复。',
            )
    const header = `<header><h2 class="${r && !r.won ? 'loss' : ''}">${icon(symbol)}${title}</h2>
      ${tools}${!r ? coins(this.profile.save.coins) : ''}
      ${this.button(icon('close', 21), this.close, 'close', `aria-label="${t('關閉', 'Close', '关闭')}"`)}
    </header>`
    const body =
      tab === 'rank'
        ? this.record()
        : tab === 'prep'
          ? this.prep()
          : tab === 'wardrobe'
            ? this.wardrobe()
            : tab === 'backup'
              ? this.backup()
              : this.result(r!)
    this.root.setAttribute('aria-label', title)
    this.root.lang = this.language() === 'en' ? 'en' : this.language() === 'tw' ? 'zh-Hant' : 'zh-Hans'
    this.root.innerHTML = `<div class="surface">${header}${warning ? `<div class="warning" role="status">${warning}</div>` : ''}${body}</div>`
    const scroll = this.root.querySelector<HTMLElement>('[data-scroll]')
    if (scroll && !reset) scroll.scrollTop = previous
    if (control && this.root.open)
      this.root.querySelector<HTMLElement>(control)?.focus({ preventScroll: true })
  }

  private outcome(won: boolean) {
    return won ? this.t('勝利', 'Victory', '胜利') : this.t('落敗', 'Defeat', '落败')
  }
  private mode(m: Match) {
    return (
      (m.ranked ? this.t('排位', 'Ranked') + ' · ' : '') +
      (m.mode === 'duel' ? '1v1' : m.mode === 'aram' ? this.t('大亂鬥', 'ARAM', '大乱斗') : '5v5')
    )
  }
  private change(m: Match) {
    if (!m.ranked) return ''
    if (m.protected) return icon('shield', 18) + this.t('保星', 'Protected')
    return (m.delta > 0 ? '+' : '') + m.delta + icon('star', 17)
  }
  private record() {
    const { t, w } = this
    const { stars, history, protection } = this.profile.save
    const level = tier(stars),
      count = progress(stars)
    const top = level === ranks.length - 1
    const winRate = history.length
      ? Math.round((history.filter((m) => m.won).length / history.length) * 100) + '%'
      : '—'
    const rows = history
      .map((m) => {
        const date = new Date(m.at)
        return `<div class="match">
        ${this.img(m.hero)}
        <div><strong>${w(heroes[m.hero].name)}</strong><small>${this.mode(m)}</small></div>
        <div><b class="${m.won ? 'win' : 'loss'}">${this.outcome(m.won)}</b> ${medal(m.medal)}
        <small>${kda(m)}</small></div>
        <div><span>${this.change(m)}</span><small>${coins(m.reward, true)}</small></div>
        <div><span>${time(m.seconds)}</span><small>${date.getMonth() + 1}/${date.getDate()}</small></div>
      </div>`
      })
      .join('')
    return `<main class="record">
      <section class="ladder">
        ${crest(level)}
        <h3>${w(ranks[level])}</h3>
        <div class="stars">${
          top
            ? icon('star') + count
            : Array.from(
                { length: 5 },
                (_, i) => `<span class="${i < count ? '' : 'dim'}">${icon('star')}</span>`,
              ).join('')
        }</div>
        ${top ? '' : `<small>${t('再贏', 'Win', '再赢')} ${5 - count} ${t('場晉級', 'to reach', '场晋级')} ${w(ranks[level + 1])}</small>`}
        <div class="shield">${icon('shield', 20)} ${t('保星值', 'Protection')} ${protection}/100</div>
        <div class="protection" role="meter" aria-label="${t('保星值', 'Protection')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${protection}"><i style="width:${protection}%"></i></div>
        <small>${t('排位勝 +25、敗 +10。集滿 100 抵銷一次掉星。', 'Ranked wins add 25, losses add 10. At 100, keep your next lost star.', '排位胜 +25、败 +10。集满 100 抵消一次掉星。')}</small>
      </section>
      <section class="history">
        <h4>${icon('clock', 19)} ${t('近期戰績', 'Recent games', '近期战绩')} · ${history.length}
        <small>${t('勝率', 'Wins', '胜率')} ${winRate}</small></h4>
        <div class="scroll" data-scroll>${recentForm(this.language(), history)}${
          rows ||
          `<div class="empty">${icon('classic', 42)}
          ${t('完成第一場對戰，留下你的紀錄。', 'Finish a match to start your record.', '完成第一场对战，留下你的记录。')}</div>`
        }</div>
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
    return `<div class="build-picker" role="group" aria-label="${t('出裝方案', 'Item builds', '出装方案')}">${choices.join('')}</div>`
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
    const hints = []
    if (!this.secondary) hints.push(t('點選方案立即套用', 'Tap a build to equip', '点击方案立即应用'))
    if (this.profile.status === 'saved') hints.push(t('自動儲存', 'Auto-save', '自动保存'))
    const tools = `<div class="tools prep-tools">${this.img(hero)}
      ${this.tabs(icon('bag', 17) + t('出裝', 'Items', '出装'), icon('rune', 17) + t('銘文', 'Arcana', '铭文'))}
      <small>${mode}<span>${hints.map((hint) => ' · ' + hint).join('')}</span></small>
      ${this.button(t('恢復推薦', 'Reset', '恢复推荐'), reset)}
    </div>`
    const select = (i: number) => () => {
      this.slot = i
      this.render()
    }
    const rune = (id: Rune) => icon(runeIcons[id], 22) + w(runeNames[id])
    if (this.secondary) {
      const presetList = presets
        .map((p, i) =>
          this.button(
            w(presetNames[i]),
            () => {
              this.profile.prepareRunes(hero, p)
              this.render()
            },
            '',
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
        'shift',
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
        <div class="scroll" tabindex="0"><strong>${slot + 1} · ${w(chosen.name)}</strong> ${w(chosen.desc)}</div>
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

  private wardrobe() {
    const { t, w, hero, look, profile } = this
    const current = profile.loadout(hero)
    const equipped = current.skin === look.skin && current.accessory === look.accessory
    const cost = profile.cost(look)
    const enough = profile.save.coins >= cost
    const price = (id: Skin | Accessory | 'none') =>
      id === 'none' || profile.save.owned.includes(id)
        ? `<small class="win">${icon('check', 14)}${t('已擁有', 'Owned', '已拥有')}</small>`
        : coins(prices[id])
    const tryOn = (next: Look) => {
      this.look = next
      this.preview(hero, next)
      this.render()
    }
    const skins = SKINS.map((id) =>
      this.button(
        tint(id) + w(lookNames[id]) + price(id),
        () => tryOn({ ...look, skin: id }),
        'sample',
        pressed(look.skin === id),
      ),
    ).join('')
    const accessories = (['none', ...ACCESSORIES] as const)
      .map((id) =>
        this.button(
          pin(id) + w(lookNames[id]) + price(id),
          () => tryOn({ ...look, accessory: id === 'none' ? undefined : id }),
          'sample',
          pressed((look.accessory ?? 'none') === id),
        ),
      )
      .join('')
    const label = equipped
      ? t('已裝備', 'Equipped', '已装备')
      : !enough
        ? t('金幣不足', 'Need coins', '金币不足')
        : cost
          ? t('解鎖並裝備', 'Unlock & equip', '解锁并装备')
          : t('裝備', 'Equip', '装备')
    const apply = () => {
      if (profile.equip(hero, look)) this.render()
    }
    return `<main class="scroll boutique" data-scroll>
      <h4>${t('色彩', 'Dyes')}</h4><div class="dyes">${skins}</div>
      <h4>${t('配件', 'Accessories')}</h4><div class="pins">${accessories}</div>
      </main>
      <footer><small>${t('解鎖後全英雄共用', 'Unlocks for all heroes', '解锁后全英雄共用')}</small>
      ${this.button(label + (cost ? coins(cost) : ''), apply, 'primary', equipped || !enough ? 'disabled' : '')}</footer>`
  }

  private resultTabs() {
    const { t } = this
    const labels = {
      report: t('戰報', 'Report', '战报'),
      charts: t('圖表', 'Charts', '图表'),
      teams: t('全場', 'Teams', '全场'),
    }
    return `<div class="tabs">${(['report', 'charts', 'teams'] as const)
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

  private playerName(p: Standing) {
    return p.bot || !p.name ? this.w(heroes[p.hero].name) : escapeHtml(p.name)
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
          <div class="bar-id"><bdi title="${name}">${name}</bdi>${medal(p.medal)}</div>
          <div class="bar-gauge" aria-hidden="true"><i style="width:${percent(n, max)}%"></i></div>
          <strong>${n}</strong><small>${+percent(n, total).toFixed(1)}%</small>
        </div>`
          })
          .join('')
        return `<section class="${i ? 'foes' : 'allies'}"><h4>${label} <span>${total}</span></h4>${rows}</section>`
      })
      .join('')
    return `<main class="player-charts"><div role="group" aria-label="${w(metricNames[metric])}" class="chart-controls">${pills}</div>
      <div class="chart-teams scroll" data-scroll>${sides}</div></main>`
  }

  private result(r: Receipt) {
    const { match: m, me } = r
    const { t, w } = this
    const { stars, protection } = this.profile.save
    const title = `<div class="summary"><b>${this.mode(m)}</b>
      <span class="win">${r.kills[me.team]}</span> / <span class="loss">${r.kills[1 - me.team]}</span>
      ${icon('clock', 16)} ${time(m.seconds)} ${coins(m.reward, true)}</div>`
    const footer = `<footer>
      ${this.button(icon('exit', 18) + t('回大廳', 'Lobby', '回大厅'), this.close)}
      ${this.button(icon('play', 18) + t('再來一局', 'Play again', '再来一局'), this.rematch!, 'primary', 'data-rematch')}
    </footer>`
    if (this.resultTab === 'charts') return title + this.playerChart(r) + footer
    if (this.resultTab === 'teams') {
      const scales = new Map(metrics.map((key) => [key, measure(r.players, key).max]))
      const cell = (p: Standing, key: Metric) => {
        const n = Math.round(p.score[key])
        return `<td data-stat="${key}" style="--share:${percent(n, scales.get(key)!)}%">${n}</td>`
      }
      const rows = [me.team, 1 - me.team]
        .map((side, i) => {
          const team = r.players.filter((p) => p.team === side)
          const label = i ? t('敵方', 'Enemies', '敌方') : t('我方', 'Allies')
          return `<tbody class="${i ? 'foes' : 'allies'}">
          <tr class="team-label"><td colspan="9">${label} · ${r.kills[side]}</td></tr>${team
            .map(
              (p) =>
                `<tr class="${p.id === me.id ? 'personal' : ''}"><td><div>${this.img(p.hero)}
            <span><bdi>${this.playerName(p)}</bdi><small>${p.bot ? 'AI' : p.name ? w(heroes[p.hero].name) : p.id === me.id ? t('你', 'You') : t('玩家', 'Player')}</small></span>
            ${medal(p.medal)}</div></td><td>${kda(p.score)}</td>
            ${cell(p, 'damage')}${cell(p, 'taken')}<td>${p.values[2]}%</td>
            ${cell(p, 'earned')}${cell(p, 'towers')}${cell(p, 'healed')}<td>${p.score.lastHits}</td></tr>`,
            )
            .join('')}</tbody>`
        })
        .join('')
      return (
        title +
        `<main class="scroll board" data-scroll><table>
        <thead><tr><th>${t('玩家', 'Player')}</th><th>K / D / A</th>
        ${axes
          .slice(0, 5)
          .map((label) => `<th>${w(label)}</th>`)
          .join('')}
        <th>${t('治療', 'Heals', '治疗')}</th><th>${t('尾刀', 'CS')}</th></tr></thead>
        ${rows}</table></main>` +
        footer
      )
    }
    const rank = m.ranked
      ? `<div class="shield">${icon('ranked', 20)} ${w(ranks[tier(stars)])} ${progress(stars)} · ${this.change(m)}</div>
      <small>${t('保星值', 'Protection')} ${protection}/100</small>`
      : ''
    return (
      title +
      `<main class="overview scroll" data-scroll>
      <section class="hero-result">
        <b class="verdict${r.won ? '' : ' loss'}">${this.outcome(r.won)}</b>
        ${this.img(me.hero)}
        <h3>${w(heroes[me.hero].name)} ${medal(me.medal)}</h3>
        <strong>${kda(m)}</strong>${rank}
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

  private async read(file: File) {
    const token = ++this.fileRead
    let source = ''
    if (file.size <= MAX_BYTES) {
      try {
        source = await file.text()
      } catch {
        /* Report a failed read like an invalid file. */
      }
    }
    if (this.fileRead === token) this.checkBackup(source)
  }

  private checkBackup(raw: string) {
    this.fileRead++
    this.pending = decode(raw) ? raw : ''
    this.message = this.pending
      ? undefined
      : [
          '無效或不支援的存檔，原紀錄未變更。',
          'Invalid or unsupported save. Nothing changed.',
          '无效或不支持的存档，原记录未更改。',
        ]
    this.render()
  }
  private download() {
    const file = new Blob([this.profile.encode()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = 'honor-of-milky-' + new Date().toISOString().slice(0, 10) + '.json'
    this.root.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }
  private backup() {
    const { t, w } = this
    const incoming = this.pending && decode(this.pending)
    if (incoming) {
      const confirm = () => {
        this.profile.restore(this.pending)
        this.pending = ''
        this.message = ['已匯入存檔。', 'Save imported.', '已导入存档。']
        this.render()
      }
      const cancel = () => {
        this.pending = ''
        this.render()
      }
      return `<main class="transfer scroll">
        <h3>${t('取代目前存檔？', 'Replace current save?', '替换当前存档？')}</h3>
        <p>${t('匯入會覆蓋本機進度、造型與備戰設定。', 'Importing overwrites your local progress, wardrobe and loadouts.', '导入会覆盖本机进度、造型与备战设置。')}</p>
        <h4>${w(ranks[tier(incoming.stars)])} · ${progress(incoming.stars)}${icon('star', 18)} ${coins(incoming.coins)}</h4>
        <div class="tools">${this.button(t('取消', 'Cancel'), cancel)}
        ${this.button(t('確認取代', 'Replace save', '确认替换'), confirm, 'primary')}</div></main>`
    }
    const textarea = () => this.root.querySelector('textarea')!
    const code = () => {
      const el = textarea()
      el.value = this.profile.encode()
      el.select()
    }
    const upload = () => this.root.querySelector('input')!.click()
    return `<main class="transfer scroll" data-scroll>
      <h3>${t('進度備份', 'Progress backup', '进度备份')} · v1</h3>
      <p>${t('進度只存在這個瀏覽器。轉移裝置或清除資料前，請先匯出。', 'Progress lives in this browser. Export it before clearing data or changing devices.', '进度只保存在这个浏览器。切换设备或清除数据前，请先导出。')}</p>
      <div role="status" class="win">${this.message ? w(this.message) : ''}</div>
      <div class="tools">
        ${this.button(icon('save', 19) + t('匯出檔案', 'Export file', '导出文件'), () => this.download(), 'primary')}
        ${this.button(icon('load', 19) + t('匯入檔案', 'Import file', '导入文件'), upload)}
        <input hidden type="file" accept=".json,application/json">
      </div>
      <textarea aria-label="JSON" placeholder="${t('或在這裡貼上存檔代碼', 'Or paste a save code here', '或在此处粘贴存档代码')}" spellcheck="false" maxlength="${MAX_BYTES}"></textarea>
      <div class="tools">
        ${this.button(t('顯示代碼', 'Show code', '显示代码'), code)}
        ${this.button(t('檢查代碼', 'Check code', '检查代码'), () => this.checkBackup(textarea().value))}
      </div>
    </main>`
  }
}
