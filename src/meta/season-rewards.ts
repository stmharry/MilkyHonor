import { tr, tx } from '../i18n.ts'
import type { OnlineProgress, Ranked } from '../progression.ts'
import type { Lang } from '../sim/types.ts'
import { icon } from '../ui/icons.ts'
import { lookNames, type Cosmetic } from './cosmetics.ts'
import { rewardIds } from './entitlements.ts'
import { cosmeticIcon } from './graphics.ts'
import { ranks, tier } from './profile.ts'

function requirement(id: Cosmetic, lang: Lang, ranked?: Ranked, online?: OnlineProgress) {
  const count = (value: number | undefined, goal: number) => `${Math.min(value ?? 0, goal)}/${goal}`
  const rank = (goal: number) =>
    `S1 ${tr(lang, ranks[tier(goal)])} · ${tx(lang, '最高', 'Peak')} ${count(ranked?.peakStars, goal)}★`
  switch (id) {
    case 'firstLight':
      return tx(lang, '線上完賽', 'Finish an online match', '在线完赛') + ' · ' + count(online?.matches, 1)
    case 'silverMist':
      return rank(5)
    case 'seasonGlory':
      return rank(10)
    case 'pondSovereign': {
      const wins = count(online?.wins, 10)
      return rank(15) + tx(lang, ` 或線上 ${wins} 勝`, ` or ${wins} online wins`, ` 或在线 ${wins} 胜`)
    }
    default:
      return ''
  }
}

export function rewardHint(id: Cosmetic, lang: Lang, ranked?: Ranked, online?: OnlineProgress): string {
  const goal = requirement(id, lang, ranked, online)
  return goal ? tx(lang, '免費解鎖', 'Free unlock', '免费解锁') + ' · ' + goal : ''
}

/** Only an item in the account inventory counts as claimed, even during settlement. */
export function seasonRewards(
  lang: Lang,
  ranked: Ranked | undefined,
  online: OnlineProgress | undefined,
  owned: readonly Cosmetic[],
): string {
  const title = tx(lang, '賽季獎勵', 'Season Rewards', '赛季奖励')
  const claimed = tx(lang, '已領取', 'Claimed', '已领取')
  const locked = tx(lang, '未解鎖', 'Locked', '未解锁')
  const total = rewardIds.filter((id) => owned.includes(id)).length
  const items = rewardIds.map((id) => {
    const earned = owned.includes(id)
    return `<li data-reward="${id}" data-earned="${earned}">
      <span class="season-art" aria-hidden="true">${cosmeticIcon(id)}</span>
      <strong>${tr(lang, lookNames[id])}</strong>
      <span class="season-state">${icon(earned ? 'check' : 'lock', 14)}${earned ? claimed : locked}</span>
      <span class="season-goal">${requirement(id, lang, ranked, online)}</span>
    </li>`
  })
  return `<section data-season-rewards aria-label="${title}">
    <div class="season-heading"><strong>${title}</strong><span>${claimed} ${total}/${rewardIds.length}</span></div>
    <ul>${items.join('')}</ul>
  </section>`
}
