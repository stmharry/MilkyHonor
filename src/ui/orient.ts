import { tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { dismissPicker } from './fields.ts'

const mobile = () =>
  !matchMedia('(pointer: fine)').matches &&
  (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)
const watching = () =>
  document.body.dataset.page === 'broadcast' || new URLSearchParams(location.search).get('spectate') === '1'

// A ranked result, leaderboard or party is still browsable until queue entry.
export function matchStage(page: string | undefined, queued: boolean) {
  if (!page || page === 'broadcast') return false
  return queued || ['lobby', 'draft', 'aram-draft', 'battle'].includes(page)
}

function landscapeLock() {
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: 'landscape') => Promise<void>
    }
    void orientation?.lock?.('landscape')?.catch(() => {})
  } catch {
    // Safari may reject even reading orientation in a restricted context.
  }
}

export const rotating = () => document.body.hasAttribute('data-rotate')

export function orient(tv: boolean, exitSetup: (queued: boolean) => void) {
  if (tv) return
  const tall = matchMedia('(orientation: portrait)')
  const coarse = matchMedia('(pointer: coarse)')
  const fine = matchMedia('(pointer: fine)')
  let lockedStage: string | undefined
  const panel = document.createElement('dialog')
  panel.className = 'rotate-view'
  panel.setAttribute('aria-labelledby', 'rotate-title')
  panel.setAttribute('aria-describedby', 'rotate-tip')
  panel.oncancel = (e) => e.preventDefault()
  panel.innerHTML = `<div class="rotate-plate">
    <svg class="turn-icon" viewBox="0 0 164 164" aria-hidden="true" fill="none">
      <circle cx="82" cy="82" r="77" stroke="#f8da93" opacity=".42"/>
      <circle cx="82" cy="82" r="71" stroke="#a5f9e2" opacity=".32" stroke-dasharray="1 5"/>
      <path d="M82 0l4 5-4 5-4-5zM82 154l4 5-4 5-4-5zM5 77l4 5-4 5-4-5zm154 0 4 5-4 5-4-5z" fill="#ffe19b"/>
      <rect x="36" y="57" width="92" height="50" rx="9" stroke="#89e7c6" stroke-width="2" stroke-dasharray="4 4" opacity=".42"/>
      <g stroke="#ffe09b" stroke-linecap="round" stroke-linejoin="round">
        <path d="M25 70A58 58 0 0 1 62 27m-12-3 12 3-6 11M139 94a58 58 0 0 1-37 43m12 3-12-3 6-11" stroke-width="3.5"/>
        <g class="turn-phone">
          <rect x="57" y="36" width="50" height="92" rx="9" fill="#0b3644" stroke-width="4"/>
          <rect x="62" y="41" width="40" height="82" rx="5" fill="#1c655f" stroke="none"/>
          <path d="M77 44h10m-14 75h18" stroke-width="3"/>
          <path d="M68 82q4 1 9 5-1-8 5-15 6 7 5 15 5-4 9-5-2 11-14 11T68 82z" fill="#a7f7c9" stroke-width="1.4"/>
        </g>
      </g>
    </svg>
    <h1 id="rotate-title" tabindex="-1" autofocus></h1>
    <p id="rotate-tip"></p>
    <button type="button" data-rotate-exit class="ui-action ui-btn--secondary"></button>
  </div>`
  const exit = panel.querySelector<HTMLButtonElement>('[data-rotate-exit]')!
  exit.onclick = () => {
    // A match can start between pointerdown and click. Never leave live play.
    if (!panel.open || document.body.dataset.page === 'battle') return
    exitSetup(document.body.hasAttribute('data-queuing'))
  }
  // A settlement or a reconnection prompt can arrive while the device is
  // upright. Keep the guard last in the top layer without closing the prompt.
  const topLayer = new MutationObserver((records) => {
    if (!panel.open) return
    if (
      records.some(({ target }) => target !== panel && target instanceof HTMLDialogElement && target.open)
    ) {
      panel.close()
      panel.showModal()
    }
  })
  const sync = () => {
    const { page } = document.body.dataset
    const queued = document.body.hasAttribute('data-queuing')
    const protect = matchStage(page, queued) && mobile() && !watching()
    const stage = protect ? (queued ? 'queue' : page) : undefined
    if (lockedStage !== stage) {
      lockedStage = stage
      if (stage) landscapeLock()
      else {
        try {
          screen.orientation?.unlock?.()
        } catch {
          // Some embedded browsers expose the method but forbid access.
        }
      }
    }
    const show = protect && tall.matches
    if (show) {
      exit.hidden = page === 'battle'
      exit.textContent = queued
        ? tx(prefs.lang, '取消配對', 'Cancel search', '取消匹配')
        : tx(prefs.lang, '返回大廳', 'Back to Home', '返回大厅')
    }
    if (show === panel.open) return
    if (!show) {
      topLayer.disconnect()
      panel.close()
      panel.remove()
      delete document.body.dataset.rotate
      return
    }
    dismissPicker()
    document.body.dataset.rotate = ''
    window.dispatchEvent(new Event('milky-rotate'))
    panel.querySelector('h1')!.textContent = tx(
      prefs.lang,
      '請將裝置轉為橫向',
      'Rotate your device to landscape',
      '请将设备转为横向',
    )
    panel.querySelector('p')!.textContent = tx(
      prefs.lang,
      '若畫面沒有自動旋轉，請先關閉控制中心的「直向鎖定」。',
      "If it doesn't rotate, turn off Orientation Lock in Control Center.",
      '若画面没有自动旋转，请先关闭控制中心的「竖排方向锁定」。',
    )
    document.body.append(panel)
    panel.showModal()
    topLayer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })
  }
  for (const media of [tall, coarse, fine]) media.addEventListener('change', sync)
  window.addEventListener('resize', sync)
  window.addEventListener('pageshow', sync)
  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ['data-page', 'data-queuing'],
  })
  document.addEventListener('fullscreenchange', () => {
    if (lockedStage && document.fullscreenElement) landscapeLock()
  })
  window.addEventListener(
    'keydown',
    (e) => {
      if (!panel.open) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (exit.hidden || e.repeat) return
      if (e.key === 'Tab') exit.focus()
      else if (e.key === 'Escape' || (e.target === exit && (e.key === 'Enter' || e.key === ' '))) exit.click()
    },
    true,
  )
  sync()
}
