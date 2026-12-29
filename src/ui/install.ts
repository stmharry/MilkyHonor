import { tx } from '../i18n.ts'
import type { InstallOffer } from '../install-offer.ts'
import { prefs } from '../prefs.ts'
import { promptBox } from './dialog.ts'
import { icon } from './icons.ts'
import './install.css'

const t = (tw: string, en: string, cn = tw) => tx(prefs.lang, tw, en, cn)
const add = () => t('加入主畫面', 'Add to Home Screen', '添加到主屏幕')
const install = () => t('安裝 App', 'Install app', '安装 App')

export function installBanner(home: HTMLElement, offer: InstallOffer) {
  const space = home.querySelector<HTMLElement>('.install-space')
  if (!space) return
  const kind = offer.kind
  space.hidden = !kind || offer.dismissed || document.hidden
  if (space.hidden || space.dataset.kind === kind) return
  space.dataset.kind = kind
  const ios = kind === 'ios'
  const title = ios ? add() : t('全螢幕遊玩', 'Play in full screen', '全屏畅玩')
  const action = ios ? t('如何安裝', 'How<span>&nbsp;to install</span>', '怎么装') : t('安裝', 'Install', '安装')
  const label = ios ? t('如何加入主畫面', 'How to add to Home Screen', '怎么添加到主屏幕') : install()
  space.innerHTML = `<aside data-install-banner aria-label="${title}">
    <button type="button" data-act="install" data-install-action aria-label="${label}" ${ios ? 'aria-haspopup="dialog"' : ''}>
      <img src="./app-192.png" width="32" height="32" alt="">
      <span class="install-copy">${title}</span><b>${action}</b>
    </button>
    <button type="button" data-act="dismiss-install" data-install-dismiss aria-label="${t('不再提示安裝', 'Dismiss install reminder', '不再提示安装')}">${icon('close', 18)}</button>
  </aside>`
}

// Settings remains available after the invitation is dismissed. A native
// prompt is single-use and may arrive or expire while Settings is open.
export function installSettings(panel: HTMLDialogElement, offer: InstallOffer) {
  const button = document.createElement('button')
  button.className = 'ui-btn ui-btn--secondary'
  button.type = 'button'
  button.dataset.installSettings = ''
  button.innerHTML = icon('save', 20) + install()
  button.onclick = () => startInstall(offer)
  const refresh = () => {
    button.hidden = !offer.kind
    if (offer.kind === 'ios') button.setAttribute('aria-haspopup', 'dialog')
    else button.removeAttribute('aria-haspopup')
  }
  panel.querySelector('#prefs-display [data-screen-actions]')!.append(button)
  offer.addEventListener('change', refresh)
  panel.addEventListener('close', () => offer.removeEventListener('change', refresh), { once: true })
  refresh()
}

export function startInstall(offer: InstallOffer) {
  if (offer.kind === 'native') return void offer.prompt()
  if (offer.kind !== 'ios') return
  const glyph = (path: string) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
  const share = glyph(
    'M8 10H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1h-3M12 15V2m-5 5 5-5 5 5',
  )
  const plus = glyph('M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm6 4v10m-5-5h10')
  const guide = promptBox(
    add(),
    `<ol>
      <li>${share}<span>${t('點一下瀏覽器工具列的「分享」。', 'Tap Share in the browser toolbar.', '轻点浏览器工具栏的“分享”。')}</span></li>
      <li>${plus}<span>${t('選擇「加入主畫面」，再點「新增」。', 'Choose Add to Home Screen, then tap Add.', '选择“添加到主屏幕”，再点“添加”。')}</span></li>
    </ol>`,
    'install-guide',
  )
  guide.dataset.installGuide = ''
  guide.querySelector<HTMLElement>('[data-dismiss]')!.dataset.installClose = ''
  const check = () => {
    if (offer.kind !== 'ios') guide.close()
  }
  offer.addEventListener('change', check)
  guide.addEventListener('close', () => offer.removeEventListener('change', check), { once: true })
}
