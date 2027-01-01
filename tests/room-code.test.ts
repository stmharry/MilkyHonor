import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liveGrant, protocol } from '../server/live-session.ts'
import { validate } from '../server/validation.ts'
import { decodeReply, VERSION } from '../src/net/protocol.ts'
import { validCode } from '../src/net/wire.ts'
import { partyCode, roomCode, speechRoom, speechToken } from '../src/room-code.ts'

const numeric = ['0000', '0042', '9999']
const extended = ['0AZ9', 'ABCD', '00042', '0X1YZ', '000042', '9ZA123']
const invalid = [
  null, 1234, ['0042'], {}, true, '', '012', '1234567', 'abcd', '0a12Z', 'AB-1', 'AB_1',
  ' ABCD', 'ABCD ', 'AB CD', 'ABCD\n', 'AB\u0000D', '\uff11\uff12\uff13\uff14',
]

test('room codes are canonical uppercase ASCII strings and party codes stay four digits', () => {
  assert.equal(validCode, roomCode)
  for (const code of [...numeric, ...extended]) assert(roomCode(code))
  for (const code of numeric) assert(partyCode(code))
  for (const code of invalid) assert(!roomCode(code))
  for (const code of [...extended, ...invalid]) assert(!partyCode(code))
})

const opaque = 'Az_-'.repeat(8)
const suffix = 'A0-_xyz'.repeat(4)

test('join and resume require room codes and resume retains its own opaque token format', () => {
  const pick = { name: 'A', hero: 'frog', lane: 'mid', team: 0, spell: 'flash' }
  const valid = (fields: object) => validate({ v: VERSION, ...fields }, new Set())
  for (const fields of [{ type: 'join', pick }, { type: 'resume', token: opaque }]) {
    for (const code of [...numeric, ...extended]) assert(valid({ ...fields, code }))
    for (const code of [undefined, ...invalid]) assert(!valid({ ...fields, code }))
  }
  for (const token of ['01234' + suffix, '00ABCD' + suffix, opaque.slice(1), opaque.slice(1) + '+', [opaque]])
    assert(!valid({ type: 'resume', code: '00ABCD', token }))
})

test('hello accepts opaque speech tokens and splits routed tokens at the fixed 28-character suffix', () => {
  const hello = (ttsToken: unknown) => decodeReply(JSON.stringify({ type: 'hello', ttsToken }))
  assert(speechToken(opaque))
  assert.equal(liveGrant(`${protocol}, tts.${opaque}`), opaque)
  assert.equal(speechRoom(opaque), undefined)
  assert.deepEqual(hello(opaque), { type: 'hello', ttsToken: opaque })
  for (const code of [...numeric, ...extended]) {
    const token = code + suffix
    assert.equal(speechRoom(token), code)
    assert(speechToken(token))
    assert.equal(liveGrant(`${protocol}, tts.${token}`), token)
    assert.deepEqual(hello(token), { type: 'hello', ttsToken: token })
  }
  for (const token of [
    undefined, null, [opaque], 1234, opaque.slice(1), opaque + 'A', 'aBCDE' + suffix, 'ABC_12' + suffix,
    '1234567' + suffix, 'ABCD' + suffix.slice(1), '0042' + suffix.slice(1) + '+', '00042' + suffix.slice(1) + '\n',
  ]) {
    assert.equal(speechRoom(token), undefined)
    assert.equal(speechToken(token), false)
    if (typeof token === 'string' && !token.endsWith('\n')) assert.equal(liveGrant(`${protocol}, tts.${token}`), false)
    assert.deepEqual(hello(token), { type: 'hello' })
  }
})
