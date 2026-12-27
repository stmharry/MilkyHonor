import { shutdownBounty } from '../../sim/bounty.ts'
import { rallyRune } from '../../sim/rules.ts'
import { tx } from '../../i18n.ts'
import { icon } from '../icons.ts'
import { clock } from './markup.ts'
import type { Frame, GameEvent, Lang, Unit, Words } from '../../sim/types.ts'

export const bountyBadge = `<span data-bounty hidden role="img">${icon('coin', 12)}<span></span></span>`

/** Both rosters keep the same badge and coin through streak changes and respawns. */
export function bindBounty(row: HTMLElement, l: Lang) {
  const badge = row.querySelector<HTMLElement>('[data-bounty]')!
  const value = badge.querySelector('span')!
  const title = tx(l, '終結賞金', 'Shutdown bounty', '终结赏金')
  let previous = 0
  return (u: Unit) => {
    const bonus = u.hp > 0 ? shutdownBounty(u.state.streak) : 0
    if (bonus === previous) return
    previous = bonus
    badge.hidden = !bonus
    badge.dataset.bounty = bonus ? String(bonus) : ''
    value.textContent = bonus ? '+' + bonus : ''
    badge.title = bonus ? title + ' ' + value.textContent : ''
    badge.setAttribute('aria-label', badge.title)
    // The TV camera button has its own accessible name, which masks its children.
    if (row.tagName === 'BUTTON') {
      if (bonus) row.setAttribute('aria-description', badge.title)
      else row.removeAttribute('aria-description')
    }
  }
}

type Callout = [Words, Words]
const first: Callout = [
  ['一血', 'First blood', '一血'],
  ['茶還沒涼。', 'The tea is still hot.', '茶还没凉。'],
]
const combos: Callout[] = [
  [
    ['二連擊破', 'Double kill', '二连击破'],
    ['第二杯半價。', 'Second cup half price.', '第二杯半价。'],
  ],
  [
    ['三連決勝', 'Triple kill', '三连决胜'],
    ['杯架只放得下兩杯。', 'The tray holds two.', '杯架只放得下两杯。'],
  ],
  [
    ['四連超凡', 'Quadra kill', '四连超凡'],
    ['收據請自行保管。', 'Please keep your receipt.', '收据请自行保管。'],
  ],
  [
    ['五連絕世', 'Penta kill', '五连绝世'],
    ['集滿五點，送吸管一根。', 'Five stamps. One free straw.', '集满五点，送吸管一根。'],
  ],
]
const streak: Callout = [
  ['天下無雙', 'Peerless', '天下无双'],
  ['本店暫停續杯。', 'Refills are suspended.', '本店暂停续杯。'],
]
const ace: Callout = [
  ['團滅', 'Team wipe', '团灭'],
  ['一桌五位，已清桌。', 'Table for five cleared.', '一桌五位，已清桌。'],
]

export function announcements(e: GameEvent): Callout[] {
  if (e.type !== 'kill') return []
  const result: Callout[] = []
  if (e.first) result.push(first)
  if (e.multi && e.multi >= 2) result.push(combos[Math.min(5, e.multi) - 2])
  if (e.streak === 7) result.push(streak)
  if (e.ace) result.push(ace)
  // The victim's public streak has already reset. The TV banner takes the last call.
  if (e.bounty && Number.isSafeInteger(e.bounty) && e.bounty > 0)
    result.push([
      [`終結賞金 +${e.bounty}`, `Shutdown +${e.bounty}`, `终结赏金 +${e.bounty}`],
      ['連殺中斷。', 'Streak ended.', '连杀中断。'],
    ])
  return result
}

// Never infer a hidden boss's state from its absence in the filtered units.
// The server does publish the remaining team buff and each rune deadline.
export function objectives(f: Frame, l: Lang) {
  const time = (n: number) => (n > f.time ? clock(Math.ceil(n - f.time)) : tx(l, '就緒', 'Ready', '就绪'))
  const timers: string[] = []
  if (f.mode === 'classic')
    for (const kind of ['overlord', 'tyrant'] as const) {
      const buffs = kind === 'tyrant' ? f.tyrant : f.vanguard
      const buff = Math.max(...buffs)
      const boss = f.units.find((u) => u.kind === kind)
      const name = kind === 'tyrant' ? tx(l, '暴君', 'Tyrant') : tx(l, '主宰', 'Overlord')
      if (buff > f.time) timers.push(`<b class="mh-side-${buffs.indexOf(buff)}">${name} +${time(buff)}</b>`)
      else timers.push(name + ' ' + (boss ? time(boss.deadUntil) : '—'))
    }
  const next = Math.min(...f.runes.filter((t) => t > f.time))
  if (f.mode === 'aram') {
    const ready = f.runes.filter((t) => t <= f.time).length
    const refill = Number.isFinite(next) ? ' · ' + Math.ceil(next - f.time) + 's' : ''
    return [tx(l, '治療祭壇', 'Shrines', '治疗祭坛') + ' ' + ready + '/' + f.runes.length + refill]
  }
  if (rallyRune(f)) {
    timers.push(tx(l, '先鋒', 'Rally', '先锋') + ' ' + time(Number.isFinite(next) ? next : 0))
    const arrival = Math.max(...f.vanguard)
    if (arrival > f.time)
      timers.push(
        `<b class="mh-side-${f.vanguard.indexOf(arrival)}">${tx(l, '援軍', 'Escort', '援军')} ${time(arrival)}</b>`,
      )
  } else if (f.mode === 'duel' || Number.isFinite(next))
    timers.push(tx(l, '符文', 'Rune') + ' ' + time(Number.isFinite(next) ? next : 0))
  return timers
}
