import type { GoldPoint } from '../broadcast/types.ts'
import type { Lang, Team, Words } from '../sim/types.ts'
import type { Match } from './profile.ts'
import type { Standing } from './report.ts'
import { tr, tx } from '../i18n.ts'

export const metrics = ['damage', 'taken', 'earned', 'healed', 'towers'] as const
export type Metric = (typeof metrics)[number]
export const metricNames: Record<Metric, Words> = {
  damage: ['輸出', 'Damage', '输出'],
  taken: ['承傷', 'Taken', '承伤'],
  earned: ['經濟', 'Gold', '经济'],
  healed: ['治療', 'Heals', '治疗'],
  towers: ['推塔', 'Towers', '推塔'],
}

export const percent = (n: number, total: number) =>
  total > 0 ? Math.min(100, Math.max(0, (n * 100) / total)) : 0

// Sum the visible, rounded cell values so that totals, percentages and the
// terminal gold sample all reconcile. Both team columns share a single scale.
export function measure(players: Standing[], key: Metric) {
  const totals = [0, 0]
  let max = 0
  for (const p of players) {
    const n = Math.round(p.score[key])
    totals[p.team] += n
    max = Math.max(max, n)
  }
  return { totals, max }
}

const names = (l: Lang) => [tx(l, '我方', 'Allies'), tx(l, '敵方', 'Enemies', '敌方')]
const clock = (time: number) => Math.floor(time / 60) + ':' + String(Math.floor(time) % 60).padStart(2, '0')
const signed = (n: number) => (n > 0 ? '+' + n : String(n))

export function comparison(lang: Lang, players: Standing[], side: Team) {
  const [us, them] = names(lang)
  const rows = metrics
    .map((key) => {
      const { totals } = measure(players, key)
      const a = totals[side],
        b = totals[1 - side]
      return `<div class="compare-row" data-compare="${key}">
      <b>${a}</b><span>${tr(lang, metricNames[key])}</span><b>${b}</b>
      <i aria-hidden="true" class="split${a + b ? '' : ' empty-total'}" style="--share:${percent(a, a + b)}%"></i>
    </div>`
    })
    .join('')
  return `<section class="compare"><h4><span>${us}</span><span>${them}</span></h4>${rows}</section>`
}

// Preserve the match clock along the x axis. Start a new path after a missed
// sample window so a reconnect cannot invent a reversal or lead change.
export function momentum(points: readonly GoldPoint[], side: Team) {
  const leads = points.map((p) => (side === 0 ? p.blue - p.red : p.red - p.blue))
  let peak = 1
  for (const lead of leads) peak = Math.max(peak, Math.abs(lead))
  const start = points[0]?.time ?? 0
  const end = points.at(-1)?.time ?? 0
  const line: string[] = [],
    area: string[] = [],
    isolated: string[] = []
  let run = '',
    from = 0,
    last = 0
  const close = () => {
    if (!run) return
    if (last === from) isolated.push(run + 'h.1')
    else {
      line.push(run)
      area.push(run + 'V50H' + from + 'Z')
    }
  }
  for (let i = 0; i < points.length; i++) {
    const x = Math.round((1000 * (points[i].time - start)) / Math.max(end - start, 0.01)) / 2
    const y = Math.round(500 - (452 * leads[i]) / peak) / 10
    if (!i || points[i].time - points[i - 1].time > 7.5) {
      close()
      run = 'M'
      from = x
    } else run += 'L'
    run += x + ' ' + y
    last = x
  }
  close()
  return {
    start,
    end,
    line: line.join(''),
    area: area.join(''),
    isolated: isolated.join(''),
    lead: leads.at(-1) ?? 0,
    peak,
  }
}

export function goldPlot(lang: Lang, points: readonly GoldPoint[] | undefined, side: Team) {
  if (!points || points.length < 2) return ''
  const { start, end, line, area, isolated, lead } = momentum(points, side)
  const title = tx(lang, '經濟差', 'Gold lead', '经济差')
  const [us, them] = names(lang)
  // Use user-space gradients. The colour crossing stays exactly at zero
  // even if the entire match is ahead or tied.
  return `<section class="gold-plot">
    <h4>${title}<strong class="${lead < 0 ? 'loss' : 'win'}">${signed(lead)}</strong></h4>
    <svg role="img" aria-label="${title} · ${clock(start)} – ${clock(end)} · ${signed(lead)}" viewBox="0 0 500 100" preserveAspectRatio="none">
      <defs><linearGradient id="mh-lead" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
        <stop offset=".5" stop-color="var(--us)"/><stop offset=".5" stop-color="var(--them)"/>
      </linearGradient></defs>
      <path d="M0 22H500 M0 78H500" stroke="currentColor" opacity=".11" vector-effect="non-scaling-stroke"/>
      <path d="M0 50H500" stroke="currentColor" opacity=".5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
      <path class="lead-area" d="${area}" fill="url(#mh-lead)" opacity=".3"/>
      <path class="lead-line" d="${line + isolated}" fill="none" stroke="url(#mh-lead)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div><time>${clock(start)}</time><b>${us}</b><b>${them}</b><time>${clock(end)}</time></div>
  </section>`
}

export function recentForm(lang: Lang, newestFirst: Match[]) {
  if (newestFirst.length < 2) return ''
  const games = [...newestFirst].reverse()
  const wins = games.filter((g) => g.won).length
  const ratios = games.map((g) => (g.kills + g.assists) / Math.max(1, g.deaths))
  const max = Math.max(...ratios, 1)
  const points = ratios.map(
    (n, i) => (2 + (296 * i) / (ratios.length - 1)).toFixed(1) + ',' + (35 - (32 * n) / max).toFixed(1),
  )
  const w = tx(lang, '勝', 'W', '胜'),
    l = tx(lang, '敗', 'L', '败')
  const marks = games.map((g) => `<i class="${g.won ? 'won' : 'lost'}"></i>`).join('')
  const form = games.map((g) => (g.won ? w : l)).join(' ')
  return `<section class="recent-form">
    <div><b>${wins}${w} · ${games.length - wins}${l}</b>
      <i class="split" style="--share:${percent(wins, games.length)}%" aria-hidden="true"></i>
      <div role="img" aria-label="${form}" class="form-marks">${marks}</div>
    </div>
    <div><b>${tx(lang, '近期 KDA', 'Recent KDA', '近期 KDA')}</b>
      <svg role="img" aria-label="KDA · ${ratios.map((n) => n.toFixed(1)).join(', ')}" viewBox="0 0 300 38" preserveAspectRatio="none">
        <path d="M2 38L${points.join(' ')}V38Z" fill="currentColor" opacity=".1"/>
        <polyline points="${points.join(' ')}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
    </div>
  </section>`
}
