import { tx } from '../i18n.ts'
import type { QueueFound, QueueMode } from '../net/queue-types.ts'
import { clock, label } from './hud/markup.ts'
import { icon } from './icons.ts'
import type { PillOptions, PillView } from './queue-contract.ts'
import './queue-pill.css'

// A body-level popover is still inert behind showModal(). Dock in the current
// header so Cancel is part of the same keyboard and controller surface.
function dock(pill: HTMLElement) {
  const menu = document.getElementById('menu')
  const panels = document.getElementById('panels')
  const observer = new MutationObserver(place)
  function place() {
    observer.disconnect()
    const panel = panels?.querySelector('dialog.mh-meta[open]')
    const header = panel?.querySelector('.surface > header')
    const home = document.body.dataset.page === 'home' && menu?.querySelector('.home-head')
    const hub = document.body.dataset.page === 'battlefields' && menu?.querySelector('.hub-head')
    if (pill.parentElement !== (header || home || hub || document.body)) {
      if (header) header.querySelector('h2')!.after(pill)
      else if (home) home.querySelector('.utility')!.before(pill)
      else if (hub) hub.querySelector('h1')!.after(pill)
      else document.body.append(pill)
    }

    // Home replaces its contents on hero changes, panels on every edit.
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-page'] })
    for (const root of [menu, panels, panel]) if (root) observer.observe(root, { childList: true })
  }
  place()
  return () => {
    observer.disconnect()
    pill.remove()
  }
}

export function queuePill(options: PillOptions): PillView {
  const t = (tw: string, en: string, cn = tw) => tx(options.lang, tw, en, cn)
  const mode = (id: QueueMode) => (id === 'ranked' ? t('排位', 'Ranked') : t('大亂鬥', 'ARAM', '大乱斗'))
  const cancel = t('取消配對', 'Cancel search', '取消匹配')
  const pill = document.createElement('div')
  pill.setAttribute('data-queue-pill', '')
  pill.setAttribute('role', 'group')
  pill.innerHTML = `<strong></strong><time role="timer"></time>
    <span>${icon('room', 18)}<b></b></span>
    <button type="button" data-queue-cancel title="${cancel}" aria-label="${cancel}">${icon('close', 17)}</button>`
  pill.querySelector('span')!.title = t('排隊人數', 'Players in queue', '排队人数')
  const elapsed = pill.querySelector('time')!
  const leave = pill.querySelector('button')!
  leave.onclick = () => {
    if (leave.disabled || disposed || match) return
    leave.disabled = true
    options.cancel()
  }

  let disposed = false
  let undock: (() => void) | undefined
  let started = 0
  let timer: ReturnType<typeof setTimeout>
  let match: ReturnType<typeof readyCheck> | undefined

  function tick() {
    const ms = Math.max(0, performance.now() - started)
    label(elapsed, clock(ms / 1000))
    timer = setTimeout(tick, 1000 - (ms % 1000))
  }

  return {
    update(message) {
      if (disposed) return
      clearTimeout(timer)
      if (message.type === 'queue:found') {
        undock?.()
        undock = undefined
        if (match?.id !== message.matchId) {
          match?.dispose()
          match = readyCheck(options, message, mode(message.mode))
          options.chime()
        } else match.update(message)
        return
      }
      match?.dispose()
      match = undefined
      const name = mode(message.mode)
      const status = `${t('配對中', 'Finding', '匹配中')} · ${name}`
      pill.title = message.priority ? `${t('優先配對', 'Priority queue', '优先匹配')} · ${name}` : status
      pill.setAttribute('aria-label', pill.title)
      pill.toggleAttribute('data-priority', !!message.priority)
      label(pill.querySelector('strong')!, status)
      label(pill.querySelector('b')!, message.count)
      started = performance.now() - message.elapsedMs
      tick()
      undock ??= dock(pill)
    },
    dispose() {
      if (disposed) return
      disposed = true
      clearTimeout(timer)
      undock?.()
      match?.dispose()
    },
  }
}

function readyCheck(options: PillOptions, first: QueueFound, mode: string) {
  const t = (tw: string, en: string, cn = tw) => tx(options.lang, tw, en, cn)
  const dialog = document.createElement('dialog')
  dialog.className = 'ui-modal queue-ready'
  dialog.setAttribute('aria-labelledby', 'queue-title')
  dialog.setAttribute('aria-describedby', 'queue-count')
  dialog.innerHTML = `<header>
    <h2 id="queue-title">${t('配對成功', 'Match found', '匹配成功')}</h2>
    <button type="button" class="ui-close" aria-label="${t('關閉', 'Close', '关闭')}">${icon('close', 20)}</button>
  </header>
  <div class="queue-check">
    <div class="queue-ring" role="timer">
      <svg viewBox="0 0 120 120" aria-hidden="true" fill="none">
        <circle cx="60" cy="60" r="57" stroke="var(--ui-rim)" stroke-dasharray="1 5" pathLength="360"/>
        <circle cx="60" cy="60" r="49" stroke="var(--ui-well)" stroke-width="8"/>
        <circle class="queue-arc" cx="60" cy="60" r="49" pathLength="12000" stroke-dasharray="12000"
          transform="rotate(-90 60 60)" stroke="currentColor" stroke-linecap="round" stroke-width="5"/>
        <circle cx="60" cy="60" r="41" stroke="var(--ui-rule)"/>
        <path d="M60 0l4 4-4 4-4-4zM60 112l4 4-4 4-4-4z" fill="var(--ui-gold)"/>
      </svg>
      <b></b><small>${t('秒', 'SEC')}</small>
    </div>
    <div class="queue-copy">
      <strong>${icon(first.mode === 'ranked' ? 'ranked' : 'duel', 22)}${mode} · 5v5</strong>
      <div class="queue-seats" aria-hidden="true">${'<i></i>'.repeat(first.total)}</div>
      <p id="queue-count" role="status">${t('已接受', 'Accepted')} <b></b></p>
    </div>
  </div>
  <footer>
    <button type="button" class="ui-btn ui-btn--ghost" data-queue-decline data-back>${t('拒絕', 'Decline', '拒绝')}</button>
    <button type="button" class="ui-btn ui-btn--hero" data-queue-accept data-confirm autofocus>${icon('check', 20)}<span>${t('接受', 'Accept')}</span></button>
  </footer>`
  const close = dialog.querySelector<HTMLButtonElement>('.ui-close')!
  const accept = dialog.querySelector<HTMLButtonElement>('[data-queue-accept]')!
  const decline = dialog.querySelector<HTMLButtonElement>('[data-queue-decline]')!
  const arc = dialog.querySelector<SVGCircleElement>('.queue-arc')!
  const seconds = dialog.querySelector<HTMLElement>('.queue-ring b')!
  const count = dialog.querySelector<HTMLElement>('#queue-count b')!
  const seats = dialog.querySelectorAll('.queue-seats i')
  let deadline = Infinity
  let timer: ReturnType<typeof setTimeout>
  let locked = false

  function tick() {
    const left = Math.max(0, deadline - performance.now())
    label(seconds, Math.ceil(left / 1000))
    arc.style.strokeDashoffset = String(12000 - left)
    dialog.toggleAttribute('data-urgent', left <= 3000)
    if (left) timer = setTimeout(tick, Math.min(100, left))
    else lock()
  }

  function lock(accepted = false) {
    locked = true
    close.disabled = true
    // Keep the back action mounted while waiting. Otherwise PadNavigation
    // falls back to closing the native dialog on the next B press.
    dialog.setAttribute('data-locked', '')
    if (accepted) label(accept.querySelector('span')!, t('等待隊友', 'Waiting…', '等待队友'))
  }
  function respond(yes: boolean) {
    if (!dialog.open || locked || performance.now() >= deadline) return
    lock(yes)
    options.ready(first.matchId, yes)
  }
  accept.onclick = () => respond(true)
  decline.onclick = () => respond(false)
  close.onclick = () => respond(false)
  dialog.oncancel = (event) => {
    event.preventDefault()
    respond(false)
  }
  // Native buttons handle Enter and Space, including a tab to Decline.
  dialog.onkeydown = (event) => {
    if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) event.preventDefault()
  }

  function update(message: QueueFound) {
    label(count, `${message.accepted} / ${message.total}`)
    seats.forEach((seat, index) => seat.toggleAttribute('data-ready', index < message.accepted))
    if (message.ready) lock(true)
    // A delayed count update cannot restart or extend this check.
    deadline = Math.min(deadline, performance.now() + message.remainingMs)
    clearTimeout(timer)
    tick()
  }
  update(first)
  document.body.append(dialog)
  dialog.showModal()
  return {
    id: first.matchId,
    update,
    dispose() {
      clearTimeout(timer)
      dialog.close()
      dialog.remove()
    },
  }
}
