import assert from 'node:assert/strict'
import test from 'node:test'
import { lobbyEntry } from '../src/ui/lobby/address.ts'
import { joinLink, partyLink, rememberParty, returningParty, shareInvite, takeJoin } from '../src/ui/lobby/share.ts'

const pages = 'https://www.stmharry.io/MilkyHonor/'
const game = 'https://game.test/play.html'

function consume(href: string) {
  const page = new URL(href)
  const original = page.href
  const changes: URL[] = []
  const history = {
    state: { previous: 'home' },
    replaceState(state: unknown, _: string, url?: string | URL | null) {
      assert.equal(state, history.state)
      assert.ok(url)
      changes.push(new URL(url, page))
    },
  }
  const invite = takeJoin(page, history)
  assert.equal(page.href, original)
  assert.equal(changes.length, page.searchParams.has('join') ? 1 : 0)
  const [visible] = changes
  if (visible) {
    assert.equal(takeJoin(visible, history), undefined)
    assert.equal(changes.length, 1)
  }
  return { invite, visible }
}

test('room invites consume just the launch parameters and retain explicit host confirmation', () => {
  const { invite, visible } = consume(pages + '?v=2&join=0042&server=Host.Test&tag=a&tag=b#menu')
  assert.equal(visible.href, pages + '?v=2&tag=a&tag=b#menu')
  assert.ok(invite)
  assert.equal(invite.code, '0042')
  assert.equal(invite.party, undefined)
  assert.equal(invite.page.searchParams.has('join'), false)
  assert.equal(invite.page.searchParams.get('server'), 'Host.Test')
  assert.deepEqual(lobbyEntry(invite.page, 'wss://host.test/ws'), {
    code: '0042', address: 'wss://host.test/ws', custom: true,
  })
  const local = consume(game + '?join=0000').invite
  assert.ok(local)
  assert.deepEqual(lobbyEntry(local.page, 'wss://old.test/ws'), { code: '0000', address: '', custom: false })
})

test('legacy room links, spectator links and unrelated parameters alone leave history intact', () => {
  for (const query of ['', '?room=0042&server=room.test', '?room=1234&spectate=1', '?party=aram']) {
    assert.deepEqual(consume(game + query), { invite: undefined, visible: undefined })
  }
})

test('malformed, repeated or conflicting invitations never launch, even on refresh', () => {
  for (const params of [
    'join=', 'join=123', 'join=12345', 'join=12e3', 'join=%201234', 'join=1234%0A',
    'join=１２３４', 'join=1234&join=1234', 'join=1234&room=0042', 'join=1234&room=',
    'join=1234&party=', 'join=1234&party=Ranked', 'join=1234&party=ranked&party=ranked',
    'join=1234&party=aram&server=host.test', 'join=1234&party=ranked&server=',
    'join=1234&server=one.test&server=two.test', 'join=1234&server=ws://bad.test',
    'join=1234&server=wss://user:pass@host.test', 'join=1234&server=',
  ]) {
    const { invite, visible } = consume(game + '?lang=en&' + params + '#menu')
    assert.equal(invite, undefined, params)
    assert.equal(visible.href, game + '?lang=en#menu', params)
  }
  const tv = consume(game + '?spectate=1&join=0042')
  assert.equal(tv.invite, undefined)
  assert.equal(tv.visible.href, game + '?spectate=1')
  assert.equal(consume(game + '?spectate=0&spectate=1&join=0042').invite, undefined)
  assert.equal(consume(game + '?spectate=0&join=0042').invite?.code, '0042')
})

test('room links use the LAN address or original launch path and include only the chosen server', () => {
  const lan = { host: '192.168.0.4:7865', rooms: [] }
  const page = new URL('http://localhost:7865/?server=old.test#menu')
  assert.equal(joinLink(page, '0042', null, lan), 'http://192.168.0.4:7865/?join=0042')
  assert.equal(joinLink(new URL(game), '0042', null, lan), game + '?join=0042')
  const secure = new URL(pages + '?room=9999&auth=secret#menu')
  secure.username = 'user'
  secure.password = 'pass'
  const original = secure.href
  const link = joinLink(secure, '0042', 'host.test/group/ws', lan)
  assert.equal(link, pages + '?join=0042&server=wss%3A%2F%2Fhost.test%2Fgroup%2Fws')
  assert.equal(secure.href, original)
  assert.equal(consume(link).invite?.page.searchParams.get('server'), 'wss://host.test/group/ws')
})

test('ranked and ARAM party links round trip at the same launch path without private page data', () => {
  assert.equal(
    partyLink(new URL('http://localhost:8080/'), '0074', 'aram', { host: '192.0.2.1:8080', rooms: [] }),
    'http://192.0.2.1:8080/?join=0074&party=aram',
  )
  for (const base of ['https://game.test/', game, pages, 'https://example.github.io/MilkyHonor/play.html']) {
    for (const party of ['ranked', 'aram'] as const) {
      const page = new URL(base + '?server=old.test&join=4321&spectate=1#auth=secret')
      page.username = 'user'
      page.password = 'pass'
      const href = partyLink(page, '0012', party)
      assert.equal(href, base + '?join=0012&party=' + party)
      const { invite, visible } = consume(href)
      assert.equal(visible.href, base)
      assert.equal(invite?.code, '0012')
      assert.equal(invite?.party, party)
      assert.equal(invite?.page.href, base + '?room=0012')
    }
  }
})

test('link builders reject invalid codes, destinations and party modes', () => {
  const page = new URL(game)
  for (const code of ['123', '12345', '４２１０', ' 0123', '0123\n', '0000&server=x']) {
    assert.throws(() => joinLink(page, code, null))
    assert.throws(() => partyLink(page, code, 'aram'))
  }
  assert.throws(() => partyLink(page, '0123', 'classic' as 'aram'))
  assert.throws(() => joinLink(page, '1234', 'wss://user:secret@host.test'))
  assert.throws(() => joinLink(page, '1234', 'host.test?token=secret'))
  assert.throws(() => partyLink(new URL('file:///play.html'), '1234', 'ranked'))
})

const link = game + '?join=0042'

function browser(share?: Navigator['share'], writeText?: Clipboard['writeText']) {
  return { share, clipboard: writeText && { writeText } } as Pick<Navigator, 'share' | 'clipboard'>
}

test('native share starts within the gesture and includes localized copy, the four digits and the URL', async () => {
  for (const [lang, title, text] of [
    ['tw', '奶蛙榮耀', '邀請碼'], ['en', 'Honor of Naiwa', 'Join'], ['cn', '奶蛙荣耀', '邀请码'],
  ] as const) {
    const calls: ShareData[] = []
    const copies: string[] = []
    const nav = browser(async (data = {}) => { calls.push(data) }, async (value) => { copies.push(value) })
    const result = shareInvite(lang, '0042', link, nav)
    assert.equal(calls.length, 1)
    assert.ok(calls[0].title?.includes(title))
    assert.ok(calls[0].text?.includes(text))
    assert.ok(calls[0].text?.includes('0042'))
    assert.equal(calls[0].url, link)
    assert.equal(await result, 'shared')
    assert.deepEqual(copies, [])
  }
})

test('cancelling the native share sheet never changes the clipboard', async () => {
  const copies: string[] = []
  const nav = browser(
    async () => { throw new DOMException('Dismissed', 'AbortError') },
    async (value) => { copies.push(value) },
  )
  assert.equal(await shareInvite('en', '0042', link, nav), 'cancelled')
  assert.deepEqual(copies, [])
})

test('without an injected navigator, share uses the browser navigator as its receiver', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const nav = browser(async function (this: Navigator) {
    assert.equal(this, nav)
  })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else Reflect.deleteProperty(globalThis, 'navigator')
  })
  assert.equal(await shareInvite('en', '0042', link), 'shared')
})

test('missing, rejected or throwing native share falls back to copying only the link', async () => {
  for (const share of [undefined, async () => { throw Error('denied') }, () => { throw Error('blocked') }]) {
    const copies: string[] = []
    const nav = browser(share, async (value) => { copies.push(value) })
    assert.equal(await shareInvite('en', '0042', link, nav), 'copied')
    assert.deepEqual(copies, [link])
  }
})

test('unsupported or denied clipboard leaves manual sharing to the caller', async () => {
  assert.equal(await shareInvite('en', '0042', link, browser()), 'manual')
  const blocked = browser(undefined, async () => { throw Error('permission') })
  assert.equal(await shareInvite('en', '0042', link, blocked), 'manual')
})

test('ranked codes survive one login return in this tab and expire without opening a new invite', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true, value: {
      getItem: (k: string) => data.get(k), removeItem: (k: string) => data.delete(k),
      setItem: (k: string, v: string) => data.set(k, v),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
  rememberParty('0074')
  assert.equal(returningParty('done'), '0074')
  assert.equal(returningParty('done'), undefined)
  rememberParty('1234')
  assert.equal(returningParty(), undefined)
  assert.equal(returningParty('done'), undefined)
  rememberParty('1234')
  const future = Date.now() + 700_000
  t.mock.method(Date, 'now', () => future)
  assert.equal(returningParty('done'), undefined)
})
