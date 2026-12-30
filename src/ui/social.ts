import { handleKey } from '../handle.ts'
import { tr, tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import type { Cosmetic } from '../meta/cosmetics.ts'
import { social } from '../meta/social.ts'
import { prefs } from '../prefs.ts'
import { heroes } from '../sim/heroes.ts'
import { signatureOf } from '../sim/looks.ts'
import { HERO_IDS } from '../sim/types.ts'
import { COIN_GIFT, giftable, type Gift, type SocialAction, type SocialReply } from '../social.ts'
import { promptBox } from './dialog.ts'
import { openHandleWelcome } from './handle.ts'
import { icon } from './icons.ts'
import { socialIcon } from './social-art.ts'
import type { SocialPane } from './social-core.ts'
import { renderFriends, renderRequests } from './social/people.ts'
import { renderGiftBox, renderReveal } from './social/giftbox.ts'
import { renderPicker, renderSend } from './social/picker.ts'
import { acceptInvite, renderInvitations, type InviteTarget } from './social/invites.ts'
import { messages } from './social/messages.ts'
import './social.css'

type Tab = 'friends' | 'requests' | 'gifts'
type Page =
  | { kind: 'tabs' }
  | { kind: 'picker'; choice: Parameters<typeof renderPicker>[2] }
  | { kind: 'send'; item: Cosmetic; name: string }
  | { kind: 'confirm'; text: string; action: SocialAction; success?: string }
  | { kind: 'reveal'; gift: Gift }
  | { kind: 'invite'; target: InviteTarget }
type Entry = Tab | { item: Cosmetic } | InviteTarget

export function openSocial(tab: Tab = 'friends') {
  hub(tab)
}

export function openGift(item: Cosmetic) {
  if (giftable(item)) hub({ item })
}

export function openInviteFriends(kind: 'room' | 'party', code: string) {
  hub({ kind, code })
}

function hub(entry: Entry) {
  if (document.querySelector('dialog[data-social][open]')) return
  const { lang } = prefs
  const t = (tw: string, en: string, cn = tw) => tx(lang, tw, en, cn)
  const tabs = {
    friends: t('好友', 'Friends'),
    requests: t('邀請', 'Requests', '邀请'),
    gifts: t('禮物盒', 'Gift Box', '礼物盒'),
  }
  const heading = t('好友與禮物', 'Friends & Gifts', '好友与礼物')
  const title =
    typeof entry === 'string'
      ? heading
      : 'item' in entry
        ? t('贈送好友', 'Gift to Friend', '赠送好友')
        : t('邀請好友', 'Invite Friends', '邀请好友')
  const dialog = promptBox(title, '', 'social-hub')
  dialog.dataset.social = ''
  const header = dialog.querySelector('header')!
  const dismiss = header.querySelector('button')!
  dismiss.dataset.socialDismiss = ''
  const pane = dialog.querySelector('section')!
  pane.className = 'social-pane'
  pane.dataset.socialPane = ''
  pane.dataset.scroll = ''
  const user = account.state.user?.id
  if (!user || !account.state.handle) {
    dialog.classList.add('social-small')
    const available = account.state.enabled
    const title = user
      ? tr(lang, messages.handle_required)
      : t('和好友一起玩', 'Play with friends', '和好友一起玩')
    const intro = available
      ? t(
          '登入後就能加好友、邀請組隊、每天互送金幣，還能送出造型和留言。',
          'Sign in to invite friends, send free coins every day and gift cosmetics with a personal note.',
          '登录后就能加好友、邀请组队、每天互送金币，还能赠送造型和留言。',
        )
      : t(
          '請在支援帳號登入的伺服器使用好友和送禮功能。',
          'Friends and gifts require a server with sign-in enabled.',
          '请在支持账号登录的服务器使用好友和送礼功能。',
        )
    pane.innerHTML = `<div class="soc-welcome">${socialIcon('friends', 64)}
      <h3>${title}</h3><p>${intro}</p>
      <button class="ui-btn--primary" data-social-login>${
        user
          ? t('設定暱稱', 'Choose nickname', '设置昵称')
          : t('使用 Google 登入', 'Sign in with Google', '使用 Google 登录')
      }</button></div>`
    const login = pane.querySelector('button')!
    login.disabled = !available
    login.onclick = () => {
      dialog.close()
      if (user) openHandleWelcome(lang)
      else account.signIn()
    }
    return
  }
  let tab: Tab = typeof entry === 'string' ? entry : 'friends'
  const stack: { page: Page; top: number; key?: string }[] = []
  let page: Page =
    typeof entry !== 'string' && 'code' in entry ? { kind: 'invite', target: entry } : { kind: 'tabs' }
  const sent = new Map<string, number>()
  const back = document.createElement('button')
  back.dataset.back = ''
  back.className = 'ui-close'
  back.setAttribute('aria-label', t('返回', 'Back'))
  back.innerHTML = icon('back', 18)
  header.prepend(back)
  const nav = document.createElement('nav')
  nav.className = 'tabs ui-segmented'
  nav.setAttribute('aria-label', heading)
  const buttons = (Object.keys(tabs) as Tab[]).map((key) => {
    const button = document.createElement('button')
    button.dataset.socialTab = key
    button.innerHTML = `${socialIcon(key === 'friends' ? 'friends' : key === 'gifts' ? 'gift' : 'mail', 20)}
      <span>${tabs[key]}</span><i hidden></i>`
    button.onclick = () => {
      if (key === tab) return
      tab = key
      message('')
      paint(true)
    }
    nav.append(button)
    return button
  })
  const feedback = document.createElement('div')
  feedback.className = 'soc-feedback'
  feedback.setAttribute('role', 'status')
  feedback.hidden = true
  pane.before(nav)
  pane.after(feedback)
  let timer: number | undefined
  let busy = false,
    first = true,
    deferred = false
  let initialItem = typeof entry !== 'string' && 'item' in entry ? entry.item : undefined
  function message(text: string, problem = false) {
    if (!dialog.open) return
    clearTimeout(timer)
    feedback.textContent = text
    feedback.hidden = !text
    feedback.toggleAttribute('data-problem', problem)
    if (text) timer = window.setTimeout(() => message(''), problem ? 5000 : 2600)
  }

  function focusKey() {
    const focus = document.activeElement
    return focus instanceof HTMLElement && pane.contains(focus) ? focus.dataset.socialKey : undefined
  }

  function restore(top: number, key?: string) {
    pane.scrollTop = top
    if (!key) return
    const node = [...pane.querySelectorAll<HTMLElement>('[data-social-key]')].find(
      (n) => n.dataset.socialKey === key,
    )
    if (node && !node.matches(':disabled')) node.focus({ preventScroll: true })
  }

  function move(next: Page) {
    if (!dialog.open) return
    stack.push({ page, top: pane.scrollTop, key: focusKey() })
    page = next
    message('')
    paint(true)
    header.querySelector('h2')!.focus({ preventScroll: true })
  }

  function previous() {
    if (busy) return
    const prior = stack.pop()
    if (!prior) return dialog.close()
    page = prior.page
    message('')
    paint(true)
    restore(prior.top, prior.key)
  }
  back.onclick = previous
  dialog.addEventListener('cancel', (event) => {
    if (!stack.length) return
    event.preventDefault()
    previous()
  })

  async function run(action: SocialAction, success?: string): Promise<SocialReply> {
    if (busy || !dialog.open) return { ok: false, error: 'busy' }
    busy = true
    pane.setAttribute('aria-busy', 'true')
    const origin = page
    const activeTab = tab
    const reply = await social.act(action)
    busy = false
    pane.removeAttribute('aria-busy')
    if (!dialog.open || user !== account.state.user?.id) return { ok: false, error: 'login' }
    if (origin !== page || activeTab !== tab) {
      paint()
      return { ok: false, error: 'busy' }
    }
    if (reply.ok) {
      if (
        action.kind === 'request' &&
        reply.state.friends.some((f) => handleKey(f.name) === handleKey(action.name))
      )
        success = t('已成為好友', 'Friend added', '已成为好友')
      if (reply.claimed !== undefined)
        success = reply.claimed
          ? t(
              `已領取 ${reply.claimed * COIN_GIFT} 金幣`,
              `Claimed ${reply.claimed * COIN_GIFT} coins`,
              `已领取 ${reply.claimed * COIN_GIFT} 金币`,
            )
          : t('目前沒有可領取的金幣', 'No coins to claim right now', '目前没有可领取的金币')
      if (success) message(success)
    } else {
      message(tr(lang, messages[reply.error]), true)
      if (reply.error !== 'rate_limited') void social.refresh()
    }
    paint()
    return reply
  }

  async function choose(query: { kind: 'owned'; name: string } | { kind: 'owners'; item: Cosmetic }) {
    const reply = await run(query)
    if (!reply.ok) {
      if (initialItem) paint(true)
      return
    }
    const choice =
      query.kind === 'owned'
        ? { name: query.name, owned: reply.owned! }
        : { item: query.item, owners: reply.owners! }
    if (initialItem) {
      initialItem = undefined
      page = { kind: 'picker', choice }
      paint(true)
    } else move({ kind: 'picker', choice })
  }

  function info() {
    const retry = !busy && !first
    pane.innerHTML = `<div class="soc-welcome">${socialIcon('friends', 44)}
      <h3>${retry ? tr(lang, messages.unavailable) : t('正在連線', 'Connecting…', '正在连接')}</h3>
      ${retry ? `<button class="ui-btn--secondary">${t('重新整理', 'Refresh', '刷新')}</button>` : ''}</div>`
    const refresh = pane.querySelector('button')
    if (refresh) refresh.onclick = () => void begin()
  }

  function paint(reset = false) {
    if (!dialog.open) return
    const state = social.current
    const showTabs = page.kind === 'tabs' && !initialItem && !!state
    nav.hidden = !showTabs
    back.hidden = !stack.length
    dialog.classList.toggle(
      'social-small',
      page.kind === 'invite' ||
        page.kind === 'confirm' ||
        page.kind === 'reveal' ||
        page.kind === 'send' ||
        !state ||
        !!initialItem,
    )
    if (!state || initialItem) return info()
    const requests = state.incoming.length + state.invites.filter((i) => i.expires > Date.now()).length
    for (const button of buttons) {
      const key = button.dataset.socialTab
      button.setAttribute('aria-pressed', String(key === tab))
      const count =
        key === 'requests' ? requests : key === 'gifts' ? Math.max(0, social.unread(state) - requests) : 0
      const dot = button.querySelector('i')!
      dot.hidden = !count
      dot.textContent = count ? String(count) : ''
    }
    const top = pane.scrollTop
    const focus = focusKey()
    const old = pane.querySelector('input')
    const start = old?.selectionStart,
      end = old?.selectionEnd
    const ui: SocialPane = {
      lang,
      state,
      get busy() {
        return busy
      },
      run,
      message,
      back: previous,
      refresh: () => paint(),
      gift: (name) => void choose({ kind: 'owned', name }),
      confirm: (text, action, success) => move({ kind: 'confirm', text, action, success }),
      join: (id) => void acceptInvite(id, dialog),
      reveal: (gift) => move({ kind: 'reveal', gift }),
      equip: (item) => {
        const hero = HERO_IDS.find((id) => signatureOf(id) === item) ?? prefs.hero
        if (!account.equipGift(hero, item)) {
          message(t('請先同步造型', 'Sync your looks before equipping', '请先同步造型'), true)
          void account.sync()
          return false
        }
        const name = tr(lang, heroes[hero].name)
        message(t(`${name} 已裝備`, `Equipped on ${name}`, `${name} 已装备`))
        return true
      },
    }
    switch (page.kind) {
      case 'tabs':
        if (tab === 'friends') renderFriends(pane, ui)
        else if (tab === 'requests') renderRequests(pane, ui)
        else renderGiftBox(pane, ui)
        break
      case 'reveal':
        renderReveal(pane, ui, page.gift)
        break
      case 'invite':
        renderInvitations(pane, ui, page.target, sent)
        break
      case 'picker':
        renderPicker(pane, ui, page.choice, account.balance, (name, item) =>
          move({ kind: 'send', name, item }),
        )
        break
      case 'send':
        renderSend(pane, ui, page.name, page.item, account.balance, () => {
          stack.length = 0
          tab = 'gifts'
          page = { kind: 'tabs' }
          paint(true)
        })
        break
      case 'confirm': {
        const { text, action, success } = page
        pane.innerHTML = `<div class="soc-welcome">${socialIcon('remove', 38)}
          <h3></h3><div class="soc-confirm"><button class="ui-btn--secondary">${t('取消', 'Cancel')}</button>
          <button class="ui-btn--danger" data-social-remove-confirm>${t('移除', 'Remove')}</button></div></div>`
        pane.querySelector('h3')!.textContent = text
        const [cancel, remove] = pane.querySelectorAll('button')
        cancel.onclick = previous
        remove.onclick = async () => {
          if ((await run(action)).ok) {
            previous()
            if (success) message(success)
          }
        }
        break
      }
    }
    const next = pane.querySelector('input')
    if (!reset && old && next && old.dataset.socialKey === next.dataset.socialKey) {
      next.value = old.value
      if (start != null && end != null) next.setSelectionRange(start, end)
    }
    restore(reset ? 0 : top, reset ? undefined : focus)
  }

  async function begin() {
    first = true
    const cached = social.current
    paint()
    if (initialItem) await choose({ kind: 'owners', item: initialItem })
    else {
      const reply = await social.refresh()
      if (!reply.ok) message(tr(lang, messages[reply.error]), true)
    }
    first = false
    // Preserve a visible Invite button through the initial presence refresh.
    // A new destination or friend status already changes the cached snapshot.
    if (!cached || social.current !== cached || initialItem) paint()
  }

  const stop = social.subscribe(() => {
    if (busy || first) return
    if (document.activeElement instanceof HTMLInputElement && pane.contains(document.activeElement)) {
      deferred = true
      return
    }
    paint()
  })
  // Do not replace a focused field during IME composition or remove the
  // button below the pointer between blur and click.
  pane.addEventListener('focusout', () => {
    if (!deferred) return
    window.setTimeout(() => {
      if (!deferred || busy || document.activeElement instanceof HTMLInputElement) return
      deferred = false
      paint()
    }, 350)
  })
  const unwatch = account.subscribe((state) => {
    if (state.user?.id !== user || !state.handle) dialog.close()
  })
  dialog.addEventListener(
    'close',
    () => {
      stop()
      unwatch()
      for (const timeout of sent.values()) clearTimeout(timeout)
      clearTimeout(timer)
    },
    { once: true },
  )
  void begin()
}
