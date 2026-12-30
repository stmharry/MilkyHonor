import assert from 'node:assert/strict'
import { openHub, seedGuestName, setGuestName } from './match-hub.mjs'
import { setHomeLanguage, setPlayMode } from './menu-actions.mjs'
import { playTest } from './play-test.mjs'

if (process.env.SITE) throw Error('Room transition checks require the loopback test host')

const size = [852, 393]
const create = '.launch[data-act=create]'
const creating = '.ml-connecting[data-transition=creating]'

// Install immediately before creating or tapping a discovered room.
function observeTransition() {
  const manual = '.ml-setup, .ml-join, input[inputmode=numeric][placeholder="0000"]'
  window.manualForm = null
  new MutationObserver((records) => {
    // An entire setup panel can be inserted and replaced in the same task.
    // Inspect the actual additions, even when no longer in the document.
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue
        const form = node.matches(manual) ? node : node.querySelector(manual)
        if (form) window.manualForm ??= form.className || form.tagName
      }
    }
  }).observe(document, { childList: true, subtree: true })

  // Hold the real room reply and any following messages in wire order.
  // Each new connection gets its own queue, including the retry after cancel.
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args)
      const queue = []
      const hold = (event) => {
        if (!queue.length && (typeof event.data !== 'string' || JSON.parse(event.data).type !== 'room')) return
        event.stopImmediatePropagation()
        queue.push(event.data)
        window.pendingRoom = this
      }
      this.addEventListener('message', hold)
      this.releaseRoom = () => {
        this.removeEventListener('message', hold)
        for (const data of queue.splice(0)) this.dispatchEvent(new MessageEvent('message', { data }))
      }
    }
  }
}

async function checkTransition(page, selector) {
  await page.waitForFunction(() => window.manualForm || window.pendingRoom?.readyState === WebSocket.OPEN)
  assert.equal(await page.evaluate(() => window.manualForm), null, 'Manual form appeared during connection')
  await page.locator(selector).waitFor()
  assert.equal(await page.locator('.ml-room').count(), 0)
}

async function enterRoom(page, alias) {
  await page.evaluate(() => window.pendingRoom.releaseRoom())
  const room = page.locator('.ml-room')
  await room.waitFor()
  assert.equal(await page.evaluate(() => window.manualForm), null, 'Manual form flashed before room entry')
  assert.equal(await page.locator('.ml-connecting').count(), 0)
  assert.equal(await room.locator('.ml-mine .ml-seat-info bdi').innerText(), alias)
  return room.locator('.ml-code b').innerText()
}

await playTest(
  'room-transition',
  async ({ page, site, tap, shot, newContext, watch, ready }) => {
    await setHomeLanguage(page, 'en')
    await setGuestName(page, 'TableHost')
    await openHub(page, 'duel')
    await setPlayMode(page, 'custom')
    await page.evaluate(observeTransition)
    const start = async () => {
      await tap(create)
      await checkTransition(page, creating)
      assert.match(await page.locator(creating).innerText(), /duel|1v1/i)
    }

    await start()
    await tap(creating + ' [data-cancel-connection]')
    await page.locator(create).waitFor()
    await page.waitForFunction(() => window.pendingRoom.readyState === WebSocket.CLOSED)
    assert.equal(await page.locator('.ml-connecting, .ml-room').count(), 0)

    await start()
    await shot('creating')
    const code = await enterRoom(page, 'TableHost')
    assert.match(code, /^\d{4}$/)
    assert.equal(await page.locator('.ml-room [name=battlefield]').getAttribute('value'), 'duel')

    const context = await newContext(...size)
    try {
      const guest = await context.newPage()
      guest.setDefaultTimeout(18000)
      watch(guest)
      await guest.addInitScript(seedGuestName, 'TableGuest')
      const sockets = []
      guest.on('websocket', (socket) => sockets.push(socket.url()))
      await guest.goto(site + '?room=' + code)
      await ready(guest)
      assert.equal(await guest.locator('.ml-join input').inputValue(), code)
      assert.equal(await guest.locator('[data-room-name]').innerText(), 'TableGuest')
      const shortcut = guest.locator(`.ml-shortcut[data-room="${code}"]`)
      await shortcut.waitFor()
      assert.deepEqual(sockets, [])
      await guest.evaluate(observeTransition)
      await shortcut.tap()
      await checkTransition(guest, '.ml-connecting')
      assert.equal(await enterRoom(guest, 'TableGuest'), code)
      await page.locator('.ml-seat-info bdi', { hasText: 'TableGuest' }).waitFor()
    } finally {
      await context.close()
    }
  },
  size,
  process.env.MOBILE_WEBKIT === '1',
)
