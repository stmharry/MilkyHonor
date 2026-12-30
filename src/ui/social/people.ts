import { parseHandle } from '../../handle.ts'
import { tr, tx } from '../../i18n.ts'
import { progress, ranks, tier } from '../../meta/profile.ts'
import type { Lang, Words } from '../../sim/types.ts'
import { COIN_GIFT, type FriendCard, type Presence } from '../../social.ts'
import { escapeText as esc } from '../hud/markup.ts'
import { rankCrest } from '../rank-crest.ts'
import { socialIcon } from '../social-art.ts'
import type { SocialPane } from '../social-core.ts'
import { modes } from '../words.ts'
import './people.css'

const order: Record<Presence, number> = { online: 0, lobby: 1, queue: 1, match: 2, offline: 3 }
const presence: Record<Presence, Words> = {
  online: ['線上', 'Online', '在线'],
  lobby: ['房間中', 'In lobby', '房间中'],
  queue: ['配對中', 'Finding Match', '匹配中'],
  match: ['對戰中', 'In match', '对战中'],
  offline: ['離線', 'Offline', '离线'],
}

function translate(lang: Lang) {
  return (tw: string, en: string, cn = tw) => tx(lang, tw, en, cn)
}

function empty(mark: 'friends' | 'mail', title: string, hint: string) {
  return `<div class="soc-people-empty">${socialIcon(mark, 40)}
    <h3>${title}</h3><p>${hint}</p></div>`
}

function actions(ui: SocialPane, row: HTMLElement, name: string, key = name) {
  const group = document.createElement('div')
  group.className = 'soc-person-actions'
  row.append(group)
  return (
    action: string,
    label: string,
    click: () => void,
    options: {
      variant?: 'primary' | 'ghost' | 'danger'
      disabled?: boolean
      icon?: Parameters<typeof socialIcon>[0]
      description?: string
    } = {},
  ) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ui-btn ui-btn--' + (options.variant ?? 'secondary')
    button.setAttribute('data-social-' + action, key)
    button.dataset.socialKey = action + '-' + encodeURIComponent(key)
    button.disabled = ui.busy || !!options.disabled
    button.title = options.description ?? label
    button.setAttribute('aria-label', button.title + ' · ' + name)
    if (options.icon) button.innerHTML = socialIcon(options.icon, 18)
    button.append(label)
    button.onclick = click
    group.append(button)
  }
}

function addForm(host: HTMLElement, ui: SocialPane) {
  const t = translate(ui.lang)
  const form = document.createElement('form')
  form.className = 'soc-add-person'
  form.innerHTML = `<input data-social-input data-social-key="friend-input" type="text"
    autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"
    aria-label="${t('好友的專屬暱稱', 'Friend’s unique nickname', '好友的专属昵称')}"
    placeholder="${t('輸入專屬暱稱', 'Exact nickname', '输入专属昵称')}">
    <button type="submit" class="ui-btn ui-btn--secondary" data-social-add data-social-key="friend-add">
      ${socialIcon('add', 18)}${t('加好友', 'Add Friend', '加好友')}</button>`
  const input = form.querySelector('input')!
  const add = form.querySelector('button')!
  add.disabled = ui.busy
  let composing = false
  input.addEventListener('compositionstart', () => {
    composing = true
  })
  input.addEventListener('compositionend', () => {
    composing = false
  })
  input.onkeydown = (event) => {
    if (event.key !== 'Enter' || composing || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (!event.repeat) add.click()
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (composing || ui.busy || add.disabled) return
    const value = input.value
    const name = parseHandle(value)
    if (!name) {
      ui.message(t('請輸入正確的遊戲暱稱。', 'Enter a valid game nickname.', '请输入正确的游戏昵称。'))
      input.focus()
      return
    }
    add.disabled = true
    const reply = await ui.run(
      { kind: 'request', name },
      t('已送出好友申請', 'Friend request sent', '已发送好友申请'),
    )
    // The parent can remount the form while a request is in flight. Keep any new draft.
    const current = host.querySelector<HTMLInputElement>('[data-social-input]')
    if (reply.ok && current?.value === value) current.value = ''
    add.disabled = ui.busy
  }
  return form
}

function friendRow(ui: SocialPane, friend: FriendCard, index: number) {
  const {
    lang,
    state: { destination },
  } = ui
  const { name, status, stars, dailySent } = friend
  const t = translate(lang)
  const level = tier(stars)
  const row = document.createElement('article')
  row.className = 'soc-person soc-friend'
  row.dataset.socialFriend = name
  row.dataset.presence = status
  // The shared SVG only accepts fixed prefixes. Namespace its paint and use references per card.
  const crest = rankCrest(level, 'record').replaceAll('record-', `soc-friend-${index}-`)
  row.innerHTML = `<div class="soc-person-info">${crest}
    <div><bdi>${esc(name)}</bdi>
      <div class="soc-person-meta">
        <span class="soc-presence">${tr(lang, presence[status])}</span>
        <span class="soc-friend-rank">${tr(lang, ranks[level])} ${progress(stars)}★</span>
      </div>
    </div></div>`
  const add = actions(ui, row, name)
  const sent = t('已送', 'Sent', '已送')
  add(
    'coins',
    dailySent ? sent : '+' + COIN_GIFT,
    () => {
      void ui.run({ kind: 'coins', name }, t('金幣已送出', 'Coins sent', '金币已送出'))
    },
    {
      disabled: dailySent,
      icon: dailySent ? 'sent' : 'coins',
      description: dailySent
        ? t('今天已送出金幣', 'Coins sent today', '今天已送出金币')
        : t(`免費送出 ${COIN_GIFT} 金幣`, `Send ${COIN_GIFT} free coins`, `免费送出 ${COIN_GIFT} 金币`),
    },
  )
  add('gift', t('送禮', 'Gift', '送礼'), () => ui.gift(name), { icon: 'gift' })
  const invite = t('邀請', 'Invite', '邀请')
  add(
    'invite',
    invite,
    () => {
      if (!destination || status !== 'online') return
      void ui.run(
        { kind: 'invite', name, code: destination.code, target: destination.kind },
        t('已送出邀請', 'Invitation sent', '已发送邀请'),
      )
    },
    {
      icon: 'invite',
      disabled: !destination || status !== 'online',
      description: !destination
        ? t('請先建立房間或組隊', 'Start a room or party to invite friends', '请先建立房间或组队')
        : status === 'online'
          ? invite
          : t('好友目前無法加入', 'Friend unavailable', '好友目前无法加入'),
    },
  )
  add(
    'remove',
    '',
    () =>
      ui.confirm(
        t(
          `確定要移除好友「${name}」嗎？`,
          `Remove ${name} from your friends?`,
          `确定要移除好友“${name}”吗？`,
        ),
        { kind: 'remove', name },
        t('已移除好友', 'Friend removed', '已移除好友'),
      ),
    { icon: 'remove', variant: 'danger', description: t('移除好友', 'Remove friend', '移除好友') },
  )
  return row
}

export function renderFriends(host: HTMLElement, ui: SocialPane): void {
  const t = translate(ui.lang)
  const list = document.createElement('div')
  list.className = 'soc-people'
  list.append(addForm(host, ui))
  const friends = [...ui.state.friends]
  if (!friends.length) {
    list.insertAdjacentHTML(
      'beforeend',
      empty(
        'friends',
        t('還沒有好友', 'No friends yet', '还没有好友'),
        t(
          '輸入好友的完整暱稱，或在對戰結束後加入隊友。',
          'Enter a friend’s exact nickname or add a teammate after a match.',
          '输入好友的完整昵称，或在对战结束后添加队友。',
        ),
      ),
    )
  } else {
    const locale = { tw: 'zh-TW', en: 'en', cn: 'zh-CN' }[ui.lang]
    const byName = new Intl.Collator(locale)
    friends.sort((a, b) => order[a.status] - order[b.status] || byName.compare(a.name, b.name))
    const online = friends.filter((friend) => friend.status !== 'offline').length
    list.insertAdjacentHTML(
      'beforeend',
      `<div class="soc-people-summary">
      <strong>${online}/${friends.length} ${tr(ui.lang, presence.online)}</strong>
      <span>${t(`每天可免費送每位好友 ${COIN_GIFT} 金幣`, `Send ${COIN_GIFT} free coins per friend daily`, `每天可免费送每位好友 ${COIN_GIFT} 金币`)}</span>
    </div>`,
    )
    friends.forEach((friend, index) => list.append(friendRow(ui, friend, index)))
  }
  host.replaceChildren(list)
}

export function renderRequests(host: HTMLElement, ui: SocialPane): void {
  const { lang, state } = ui
  const t = translate(lang)
  const list = document.createElement('div')
  list.className = 'soc-people'
  function heading(label: string, count: number) {
    if (count)
      list.insertAdjacentHTML(
        'beforeend',
        `<h3 class="soc-request-heading">${label}<span>${count}</span></h3>`,
      )
  }
  function request(name: string, detail?: string, id?: string) {
    const row = document.createElement('article')
    row.className = 'soc-person soc-request'
    row.innerHTML = `<div class="soc-person-info">
      ${socialIcon(detail ? 'invite' : 'mail', 22)}
      <div><bdi>${esc(name)}</bdi>${detail ? `<div class="soc-person-meta">${esc(detail)}</div>` : ''}</div>
    </div>`
    list.append(row)
    return actions(ui, row, name, id)
  }
  const now = Date.now()
  const invites = state.invites.filter(({ expires }) => expires > now)
  heading(t('對戰邀請', 'Game invites', '对战邀请'), invites.length)
  for (const { name, kind, mode, code, id } of invites) {
    const type = kind === 'room' ? t('房間', 'Room', '房间') : t('組隊', 'Party', '组队')
    const game = mode === 'ranked' ? t('排位賽', 'Ranked', '排位赛') : tr(lang, modes[mode])
    const add = request(name, `${game} · ${type} ${code}`, id)
    add('dismiss', t('忽略', 'Dismiss'), () => void ui.run({ kind: 'dismiss', id }), { variant: 'ghost' })
    add('join', t('加入', 'Join'), () => ui.join(id), { variant: 'primary' })
  }
  heading(t('收到的好友申請', 'Friend requests', '收到的好友申请'), state.incoming.length)
  for (const name of state.incoming) {
    const add = request(name)
    add(
      'decline',
      t('拒絕', 'Decline', '拒绝'),
      () => void ui.run({ kind: 'decline', name }, t('已拒絕申請', 'Request declined', '已拒绝申请')),
      { variant: 'ghost' },
    )
    add(
      'accept',
      t('接受', 'Accept'),
      () => void ui.run({ kind: 'accept', name }, t('已成為好友', 'Friend added', '已成为好友')),
      { variant: 'primary' },
    )
  }
  heading(t('送出的好友申請', 'Sent requests', '发出的好友申请'), state.outgoing.length)
  for (const name of state.outgoing) {
    const add = request(name)
    add(
      'cancel',
      t('取消申請', 'Cancel request', '取消申请'),
      () => void ui.run({ kind: 'cancel', name }, t('已取消申請', 'Request canceled', '已取消申请')),
    )
  }
  if (!list.childElementCount)
    list.innerHTML = empty(
      'mail',
      t('暫無待處理的申請', 'No pending requests', '暂无待处理的申请'),
      t(
        '好友申請和對戰邀請會顯示在這裡。',
        'Friend requests and game invites will appear here.',
        '好友申请和对战邀请会显示在这里。',
      ),
    )
  host.replaceChildren(list)
}
