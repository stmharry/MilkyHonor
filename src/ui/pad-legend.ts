import { tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { glyphs, single, type PadLayout } from './control/pad.ts'
import { adjustable, entry, heroCenter, primary, tabs } from './control/pad-surface.ts'

function hints(root: HTMLElement, list: HTMLElement[], focus: HTMLElement | undefined, layout: PadLayout) {
  const g = glyphs(layout),
    l = prefs.lang
  const select = tx(l, '選擇', 'Select', '选择')
  const change = tx(l, '調整', 'Adjust', '调整')
  const scroll = tx(l, '捲動', 'Scroll', '滚动')
  if (root.matches('#menu')) {
    const onReel = focus?.matches(heroCenter)
    return [
      [g.ok, onReel ? tx(l, '擺姿勢', 'Pose', '摆姿势') : select],
      [onReel ? '←→' : g.prev + '/' + g.next, tx(l, '英雄', 'Heroes', '英雄')],
      [g.shop, tx(l, '對戰', 'Battle', '对战')],
    ]
  }
  const actions = [
    [g.ok, select],
    [g.back, tx(l, '返回', 'Back', '返回')],
  ]
  const ok = list.find((n) => n.matches(primary))
  if (focus?.matches('.launch')) actions[0][1] = focus.querySelector('b')?.textContent || select
  if (focus?.matches(adjustable)) {
    if (focus.matches('[role=slider]')) actions[0][1] = tx(l, '增加', 'Raise', '增加')
    actions.push(['←→', change])
  } else if (focus?.matches(entry)) actions[0][1] = tx(l, '輸入', 'Type', '输入')
  else if (tabs(list).length || root.matches('.mh-wardrobe'))
    actions.push([g.prev + '/' + g.next, tx(l, '切換', 'Tabs', '切换')])
  else if (ok) {
    const name = ok.matches('.ml-join .ml-jade')
      ? tx(l, '加入', 'Join', '加入')
      : ok.matches('[data-confirm]')
        ? tx(l, '鎖定', 'Lock in', '锁定')
        : ok.matches('[data-rematch]')
          ? tx(l, '再戰', 'Again', '再战')
          : ok.matches('.ml-actions .ml-gold')
            ? tx(l, '開房', 'Create', '开房')
            : ok.matches('[data-room-action=ready]')
              ? tx(l, '準備', 'Ready', '准备')
              : ok.matches('[data-room-action=unready]')
                ? tx(l, '取消準備', 'Unready', '取消准备')
                : ok.matches('[data-cast-join]')
                  ? tx(l, '觀戰', 'Watch', '观战')
                  : tx(l, '開始', 'Start', '开始')
    actions.push([g.shop, name])
  } else if (root.matches('.pad-guide,.mh-rank,.prompt:has(section article)')) {
    const panel = root.querySelector(':scope > section')
    if (!panel || panel.scrollHeight > panel.clientHeight + 1)
      actions.push([single(layout) ? '↑↓' : tx(l, '右桿', 'RS', '右杆'), scroll])
  }
  return actions
}

// Use the native top layer inside dialogs. Reposition only on cursor /
// layout changes. Give the focus ring, action buttons and title priority.
export function showLegend(
  label: HTMLElement,
  root: HTMLElement,
  list: HTMLElement[],
  focus: HTMLElement | undefined,
  layout: PadLayout,
) {
  if (document.body.dataset.page === 'battle' && !root.matches('.mh-result')) {
    label.remove()
    return
  }
  const host = root instanceof HTMLDialogElement ? root : document.body
  if (label.parentElement !== host) host.append(label)
  // These are static localized strings and hardware glyphs only.
  const html = hints(root, list, focus, layout)
    .map(([key, text]) => '<span><kbd>' + key + '</kbd>' + text + '</span>')
    .join('')
  if (label.innerHTML !== html) label.innerHTML = html
  if (root.matches('.social-hub')) {
    // This dialog reserves an ordinary flex row below its scroll pane.
    label.toggleAttribute('data-compact', true)
    return
  }
  const obstacles = [
    ...list,
    // Protect the entire reel and the labels beside wardrobe controls.
    ...root.querySelectorAll('.owned-filter, .look-total, .quick-current, header > .coin, .hero-carousel'),
    ...root.querySelectorAll(
      'button:disabled,.brand,.release,.hero-copy,header h1,header h2,footer small,.ml-code,.ml-status,.ml-summary,.ml-rule,.ml-banner,.ml-draft-title strong,.ml-foot .ml-note,.ml-foot .ml-error,.bc-board,.bc-channel,.bc-session,.bc-bottom,.bp-call,.bp-top nav,.bp-top b,.bp-bans,.aram-top h1,.aram-top > b,.aram-title h2,.aram-card,.aram-rules,.aram-board h3',
    ),
  ]
  // Seats and spells can scroll behind the fixed room footer. Only their
  // visible part competes with the legend for space on a short screen.
  const table = root.querySelector('.ml-table')
  const clip = table?.getBoundingClientRect()
  const rects = obstacles.map((node) => {
    const r = node.getBoundingClientRect()
    if (!clip || !table?.contains(node)) return r
    const top = Math.max(r.top, clip.top)
    const bottom = Math.min(r.bottom, clip.bottom)
    return { left: r.left, right: r.right, width: r.width, top, bottom, height: Math.max(0, bottom - top) }
  })
  const style = getComputedStyle(document.body)
  const inset = (side: string) => parseFloat(style.getPropertyValue('--safe-' + side)) || 0
  const left = inset('left') + 6,
    edge = innerWidth - inset('right') - 6
  const start = inset('top'),
    end = innerHeight - inset('bottom')
  const intro =
    innerHeight > innerWidth && root.matches('#menu')
      ? root.querySelector('.hero-copy')?.getBoundingClientRect()
      : undefined
  let score = Infinity,
    x = left,
    y = start
  // Try a regular pill at the perimeter, then a thinner one in the
  // smaller gaps above or below a rail. Never cover the active button.
  for (const compact of [false, true]) {
    label.toggleAttribute('data-compact', compact)
    const { width, height } = label.getBoundingClientRect()
    const right = edge - width
    const ys = [end - height - (compact ? 1 : 8), start + (compact ? 1 : 8)]
    if (intro && compact) ys.unshift(intro.top - height - 3)
    if (compact) {
      const limit = root.matches('.bc-hud') ? (end - start) / 2 : Math.min(150, (end - start) / 3)
      for (let offset = 22; offset < limit; offset += 14) ys.push(end - height - offset, start + offset)
    }
    score = Infinity
    for (const top of ys) {
      const xs = intro ? [(left + right) / 2, right, left] : [right, left, (left + right) / 2]
      const gap = compact ? 1 : 4
      for (const r of rects)
        if (r.top < top + height && r.bottom > top) xs.push(r.right + gap + 1, r.left - width - gap - 1)
      for (const pos of xs) {
        if (pos < left || pos > right) continue
        let cost = 0
        for (const [i, r] of rects.entries()) {
          if (!r.width || !r.height) continue
          const dx = Math.max(0, Math.min(pos + width + gap, r.right) - Math.max(pos - gap, r.left))
          const dy = Math.max(0, Math.min(top + height + gap, r.bottom) - Math.max(top - gap, r.top))
          cost += dx * dy * (obstacles[i] === focus ? 1000 : 1)
          if (cost >= score) break
        }
        if (cost < score) {
          x = pos
          y = top
          score = cost
        }
        if (!score) break
      }
      if (!score) break
    }
    if (!score) break
  }
  label.style.left = x + 'px'
  label.style.top = y + 'px'
}
