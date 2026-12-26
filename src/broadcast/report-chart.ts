import { tr, tx } from '../i18n.ts'
import type { Lang, Words } from '../sim/types.ts'
import { clock } from '../ui/hud/markup.ts'
import { icon } from '../ui/icons.ts'
import type { ReportLog } from './report-data.ts'

type Pin = ReportLog['milestones'][number]
const key: Record<Pin['kind'], [string, Words]> = {
  shrine: ['heart', ['首次使用治療神壇', 'First healing shrine', '首次使用治疗神坛']],
  first: ['sword', ['一血', 'First blood', '一血']],
  tower: ['tower', ['推塔', 'Tower', '推塔']],
  tyrant: ['skull', ['暴君', 'Tyrant', '暴君']],
  overlord: ['ranked', ['主宰', 'Overlord', '主宰']],
  ace: ['star', ['團滅', 'Ace', '团灭']],
}

export function legend(lang: Lang, pins: Pin[]) {
  return Array.from(new Set(pins.map((p) => p.kind)), (kind) => {
    const [glyph, label] = key[kind]
    return `<span>${icon(glyph, 15)}${tr(lang, label)}</span>`
  }).join('')
}

export function goldChart(lang: Lang, log: ReportLog, width: number, height: number) {
  const { gold, seconds } = log
  const max = gold.reduce((n, point) => Math.max(n, Math.abs(point.lead)), 1)
  const step = 10 ** Math.floor(Math.log10(max))
  const extent = Math.ceil(max / step) * step
  const left = 64,
    right = width - 25
  const top = 22,
    mid = (height - 22) / 2,
    bottom = mid * 2 - top
  const x = (time: number) => left + (right - left) * (time / (seconds || 1))
  const y = (lead: number) => mid - ((mid - top) * lead) / extent
  const line = gold.map(({ time, lead }) => `${x(time).toFixed(2)},${y(lead).toFixed(2)}`).join(' ')
  const ticks = Math.min(6, Math.max(1, Math.floor((right - left) / 75)), Math.max(1, Math.floor(seconds)))
  const times = Array.from({ length: ticks + 1 }, (_, i) => {
    const t = (seconds * i) / ticks
    return `<path d="M${x(t)} ${top}V${bottom}"/><text x="${x(t)}" y="${height - 3}">${clock(t)}</text>`
  }).join('')

  // Preserve the time axis. Prefer a full finger-width between nearby marks,
  // falling back to tighter rows for a dense fight on a short chart.
  const occupied: { x: number; y: number }[] = []
  let sample = 0
  const pins = log.milestones
    .map(({ kind, time, team }, index) => {
      while (sample + 1 < gold.length && gold[sample + 1].time <= time) sample++
      const a = gold[sample],
        b = gold[sample + 1] ?? a
      const f = b.time > a.time ? Math.max(0, (time - a.time) / (b.time - a.time)) : 0
      const px = x(time),
        py = y(a.lead + f * (b.lead - a.lead))
      const offset =
        [44, 22].flatMap((gap) => [0, -1, 1, -2, 2, -3, 3, -4, 4].map((i) => ({gap, d: i * gap}))).find(
          ({gap,d}) =>
            py + d >= top &&
            py + d <= bottom &&
            occupied.every((p) => Math.abs(p.x - px) >= gap || Math.abs(p.y - py - d) >= gap),
        )?.d ?? 0
      occupied.push({ x: px, y: py + offset })
      const [glyph, name] = key[kind]
      const label = clock(time) + ' · ' + tr(lang, name)
      return `<g transform="translate(${px} ${py + offset})" data-team="${Number(team)}" data-pin="${kind}" data-index="${index}" role="button" tabindex="0" aria-label="${label}">
      <title>${label}</title>
      <rect x="-22" y="-22" width="44" height="44" fill="transparent"/>
      <path pointer-events="none" d="M0 0V${-offset}" stroke="currentColor" stroke-dasharray="2 2"/>
      <circle r="10" fill="#0a202f" stroke="currentColor" stroke-width="1.5"/>
      <g transform="translate(-7 -7)" fill="currentColor">${icon(glyph, 14)}</g>
    </g>`
    })
    .join('')
  const label = tx(
    lang,
    '藍方經濟減去紅方經濟',
    'Blue gold earned minus red gold earned',
    '蓝方经济减去红方经济',
  )
  return `<svg data-gold-chart viewBox="0 0 ${width} ${height}" aria-label="${label}">
    <defs>
      <linearGradient id="br-area" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${top}" y2="${bottom}">
        <stop stop-color="var(--blue)" stop-opacity=".56"/>
        <stop offset=".5" stop-color="var(--blue)" stop-opacity=".09"/>
        <stop offset=".5" stop-color="var(--red)" stop-opacity=".09"/>
        <stop offset="1" stop-color="var(--red)" stop-opacity=".56"/>
      </linearGradient>
      <linearGradient id="br-trace" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${top}" y2="${bottom}">
        <stop offset=".49" stop-color="var(--blue)"/>
        <stop offset=".5" stop-color="#fff4d6"/>
        <stop offset=".51" stop-color="var(--red)"/>
      </linearGradient>
    </defs>
    <g text-anchor="middle" fill="var(--muted)" stroke="#aecadd" stroke-opacity=".13">
      ${times}
      <path d="M${left} ${top}H${right}M${left} ${bottom}H${right}" stroke-dasharray="4 4"/>
      <path d="M${left} ${mid}H${right}" stroke-opacity=".5"/>
    </g>
    <g text-anchor="end">
      <text x="50" y="${top + 4}" fill="var(--blue)">+${extent}</text>
      <text x="50" y="${mid + 4}" fill="var(--muted)">0</text>
      <text x="50" y="${bottom + 4}" fill="var(--red)">−${extent}</text>
    </g>
    <polygon points="${x(gold[0].time)},${mid} ${line} ${right},${mid}" fill="url(#br-area)"/>
    <polyline points="${line}" stroke="url(#br-trace)" stroke-linejoin="round" stroke-width="2.4" fill="none"/>
    ${pins}
  </svg>`
}
