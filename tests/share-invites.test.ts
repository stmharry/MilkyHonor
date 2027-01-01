import assert from 'node:assert/strict'
import test from 'node:test'
import { validSocialAction, validSocialReply } from '../src/meta/social-validation.ts'
import { lobbyEntry, suppliedServer } from '../src/ui/lobby/address.ts'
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
  assert.ok(changes.length <= 1)
  const [visible] = changes
  if (visible) {
    assert.equal(takeJoin(visible, history), undefined)
    assert.equal(changes.length, 1)
  }
  return { invite, visible }
}

test('player links discard every server parameter while retaining unrelated page data', () => {
  for (const server of [
    'server=Host.Test', 'server=', 'server=one.test&server=two.test',
    'server=ws://bad.test', 'server=wss://user:pass@host.test',
  ]) {
    const plain = consume(game + '?party=aram&' + server + '&lang=en#menu')
    assert.equal(plain.invite, undefined)
    assert.equal(plain.visible.href, game + '?party=aram&lang=en#menu')

    const direct = consume(game + '?room=0000&' + server + '&lang=en#menu')
    assert.equal(direct.invite, undefined)
    assert.equal(direct.visible.href, game + '?room=0000&lang=en#menu')
    assert.deepEqual(lobbyEntry(direct.visible), { code: '0000' })

    for (const party of [undefined, 'aram', 'ranked']) {
      const mode = party ? '&party=' + party : ''
      const { invite, visible } = consume(pages + '?v=2&join=0042' + mode + '&' + server + '&tag=a&tag=b#menu')
      assert.equal(visible.href, pages + '?v=2&tag=a&tag=b#menu')
      assert.ok(invite)
      assert.equal(invite.code, '0042')
      assert.equal(invite.party, party)
      assert.deepEqual(invite, party ? { code: '0042', party } : { code: '0042' })
    }
  }
})

test('plain pages, direct QR codes and spectator links retain their own routing parameters', () => {
  for (const query of ['', '?room=0042', '?room=1234&spectate=1', '?party=aram', '?spectate=1&server=tv.test']) {
    assert.deepEqual(consume(game + query), { invite: undefined, visible: undefined })
  }
  const tv = game + '?spectate=1&room=1234&server=tv.test'
  const { invite, visible } = consume(tv + '&join=0042&party=aram')
  assert.equal(invite, undefined)
  assert.equal(visible.href, tv)
  assert.equal(suppliedServer(visible), 'wss://tv.test/ws')
})

test('malformed, repeated or conflicting invitations never launch, even on refresh', () => {
  for (const params of [
    'join=', 'join=123', 'join=1234567', 'join=12e3', 'join=%201234', 'join=1234%0A',
    'join=１２３４', 'join=1234&join=1234', 'join=1234&room=0042', 'join=1234&room=',
    'join=1234&party=', 'join=1234&party=Ranked', 'join=1234&party=ranked&party=ranked',
    'join=ABC1&party=ranked', 'join=12345&party=aram', 'join=AB12CD&room=AB12CD',
    'join=123&server=one.test&server=two.test', 'join=1234&room=0042&server=host.test',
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

test('room links use the LAN address or original launch path without server overrides', () => {
  const lan = { host: '192.168.0.4:7865', rooms: [] }
  const page = new URL('http://localhost:7865/?server=old.test#menu')
  assert.equal(joinLink(page, '0042', lan), 'http://192.168.0.4:7865/?join=0042')
  assert.equal(joinLink(new URL(game), '0042', lan), game + '?join=0042')
  const secure = new URL(pages + '?room=9999&auth=secret#menu')
  secure.username = 'user'
  secure.password = 'pass'
  const original = secure.href
  for (const code of ['A1B2', '12345', '00CDEF']) {
    const link = joinLink(secure, code, lan)
    assert.equal(link, pages + '?join=' + code)
    assert.deepEqual(consume(link).invite, { code })
  }
  assert.equal(secure.href, original)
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
    }
  }
})

test('link builders reject invalid codes, destinations and party modes', () => {
  const page = new URL(game)
  for (const code of ['123', '1234567', 'abcd', '４２１０', ' 0123', '0123\n', '0000&server=x']) {
    assert.throws(() => joinLink(page, code))
    assert.throws(() => partyLink(page, code, 'aram'))
  }
  for (const code of ['12AB', '00234', '001234']) {
    assert.throws(() => partyLink(page, code, 'aram'))
    assert.throws(() => partyLink(page, code, 'ranked'))
  }
  assert.throws(() => partyLink(page, '0123', 'classic' as 'aram'))
  assert.throws(() => joinLink(new URL('file:///play.html'), '1234'))
  assert.throws(() => partyLink(new URL('file:///play.html'), '1234', 'ranked'))
})

const link = game + '?join=0042'

function browser(share?: Navigator['share'], writeText?: Clipboard['writeText']) {
  return { share, clipboard: writeText && { writeText } } as Pick<Navigator, 'share' | 'clipboard'>
}

test('native share starts within the gesture and includes localized copy, the room code and the URL', async () => {
  const code = '0M1LKY'
  const url = joinLink(new URL(game), code)
  for (const [lang, title, text] of [
    ['tw', '奶蛙榮耀', '邀請碼'], ['en', 'Honor of Naiwa', 'Join'], ['cn', '奶蛙荣耀', '邀请码'],
  ] as const) {
    const calls: ShareData[] = []
    const copies: string[] = []
    const nav = browser(async (data = {}) => { calls.push(data) }, async (value) => { copies.push(value) })
    const result = shareInvite(lang, code, url, nav)
    assert.equal(calls.length, 1)
    assert.ok(calls[0].title?.includes(title))
    assert.ok(calls[0].text?.includes(text))
    assert.ok(calls[0].text?.includes(code))
    assert.equal(calls[0].url, url)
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
  for (const code of ['0ABC', '12345', 'AB12CD']) {
    rememberParty(code)
    assert.equal(data.size, 0)
    data.set('honor-of-milky.ranked-invite', JSON.stringify({ code, expires: Date.now() + 600_000 }))
    assert.equal(returningParty('done'), undefined)
    assert.equal(data.size, 0)
  }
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

test('social invitations validate room and party codes by destination in both directions', () => {
  const name = 'Snow'
  const state = {
    revision: 1, friends: [], incoming: [], outgoing: [], sent: [], received: [], invites: [],
    claimsLeft: 1, giftsLeft: 1,
  }
  for (const [code, room, party] of [
    ['0001', true, true], ['A1B2', true, false], ['12345', true, false], ['123ABC', true, false],
    ['a1b2', false, false], ['1234567', false, false],
  ] as const) {
    for (const target of ['room', 'party'] as const) {
      const expected = target === 'room' ? room : party
      const destination = { kind: target, code, mode: 'aram' }
      assert.equal(validSocialAction({ kind: 'invite', target, code, name }), expected)
      assert.equal(validSocialReply({ ok: true, state: { ...state, destination } }), expected)
    }
  }
})
