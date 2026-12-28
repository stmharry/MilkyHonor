import { tr, tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { pool } from '../release.ts'
import { progress, ranks, tier } from '../meta/profile.ts'
import { heroes } from '../sim/heroes.ts'
import { LANES, MODES, SPELLS, type HeroId, type Lane, type Mode } from '../sim/types.ts'
import { picker } from './fields.ts'
import { icon } from './icons.ts'
import { rankCrest } from './rank-crest.ts'
import { soloAI } from './solo-ai.ts'
import { lanes, modes, portrait, spells, spellDetails } from './words.ts'
import './battlefields.css'
import './queue-entry.css'

const t = (tw: string, en: string, cn = tw) => tx(prefs.lang, tw, en, cn)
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

export function rankInfo(online?: { stars: number; protection: number }, rejoin = false) {
  if (rejoin) {
    const level = t('請先重連', 'Rejoin active match', '请先重连')
    return { index: -1, level, protection: 0, title: level, online: false, rejoin }
  }
  if (!online) {
    const level = t('登入參加第 1 賽季', 'Sign in for Season 1', '登录参加第 1 赛季')
    return { index: -1, level, protection: 0, title: level, online: false, rejoin }
  }
  const { stars, protection } = online
  const index = tier(stars)
  const level = tr(prefs.lang, ranks[index]) + ' ' + progress(stars) + '★'
  const title = t('保星值', 'Star protection', '保星值') + ' ' + protection + '/100'
  return { index, level, protection, title, online: true, rejoin }
}

export function rankContent(rank: ReturnType<typeof rankInfo>) {
  return `${rankCrest(rank.index)}
      <span class="entry-copy">
        <strong>${t('排位賽', 'Ranked', '排位赛')}<small>S1</small></strong>
        <span class="rank-level">${rank.level}</span>
        ${rank.online ? `<span class="rank-protection" aria-hidden="true">${icon('shield', 18)}<i><b style="width:${rank.protection}%"></b></i></span>` : ''}
      </span>`
}

export function entries(rank: ReturnType<typeof rankInfo>) {
  return `<section class="playbook" aria-label="${t('對戰', 'Battle', '对战')}">
    <button class="entry entry-battle" data-act="battlefields">
      <span class="entry-scene"></span>
      <span class="battle-seal">${icon('duel', 40)}</span>
      <span class="entry-copy">
        <strong>${t('對戰', 'Battle', '对战')}</strong>
        <span>${t('單人 · 線上大亂鬥 · 好友房', 'Solo · Online ARAM · Rooms', '单人 · 在线大乱斗 · 好友房')}</span>
      </span>
      <span class="entry-go">${icon('right')}</span>
    </button>
    <button class="entry entry-rank" data-act="draft"${rank.rejoin ? ' disabled' : ''} title="${rank.title}" aria-description="${rank.title}">
      ${rankContent(rank)}
    </button>
    <div class="entry entry-party" role="group" aria-label="${t('多人房間與觀戰', 'Rooms and broadcasts', '多人房间与观战')}">
      <button data-act="rooms">${icon('room', 32)}<strong>${t('加入房間', 'Join room', '加入房间')}</strong><b data-room-count hidden></b></button>
      <button data-act="spectate" title="${t('觀戰導播台', 'Watch a broadcast', '观战导播台')}">${icon('eye', 32)}<strong>${t('觀戰', 'Watch', '观战')}</strong></button>
    </div>
  </section>`
}

function card(mode: Mode) {
  const title = mode === 'classic' ? t('經典峽谷', 'Classic canyon', '经典峡谷') : tr(prefs.lang, modes[mode])
  const hint = {
    classic: t('三路推進，爭奪野區', 'Three lanes and a jungle', '三路推进，争夺野区'),
    aram: t('隨機英雄，一路決勝', 'Random heroes, one lane', '随机英雄，一路决胜'),
    duel: t('單人切磋，練習招式', 'Practise head-to-head', '单人切磋，练习招式'),
  }
  return `<button data-mode="${mode}" aria-pressed="${prefs.mode === mode}" class="mode ${mode}">
    <span class="vista"><img src="./art/${mode}.webp" alt="" draggable="false" decoding="sync"></span>
    <b>${mode === 'aram' ? die : icon(mode)}${mode === 'duel' ? '1v1' : '5v5'}</b>
    <span class="field-name"><strong>${title}</strong><span>${hint[mode]}</span></span>
    <i>${icon('check', 20)}</i>
  </button>`
}

export const duelMark = (hero?: HeroId) =>
  hero ? `<img src="${portrait(hero)}" alt="" draggable="false">` : die

function duelFields(prep: string) {
  const choices = pool.map((id) => ({ value: id, label: tr(prefs.lang, heroes[id].name), mark: duelMark(id) }))
  const random = { value: 'random', label: t('隨機', 'Random', '随机'), mark: die }
  const side = (label: string, name: 'duel-hero' | 'opponent', hero?: HeroId) => `<label class="hub-setting duel-side">
    <span>${label}</span><i>${duelMark(hero)}</i>
    ${picker(label, `name="${name}" data-hero-grid`, name === 'opponent' ? [random, ...choices] : choices, hero ?? 'random')}
  </label>`
  return `${side(t('我方英雄', 'Your hero'), 'duel-hero', prefs.hero)}
    <button data-meta="prep" class="hub-hero duel-prep" aria-label="${prep}" title="${prep}">
      ${icon('bag', 24)}<small>${prep}</small>
    </button>
    ${side(t('對手英雄', 'Opponent', '对手英雄'), 'opponent', prefs.duelOpponent)}`
}

export function fieldOptions(lane: Lane) {
  const { lang: l, mode, hero, spell } = prefs
  const spellLabel = t('召喚師技能', 'Summoner spell', '召唤师技能')
  const laneLabel = t('分路', 'Lane')
  const heroName = tr(l, heroes[hero].name)
  const prep = t('備戰', 'Loadout', '备战')
  const player = mode === 'duel'
    ? duelFields(prep)
    : mode === 'aram'
      ? `<div class="hub-roll">${die}<strong>${t('隨機擲骰選角', 'Roll a random hero', '随机掷骰选角')}</strong></div>`
      : `<button data-meta="prep" class="hub-hero" aria-label="${heroName} · ${prep}">
          <img src="${portrait(hero)}" alt=""><span><strong>${heroName}</strong><small>${prep}${icon('right', 14)}</small></span>
        </button>`
  const spellControl = picker(
    spellLabel,
    'name="spell"',
    SPELLS.map((value) => ({ value, label: tr(l, spells[value]), mark: icon(value, 26), detail: tr(l, spellDetails[value]) })),
    spell,
  )
  const laneControl = mode === 'classic'
    ? `<label class="hub-setting">
        <span>${laneLabel}</span><i>${icon(lane, 28)}</i>
        ${picker(laneLabel, 'name="lane"', LANES.map((value) => ({ value, label: tr(l, lanes[value]), mark: icon(value, 24) })), lane)}
      </label>`
    : ''
  return `${player}
    <label class="hub-setting">
      <span>${spellLabel}</span><i>${icon(spell, 30)}</i>${spellControl}
    </label>
    ${laneControl}
    ${soloAI()}`
}

export function startLabel(queue = false) {
  if (prefs.mode !== 'aram') return t('開始單人對戰', 'Play solo', '开始单人对战')
  return queue ? t('單人練習', 'Solo practice', '单人练习') : t('擲骰選角', 'Roll a hero', '掷骰选角')
}

export function launchClass(queue: boolean) {
  return queue && prefs.mode === 'aram' ? 'launch ui-btn--secondary' : 'launch ui-btn--hero'
}

export function aramActions() {
  if (prefs.mode !== 'aram') return ''
  const invite = t('邀請好友組隊', 'Invite friends to a party', '邀请好友组队')
  return `<button class="ui-btn--secondary" data-act="party-aram" aria-label="${invite}" title="${invite}">${icon('room', 24)}${t('邀好友', 'Invite')}</button>
    <button class="ui-btn--hero" data-act="queue-aram">${icon('duel', 24)}${t('線上配對', 'Find Match', '在线匹配')}</button>`
}

export function battlefield(lane: Lane, queue = false) {
  const title = t('戰場選擇', 'Choose a battlefield', '战场选择')
  return `<section class="battlefields" aria-label="${title}">
    <header class="hub-head">
      <button data-act="home" data-back>${icon('left', 24)}${t('返回大廳', 'Back', '返回大厅')}</button>
      <h1>${title}</h1>
      <div class="hub-utility">
        <button data-quick-open aria-haspopup="dialog">${icon('wardrobe', 24)}${t('造型', 'Looks')}</button>
      </div>
    </header>
    <div class="hub-maps" role="group" aria-label="${title}">${MODES.map(card).join('')}</div>
    <div class="hub-options">${fieldOptions(lane)}</div>
    <footer class="hub-actions">
      <button class="ui-btn--ghost" data-act="rooms">${icon('room', 24)}${t('輸入房號加入', 'Join by code', '输入房号加入')}</button>
      <button class="ui-btn--ghost" data-act="create">${icon('plus', 24)}${t('建立多人房間', 'Create room', '建立多人房间')}</button>
      <button class="${launchClass(queue)}" data-act="play">${icon('duel', 30)}<b>${startLabel(queue)}</b></button>
      ${queue ? `<div class="aram-actions">${aramActions()}</div>` : ''}
    </footer>
  </section>`
}
