import { tr, tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import { progress, ranks, tier } from '../meta/profile.ts'
import { seasonRewards } from '../meta/season-rewards.ts'
import type { Preference, QueueParty } from '../net/queue-types.ts'
import type { Ranked } from '../progression.ts'
import { LANES, type Lang } from '../sim/types.ts'
import { capIcon } from './bridge-art.ts'
import { picker, showChoice, toggle } from './fields.ts'
import { escapeText } from './hud/markup.ts'
import { icon } from './icons.ts'
import { mountLadder } from './ladder.ts'
import { localMachine, partyCode, type Lan } from './lobby/address.ts'
import { discoverLan } from './lobby/discovery.ts'
import { partyLink, shareInvite } from './lobby/share.ts'
import { words as lobbyWords } from './lobby/words.ts'
import type { HubOptions, HubView, QueueChoices } from './queue-contract.ts'
import { rankCrest } from './rank-crest.ts'
import { openInviteFriends } from './social.ts'
import { socialIcon } from './social-art.ts'
import { lanes, modes } from './words.ts'
import '../meta/season-rewards.css'
import './ranked.css'
import './prestige/ranked.css'
import './lobby/social.css'

function insignia(lang: Lang, record?: Ranked) {
  if (
    record &&
    (!Number.isSafeInteger(record.stars) ||
      record.stars < 0 ||
      !Number.isInteger(record.protection) ||
      record.protection < 0 ||
      record.protection > 100)
  )
    throw new Error('Invalid rank')
  const level = record ? tier(record.stars) : -1
  // Home stays mounted under the dialog. Give this stone its own SVG paint servers.
  const crest = rankCrest(level, 'rq')
  if (!record) return crest
  const count = progress(record.stars)
  const protection = tx(lang, '保星值', 'Star protection', '保星值')
  const stars =
    level === ranks.length - 1
      ? icon('star') + ' ' + count
      : Array.from({ length: 5 }, (_, i) => `<i class="${i < count ? 'lit' : ''}">${icon('star')}</i>`).join(
          '',
        )
  return `${crest}<h2>${tr(lang, ranks[level])}</h2>
    <strong class="rq-stars" aria-label="${count} ${tx(lang, '星', 'stars')}">${stars}</strong>
    <div class="rq-shield">${icon('shield', 17)} ${protection} ${record.protection}/100</div>
    <div class="rq-meter" role="meter" aria-label="${protection}" aria-valuemin="0" aria-valuemax="100"
      aria-valuenow="${record.protection}"><i style="width:${record.protection}%"></i></div>`
}

function laneMark(value: Preference) {
  return icon(value === 'fill' ? 'gallery' : value, 22)
}

function laneFields(lang: Lang, choices: QueueChoices) {
  const items = [
    ...LANES.map((value) => ({ value, label: tr(lang, lanes[value]), mark: laneMark(value) })),
    { value: 'fill', label: tx(lang, '補位', 'Fill', '补位'), mark: laneMark('fill') },
  ]
  const lane = (key: 'primary' | 'secondary', label: string) => `<div>
    <small>${label}</small><i>${laneMark(choices[key])}</i>
    ${picker(label, `name="${key}"`, items, choices[key])}</div>`
  return `<div class="rq-lanes">
    ${lane('primary', tx(lang, '首選分路', 'Primary lane', '首选分路'))}
    ${lane('secondary', tx(lang, '次選分路', 'Secondary lane', '次选分路'))}
  </div>`
}

async function copyCode(code: string): Promise<'copied' | 'manual'> {
  try {
    await navigator.clipboard.writeText(code)
    return 'copied'
  } catch {
    return 'manual'
  }
}

/** The caller owns the socket. Keep the form intact across status refreshes and failed joins. */
export function rankedHub(options: HubOptions): HubView {
  const { mode, lang, signedIn, authEnabled } = options
  const ranked = mode === 'ranked'
  const guest = ranked && !signedIn
  const t = (tw: string, en: string, cn = tw) => tx(lang, tw, en, cn)
  const title = ranked
    ? t('排位賽 · 第 1 賽季', 'Ranked · Season 1', '排位赛 · 第 1 赛季')
    : tr(lang, modes.aram) + ' · ' + t('好友組隊', 'Party', '好友组队')
  const matchmaking = t('配對', 'Find Match', '匹配')
  const ladder = t('賽季天梯榜', 'Leaderboard', '赛季天梯榜')
  const humans = t('至少兩位真人', 'Wait for another player', '至少两位真人')
  const code = t('組隊碼', 'Party code', '组队码')
  const find = t('開始配對', 'Find Match', '开始匹配')
  const copyLabel = t('複製組隊碼', 'Copy Code', '复制组队码')
  const shareLabel = tr(lang, lobbyWords.invite)
  const inviteLabel = t('邀請好友', 'Invite friends', '邀请好友')
  const inviteCode = partyCode(options.inviteCode) ? options.inviteCode : ''
  const practice = t('排位練習', 'Ranked practice', '排位练习')
  const choices: QueueChoices = {
    primary: ranked ? options.lane : 'fill',
    secondary: 'fill',
    allowBots: true,
    ...options.choices,
  }
  let group: QueueParty | undefined
  let sharing: ReturnType<typeof shareInvite> | undefined
  let feedback: ReturnType<typeof setTimeout> | undefined
  let reconnect = false
  let busy = false
  let unmount: (() => void) | undefined
  let refresh: ReturnType<typeof setTimeout> | undefined

  const root = document.createElement('dialog')
  root.className = 'rq-hub ui-modal'
  root.toggleAttribute('data-guest', guest)
  root.setAttribute('aria-label', title)
  root.innerHTML = `<header class="rq-top">
    <h2>${icon(ranked ? 'ranked' : 'room')}${title}</h2>
    ${
      ranked
        ? `<nav class="ui-tabs-bar" role="tablist" aria-label="${title}">
      <button id="rq-main" role="tab" aria-selected="true" aria-controls="rq-play">${matchmaking}</button>
      <button id="rq-board" role="tab" aria-selected="false" aria-controls="rq-ladder" tabindex="-1" data-queue-leaderboard>${ladder}</button>
    </nav>`
        : ''
    }
    <span class="rq-count" role="status">…</span>
    <button class="ui-btn ui-btn--secondary" data-queue-retry hidden>${t('重試', 'Retry', '重试')}</button>
    <button class="ui-close" data-dismiss aria-label="${t('關閉', 'Close', '关闭')}">${icon('close', 20)}</button>
  </header>
  <div id="rq-play" data-scroll ${ranked ? 'role="tabpanel" aria-labelledby="rq-main"' : ''}>
    <aside class="rq-banner">
      <img src="./art/${ranked ? 'classic' : 'aram'}.webp" alt="">
      <div class="rq-medal">${ranked ? insignia(lang) : capIcon() + '<h2>' + tr(lang, modes.aram) + ' · 5v5</h2>'}</div>
    </aside>
    <section class="rq-panel scroll">
      <div class="rq-gate" hidden>
        <h2></h2><p></p>
        <button class="ui-google-btn" data-queue-login hidden><img src="./google-g.svg" alt="" width="20" height="20">${t('使用 Google 帳戶登入', 'Sign in with Google', '使用 Google 账号登录')}</button>
      </div>
      <fieldset class="rq-setup">
        ${ranked ? laneFields(lang, choices) : `<h2>${inviteCode ? t('加入隊伍', 'Join party', '加入队伍') : inviteLabel}</h2>`}
        <div class="rq-ai"><div><strong>${humans}</strong><small id="rq-ai-hint"></small></div>
          <div class="ui-segmented">${toggle(humans, 'data-queue-humans aria-describedby="rq-ai-hint"', !choices.allowBots)}</div>
        </div>
        <div class="rq-invite">
          <button class="ui-btn ui-btn--secondary" data-queue-create>${icon('room', 22)}${t('建立隊伍', 'Create party', '创建队伍')}</button>
          <input type="text" inputmode="numeric" enterkeyhint="go" maxlength="4" autocomplete="off" data-queue-code aria-label="${code}" placeholder="${code}">
          <button class="ui-btn ui-btn--primary" data-queue-join disabled>${t('加入', 'Join')}</button>
        </div>
      </fieldset>
      <div class="rq-party" hidden>
        <div class="rq-share">
          <span>${code}<strong></strong></span>
          <button class="ui-btn ui-btn--ghost" data-queue-copy aria-live="polite">${copyLabel}</button>
          <button class="ui-btn ui-btn--secondary" data-queue-share aria-live="polite">${shareLabel}</button>
          ${signedIn && authEnabled ? `<button type="button" class="ui-btn ui-btn--secondary" data-invite-friends="party"
            aria-label="${inviteLabel}" title="${inviteLabel}" aria-haspopup="dialog" hidden>
            ${socialIcon('friends', 22)}<span>${inviteLabel}</span></button>` : ''}
        </div>
        <label class="rq-manual" hidden><span></span><input type="text" readonly dir="ltr" data-queue-manual></label>
        <div class="rq-roster" aria-live="polite"></div>
      </div>
      <p class="rq-error" role="alert" hidden></p>
      <footer>
        <button class="ui-btn ui-btn--secondary" data-queue-practice ${ranked ? '' : 'hidden'}>${practice}</button>
        <button class="ui-btn ui-btn--danger" data-queue-leave hidden>${t('離開隊伍', 'Leave party', '离开队伍')}</button>
        <button class="ui-btn ui-btn--hero" data-queue-find data-confirm><span>${find}</span></button>
      </footer>
      ${ranked ? `<div class="rq-rewards">${guest ? seasonRewards(lang, undefined, undefined, []) : ''}</div>` : ''}
    </section>
  </div>
  <div id="rq-ladder" ${ranked ? 'role="tabpanel" aria-labelledby="rq-board"' : ''} hidden></div>`

  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const button = (key: string) => get<HTMLButtonElement>(`[data-queue-${key}]`)
  const setup = get<HTMLFieldSetElement>('.rq-setup')
  const input = get<HTMLInputElement>('[data-queue-code]')
  const message = get('.rq-error')
  const gate = get('.rq-gate')
  const action = button('find')
  const count = get('.rq-count')
  const join = button('join')
  const copy = button('copy')
  const share = button('share')
  // Matchmaking connects exclusively to the account host, including for ARAM.
  const friends = root.querySelector<HTMLButtonElement>('[data-invite-friends]')
  const page = new URL(location.href)
  // Resolve loopback before the share gesture so the phone receives a reachable host.
  let lan: Lan | undefined
  const discovery = page.protocol === 'http:' && localMachine(page) ? new AbortController() : undefined
  if (discovery) {
    share.disabled = true
    void discoverLan(discovery).then((address) => {
      lan = address ?? undefined
      share.disabled = false
    })
  }
  const manual = get<HTMLInputElement>('[data-queue-manual]')
  const retry = button('retry')

  // Status and settlement can arrive in either order. Peak stars never decrease in S1.
  let season: Ranked | undefined
  let owner: string | undefined
  let lastStrip = ''
  function rewards(record?: Ranked) {
    if (record && (!season || record.peakStars > season.peakStars)) season = record
    const strip = seasonRewards(lang, season, account.online, account.owned)
    if (strip === lastStrip) return
    get('.rq-rewards').innerHTML = strip
    lastStrip = strip
  }
  const stopRewards =
    ranked && signedIn
      ? account.subscribe(({ user }) => {
          if (owner !== user?.id) season = undefined
          owner = user?.id
          rewards(account.ranked)
        })
      : undefined

  function notice(text: string) {
    message.textContent = text
    message.hidden = !text
    if (text && !get('#rq-play').hidden) message.scrollIntoView({ block: 'nearest' })
  }

  function controls() {
    const resume = reconnect && !group
    setup.hidden = guest || resume || !!group
    setup.disabled = busy || setup.hidden
    updateJoin()
    gate.hidden = !guest && !resume
    if (!gate.hidden) {
      get('.rq-gate h2').textContent = resume
        ? t('排位賽進行中', 'Match in progress', '排位赛进行中')
        : t('經典峽谷 · 5v5', 'Ranked 5v5', '经典峡谷 · 5v5')
      get('.rq-gate p').textContent = resume
        ? t('隊友在等你。', 'Your team is waiting.', '队友在等你。')
        : authEnabled
          ? t(
              '登入後即可組隊參戰，累積賽季星數。',
              'Sign in to play with friends and earn season stars.',
              '登录后即可组队参战，累积赛季星数。',
            )
          : t(
              '此伺服器未開放登入，可先單機練習。',
              'Sign-in is unavailable on this server. You can still practice.',
              '此服务器未开放登录，可先单机练习。',
            )
    }
    button('login').hidden = !guest || !authEnabled
    button('practice').hidden = !ranked || !!group
    button('practice').disabled = busy
    button('leave').hidden = !group
    button('leave').disabled = busy
    get('.rq-party').hidden = !group
    action.hidden = guest
    action.disabled = busy || group?.leader === false
    action.toggleAttribute('data-queue-resume', resume)
    action.toggleAttribute('data-queue-start', !!group?.leader)
    get('[data-queue-find] span').textContent = busy
      ? t('連線中…', 'Connecting…', '连接中…')
      : resume
        ? t('重連排位賽', 'Reconnect', '重连排位赛')
        : group && !group.leader
          ? t('等待隊長', 'Waiting for leader', '等待队长')
          : find
  }

  function aiHint() {
    get('.rq-ai small').textContent = choices.allowBots
      ? t(
          '等候 15 秒後可單人開局，由 AI 補位',
          'After 15 seconds, you can start solo. AI fills the remaining slots.',
          '等候 15 秒后可单人开局，由 AI 补位',
        )
      : t(
          '等到另一位玩家，其餘由 AI 補位',
          'Wait for another player, then AI fills the remaining slots.',
          '等到另一位玩家，其余由 AI 补位',
        )
  }
  button('humans').onchange = () => {
    choices.allowBots = button('humans').getAttribute('aria-checked') !== 'true'
    aiHint()
  }
  aiHint()

  if (ranked) {
    const lane = (key: string) => get<HTMLButtonElement>(`[name="${key}"]`)
    for (const key of ['primary', 'secondary'] as const) {
      lane(key).onchange = () => {
        const other = key === 'primary' ? 'secondary' : 'primary'
        const next = lane(key).value as Preference
        // Swap a repeated lane without moving focus or rebuilding either picker.
        if (next !== 'fill' && next === choices[other]) {
          choices[other] = choices[key]
          showChoice(lane(other), choices[other])
        }
        choices[key] = next
        for (const name of [key, other] as const)
          lane(name).previousElementSibling!.innerHTML = laneMark(choices[name])
      }
    }
  }

  async function status() {
    clearTimeout(refresh)
    retry.hidden = true
    try {
      if (document.hidden) return
      const state = await options.status()
      if (!root.open) return
      count.textContent = state.queues[mode] + t(' 人配對中', ' queued', ' 人匹配中')
      if (ranked && signedIn) {
        reconnect = !!(state.activeMatchCode || state.ranked?.activeMatchCode)
        get('.rq-medal').innerHTML = insignia(lang, state.ranked)
        rewards(state.ranked)
        controls()
      }
    } catch {
      if (!root.open) return
      count.textContent = t('無法更新', 'Unavailable', '无法更新')
      retry.hidden = false
    } finally {
      if (root.open) refresh = setTimeout(status, 15000)
    }
  }
  retry.onclick = status

  const play = get('#rq-play')
  const board = get('#rq-ladder')
  function tab(showBoard: boolean) {
    if (showBoard === play.hidden) return
    play.hidden = showBoard
    board.hidden = !showBoard
    for (const id of ['rq-main', 'rq-board']) {
      const active = (id === 'rq-board') === showBoard
      const item = get('#' + id)
      item.setAttribute('aria-selected', String(active))
      item.tabIndex = active ? 0 : -1
      if (active) item.focus()
    }
    if (showBoard)
      unmount = mountLadder(board, { lang, portrait: options.portrait, load: options.leaderboard })
    else {
      unmount?.()
      unmount = undefined
      board.replaceChildren()
    }
  }
  if (ranked) {
    get('#rq-main').onclick = () => tab(false)
    button('leaderboard').onclick = () => tab(true)
    get('nav').onkeydown = (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      tab(event.key === 'Home' ? false : event.key === 'End' ? true : !play.hidden)
    }
  }

  input.value = inviteCode
  function updateJoin() {
    join.disabled = !partyCode(input.value)
    const confirmJoin = !!inviteCode && !setup.hidden && !join.disabled
    join.toggleAttribute('data-confirm', confirmJoin)
    action.toggleAttribute('data-confirm', !confirmJoin)
  }
  input.oninput = updateJoin
  input.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    join.click()
  }
  const invite = (code?: string) => {
    if (setup.disabled) return
    notice('')
    options.party({ ...choices }, code)
  }
  button('create').onclick = () => invite()
  join.onclick = () => {
    if (partyCode(input.value)) invite(input.value)
  }

  function resetShare() {
    clearTimeout(feedback)
    sharing = undefined
    copy.textContent = copyLabel
    share.textContent = shareLabel
    get('.rq-manual').hidden = true
    manual.value = ''
  }
  async function sendInvite(target: HTMLButtonElement) {
    if (!group || sharing || !root.open) return
    const value = target === share ? partyLink(page, group.code, mode, lan) : group.code
    const request = target === share ? shareInvite(lang, group.code, value) : copyCode(value)
    sharing = request
    const result = await request
    if (!root.open || sharing !== request) return
    if (result === 'cancelled') {
      sharing = undefined
      return
    }
    resetShare()
    if (result === 'copied') {
      target.textContent = t('已複製', 'Copied', '已复制')
      feedback = setTimeout(() => {
        target.textContent = target === share ? shareLabel : copyLabel
      }, 2000)
    } else if (result === 'manual') {
      get('.rq-manual span').textContent = target === share
        ? tr(lang, lobbyWords.copy)
        : t('選取並複製組隊碼', 'Select and copy the code', '选择并复制组队码')
      manual.value = value
      get('.rq-manual').hidden = false
      if (!play.hidden) {
        manual.focus()
        manual.select()
      }
    }
  }
  manual.onclick = () => manual.select()
  copy.onclick = () => sendInvite(copy)
  share.onclick = () => sendInvite(share)
  if (friends) friends.onclick = () => {
    if (root.open && group && !friends.hidden) openInviteFriends('party', group.code)
  }
  button('leave').onclick = () => {
    group = undefined
    resetShare()
    notice('')
    controls()
    button('create').focus()
    options.cancel()
  }
  button('practice').onclick = () => options.practice()
  button('login').onclick = () => options.signIn()
  action.onclick = () => {
    if (busy || guest || group?.leader === false) return
    notice('')
    if (group) options.start()
    else if (reconnect) options.resume()
    else options.find({ ...choices })
  }
  get('[data-dismiss]').onclick = () => options.close()
  root.oncancel = (event) => {
    event.preventDefault()
    options.close()
  }
  controls()
  document.body.append(root)
  root.showModal()
  const initial = guest
    ? button(authEnabled ? 'login' : 'practice')
    : inviteCode ? join : ranked ? action : button('create')
  initial.focus({ preventScroll: true })
  initial.scrollIntoView({ block: 'nearest' })
  void status()

  return {
    party(info) {
      if (!root.open || guest || info.mode !== mode || !partyCode(info.code)) return
      const entered = group?.code !== info.code
      if (entered) resetShare()
      group = info
      if (friends) friends.hidden = info.members.length >= 5 || !account.canPollRanked
      busy = false
      notice('')
      get('.rq-share strong').textContent = info.code
      get('.rq-roster').innerHTML = Array.from({ length: 5 }, (_, i) => {
        const name = info.members[i]
        return name === undefined
          ? '<div class="rq-vacant" aria-hidden="true">+</div>'
          : `<div>${icon(i ? 'check' : 'ranked', 18)}<bdi>${escapeText(name)}</bdi></div>`
      }).join('')
      controls()
      if (entered && !play.hidden && info.leader) action.focus({ preventScroll: true })
    },
    busy(active) {
      // Only a fresh party announcement can restore invites after a start or disconnect.
      if (friends) friends.hidden = true
      busy = active
      controls()
    },
    error(text) {
      busy = false
      controls()
      notice(text)
    },
    dispose() {
      discovery?.abort()
      clearTimeout(refresh)
      clearTimeout(feedback)
      stopRewards?.()
      unmount?.()
      root.close()
      root.remove()
    },
  }
}
