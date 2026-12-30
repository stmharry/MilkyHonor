import { masteryProgress, type MasteryGain } from '../career.ts'
import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import type { Lang } from '../sim/types.ts'
import { icon } from '../ui/icons.ts'
import { masteryCrest, masteryTitle } from '../ui/mastery.ts'

export function masteryGain(lang: Lang, gain: MasteryGain): string {
  const { hero, before, after, firstWin } = gain
  const { level, next, fraction } = masteryProgress(after)
  const promoted = level > masteryProgress(before).level
  const name = tr(lang, heroes[hero].name)
  const title = masteryTitle(lang, level)
  const total = next === null ? `${after} · ${tx(lang, '滿級', 'Max', '满级')}` : `${after} / ${next}`
  const bonus =
    firstWin > 0
      ? `<span data-first-win>${tx(lang, '首勝', 'First win', '首胜')}
          <b class="coin" role="img" aria-label="+${firstWin} ${tx(lang, '金幣', 'coins', '金币')}">${icon('coin', 16)}+${firstWin}</b></span>`
      : ''

  return `<section data-mastery-gain="${hero}"${promoted ? ' data-mastery-promoted' : ''}>
    <span class="gain-crest" aria-hidden="true">${masteryCrest(lang, level)}</span>
    <div class="gain-heading">
      <b>${name}</b>
      <span>${title}</span>
      ${promoted ? `<b class="gain-promotion">${tx(lang, '升級！', 'Level up!', '升级！')}</b>` : ''}
      ${bonus}
    </div>
    <div class="gain-progress">
      <b>+${after - before} XP</b>
      <span class="gain-track" role="progressbar" aria-label="${name} · ${title}"
        aria-valuenow="${Math.round(fraction * 100)}" aria-valuetext="${total}">
        <i style="width:${fraction * 100}%"></i>
      </span>
      <span>${total}</span>
    </div>
  </section>`
}
