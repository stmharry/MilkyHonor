import type { AccountState, AccountUser } from '../account-types.ts'
import { tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { version } from '../release.ts'
import type { Lang } from '../sim/types.ts'
import { mountCareerPanel } from './career-panel.ts'
import { mountHandleEditor } from './handle.ts'
import { mountFriends } from './friends.ts'
import { icon } from './icons.ts'
import './account.css'

export const portrait = `<span class="account-avatar" aria-hidden="true">
  <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0Z"/></svg>
</span>`

export function bindPortrait(host: HTMLElement) {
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

export function status(lang: Lang, { phase, reason }: Readonly<AccountState>) {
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

function mountLocalName(host: HTMLElement, lang: Lang) {
  const label = tx(lang, '本機暱稱', 'Local nickname', '本机昵称')
  const placeholder = tx(lang, '使用英雄名稱', 'Use hero name', '使用英雄名称')
  host.innerHTML = `<label for="local-name">${label}</label>
    <input id="local-name" type="text" data-local-name maxlength="14" autocomplete="off"
      autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="${placeholder}">`
  const input = host.querySelector('input')!
  input.value = prefs.name
  let composing = false
  function save() {
    if (composing) return
    prefs.name = input.value.trim()
    savePrefs()
    try {
      localStorage.setItem('honor-of-milky.nickname', prefs.name)
    } catch {
      // The active nickname remains available in memory.
    }
  }
  const controller = new AbortController()
  const options = { signal: controller.signal }
  input.addEventListener('compositionstart', () => (composing = true), options)
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      save()
    },
    options,
  )
  input.addEventListener(
    'input',
    (event) => {
      if (event instanceof InputEvent && event.isComposing) return
      save()
    },
    options,
  )
  return () => controller.abort()
}

export function mountAccount(host: HTMLElement, lang: Lang, offlineReady: boolean): () => void {
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  host.dataset.accountPanel = ''
  host.innerHTML = `<div class="pref-card">
    <div class="account-identity">
      ${portrait}
      <div class="account-summary">
        <bdi class="account-name"></bdi>
        <div class="account-state" role="status" aria-atomic="true">
          <span class="account-status" aria-hidden="true"></span><span data-account-state></span>
        </div>
      </div>
      <button type="button" class="ui-btn ui-btn--secondary" data-account-sync>${t('立即同步', 'Sync now', '立即同步')}</button>
    </div>
    <div class="account-edit"></div>
    <div class="account-friends" hidden></div>
  </div>
  <div class="pref-card account-cloud">
    <h3 class="pref-heading">${icon('coin', 20)}${t('雲端同步', 'Cloud sync', '云端同步')}</h3>
    <p>${t(
      '登入後可賺取金幣、設定專屬暱稱、參加 S1 排位賽，並跨裝置同步造型與備戰。',
      'Earn coins, claim a unique nickname and play S1 Ranked. Sync looks and loadouts across devices.',
      '登录后可赚取金币、设置专属昵称、参加 S1 排位赛，并跨设备同步造型和备战。',
    )}</p>
    <button type="button" class="ui-google-btn" data-account-login><img src="./google-g.svg" alt="" width="20" height="20">${t('使用 Google 帳戶登入', 'Sign in with Google', '使用 Google 账号登录')}</button>
  </div>
  <div data-career-panel></div>
  <div class="pref-card account-session">
    <div class="account-about">
      <img src="./app-192.png" alt="" width="32" height="32">
      <div>
        <strong>${t('奶蛙榮耀 · Honor of Naiwa', 'Honor of Naiwa', '奶蛙荣耀 · Honor of Naiwa')}</strong>
        <div class="account-version">v${version}<span data-account-offline ${offlineReady ? '' : 'hidden'}>${icon('check', 16)}${t('可離線遊玩', 'Offline ready', '可离线游玩')}</span></div>
      </div>
    </div>
    <div class="account-actions">
      <a href="https://honor-of-naiwa.stmharry.io/privacy" target="_blank" rel="noopener noreferrer">${icon('shield', 16)}${t('隱私權政策', 'Privacy policy', '隐私政策')}</a>
      <button type="button" class="ui-btn ui-btn--secondary" data-account-logout>${icon('exit', 18)}${t('登出', 'Sign out', '退出登录')}</button>
    </div>
  </div>`

  const career = mountCareerPanel(host.querySelector<HTMLElement>('[data-career-panel]')!, lang)
  const showPortrait = bindPortrait(host)
  const name = host.querySelector<HTMLElement>('.account-name')!
  const message = host.querySelector<HTMLElement>('[data-account-state]')!
  const cloud = host.querySelector<HTMLElement>('.account-cloud')!
  const login = host.querySelector<HTMLButtonElement>('[data-account-login]')!
  const sync = host.querySelector<HTMLButtonElement>('[data-account-sync]')!
  const logout = host.querySelector<HTMLButtonElement>('[data-account-logout]')!
  const edit = host.querySelector<HTMLElement>('.account-edit')!
  const friends = host.querySelector<HTMLElement>('.account-friends')!
  let closeFriends: (() => void) | undefined
  let unmount: (() => void) | undefined
  let editor: string | undefined
  let leaving = false
  let disposed = false

  function render(state: Readonly<AccountState>) {
    const { user, phase, updatedAt } = state
    host.dataset.phase = phase
    showPortrait(user)
    name.textContent = user
      ? state.handle || user.name || t('玩家', 'Player', '玩家')
      : t('訪客', 'Guest', '游客')
    const when =
      updatedAt && user && phase === 'synced'
        ? new Date(updatedAt).toLocaleTimeString({ tw: 'zh-TW', en: 'en', cn: 'zh-CN' }[lang], {
            timeStyle: 'short',
          })
        : ''
    const detail = phase === 'guest' ? t('此裝置', 'On this device', '此设备') : status(lang, state)
    message.textContent =
      leaving && user
        ? t('正在登出…', 'Signing out…', '正在退出登录…')
        : [detail, when].filter(Boolean).join(' · ')

    // Keep the same field through sync updates and IME composition. A change
    // of account or handle support retires the old field before replacing it.
    const managed = !!user && (state.handle !== undefined || state.needsHandle !== undefined)
    const next = phase === 'signing-in' ? '' : managed ? 'handle-' + user.id : (user?.id ?? 'guest')
    if (editor !== next) {
      unmount?.()
      closeFriends?.()
      friends.hidden = !user || !next
      closeFriends = friends.hidden ? undefined : mountFriends(friends, lang)
      editor = next
      edit.hidden = !next
      if (!next) {
        edit.replaceChildren()
        unmount = undefined
      } else unmount = managed ? mountHandleEditor(edit, lang) : mountLocalName(edit, lang)
    }
    cloud.hidden = !!user || !state.enabled
    login.hidden = cloud.hidden || phase === 'signing-in'
    logout.hidden = sync.hidden = !user
    sync.disabled = leaving || phase === 'syncing'
    logout.disabled = leaving
    career.render(leaving)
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
      if (!disposed) render(account.state)
    }
  }
  const stop = account.subscribe(render)
  return () => {
    disposed = true
    stop()
    career.dispose()
    closeFriends?.()
    unmount?.()
    login.onclick = sync.onclick = logout.onclick = null
  }
}
