import assert from 'node:assert/strict'
import test from 'node:test'
import { runtime } from './runtime.mjs'
import { booth, pick, socket } from './support.mjs'

for (const length of [4, 5, 6]) {
  test(`Worker routes players and TV speech with ${length}-character room codes`, async (t) => {
    const settings = length === 4 ? {} : { ROOM_CODE_LENGTH: String(length), D1_READ_REPLICAS: '1' }
    const { mf, origin } = await runtime({ secrets: settings, lobbySecrets: settings, roomSecrets: settings })
    t.after(() => mf.dispose())
    const { room, ttsToken, live } = await booth(t, origin)
    const { code } = room
    assert.equal(code.length, length)
    assert.match(code, length === 4 ? /^\d{4}$/ : /^[A-Z0-9]+$/)
    assert.equal(ttsToken.slice(0, length), code)
    assert.match(ttsToken.slice(length), /^[A-Za-z0-9_-]{28}$/)

    const connect = () => socket(t, origin, '/ws?room=' + code)
    const guest = await connect()
    guest.send({ type: 'join', code, pick: { ...pick, team: 1, hero: 'egg' } })
    const seat = await guest.wait('room')
    assert.equal(seat.room.code, code)
    const resumed = await connect()
    resumed.send({ type: 'resume', code, token: seat.token })
    const restored = await resumed.wait('room')
    assert.equal(restored.room.code, code)
    assert.equal(restored.key, seat.key)

    const line = { lang: 'en', text: 'A clean finish' }
    live.send({ type: 'speak', id: 1, ...line })
    assert.equal((await live.wait('error')).code, 'mp3')
    const speak = (token) =>
      fetch(origin + '/tts', {
        method: 'POST',
        headers: { origin, 'Content-Type': 'application/json', 'X-TTS-Token': token },
        body: JSON.stringify(line),
      })
    // Only authorized requests reach runtime's unavailable provider stub.
    assert.equal((await speak(ttsToken)).status, 503)
    const malformed = ttsToken.slice(0, -1) + '.'
    assert.equal((await speak(malformed)).status, 403)
    await assert.rejects(
      socket(t, origin, '/tts/live', { protocols: ['mh-tts-v1', 'tts.' + malformed], speech: true }),
      /Unexpected server response: 403/,
    )
    await assert.rejects(socket(t, origin, '/ws?room=' + code.slice(1) + '!'), /Unexpected server response: 403/)
  })
}
