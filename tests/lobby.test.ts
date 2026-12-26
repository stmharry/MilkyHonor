import assert from 'node:assert/strict'
import test from 'node:test'
import { endpoint, inviteLink, roomCode } from '../src/ui/lobby/address.ts'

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
  for (const input of ['', 'ws://', 'wss:/host', 'ws:', 'ws:///host', 'http://game.test', 'file:///tmp',
    'host:65536', 'ws://user:pass@host', 'host/a?q=1', 'host#test', '//host', 'a b']) {
    assert.throws(() => endpoint(lan, input), /address/, input)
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
