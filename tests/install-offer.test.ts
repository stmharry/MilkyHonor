import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InstallOffer } from '../src/install-offer.ts'

const key = 'milky-install-dismissed'
function browser(userAgent = 'Chrome/140') {
  const data = new Map<string, string>()
  const standalone = Object.assign(new EventTarget(), { matches: false })
  const fullscreen = Object.assign(new EventTarget(), { matches: false })
  const win = Object.assign(new EventTarget(), {
    navigator: { userAgent, platform: 'MacIntel', maxTouchPoints: 0, standalone: false },
    localStorage: { getItem: data.get.bind(data), setItem: data.set.bind(data) },
    matchMedia: (query: string) => (query.includes('fullscreen') ? fullscreen : standalone),
  })
  const open = () => new InstallOffer(win as unknown as Window)
  return { win, open, data, standalone, fullscreen }
}

function invitation() {
  let choose!: (outcome: 'accepted' | 'dismissed') => void
  const userChoice = new Promise((resolve) => {
    choose = (outcome) => resolve({ outcome })
  })
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    userChoice,
    calls: 0,
    async prompt() {
      this.calls++
    },
  })
  return { event, choose }
}

test('native installation needs a browser event and spends it synchronously only once', async () => {
  const { win, open, data } = browser()
  const offer = open()
  assert.equal(offer.kind, undefined)
  const first = invitation()
  win.dispatchEvent(first.event)
  assert.ok(first.event.defaultPrevented)
  assert.equal(offer.kind, 'native')
  const result = offer.prompt()
  assert.equal(first.event.calls, 1)
  assert.equal(offer.kind, undefined)
  const next = invitation()
  win.dispatchEvent(next.event)
  await offer.prompt()
  assert.equal(next.event.calls, 0)
  first.choose('dismissed')
  await result
  assert.equal(data.get(key), '1')
  assert.equal(offer.kind, 'native')
  const retry = offer.prompt()
  next.choose('accepted')
  await retry
  win.dispatchEvent(invitation().event)
  assert.equal(offer.kind, undefined)
  assert.equal(next.event.calls, 1)
})

test('appinstalled wins over a late choice and a replacement offer', async () => {
  const { win, open, data } = browser()
  const offer = open()
  const { event, choose } = invitation()
  win.dispatchEvent(event)
  const result = offer.prompt()
  win.dispatchEvent(invitation().event)
  win.dispatchEvent(new Event('appinstalled'))
  assert.equal(data.get(key), '1')
  choose('dismissed')
  await result
  assert.equal(offer.kind, undefined)
})

test('standalone and fullscreen block prompting, and errors consume the event', async () => {
  const { win, open, standalone, fullscreen } = browser()
  const offer = open()
  const { event } = invitation()
  event.prompt = async () => {
    event.calls++
    throw new Error('expired')
  }
  win.dispatchEvent(event)
  for (const mode of [standalone, fullscreen, win.navigator]) {
    const field = 'matches' in mode ? 'matches' : 'standalone'
    Object.assign(mode, { [field]: true })
    assert.equal(offer.kind, undefined)
    await offer.prompt()
    Object.assign(mode, { [field]: false })
  }
  assert.equal(event.calls, 0)
  await offer.prompt()
  await offer.prompt()
  assert.equal(event.calls, 1)
  assert.equal(offer.kind, undefined)
  assert.equal(offer.dismissed, false)
})

test('iOS guidance survives dismissal and reload, including on desktop-mode iPad', () => {
  const { win, open, fullscreen } = browser('Macintosh')
  win.navigator.maxTouchPoints = 5
  const offer = open()
  let changes = 0
  offer.addEventListener('change', () => changes++)
  offer.dismiss()
  offer.dismiss()
  assert.equal(offer.kind, 'ios')
  assert.equal(open().dismissed, true)
  fullscreen.matches = true
  fullscreen.dispatchEvent(new Event('change'))
  assert.equal(offer.kind, undefined)
  win.dispatchEvent(Object.assign(new Event('storage'), { key, newValue: null }))
  assert.equal(offer.dismissed, false)
  assert.equal(changes, 3)
  offer.dispose()
  fullscreen.matches = false
  fullscreen.dispatchEvent(new Event('change'))
  win.dispatchEvent(new Event('appinstalled'))
  assert.equal(changes, 3)
})

test('iOS browsers can dismiss without storage, and known embedded browsers stay hidden', () => {
  const { win, open } = browser('iPhone CriOS/140')
  Object.defineProperty(win, 'localStorage', {
    get() {
      throw new Error('blocked')
    },
  })
  const offer = open()
  offer.dismiss()
  assert.equal(offer.dismissed, true)
  assert.equal(offer.kind, 'ios')
  assert.equal(browser('iPad Instagram').open().kind, undefined)
  assert.equal(browser('iPhone AppleWebKit/605.1.15 Mobile/15E148').open().kind, undefined)
  assert.equal(browser('iPhone OS 16_3 CriOS/110 Mobile/15E148 Safari/604.1').open().kind, undefined)
  assert.equal(browser('iPhone OS 16_4 FxiOS/120 Mobile/15E148 Safari/605.1').open().kind, 'ios')
  assert.equal(browser('iPhone OS 16_3 Version/16.3 Mobile/15E148 Safari/604.1').open().kind, 'ios')
})
