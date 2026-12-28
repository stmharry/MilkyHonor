import { parseHandle } from '../handle.ts'
import { tx } from '../i18n.ts'
import { account } from '../meta/account.ts'
import type { Lang } from '../sim/types.ts'
import { promptBox } from './dialog.ts'
import { icon } from './icons.ts'
import './handle.css'

const die = `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>
    <circle cx="8" cy="8" r="1.4"/><circle cx="16" cy="8" r="1.4"/><circle cx="12" cy="12" r="1.4"/>
    <circle cx="8" cy="16" r="1.4"/><circle cx="16" cy="16" r="1.4"/>
  </g>
</svg>`

function roll(lang: Lang) {
  const choose = (names: string[]) => names[Math.floor(Math.random() * names.length)]
  const hero = choose(
    lang === 'en'
      ? [
          'Naiwa',
          'Frog',
          'Bun',
          'Kitty',
          'Sigma',
          'Soy',
          'Egg',
          'Mouse',
          'Mai',
          'Fin',
          'Pup',
          'Veil',
          'Bean',
          'Powder',
        ]
      : [
          '奶蛙',
          '小奶蛙',
          '奶兔',
          '奶貓',
          '西格瑪',
          '豆奶',
          '奶蛋',
          '奶鼠',
          '奶麥',
          '奶魚',
          '奶狗',
          '奶皮子',
          '奶豆',
          '奶粉',
        ].map((name) =>
          lang === 'cn'
            ? name.replace('貓', '猫').replace('瑪', '玛').replace('麥', '麦').replace('魚', '鱼')
            : name,
        ),
  )
  if (lang === 'en')
    return (
      choose([
        'Sleepy',
        'Secret',
        'Quiet',
        'LastHit',
        'Lazy',
        'Ember',
        'Mid',
        'Royal',
        'Rainy',
        'Speedy',
        'Dawn',
        'Lucky',
        'NoMana',
        'Missed',
        'NoRush',
        'OneHP',
        'Recall',
        'NoFarm',
        'Bush',
        'SleepIn',
        'Pond',
        'Tower',
        'Benched',
        'NoFlash',
        'Dash',
        'OnBreak',
      ]) + hero
    )
  const places =
    lang === 'tw'
      ? ['河道', '上路', '下路', '中路', '草叢', '野區', '泉水', '高地']
      : ['河道', '上路', '下路', '中路', '草丛', '野区', '泉水', '高地']
  const jobs =
    lang === 'tw'
      ? ['摸魚', '值班', '巡邏', '補刀', '午睡', '加班', '守塔', '放空']
      : ['摸鱼', '值班', '巡逻', '补刀', '午睡', '加班', '守塔', '放空']
  return choose(places) + choose(jobs) + hero
}

export function openHandleWelcome(lang: Lang): HTMLDialogElement {
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  const panel = promptBox(
    t('選擇你的暱稱', 'Choose Your Name', '选择你的昵称'),
    `<div class="handle-credits" role="status" aria-live="polite">
      <span data-handle-welcome-coins hidden>${icon('coin', 24)}<strong></strong>${t('首次登入', 'First sign-in', '首次登录')}</span>
      <span data-handle-reward-coins hidden>${icon('coin', 24)}<strong></strong>${t('訪客對戰獎勵', 'Guest match reward', '游客对战奖励')}</span>
    </div>
    <div class="handle-setup"></div>`,
    'handle-welcome',
  )
  panel.dataset.handleWelcome = ''
  const userId = account.state.user?.id
  const stop = account.subscribe(({ user, handle, welcomeCoins, rewardCoins }) => {
    if (!user || user.id !== userId || handle) return panel.close()
    credit('[data-handle-welcome-coins]', welcomeCoins)
    credit('[data-handle-reward-coins]', rewardCoins)
  })
  if (!panel.open) {
    stop()
    return panel
  }
  function credit(selector: string, amount = 0) {
    if (amount <= 0) return
    const row = panel.querySelector<HTMLElement>(selector)!
    const value = row.querySelector('strong')!
    if (value.textContent !== '+' + amount) value.textContent = '+' + amount
    row.hidden = false
  }
  const dispose = mountEditor(panel.querySelector<HTMLElement>('.handle-setup')!, lang, panel)
  panel.addEventListener(
    'close',
    () => {
      stop()
      dispose()
    },
    { once: true },
  )
  return panel
}

export function mountHandleEditor(host: HTMLElement, lang: Lang): () => void {
  return mountEditor(host, lang)
}

function mountEditor(host: HTMLElement, lang: Lang, welcome?: HTMLDialogElement) {
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  const id = welcome ? 'welcome-handle' : 'account-handle'
  const randomLabel = t('隨機暱稱', 'Roll a random nickname', '随机昵称')
  const action = welcome
    ? t('確認並開始', 'Confirm & Play', '确认并开始')
    : t('儲存暱稱', 'Save name', '保存昵称')
  host.innerHTML = `<div class="handle-editor">
    <div class="handle-label">
      <label for="${id}">${t('遊戲暱稱', 'Game nickname', '游戏昵称')}</label>
      <span data-handle-count aria-hidden="true"></span>
    </div>
    <input type="text" id="${id}" data-account-name maxlength="14" autocomplete="off" autocapitalize="off"
      spellcheck="false" enterkeyhint="done" aria-describedby="${id}-status ${id}-privacy"
      placeholder="${t('輸入暱稱', 'Enter a nickname', '输入昵称')}">
    <button type="button" class="ui-btn ui-btn--secondary" data-handle-random title="${randomLabel}" aria-label="${randomLabel}">${die}<span>${t('隨機', 'Random', '随机')}</span></button>
    <button type="button" class="ui-btn ${welcome ? 'ui-btn--primary' : 'ui-btn--secondary'}" data-handle-confirm data-confirm disabled>${action}</button>
    <div class="handle-status">
      <span role="status" aria-atomic="true" id="${id}-status" data-handle-feedback></span>
      <button type="button" class="ui-btn ui-btn--ghost" data-handle-retry hidden>${t('重試', 'Retry', '重试')}</button>
    </div>
    <div class="handle-privacy" id="${id}-privacy">${icon('shield', 16)}
      <span>${t('暱稱會顯示在對戰和排行榜上。你的 Google 姓名和電子郵件不會公開。', 'Shown in matches & on the Leaderboard — your Google name and email stay private.', '昵称会显示在对战和排行榜上。你的 Google 姓名和电子邮箱不会公开。')}</span>
    </div>
  </div>`
  const input = host.querySelector('input')!
  const random = host.querySelector<HTMLButtonElement>('[data-handle-random]')!
  const confirm = host.querySelector<HTMLButtonElement>('[data-handle-confirm]')!
  const retry = host.querySelector<HTMLButtonElement>('[data-handle-retry]')!
  const feedback = host.querySelector<HTMLElement>('[data-handle-feedback]')!
  const count = host.querySelector<HTMLElement>('[data-handle-count]')!
  if (welcome) {
    const footer = document.createElement('footer')
    footer.append(confirm)
    welcome.append(footer)
    input.focus({ preventScroll: true })
  }

  const messages = {
    empty: t('輸入暱稱或擲骰子', 'Type a name or roll the die.', '输入昵称或掷骰子'),
    current: t('目前的暱稱', 'Current nickname', '当前昵称'),
    pending: t('正在檢查…', 'Checking availability…', '正在检查…'),
    available: t('可用', 'Available', '可用'),
    taken: t('此暱稱已被使用', 'Name already taken', '此昵称已被使用'),
    invalid: t('暱稱無效，請換一個。', 'Invalid nickname. Try another.', '昵称无效，请换一个。'),
    error: t('連線失敗，請重試。', 'Connection failed. Try again.', '连接失败，请重试。'),
    saving: t('正在儲存…', 'Saving…', '正在保存…'),
    saved: t('暱稱已儲存', 'Name saved', '昵称已保存'),
    exhausted: t('請再擲一次。', 'Roll again for another name.', '请再掷一次。'),
  }
  let userId: string | undefined
  let current = ''
  let edited = false
  let suggested = false
  let composing = false
  let checked = ''
  let timer: number | undefined
  let version = 0

  function show(state: keyof typeof messages, available = '') {
    count.textContent = [...input.value].length + ' / ' + input.maxLength
    feedback.dataset.state = state
    const check = state === 'available' || state === 'saved'
    feedback.innerHTML = (check ? icon('check', 16) : '') + messages[state]
    input.setAttribute('aria-invalid', String(state === 'taken' || state === 'invalid'))
    random.disabled = input.readOnly = state === 'saving'
    if (state === 'saving' && document.activeElement === confirm) input.focus({ preventScroll: true })
    retry.hidden = state !== 'error'
    checked = available
    confirm.disabled = !checked
  }

  // Every edit, composition, identity change or roll supersedes all older requests.
  function cancel() {
    window.clearTimeout(timer)
    return ++version
  }

  async function check(names: readonly string[], mode: 'typed' | 'suggest' | 'roll') {
    const request = cancel()
    show('pending')
    try {
      for (const candidate of names) {
        const name = parseHandle(candidate)
        if (!name || name === current || (mode === 'roll' && name === input.value)) continue
        const result = await account.checkHandle(name)
        if (request !== version) return
        if (result.valid && result.available) {
          if (mode !== 'typed') input.value = name
          if (parseHandle(input.value) !== name) return edit()
          if (mode === 'suggest' && document.activeElement === input) input.select()
          return show('available', name)
        }
        if (mode === 'typed') return show(result.reason ?? (result.valid ? 'taken' : 'invalid'))
      }
      show(mode === 'roll' ? 'exhausted' : 'empty')
    } catch {
      if (request !== version) return
      retry.onclick = () => void check(names, mode)
      show('error')
    }
  }

  function edit() {
    cancel()
    edited = true
    if (composing) return show('pending')
    const name = parseHandle(input.value)
    if (!name) return show(input.value ? 'invalid' : 'empty')
    if (name === current) {
      edited = false
      return show('current')
    }
    show('pending')
    timer = window.setTimeout(() => void check([name], 'typed'), 300)
  }

  async function save() {
    if (!checked || checked !== parseHandle(input.value) || composing || !userId) return
    const name = checked
    const request = cancel()
    show('saving')
    try {
      const result = await account.claimHandle(name)
      if (request !== version) return
      if ('error' in result) return show(result.error)
      if (welcome) return welcome.close()
      edited = false
      input.value = current = result.handle
      show('saved')
    } catch {
      if (request !== version) return
      retry.onclick = edit
      show('error')
    }
  }

  input.addEventListener('compositionstart', () => {
    composing = true
    edit()
  })
  input.addEventListener('compositionend', () => {
    composing = false
    edit()
  })
  input.oninput = (event) => {
    if (event instanceof InputEvent && event.isComposing) composing = true
    edit()
  }
  input.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.isComposing || composing || event.keyCode === 229) return
    event.preventDefault()
    if (!event.repeat) void save()
  }
  random.onclick = () => {
    if (composing) return
    edited = true
    void check([roll(lang), roll(lang), roll(lang)], 'roll')
  }
  confirm.onclick = () => void save()

  show('empty')
  const stop = account.subscribe(({ user, handle, needsHandle, nameSuggestions = [] }) => {
    if (welcome && !welcome.open) {
      cancel()
      return
    }
    if (userId !== user?.id) {
      cancel()
      userId = user?.id
      suggested = edited = composing = false
      current = input.value = ''
      show('empty')
    }
    if (!user || input.readOnly) return
    if ((handle || needsHandle) && current !== (handle ?? '')) {
      current = handle ?? ''
      if (composing || (edited && parseHandle(input.value) !== current)) return
      cancel()
      edited = false
      input.value = current
      show(current ? 'current' : 'empty')
    }
    if (!current && !edited && !suggested && nameSuggestions.length) {
      suggested = true
      void check(nameSuggestions, 'suggest')
    }
  })
  return () => {
    cancel()
    stop()
  }
}
