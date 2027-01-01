import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bindRoomCode, endpoint, inviteLink, lobbyEntry, nickname, parseLan, roomCode, routedSocket, suppliedServer,
} from '../src/ui/lobby/address.ts'
import { roomOrigin, roomSocket } from '../src/ui/lobby/origin.ts'
import { joinLink, partyLink } from '../src/ui/lobby/share.ts'

const lan = new URL('http://game.test:7865/?old=discard#menu')
const pages = new URL('https://example.github.io/game/')
const secure = new URL('https://game.test/')
const official = 'https://honor-of-naiwa.stmharry.io'
const officialSocket = 'wss://honor-of-naiwa.stmharry.io/ws'

test('room origins and sockets follow the page independent of legacy server settings', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const reads: string[] = []
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) {
        reads.push(key)
        return 'wss://saved.test/ws'
      },
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  for (const [base, origin, socket] of [
    ['https://www.stmharry.io/MilkyHonor/', official, officialSocket],
    ['https://example.github.io/game/', official, officialSocket],
    [official + '/play.html', official, officialSocket],
    ['http://localhost:7865/', 'http://localhost:7865', 'ws://localhost:7865/ws'],
    ['http://[::1]:8080/', 'http://[::1]:8080', 'ws://[::1]:8080/ws'],
    ['https://game.test:8443/play/', 'https://game.test:8443', 'wss://game.test:8443/ws'],
  ]) {
    for (const extra of ['', '&server=host.test', '&server=&server=other.test', '&server=wss://user@host.test']) {
      const page = new URL(base + '?room=0012' + extra + '#menu')
      assert.deepEqual(lobbyEntry(page), { code: '0012' })
      assert.equal(roomOrigin(page), origin)
      assert.equal(roomSocket(page), socket)
      assert.equal(inviteLink(page, '0042'), base + '?room=0042')
      assert.equal(joinLink(page, '0042'), base + '?join=0042')
      assert.equal(partyLink(page, '0042', 'aram'), base + '?join=0042&party=aram')
    }
  }
  assert.deepEqual(reads, [])
})

test('TV can use the serving host or a custom WebSocket path', () => {
  assert.equal(endpoint(lan, null), 'ws://game.test:7865/ws')
  assert.equal(endpoint(secure, null), 'wss://game.test/ws')
  assert.equal(endpoint(lan, ' host.test:9876 '), 'ws://host.test:9876/ws')
  assert.equal(endpoint(lan, 'ws://[::1]:7865/'), 'ws://[::1]:7865/ws')
  assert.equal(endpoint(lan, 'wss://room.test/play/ws'), 'wss://room.test/play/ws')
})

test('TV on Pages needs an explicit server and all HTTPS pages require WSS', () => {
  assert.throws(() => endpoint(pages, null), /address/)
  for (const page of [pages, secure]) {
    assert.throws(() => endpoint(page, 'WS://room.test'), /secure/)
    assert.equal(endpoint(page, 'room.test'), 'wss://room.test/ws')
  }
})

test('TV rejects invalid addresses and embedded credentials', () => {
  for (const input of [
    '',
    'ws://',
    'wss:/host',
    'ws:',
    'ws:///host',
    'http://game.test',
    'file:///tmp',
    'host:65536',
    'ws://user:pass@host',
    'host/a?q=1',
    'host#test',
    '//host',
    'a b',
    'host/\u202epath',
    'host/path\u0000',
    'host/\n',
    'host/' + 'a'.repeat(2049),
    'host/' + 'é'.repeat(400),
  ]) {
    assert.throws(() => endpoint(lan, input), /address/, input)
  }
})

test('TV server links display one canonical target or require a fresh address', () => {
  for (const page of [lan, pages]) {
    assert.equal(suppliedServer(page), undefined)
    const link = new URL('?spectate=1&room=0012&server=wss%3A%2F%2FRoom.Test%3A443', page)
    assert.equal(suppliedServer(link), 'wss://room.test/ws')
    for (const query of ['server=', 'server=x.test&server=y.test', 'server=wss://name@x.test', 'server=host%0a']) {
      assert.equal(suppliedServer(new URL('?spectate=1&room=0012&' + query, page)), '')
    }
  }
})

test('manual entry preserves composition and selection and uppercases only ASCII letters', () => {
  const input = Object.assign(new EventTarget(), {
    value: 'a2bc4d', selectionStart: 2, selectionEnd: 4, selectionDirection: 'backward',
    setAttribute() {},
    setSelectionRange(start: number, end: number, direction: string) {
      assert.deepEqual([start, end, direction], [2, 4, 'backward'])
    },
  }) as unknown as HTMLInputElement
  const changes: string[] = []
  bindRoomCode(input, (code) => changes.push(code))
  assert.equal(input.inputMode, 'text')
  assert.equal(input.maxLength, 6)
  input.dispatchEvent(Object.assign(new Event('input'), { isComposing: true }))
  assert.equal(input.value, 'a2bc4d')
  assert.deepEqual(changes, [])
  input.dispatchEvent(new Event('compositionend'))
  assert.equal(input.value, 'A2BC4D')
  input.value = 'ßa12'
  input.dispatchEvent(new Event('input'))
  assert.equal(input.value, 'ßA12')
  assert.ok(!roomCode(input.value))
  assert.deepEqual(changes, ['A2BC4D', 'ßA12'])
})

test('QR links and socket routes preserve canonical room codes, including leading zeros', () => {
  assert.equal(inviteLink(lan, '0042'), 'http://game.test:7865/?room=0042')
  const page = new URL('https://user:pass@game.test/play/?server=old.test&auth=secret#menu')
  for (const code of ['0042', '12E3', 'ABCDE', '012345', '0Z9AZ0']) {
    const link = inviteLink(page, code)
    assert.equal(link, 'https://game.test/play/?room=' + code)
    assert.deepEqual(lobbyEntry(new URL(link)), { code })
    assert.equal(routedSocket(officialSocket, { room: code }), officialSocket + '?room=' + code)
  }
  for (const code of ['123', '1234567', '1234\n', ' 1234', '12e3', 'Ａ123', 'AB-12', '1234&server=x']) {
    assert.ok(!roomCode(code))
    assert.throws(() => inviteLink(page, code), /code/)
  }
  assert.throws(() => inviteLink(new URL('file:///play.html'), '0042'), /address/)
})

const discovery = {
  primary: '192.168.0.4',
  port: 7865,
  hostname: 'game.local',
  urls: ['http://192.168.0.4:7865/'],
  rooms: [{ code: '0042', mode: 'duel', phase: 'lobby', players: 1 }],
}

const publicDiscovery = {
  ...discovery,
  public: true,
  primary: 'game-1.example.org',
  hostname: 'game-1.example.org',
  port: 443,
  urls: ['https://game-1.example.org/'],
}

test('public discovery lists joinable rooms and keeps invites on the serving origin', () => {
  const [duel] = discovery.rooms
  const network = parseLan({
    ...publicDiscovery,
    urls: ['http://other.test/', 'javascript:bad'],
    rooms: [duel, { ...duel, locked: true }, { ...duel, players: 2 }],
  })
  assert.deepEqual(network?.rooms, [duel])
  const page = new URL('https://alias.test:8443/play/?lang=en#menu')
  const link = new URL(inviteLink(page, '0042', network))
  assert.equal(link.href, 'https://alias.test:8443/play/?room=0042')
  assert.deepEqual(lobbyEntry(link), { code: '0042' })
  assert.equal(roomSocket(link), 'wss://alias.test:8443/ws')
})

test('a public loopback descriptor never supplies an HTTP LAN override', () => {
  const network = parseLan({
    ...publicDiscovery,
    primary: '127.0.0.1',
    hostname: '127.0.0.1',
    urls: ['https://127.0.0.1/'],
  })
  assert.deepEqual(network?.rooms, discovery.rooms)
  const page = new URL('http://localhost:7865/')
  assert.equal(inviteLink(page, '0042', network), 'http://localhost:7865/?room=0042')
})

test('public discovery requires a valid HTTPS descriptor and an explicit public flag', () => {
  for (const primary of ['bad.test/path', 'user@host', 'bad..test', '-bad.test', '127.1', '1.2.3.256', null]) {
    assert.equal(parseLan({ ...publicDiscovery, primary, hostname: primary }), undefined)
  }
  for (const change of [{ public: undefined }, { hostname: 'other.test' }, { port: 80 }, { rooms: null }]) {
    assert.equal(parseLan({ ...publicDiscovery, ...change }), undefined)
  }
  assert.equal(parseLan({ ...discovery, public: 'true' }), undefined)
})

test('LAN QR and copy use a phone-reachable address, even when hosted on localhost', () => {
  const network = parseLan(discovery)
  for (const host of [
    'localhost',
    '127.0.0.1',
    '[::1]',
    'game.local',
    '192.168.0.4',
    '10.1.2.3',
    '172.18.7.2',
  ]) {
    const page = new URL(`http://${host}:7865/play.html?lang=en&server=elsewhere.test#menu`)
    const url = inviteLink(page, '0042', network)
    assert.equal(url, 'http://192.168.0.4:7865/?room=0042')
    assert.equal(roomSocket(page), `ws://${host}:7865/ws`)
    const phone = new URL(url)
    const entry = lobbyEntry(phone)
    assert.deepEqual(entry, { code: '0042' })
    assert.equal(roomSocket(phone), 'ws://192.168.0.4:7865/ws')
  }
})

test('discovery preserves secure, Pages and Tailscale routes', () => {
  const network = parseLan(discovery)
  for (const origin of ['https://mac.ts.net', 'https://192.168.1.8', 'http://100.100.1.2:7865', pages.origin]) {
    assert.equal(inviteLink(new URL(origin + '/play/'), '0102', network), origin + '/play/?room=0102')
  }
})

test('only valid room codes and nicknames may be reused', () => {
  for (const code of ['123', '1234567', 'aB12', '1234%0A', '%201234', '%3Cimg%3E', 'AB12&room=4321']) {
    assert.equal(lobbyEntry(new URL('?room=' + code, lan)).code, '')
  }
  assert.equal(roomCode(1234), false)
  assert.equal(nickname('  奶蛙 🐸  '), '奶蛙 🐸')
  for (const name of [null, '<img>', 'A&B', 'a\u202eb', '\u200d', '🐸'.repeat(25)]) {
    assert.equal(nickname(name), '')
  }
})

test('discovery rejects invalid targets and limits shortcuts to joinable rooms', () => {
  for (const primary of ['127.1', '1.2.3.256', '010.0.0.1', '192.168.0.4@bad.test', null]) {
    assert.equal(parseLan({ ...discovery, primary }), undefined)
  }
  for (const port of [0, -1, 1.5, 65536, '7865']) {
    assert.equal(parseLan({ ...discovery, port }), undefined)
  }
  const duel = discovery.rooms[0]
  const classic = { ...duel, code: 'QF5500', mode: 'classic', players: 9 }
  const network = parseLan({
    ...discovery,
    urls: ['javascript:bad'],
    rooms: [
      null,
      duel,
      classic,
      { ...duel, mode: 'unknown' },
      { ...duel, players: 2 },
      { ...classic, players: 10 },
      { ...classic, players: -1 },
      { ...classic, players: '1' },
      { ...duel, phase: 'match' },
      { ...classic, phase: 'finished' },
      { ...duel, code: '<>' },
      { ...duel, code: 'abc12' },
    ],
  })
  assert.deepEqual(network, { host: '192.168.0.4:7865', rooms: [duel, classic] })
})
