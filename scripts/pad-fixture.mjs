import assert from 'node:assert/strict'
import { arrows, spatialLinks } from '../src/ui/control/spatial.ts'

// Browser Gamepad API indices for a combined Joy-Con, independent of the
// client driver. Keep setKeys and stroke raw so calibration can override them.
export async function combinedFace(page) {
  const ua = await page.evaluate(() => navigator.userAgent)
  const safari = /AppleWebKit/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox/i.test(ua)
  return safari ? { A: 0, B: 2, X: 1, Y: 3 } : { A: 1, B: 0, X: 3, Y: 2 }
}

// Install through page.evaluate. The game still reads navigator.getGamepads
// exactly once per frame and handles every button through the real driver.
export function installPads() {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()))
  const pads = []
  window.pulses = []
  window.plug = (ids) => {
    pads.splice(
      0,
      pads.length,
      ...ids.map((id, index) => ({
        id,
        index,
        connected: true,
        mapping: id.startsWith('057e') ? '' : 'standard',
        axes: id.startsWith('057e') ? [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.28] : [0, 0, 0, 0],
        buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
        vibrationActuator: {
          playEffect: async (type, opts) => {
            window.pulses.push({ type, ...opts })
            return 'complete'
          },
        },
      })),
    )
    window.dispatchEvent(new Event(ids.length ? 'gamepadconnected' : 'gamepaddisconnected'))
  }
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads })
  window.setKeys = async (buttons, axes = [0, 0, 0, 0], index = 0) => {
    pads[index].buttons = Array.from({ length: 16 }, (_, i) => ({
      pressed: buttons.includes(i),
      value: Number(buttons.includes(i)),
    }))
    pads[index].axes = axes
    await frame()
  }
  window.stroke = async (button) => {
    await window.setKeys([button])
    await window.setKeys([])
  }
}

// Read geometry only. Never call click, focus, scroll or the application's
// event handlers from the driver. Verify the cursor after every physical tap.
function inspect(selector) {
  const node = document.querySelector('[data-pad-focus]')
  const root = node?.closest(
    'dialog[open],[data-overlay],.mh-dialog,.ml-lobby,.bp,.aram-draft,.bd-desk,.bc-hud,.br-report,#menu',
  )
  if (!root) return null
  const nodes = [
    ...root.querySelectorAll(
      'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=switch],[tabindex="0"]',
    ),
  ].filter((el) => {
    if (el.matches('.hero-reel [data-step]:not([data-step="0"])')) return false
    const r = el.getBoundingClientRect(),
      style = getComputedStyle(el)
    return (
      !el.matches(':disabled,[disabled]') &&
      !el.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true]') &&
      (el.offsetParent || style.position === 'fixed') &&
      style.visibility === 'visible' &&
      r.width &&
      r.height
    )
  })
  const found = nodes.find((el) => el.matches(selector))
  const r = node.getBoundingClientRect()
  return {
    at: nodes.indexOf(node),
    to: nodes.indexOf(found),
    page: document.body.dataset.page,
    root: root.className || root.id,
    focus: node.outerHTML.slice(0, 120),
    onScreen: r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight,
    boxes: nodes.map((el) => {
      const { left, top, width: w, height: h } = el.getBoundingClientRect()
      return {
        x: left + w / 2, y: top + h / 2, w, h,
        adjust: el.matches('[role=combobox],[role=slider],.hero-reel [data-step="0"]'),
      }
    }),
  }
}
export function route(boxes, start, goal) {
  const links = spatialLinks(boxes)
  const queue = [[start, []]]
  const seen = new Set([start])
  for (const [i, path] of queue) {
    if (i === goal) return path
    for (const key of arrows) {
      const j = links[i][key]
      if (seen.has(j)) continue
      queue.push([j, [...path, key]])
      seen.add(j)
    }
  }
  throw Error('No D-pad path from ' + start + ' to ' + goal)
}

export function navigateByPad(page) {
  const press = (key) => page.evaluate((i) => window.stroke(i), key)
  return async (selector) => {
    if (!(await page.locator('[data-pad-focus]').count())) await press((await combinedFace(page)).Y)
    let state
    const trail = []
    for (let step = 0; step < 60; step++) {
      state = await page.evaluate(inspect, selector)
      if (!state || state.at < 0 || state.to < 0) {
        if (step < 3) {
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
          continue
        }
        break
      }
      const { at, to, boxes } = state
      if (at === to) {
        assert.ok(state.onScreen, selector + ' cursor is off screen')
        return
      }
      const dir = route(boxes, at, to)[0]
      trail.push(at + ' ' + dir)
      if (trail.filter((edge) => edge === trail.at(-1)).length > 4) break
      await press(12 + arrows.indexOf(dir))
    }
    if (state) delete state.boxes
    throw Error(
      'Could not navigate to ' + selector + ' ' + JSON.stringify(state) + ' via ' + trail.join(', '),
    )
  }
}

export async function joyCon(page) {
  await page.evaluate(installPads)
  await page.evaluate(() => window.plug(['Joy-Con (L/R)']))
  const face = await combinedFace(page)
  const slots = [face.B, face.A, face.Y, face.X]
  const move = navigateByPad(page)
  const wait = (selector) => {
    if (process.env.TRACE_PAD) console.log('Waiting for', selector)
    return page.locator(selector).first().waitFor({ timeout: 20000 })
  }
  const rawPress = (key) => page.evaluate((i) => window.stroke(i), key)
  // Navigation scenarios use physical slots. Use rawPress after changing devices.
  const press = (slot) => rawPress(slots[slot] ?? slot)
  const click = async (selector) => {
    await move(selector)
    await press(1)
  }
  const back = async () => {
    await press(0)
  }
  const hold = async (axes, count = 8) =>
    page.evaluate(
      async ([a, n]) => {
        for (let i = 0; i < n; i++) await window.setKeys([], a)
        await window.setKeys([])
      },
      [axes, count],
    )
  await wait('.pad-badge[data-layout=switch]')
  return { move, wait, press, rawPress, face, click, back, hold }
}

export async function checkLegend(page, scope) {
  const result = await page.evaluate((selector) => {
    const legend = document.querySelector('.pad-legend')
    const cursor = document.querySelector(selector + ' [data-pad-focus]')
    const badge = document.querySelector(selector + ' .pad-badge')
    if (!legend || !cursor || !document.body.classList.contains('pad-nav'))
      return 'missing cursor or legend'
    if (document.querySelectorAll('[data-pad-focus]').length !== 1) return 'more than one cursor'
    if (getComputedStyle(cursor).outlineStyle === 'none') return 'missing focus outline'
    const l = legend.getBoundingClientRect(),
      c = cursor.getBoundingClientRect()
    const inside = (r) =>
      r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5
    const overlaps = (r) =>
      l.right > r.left + 1 && l.bottom > r.top + 1 && l.left < r.right - 1 && l.top < r.bottom - 1
    if (!inside(l) || legend.scrollWidth > legend.clientWidth + 1 || overlaps(c))
      return 'legend or focus overlap ' + JSON.stringify([l, c])
    const carousel = cursor.closest('#menu')?.querySelector('.hero-carousel')
    if (carousel && overlaps(carousel.getBoundingClientRect())) return 'controller hints cover the hero reel'
    const room = cursor.closest('.ml-room')
    for (const rule of room?.querySelectorAll('.ml-rule,.ml-foot .ml-note,.ml-foot .ml-error') ?? []) {
      const r = rule.getBoundingClientRect()
      if (r.width > 1 && r.height > 1 && overlaps(r))
        return 'controller hints cover the room rules or status'
    }
    const score = document.querySelector('.bc-hud .bc-board')
    if (score && !cursor.closest('dialog') && overlaps(score.getBoundingClientRect()))
      return 'controller hints cover spectator score or objective timers'
    if (badge) {
      const b = badge.getBoundingClientRect()
      const at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
      if (!inside(b) || b.width < 43.8 || b.height < 43.8 || !badge.contains(at))
        return 'blocked controller badge ' + JSON.stringify(b) + ' under ' + at?.outerHTML.slice(0, 70)
      const header = badge.closest('.mh-prep header')
      if (header && getComputedStyle(header).display === 'contents') {
        const close = header.querySelector('.close').getBoundingClientRect()
        if (Math.abs(close.top - b.top) > 5) return 'armory close button wrapped to a second toolbar'
      }
    }
    return ''
  }, scope)
  assert.equal(result, '', scope + ' ' + result)
}
