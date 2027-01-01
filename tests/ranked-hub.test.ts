import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { RankedStatus } from '../src/progression.ts'
import type { HubOptions, QueueChoices } from '../src/ui/queue-contract.ts'
import { LANES } from '../src/sim/types.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { rankedHub }: typeof import('../src/ui/ranked.ts') = require('../src/ui/ranked.ts')
delete require.extensions['.css']

// Exercise the real dialog callbacks without a browser or a socket.
class NodeStub {
  nodes = new Map<string, NodeStub>()
  attrs = new Map<string, string>()
  previousElementSibling = { innerHTML: '' }
  ownerDocument = { createElement: () => new NodeStub() }
  content = {
    querySelectorAll: () => [...LANES, 'fill'].map((value) => Object.assign(new NodeStub(), { value })),
  }
  open = false
  disabled = false
  hidden = false
  value = ''
  textContent = ''
  innerHTML = ''
  onclick?(): void
  oninput?(): void
  onchange?(): void
  oncancel?(event: Event): void
  onkeydown?(event: { key: string; preventDefault(): void; stopPropagation(): void }): void
  querySelector(key: string) {
    if (!this.nodes.has(key)) this.nodes.set(key, new NodeStub())
    return this.nodes.get(key)!
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value)
  }
  getAttribute(name: string) {
    return this.attrs.get(name)
  }
  toggleAttribute(name: string, on: boolean) {
    if (on) this.attrs.set(name, '')
    else this.attrs.delete(name)
  }
  click() {
    if (!this.disabled && !this.hidden) this.onclick?.()
  }
  showModal() {
    this.open = true
  }
  close() {
    this.open = false
  }
  focus() {}
  replaceChildren() {}
  remove() {}
  scrollIntoView() {}
}

function openHub(t: TestContext, config: Partial<HubOptions> = {}) {
  const dialog = new NodeStub()
  const events: string[] = []
  const entries: [QueueChoices, string?][] = []
  const query = (selector: string) => dialog.querySelector(selector)
  const button = (id: string) => query(`[data-queue-${id}]`)
  Object.assign(globalThis, {
    location: new URL('https://game.example/MilkyHonor/play.html'),
    document: { createElement: () => dialog, body: { append() {} } },
  })
  const hub = rankedHub({
    mode: 'ranked',
    lang: 'en',
    lane: 'mid',
    signedIn: true,
    authEnabled: true,
    portrait: () => '',
    status: async () => ({ queues: { ranked: 3, aram: 7 } }),
    leaderboard: async () => {
      events.push('ladder')
      return { season: 1, top: [] }
    },
    practice: () => events.push('practice'),
    resume: () => events.push('resume'),
    signIn: () => events.push('login'),
    find: (choices) => entries.push([choices]),
    party: (choices, code) => entries.push([choices, code]),
    start: () => events.push('start'),
    close: () => events.push('close'),
    cancel: () => events.push('cancel'),
    ...config,
  })
  t.after(() => {
    if (dialog.open) hub.dispose()
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'location')
  })
  return { dialog, query, button, events, entries, hub }
}

test('ranked preferences survive tab changes, failed admission and duplicate lane swaps', (t) => {
  const { query, button, events, entries, hub } = openHub(t)
  const primary = query('[name="primary"]')
  const secondary = query('[name="secondary"]')
  secondary.value = 'farm'
  secondary.onchange!()
  primary.value = 'farm'
  primary.onchange!()
  assert.equal(secondary.value, 'mid')
  button('humans').setAttribute('aria-checked', 'true')
  button('humans').onchange!()
  button('leaderboard').click()
  assert.equal(query('#rq-play').hidden, true)
  query('nav').onkeydown!({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} })
  assert.equal(query('#rq-play').hidden, false)
  assert.deepEqual(events, ['ladder'])
  hub.busy(true)
  button('find').click()
  assert.equal(entries.length, 0)
  hub.error('Retry')
  assert.equal(query('.rq-error').textContent, 'Retry')
  button('find').click()
  primary.value = secondary.value = 'fill'
  primary.onchange!()
  secondary.onchange!()
  button('find').click()
  assert.deepEqual(entries, [
    [{ primary: 'farm', secondary: 'mid', allowBots: false }],
    [{ primary: 'fill', secondary: 'fill', allowBots: false }],
  ])
})

test('a party link preselects Join without queueing and retains the chosen lanes and bot policy', (t) => {
  const choices: QueueChoices = { primary: 'farm', secondary: 'mid', allowBots: false }
  const { button, entries } = openHub(t, { inviteCode: '0042', choices })
  assert.equal(button('code').value, '0042')
  assert.equal(button('join').getAttribute('data-confirm'), '')
  assert.equal(button('find').getAttribute('data-confirm'), undefined)
  assert.deepEqual(entries, [])
  button('join').click()
  assert.deepEqual(entries, [[choices, '0042']])
  button('code').value = ''
  button('code').oninput!()
  assert.equal(button('join').disabled, true)
  assert.equal(button('find').getAttribute('data-confirm'), '')
})

test('ranked party creation waits for acknowledgment before start is enabled', (t) => {
  const { query, button, events, entries, hub } = openHub(t)
  button('create').click()
  assert.deepEqual(entries, [[{ primary: 'mid', secondary: 'fill', allowBots: true }, undefined]])
  hub.busy(true)
  button('find').click()
  hub.party({ type: 'queue:party', mode: 'aram', code: '5678', members: ['A'], leader: true })
  hub.party({ type: 'queue:party', mode: 'ranked', code: 'A123', members: ['A'], leader: true })
  assert.equal(query('.rq-party').hidden, true)
  hub.party({ type: 'queue:party', mode: 'ranked', code: '5678', members: ['A'], leader: true })
  button('find').click()
  assert.deepEqual(events, ['start'])
})

test('guest ARAM accepts four-digit invites, waits for server roster and follows leadership', async (t) => {
  const { dialog, query, button, events, entries, hub } = openHub(t, {
    mode: 'aram', signedIn: false, inviteCode: '0A12BC',
  })
  await Promise.resolve()
  assert.equal(query('.rq-count').textContent, '7 queued')
  assert.doesNotMatch(dialog.innerHTML, /role="combobox"/)
  const input = button('code')
  assert.equal(input.value, '')
  assert.equal(button('join').disabled, true)
  for (const value of ['000', '123x', '123X', '12345', '0A12BC', '0123']) {
    input.value = value
    input.oninput!()
    input.onkeydown!({ key: 'Enter', preventDefault() {}, stopPropagation() {} })
  }
  assert.deepEqual(entries, [[{ primary: 'fill', secondary: 'fill', allowBots: true }, '0123']])
  assert.equal(query('.rq-party').hidden, true)
  const party = { type: 'queue:party', mode: 'aram', code: '0123', members: ['<a>', 'B'] } as const
  hub.party({ ...party, members: [...party.members], leader: false })
  assert.equal(query('.rq-share strong').textContent, '0123')
  assert.match(query('.rq-roster').innerHTML, /&lt;a&gt;/)
  button('find').click()
  assert.deepEqual(events, [])
  hub.party({ ...party, members: ['B'], leader: true })
  button('find').click()
  button('leave').click()
  assert.deepEqual(events, ['start', 'cancel'])
  assert.equal(query('.rq-setup').disabled, false)
})

for (const lang of ['tw', 'en', 'cn'] as const) {
  test(lang + ' ranked guests can sign in, practice, and exit without entering the queue', (t) => {
    const { dialog, query, button, events, entries } = openHub(t, { lang, signedIn: false })
    assert.equal(query('.rq-setup').hidden, true)
    button('find').click()
    button('create').click()
    button('login').click()
    button('practice').click()
    dialog.oncancel!(new Event('cancel'))
    assert.deepEqual(events, ['login', 'practice', 'close'])
    assert.deepEqual(entries, [])
  })
}

test('disabled sign-in keeps local practice available', (t) => {
  const { button, events } = openHub(t, { signedIn: false, authEnabled: false })
  button('login').click()
  button('practice').click()
  assert.deepEqual(events, ['practice'])
})

test('status retry shows server rank and replaces find with reconnect', async (t) => {
  let attempts = 0
  const { button, query, events, entries } = openHub(t, {
    status: async () => {
      if (!attempts++) throw new Error('offline')
      return {
        queues: { ranked: 1, aram: 0 },
        activeMatchCode: '2345',
        ranked: {
          season: 1,
          stars: 12,
          protection: 65,
          wins: 14,
          losses: 2,
          mmr: 1100,
          peakStars: 12,
          mvps: 2,
          streak: 3,
          cooldownUntil: 0,
        },
      }
    },
  })
  await Promise.resolve()
  assert.equal(button('retry').hidden, false)
  button('retry').click()
  await Promise.resolve()
  assert.match(query('.rq-medal').innerHTML, /Gold/)
  assert.match(query('.rq-medal').innerHTML, /65\/100/)
  button('find').click()
  assert.deepEqual(events, ['resume'])
  assert.deepEqual(entries, [])
})

test('disposing ignores late status replies', async (t) => {
  let finish!: (state: RankedStatus) => void
  const pending = new Promise<RankedStatus>((resolve) => {
    finish = resolve
  })
  const { hub, query } = openHub(t, { status: () => pending })
  hub.dispose()
  finish({ queues: { ranked: 9, aram: 0 } })
  await pending
  assert.equal(query('.rq-count').textContent, '')
})
