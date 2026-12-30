import { broadcastMode } from './aram.ts'
import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import type { HeroId, Lang, Words } from '../sim/types.ts'
import { clock, escapeText as esc } from '../ui/hud/markup.ts'
import { icon } from '../ui/icons.ts'
import type { HistoryList, HistoryPlayer, HistoryRow, PartyBoard, PartyPlayer } from './history.ts'
import { winnerLabel } from './past-report.ts'
import type { Portrait } from './types.ts'

export type Slide = 'mvp' | 'wins' | 'damage' | 'kills' | 'feats' | 'history'
export const slides: readonly Slide[] = ['mvp', 'wins', 'damage', 'kills', 'feats', 'history']
const labels: Record<Slide, Words> = {
  mvp: ['MVP 榜', 'MVPs', 'MVP 榜'],
  wins: ['勝率', 'Win rate', '胜率'],
  damage: ['單場傷害', 'Best damage', '单场伤害'],
  kills: ['單場擊殺', 'Best kills', '单场击杀'],
  feats: ['連殺殿堂', 'Multikills', '连杀殿堂'],
  history: ['對戰紀錄', 'Match history', '对战记录'],
}

export function slideLabel(lang: Lang, slide: Slide): string {
  return tr(lang, labels[slide])
}

const counts = new Intl.NumberFormat('en-US')
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 })
const arrow = icon('right', 16)
const crown = icon('ranked', 20)
const pad = (n: number) => String(n).padStart(2, '0')

function stamp(ms: number) {
  const d = new Date(ms)
  return `<time datetime="${d.toISOString()}">${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} <b>${pad(d.getHours())}:${pad(d.getMinutes())}</b></time>`
}

function nameTag(name: string) {
  const safe = esc(name)
  return `<bdi title="${safe}">${safe}</bdi>`
}

function face(lang: Lang, portrait: Portrait, id: HeroId, latest = false) {
  const hero = tr(lang, heroes[id].name)
  const label = latest ? tx(lang, '最近使用', 'Last played', '最近使用') + ' · ' + hero : hero
  return `<img src="${esc(portrait(id))}" alt="${esc(label)}" draggable="false">`
}

function score(lang: Lang, match: HistoryRow) {
  const blue = tx(lang, '藍方', 'Blue', '蓝方')
  const red = tx(lang, '紅方', 'Red', '红方')
  const won = tx(lang, '勝利', ' wins', '胜利')
  const side = (label: string, kills: number, winner: boolean) =>
    `<span><small>${label}${winner ? won : ''}</small>${counts.format(kills)}</span>`
  return `<span class="bpdm-score">${side(blue, match.kills.blue, match.winner === 0)}
    <i>:</i>${side(red, match.kills.red, match.winner === 1)}</span>`
}

function past(lang: Lang, portrait: Portrait, match: HistoryRow) {
  const star = (label: string, player: HistoryPlayer | null) => {
    const who = player
      ? face(lang, portrait, player.hero) + nameTag(player.human ? player.name : tr(lang, heroes[player.hero].name))
      : '—'
    return `<span><strong>${label}</strong>${who}</span>`
  }
  const stars = match.mode === 'duel'
    ? star(winnerLabel(lang), match.duelWinner ?? match.mvp)
    : star('MVP', match.mvp) + (match.svp ? star('SVP', match.svp) : '')
  return `<button type="button" class="bpdm-past" data-past="${esc(match.id)}">
    ${stamp(match.endedAt)}
    <span class="bpdm-mode">${broadcastMode(lang, match.mode)}<small>${clock(match.seconds)}</small></span>
    ${score(lang, match)}
    <span class="bpdm-stars">${stars}</span>${arrow}
  </button>`
}

const combos: Words[] = [
  ['雙殺', 'Double kill', '双杀'],
  ['三殺', 'Triple kill', '三杀'],
  ['四殺', 'Quadra kill', '四杀'],
  ['五殺', 'Pentakill', '五杀'],
]

type Entry = {
  name: string
  hero: HeroId
  value: number
  stat: string
  detail: string
  match: string
}

function record(lang: Lang, slide: Exclude<Slide, 'feats' | 'history'>, p: PartyPlayer): Entry {
  const { name, hero, wins, games, lastMatch: match } = p
  const detail = tx(lang, `${games} 場 · ${wins} 勝`, `${wins}W · ${games - wins}L`, `${games} 场 · ${wins} 胜`)
  switch (slide) {
    case 'mvp':
      return { name, hero, value: p.mvps, stat: counts.format(p.mvps), detail, match }
    case 'wins':
      return { name, hero, value: wins / games, stat: percent.format(wins / games), detail, match }
    case 'damage':
    case 'kills': {
      const damage = slide === 'damage'
      const value = damage ? p.bestDamage : p.bestKills
      const total = counts.format(damage ? p.damage : p.kills)
      return {
        name, hero, value, stat: counts.format(value),
        detail: tx(lang, `累計 ${total}`, `${total} total`, `累计 ${total}`),
        match: damage ? p.damageMatch : p.killsMatch,
      }
    }
  }
}

function standings(lang: Lang, slide: Exclude<Slide, 'history'>, board: PartyBoard): Entry[] {
  if (slide === 'feats') {
    return board.feats
      .filter((f) => f.multi >= 2)
      .sort((a, b) => b.multi - a.multi || b.endedAt - a.endedAt || b.at - a.at)
      .map(({ name, hero, multi, at, matchId }) => ({
        name, hero, value: multi, match: matchId,
        stat: multi <= 5 ? tr(lang, combos[multi - 2]) : tx(lang, `${multi} 連殺`, `${multi} kills`, `${multi} 连杀`),
        detail: `${tr(lang, heroes[hero].name)} · ${clock(at)}`,
      }))
  }
  // Keep the host's order for ties, favouring a larger sample for equal win rates.
  const players = board.players.filter((p) => p.games > 0)
  if (slide === 'wins') players.sort((a, b) => b.games - a.games)
  return players
    .map((p) => record(lang, slide, p))
    .filter((entry) => slide === 'wins' || entry.value > 0)
    .sort((a, b) => b.value - a.value)
}

function stage(lang: Lang, portrait: Portrait, slide: Slide, entries: Entry[], matches: HistoryRow[]) {
  const [leader] = entries
  const latest = slide === 'wins' || slide === 'mvp'
  const link = latest ? tx(lang, '最近戰報', 'Latest report', '最近战报') : tx(lang, '查看戰報', 'Match report', '查看战报')
  const match = matches.find((m) => m.id === leader.match)
  const label = slide === 'mvp' ? 'MVP' : slideLabel(lang, slide)
  const max = slide === 'wins' ? 1 : leader.value
  let rank = 1
  const rows = entries.slice(1).map((entry, index) => {
    if (entry.value !== entries[index].value) rank = index + 2
    return `<button type="button" data-past="${esc(entry.match)}" class="bpdm-row" title="${link}">
      <span class="bpdm-rank"${rank >= 100 ? ' data-long' : ''}>#${rank}</span>
      ${face(lang, portrait, entry.hero, slide !== 'feats')}
      <span class="bpdm-who">${nameTag(entry.name)}<small>${esc(entry.detail)}</small></span>
      <strong>${esc(entry.stat)}</strong>${arrow}
      <i style="--bar:${Math.min(100, 100 * entry.value / max)}%"></i>
    </button>`
  })
  return `<div class="bpdm-stage">
    <button type="button" data-past="${esc(leader.match)}" class="bpdm-star">
      <span class="bpdm-medal">${face(lang, portrait, leader.hero, slide !== 'feats')}
        <span>${crown} #1</span>
      </span>
      <span class="bpdm-head">
        ${nameTag(leader.name)}
        <strong>${esc(leader.stat)}</strong>
        <small>${label} · ${esc(leader.detail)}</small>
      </span>
      <span class="bpdm-link">${match ? score(lang, match) : ''}<span>${link} ${arrow}</span></span>
    </button>
    ${rows.length ? `<div class="bpdm-ladder">${rows.join('')}</div>` : ''}
  </div>`
}

function empty(lang: Lang, slide: Slide) {
  const copy: Record<Slide, Words> = {
    history: ['尚無對戰紀錄', 'No match history yet', '暂无对战记录'],
    mvp: ['尚無玩家獲得 MVP', 'No player MVPs yet', '暂无玩家获得 MVP'],
    wins: ['尚無玩家戰績', 'No player results yet', '暂无玩家战绩'],
    damage: ['尚無傷害紀錄', 'No damage recorded yet', '暂无伤害记录'],
    kills: ['尚無擊殺紀錄', 'No kills recorded yet', '暂无击杀记录'],
    feats: ['尚無連殺紀錄', 'No multikills yet', '暂无连杀记录'],
  }
  return `<div class="bpdm-empty">${icon(slide === 'history' ? 'clock' : 'ranked', 46)}${tr(lang, copy[slide])}</div>`
}

export function podium(lang: Lang, portrait: Portrait, slide: Slide, board: PartyBoard, history: HistoryList): string {
  let content = ''
  if (slide === 'history') {
    content = [...history.matches]
      .sort((a, b) => b.endedAt - a.endedAt)
      .map((m) => past(lang, portrait, m))
      .join('')
  } else {
    const entries = standings(lang, slide, board)
    if (entries.length && (entries[0].value || slide === 'wins')) {
      content = stage(lang, portrait, slide, entries, history.matches)
    }
  }
  return `<div class="bpdm" data-slide="${slide}">${content || empty(lang, slide)}</div>`
}
