import type { AccountState, AccountUser } from '../account-types.ts'
import { tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import { prefs, savePrefs } from '../prefs.ts'
import type { Lang } from '../sim/types.ts'
import { promptBox } from './dialog.ts'
import { icon } from './icons.ts'
import { nickname } from './lobby/address.ts'
import './account.css'

const nameKey = 'honor-of-milky.nickname'
const portrait = `<span class="account-avatar" aria-hidden="true">
  <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0Z"/></svg>
</span>`

function bindPortrait(host: HTMLElement) {
  const avatar = host.querySelector<HTMLElement>('.account-avatar')!
  let url = ''
  return (user: AccountUser | null) => {
    const next = user?.picture ?? ''
    if (next === url) return
    url = next
    avatar.querySelector('img')?.remove()
    if (!url) return
    const img = new Image()
    img.alt = ''
    img.referrerPolicy = 'no-referrer'
    img.onerror = () => img.remove()
    img.src = url
    avatar.append(img)
  }
}

function status(lang: Lang, { phase, reason }: Readonly<AccountState>) {
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  switch (phase) {
    case 'signing-in':
      return t('正在登入…', 'Signing in…', '正在登录…')
    case 'syncing':
      return t('正在同步…', 'Syncing…', '正在同步…')
    case 'synced':
      return t('已同步', 'Synced', '已同步')
    case 'offline':
      return t('離線，等待同步', 'Offline · Sync pending', '离线，等待同步')
  }
  switch (reason) {
    case 'session':
      return t('請重新登入', 'Please sign in again', '请重新登录')
    case 'login':
      return t('登入失敗，請重試', 'Sign-in failed. Try again.', '登录失败，请重试')
    case 'storage':
      return t('無法儲存進度', 'Couldn’t save progress', '无法保存进度')
    case 'conflict':
      return t('存檔有變動，請再同步', 'Save changed. Sync again.', '存档有变动，请再次同步')
    case 'network':
      return t('連線失敗，請重試', 'Connection failed. Try again.', '连接失败，请重试')
  }
  return phase === 'error'
    ? t('同步失敗，請重試', 'Sync failed. Try again.', '同步失败，请重试')
    : t('雲端同步', 'Cloud sync', '云端同步')
}

export function accountBadge(button: HTMLButtonElement, lang: Lang): () => void {
  const label = tx(lang, '帳號', 'Account', '账号')
  const guest = button.hasAttribute('data-account-settings')
    ? tx(lang, 'Google 帳戶', 'Google Account', 'Google 账号')
    : label
  button.innerHTML = `${portrait}<bdi class="account-label"></bdi><span class="account-status" aria-hidden="true"></span>`
  button.setAttribute('aria-haspopup', 'dialog')
  const showPortrait = bindPortrait(button)
  const caption = button.querySelector<HTMLElement>('.account-label')!
  const stop = account.subscribe((state) => {
    button.hidden = !state.enabled
    button.dataset.phase = state.phase
    showPortrait(state.user)
    caption.textContent = state.user ? state.user.name || label : guest
    button.title = [state.user ? label : guest, state.user?.name, status(lang, state)]
      .filter(Boolean)
      .join(' · ')
    button.setAttribute('aria-label', button.title)
  })
  const open = () => {
    const previous = prefs.name
    const panel = openAccount(lang)
    // Settings stays mounted behind the account dialog.
    const field = button.closest('.preferences')?.querySelector<HTMLInputElement>('input[maxlength]')
    if (field)
      panel.addEventListener(
        'close',
        () => {
          if (previous !== prefs.name) field.value = prefs.name
        },
        { once: true },
      )
  }
  button.addEventListener('click', open)
  return () => {
    button.removeEventListener('click', open)
    stop()
  }
}

function currentName() {
  if (prefs.name) return prefs.name
  try {
    return nickname(localStorage.getItem(nameKey))
  } catch {
    return ''
  }
}

export function openAccount(lang: Lang): HTMLDialogElement {
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  const panel = promptBox(
    t('帳號', 'Account', '账号'),
    `<div class="account-identity">
      ${portrait}
      <div>
        <bdi class="account-name"></bdi>
        <div class="account-state" role="status" aria-atomic="true">
          <span class="account-status" aria-hidden="true"></span><span data-account-state></span>
        </div>
      </div>
    </div>
    <p>${t('跨裝置同步金幣、段位、造型與備戰。', 'Sync coins, rank, looks and loadouts across devices.', '跨设备同步金币、段位、造型和备战。')}</p>
    <button type="button" class="ui-google-btn" data-account-login hidden><img src="./google-g.svg" alt="" width="20" height="20">${t('使用 Google 帳戶登入', 'Sign in with Google', '使用 Google 账号登录')}</button>
    <div class="account-edit" hidden>
      <label>${t('遊戲暱稱', 'Game nickname', '游戏昵称')}<input type="text" data-account-name maxlength="14" autocomplete="off" enterkeyhint="done" placeholder="${t('使用英雄名稱', 'Use hero name', '使用英雄名称')}"></label>
      <small role="alert" hidden>${t('暱稱含有無法使用的字元', 'This nickname contains unsupported characters.', '昵称含有不可用的字符')}</small>
    </div>
    <footer>
      <a href="https://honor-of-naiwa.stmharry.io/privacy" target="_blank" rel="noopener noreferrer">${icon('shield', 16)}${t('隱私權政策', 'Privacy policy', '隐私政策')}</a>
      <button type="button" class="ui-btn ui-btn--secondary" data-account-logout hidden>${icon('exit', 18)}${t('登出', 'Sign out', '退出登录')}</button>
      <button type="button" class="ui-btn ui-btn--primary" data-account-sync hidden>${t('立即同步', 'Sync now', '立即同步')}</button>
    </footer>`,
    'account-panel',
  )
  panel.dataset.accountPanel = ''
  const title = panel.querySelector('h2')!
  title.insertAdjacentHTML('beforebegin', '<img src="./app-192.png" alt="">')
  title.insertAdjacentHTML('afterend', '<small>奶蛙榮耀 · Honor of Naiwa</small>')
  const showPortrait = bindPortrait(panel)
  const name = panel.querySelector<HTMLElement>('.account-name')!
  const message = panel.querySelector<HTMLElement>('[data-account-state]')!
  const login = panel.querySelector<HTMLButtonElement>('[data-account-login]')!
  const sync = panel.querySelector<HTMLButtonElement>('[data-account-sync]')!
  const logout = panel.querySelector<HTMLButtonElement>('[data-account-logout]')!
  const edit = panel.querySelector<HTMLElement>('.account-edit')!
  const field = edit.querySelector('input')!
  const warning = edit.querySelector('small')!

  function saveName() {
    const value = nickname(field.value)
    const invalid = !value && !!field.value.trim()
    field.setAttribute('aria-invalid', String(invalid))
    warning.hidden = !invalid
    if (invalid) return
    prefs.name = value
    savePrefs()
    try {
      localStorage.setItem(nameKey, value)
    } catch {
      // Preferences can still be used in memory.
    }
  }
  field.addEventListener('input', (event) => {
    if (!(event instanceof InputEvent && event.isComposing)) saveName()
  })
  field.addEventListener('compositionend', saveName)
  field.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) field.blur()
  }

  let userId: string | undefined
  let leaving = false
  function render(state: Readonly<AccountState>) {
    const { user, phase, updatedAt } = state
    panel.dataset.phase = phase
    panel.classList.toggle('account-guest', !user)
    showPortrait(user)
    name.textContent = user?.name || t('玩家', 'Player', '玩家')
    const when =
      updatedAt && user && phase === 'synced'
        ? new Date(updatedAt).toLocaleString({ tw: 'zh-TW', en: 'en', cn: 'zh-CN' }[lang], {
            dateStyle: 'short',
            timeStyle: 'short',
          })
        : ''
    message.textContent =
      leaving && user
        ? t('正在登出…', 'Signing out…', '正在退出登录…')
        : [status(lang, state), when].filter(Boolean).join(' · ')
    if (userId !== user?.id) {
      userId = user?.id
      field.value = user ? currentName() : ''
      field.removeAttribute('aria-invalid')
      warning.hidden = true
    }
    login.hidden = !!user || phase === 'signing-in' || !state.enabled
    edit.hidden = logout.hidden = sync.hidden = !user
    sync.disabled = leaving || phase === 'syncing'
    logout.disabled = leaving
  }
  login.onclick = () => account.signIn()
  sync.onclick = () => void account.sync()
  logout.onclick = async () => {
    leaving = true
    render(account.state)
    try {
      await account.signOut()
    } finally {
      leaving = false
      if (panel.open) render(account.state)
    }
  }
  const stop = account.subscribe(render)
  panel.addEventListener('close', stop, { once: true })
  return panel
}
