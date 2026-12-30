import { dailyMissions, FIRST_WIN_COINS, masteryProgress, type Career, type MissionId } from '../career.ts'
import { tr, tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import { heroes } from '../sim/heroes.ts'
import { HERO_IDS, type Lang, type Words } from '../sim/types.ts'
import { escapeText, label } from './hud/markup.ts'
import { icon } from './icons.ts'
import { masteryCrest, masteryTitle } from './mastery.ts'
import { portrait } from './words.ts'
import './career-panel.css'

const goals: Record<MissionId, Words> = {
  play: ['完成對戰', 'Matches played', '完成对战'],
  win: ['贏得對戰', 'Matches won', '赢得对战'],
  takedowns: ['擊殺或助攻', 'Kills or assists', '击杀或助攻'],
  damage: ['對英雄造成傷害', 'Damage to heroes', '对英雄造成伤害'],
  towers: ['全隊摧毀敵塔', 'Towers taken by team', '全队摧毁敌塔'],
  medal: ['獲得 MVP 或 SVP', 'MVP or SVP', '获得 MVP 或 SVP'],
  aram: ['完成大亂鬥', 'ARAM matches', '完成大乱斗'],
}

function topHeroes(mastery: Career['mastery']) {
  return HERO_IDS.map((id) => ({ id, xp: mastery[id] ?? 0 }))
    .filter(({ xp }) => xp > 0)
    .sort((a, b) => b.xp - a.xp)
    .slice(0, 3)
}

function heroRows(lang: Lang, top: ReturnType<typeof topHeroes>) {
  if (!top.length)
    return `<small class="career-empty">${tx(lang, '完成對戰，累積英雄熟練度。', 'Finish a match to earn hero mastery XP.', '完成对战，积累英雄熟练度。')}</small>`

  return top
    .map(({ id, xp }) => {
      const { level, next, fraction } = masteryProgress(xp)
      const xpText =
        next === null ? `${xp} XP · ${tx(lang, '已滿級', 'Max', '已满级')}` : `${xp} / ${next} XP`
      return `<div data-mastered-hero="${id}">
      <img src="${portrait(id)}" alt="" draggable="false" width="40" height="40">
      <div>
        <strong>${escapeText(tr(lang, heroes[id].name))}</strong>
        <small>${masteryTitle(lang, level)} · ${xpText}</small>
        <div class="career-bar" aria-hidden="true"><i style="width:${fraction * 100}%"></i></div>
      </div>
      ${masteryCrest(lang, level)}
    </div>`
    })
    .join('')
}

export function mountCareerPanel(host: HTMLElement, lang: Lang) {
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  const coin = icon('coin', 16)
  host.innerHTML = `<div class="pref-card career-daily">
    <h3 class="pref-heading">${icon('clock', 20)}${t('每日任務', 'Daily missions', '每日任务')}</h3>
    <small class="career-scope"></small>
    <div class="career-first">
      <strong>${t('每日首勝', 'First win', '每日首胜')}</strong>
      <span class="career-coins">${coin}+${FIRST_WIN_COINS}</span>
      <small></small>
    </div>
    <div class="career-missions"></div>
    <small class="career-notice" role="status"></small>
    <small>${t('每日 00:00 UTC 重置', 'Resets at 00:00 UTC', '每日 00:00 UTC 重置')}</small>
  </div>
  <div class="pref-card career-mastery">
    <h3 class="pref-heading">${icon('ranked', 20)}${t('英雄熟練度', 'Hero mastery', '英雄熟练度')}</h3>
    <div class="career-heroes"></div>
  </div>`
  const scope = host.querySelector<HTMLElement>('.career-scope')!
  const first = host.querySelector<HTMLElement>('.career-first small')!
  const missions = host.querySelector<HTMLElement>('.career-missions')!
  const notice = host.querySelector<HTMLElement>('.career-notice')!
  const list = host.querySelector<HTMLElement>('.career-heroes')!
  let lastHeroes: string | undefined
  let owner: string | undefined
  let day: number | undefined
  let leaving = false
  let pending: { id: MissionId } | undefined
  let failed: MissionId | undefined
  let disposed = false

  function canClaim() {
    const { user, phase } = account.state
    return (
      !leaving &&
      owner === user?.id &&
      (user || day === Math.floor(Date.now() / 86_400_000)) &&
      (user ? phase === 'synced' && navigator.onLine !== false : phase === 'guest')
    )
  }

  async function claim(id: MissionId, target: number) {
    const { daily } = account.career
    if (
      disposed ||
      pending ||
      !canClaim() ||
      daily.day !== day ||
      daily.claimed.includes(id) ||
      (daily.progress[id] ?? 0) < target
    )
      return
    const request = { id }
    pending = request
    failed = undefined
    refresh()
    const ok = await account.claimDaily(daily.day, id).catch(() => false)
    if (disposed || pending !== request) return
    pending = undefined
    if (!ok) failed = id
    refresh()
  }

  function missionRow() {
    const row = document.createElement('div')
    row.className = 'career-mission'
    row.innerHTML = `<div>
      <strong></strong>
      <div class="career-numbers"><small></small><span class="career-coins">${coin}<span></span></span></div>
      <div class="career-bar" aria-hidden="true"><i></i></div>
    </div>
    <button type="button" class="ui-btn ui-btn--secondary"></button>`
    const goal = row.querySelector('strong')!
    const payout = row.querySelector<HTMLElement>('.career-coins span')!
    const count = row.querySelector('small')!
    const bar = row.querySelector('i')!
    const button = row.querySelector('button')!
    button.onblur = () => {
      button.disabled = button.getAttribute('aria-disabled') === 'true'
    }
    missions.append(row)
    return (
      { id, target, coins }: ReturnType<typeof dailyMissions>[number],
      daily: Career['daily'],
      available: boolean,
    ) => {
      const title = tr(lang, goals[id])
      if (button.dataset.mission !== id) {
        button.dataset.mission = id
        label(goal, title)
      }
      label(payout, '+' + coins)
      const value = Math.min(target, daily.progress[id] ?? 0)
      const claimed = daily.claimed.includes(id)
      const ready = value >= target && !claimed
      const disabled = !ready || !available || !!pending
      button.onclick = disabled ? null : () => void claim(id, target)
      let action = t('領取', 'Claim', '领取')
      if (claimed) action = t('已領取', 'Claimed', '已领取')
      else if (!ready) action = t('進行中', 'Ongoing', '进行中')
      else if (pending?.id === id) action = t('領取中', 'Claiming', '领取中')
      else if (!available) action = t('待同步', 'On hold', '待同步')
      else if (failed === id) action = t('重試', 'Retry', '重试')
      label(count, `${value} / ${target}`)
      bar.style.width = `${(value / target) * 100}%`
      label(button, action)
      button.setAttribute('aria-label', `${action} · ${title} · ${coins} ${t('金幣', 'coins', '金币')}`)
      // Native disabled blurs a focused button. Keep it in place until focus moves away.
      button.setAttribute('aria-disabled', String(disabled))
      button.disabled = disabled && button !== document.activeElement
    }
  }

  const rows = dailyMissions(account.career.daily.day).map(missionRow)
  function refresh() {
    const { daily, mastery } = account.career
    const user = account.state.user
    if (owner !== user?.id || day !== daily.day) {
      pending = undefined
      failed = undefined
      owner = user?.id
      day = daily.day
    }
    label(
      scope,
      user
        ? t('僅計入伺服器對戰', 'Only server matches count.', '仅计入服务器对战')
        : t(
            '訪客進度與獎勵僅存於此裝置',
            'Guest progress and rewards stay on this device.',
            '游客进度与奖励仅保存在此设备',
          ),
    )
    label(first, daily.firstWin ? t('已發放', 'Awarded', '已发放') : t('自動發放', 'Automatic', '自动发放'))
    first.classList.toggle('earned', daily.firstWin)
    const available = canClaim()
    dailyMissions(daily.day).forEach((mission, i) => rows[i](mission, daily, available))
    if (failed && daily.claimed.includes(failed)) failed = undefined
    label(
      notice,
      failed
        ? t('領取失敗，請重試。', 'Claim failed. Try again.', '领取失败，请重试。')
        : user && !available
          ? t('同步後即可領取。', 'Sync to claim rewards.', '同步后即可领取。')
          : '',
    )
    const top = topHeroes(mastery)
    const key = top.map(({ id, xp }) => id + xp).join(',')
    if (key !== lastHeroes) {
      list.innerHTML = heroRows(lang, top)
      lastHeroes = key
    }
  }

  window.addEventListener('online', refresh)
  window.addEventListener('offline', refresh)
  return {
    render(signingOut: boolean) {
      leaving = signingOut
      refresh()
    },
    dispose() {
      disposed = true
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
    },
  }
}
