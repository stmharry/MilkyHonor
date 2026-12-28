import assert from 'node:assert/strict'
import test from 'node:test'
import { endpoint, inviteLink, lobbyEntry, nickname, parseLan, roomCode } from '../src/ui/lobby/address.ts'

const lan = new URL('http://game.test:7865/?old=discard#menu')
const pages = new URL('https://example.github.io/game/')
const secure = new URL('https://game.test/')

test('local rooms use the serving host and port, with a root WebSocket path', () => {
  assert.equal(endpoint(lan, null), 'ws://game.test:7865/ws')
  assert.equal(endpoint(secure, null), 'wss://game.test/ws')
  assert.equal(endpoint(lan, ' host.test:9876 '), 'ws://host.test:9876/ws')
  assert.equal(endpoint(lan, 'ws://[::1]:7865/'), 'ws://[::1]:7865/ws')
  assert.equal(endpoint(lan, 'wss://room.test/play/ws'), 'wss://room.test/play/ws')
})

test('Pages needs an explicit server and all HTTPS pages require WSS', () => {
  assert.throws(() => endpoint(pages, null), /address/)
  for (const page of [pages, secure]) {
    assert.throws(() => endpoint(page, 'WS://room.test'), /secure/)
    assert.equal(endpoint(page, 'room.test'), 'wss://room.test/ws')
  }
})

test('invalid or private addresses cannot be saved or shared', () => {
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

test('explicit server links display one canonical target or require a fresh address', () => {
  const saved = 'wss://saved.test/ws'
  for (const page of [lan, pages]) {
    const link = new URL('?room=0012&server=wss%3A%2F%2FRoom.Test%3A443', page)
    assert.deepEqual(lobbyEntry(link, saved), { code: '0012', address: 'wss://room.test/ws', custom: true })
    for (const query of ['server=', 'server=x.test&server=y.test', 'server=wss://name@x.test', 'server=host%0a']) {
      const entry = lobbyEntry(new URL('?room=0012&' + query, page), saved)
      assert.deepEqual(entry, { code: '0012', address: '', custom: true })
    }
  }
})

test('invites keep the game path and four digits, removing unrelated page data', () => {
  assert.equal(inviteLink(lan, '0042', null), 'http://game.test:7865/?room=0042')
  const url = new URL(inviteLink(pages, '0042', 'room.test/group/ws'))
  assert.equal(url.pathname, '/game/')
  assert.equal(url.searchParams.get('server'), 'wss://room.test/group/ws')
  assert.equal(url.searchParams.get('room'), '0042')
  assert.ok(roomCode('0042'))
  for (const code of ['123', '12345', '1234\n', ' 1234', '12e3']) assert.ok(!roomCode(code))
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
  const link = new URL(inviteLink(page, '0042', null, network))
  assert.equal(link.href, 'https://alias.test:8443/play/?room=0042')
  assert.deepEqual(lobbyEntry(link, 'old.test'), { code: '0042', address: '', custom: false })
  assert.equal(endpoint(link, null), 'wss://alias.test:8443/ws')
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
  assert.equal(inviteLink(page, '0042', null, network), 'http://localhost:7865/?room=0042')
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
    const page = new URL(`http://${host}:7865/play.html?lang=en#menu`)
    const url = inviteLink(page, '0042', null, network)
    assert.equal(url, 'http://192.168.0.4:7865/?room=0042')
    const phone = new URL(url)
    const entry = lobbyEntry(phone, 'wss://old.test/ws')
    assert.deepEqual(entry, { code: '0042', address: '', custom: false })
    assert.equal(endpoint(phone, null), 'ws://192.168.0.4:7865/ws')
  }
})

test('discovery never downgrades secure invites or replaces custom and Tailscale routes', () => {
  const network = parseLan(discovery)
  for (const origin of ['https://mac.ts.net', 'https://192.168.1.8', 'http://100.100.1.2:7865']) {
    assert.equal(inviteLink(new URL(origin + '/play/'), '0102', null, network), origin + '/play/?room=0102')
  }
  const address = 'wss://mac.ts.net/group/ws'
  for (const page of [pages, new URL('http://localhost:7865/')]) {
    const link = new URL(inviteLink(page, '0102', address, network))
    assert.equal(link.pathname, page.pathname)
    assert.equal(link.origin, page.origin)
    assert.deepEqual(lobbyEntry(link, 'old.test'), { code: '0102', address, custom: true })
  }
  assert.equal(lobbyEntry(new URL('?room=0102', pages), address).address, address)
  assert.equal(lobbyEntry(lan, address).address, address)
})

test('only valid room codes and nicknames may be reused', () => {
  for (const code of ['123', '12345', '1234%0A', '%201234', '%3Cimg%3E']) {
    assert.equal(lobbyEntry(new URL('?room=' + code, lan), '').code, '')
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
  const classic = { ...duel, code: '5500', mode: 'classic', players: 9 }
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
    ],
  })
  assert.deepEqual(network, { host: '192.168.0.4:7865', rooms: [duel, classic] })
})
