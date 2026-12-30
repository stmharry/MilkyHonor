import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import type { Lang, Team, Words } from '../sim/types.ts'
import { shrineName } from './aram.ts'
import { pickup } from './copy/aram.ts'
import type { Moment, SavedMatch } from './history.ts'
import type { ReportLog } from './report-data.ts'

export const side = (lang: Lang, team: Team) =>
  team === 0 ? tx(lang, '藍方', 'Blue', '蓝方') : tx(lang, '紅方', 'Red', '红方')

export const winnerLabel = (lang: Lang) => tx(lang, '勝者', 'Winner', '胜者')

// Old Duel archives keep their original medals. Only the winning seat gets a label on screen.
export function reportLabel(lang: Lang, log: ReportLog, player: ReportLog['players'][number]) {
  if (log.mode === 'duel') return player.team === log.winner ? winnerLabel(lang) : ''
  return player.medal
}

const combos: Words[] = [
  ['雙殺', 'Double kill', '双杀'],
  ['三殺', 'Triple kill', '三杀'],
  ['四殺', 'Quadra kill', '四杀'],
  ['五殺', 'Penta kill', '五杀'],
]

function callout(lang: Lang, players: ReportLog['players'], moment: Moment) {
  const { id, time, team, kind, actor, victim, first, multi, ace, steal } = moment
  const who = side(lang, team)
  const name = (index: number | null) => (index === null ? undefined : players[index]?.name)
  const source = name(actor) ?? who
  const call = (priority: number, title: string, body: string) => ({
    id,
    time,
    team,
    priority,
    title: who + ' · ' + title,
    body,
  })

  if (kind === 'kill') {
    const labels = []
    if (first) labels.push(tx(lang, '一血', 'First blood'))
    if (multi >= 2) labels.push(tr(lang, combos[Math.min(multi, 5) - 2]))
    if (ace) labels.push(tx(lang, '團滅', 'Ace', '团灭'))
    const target = name(victim) ?? tx(lang, '一名敵方英雄', 'an enemy hero', '一名敌方英雄')
    return call(
      labels.length ? 3 : 1,
      labels.join(' · ') || tx(lang, '擊殺', 'Kill', '击杀'),
      tx(lang, `${source}擊殺了${target}。`, `${source} defeated ${target}.`, `${source}击杀了${target}。`),
    )
  }
  if (kind === 'shrine') return call(1, shrineName(lang), pickup(lang, source, 0))
  if (kind === 'tower') {
    return call(
      2,
      tx(lang, '破塔', 'Tower down'),
      tx(lang, `${source}摧毀了一座防禦塔。`, `${source} destroyed a tower.`, `${source}摧毁了一座防御塔。`),
    )
  }
  if (kind === 'end') {
    return call(
      3,
      tx(lang, '比賽結束', 'Match over', '比赛结束'),
      tx(lang, `${who}獲勝！`, `${who} wins!`, `${who}获胜！`),
    )
  }
  const boss = kind === 'tyrant' ? tx(lang, '暴君', 'Tyrant') : tx(lang, '主宰', 'Overlord')
  return steal
    ? call(
        3,
        tx(lang, '搶下' + boss, boss + ' steal', '抢下' + boss),
        tx(lang, `${source}搶到了${boss}。`, `${source} stole the ${boss}.`, `${source}抢到了${boss}。`),
      )
    : call(2, boss, tx(lang, `${source}拿下了${boss}。`, `${source} secured the ${boss}.`))
}

// Project only public report fields. Names remain plain text until rendered.
export function pastReportLog(match: SavedMatch, lang: Lang): ReportLog {
  const { mode, seconds, winner, kills, gold, milestones, moments } = match
  const players = match.players.map((p) => ({
    name: p.human ? p.name : tr(lang, heroes[p.hero].name),
    hero: p.hero,
    team: p.team,
    medal: p.medal,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    damage: p.damage,
    taken: p.taken,
    healed: p.healed,
    earned: p.earned,
    towers: p.towers,
    items: [...p.items],
  }))
  return {
    mode,
    seconds,
    winner,
    kills: { blue: kills.blue, red: kills.red },
    players,
    gold: gold.map(({ time, blue, red, lead }) => ({ time, blue, red, lead })),
    milestones: milestones.map(({ time, team, kind, id }) => ({ time, team, kind, id })),
    calls: moments.map((moment) => callout(lang, players, moment)),
  }
}

// Event IDs only link chart pins to timeline entries in the viewer.
export function pastReportExport(log: ReportLog) {
  return {
    ...log,
    milestones: log.milestones.map(({ time, team, kind }) => ({ time, team, kind })),
    calls: log.calls.map(({ time, team, priority, title, body }) => ({ time, team, priority, title, body })),
  }
}
