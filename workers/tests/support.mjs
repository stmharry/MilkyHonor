import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { decodeReply, encodeCommand } from '../../src/net/protocol.ts'

export const pick = { name: 'Guest', hero: 'frog', lane: 'mid', team: 0, spell: 'flash' }

export async function eventually(read, name, timeout = 5000) {
  const until = Date.now() + timeout
  for (;;) {
    const result = await read()
    if (result) return result
    if (Date.now() >= until) throw Error('Timed out waiting for ' + name)
    await delay(15)
  }
}

export async function socket(t, origin, path, { headers = {}, protocols = [], speech = false } = {}) {
  const ws = new WebSocket(origin.replace(/^http/, 'ws') + path, protocols, { origin, headers, handshakeTimeout: 5000 })
  const packets = []
  const replies = []
  ws.on('message', (bytes, binary) => {
    if (speech && binary) packets.push(bytes)
    else replies.push(speech ? JSON.parse(bytes.toString()) : decodeReply(binary ? bytes : bytes.toString()))
  })
  t.after(() => ws.terminate())
  await once(ws, 'open')
  return {
    ws,
    packets,
    replies,
    send: (command) => ws.send(speech ? JSON.stringify(command) : encodeCommand(command)),
    wait: (type, match = () => true, timeout) =>
      eventually(
        () => {
          const reply = replies.find((r) => r.type === type && match(r))
          if (reply) return reply
          const error = replies.find((r) => r.type === 'error' || r.type === 'queue:error')
          if (error) throw Error('Waiting for ' + type + ', received ' + (error.code || error.reason))
          assert.equal(ws.readyState, 1, 'closed while waiting for ' + type)
        },
        type,
        timeout,
      ),
  }
}

export async function booth(t, origin, { hostHeaders, viewerHeaders } = {}) {
  const host = await socket(t, origin, '/ws?create=1', { headers: hostHeaders })
  host.send({ type: 'create', mode: 'duel', pick })
  const { room } = await host.wait('room')
  const tv = await socket(t, origin, '/ws?room=' + room.code, { headers: viewerHeaders })
  tv.send({ type: 'spectate', code: room.code, delay: 10 })
  const { ttsToken } = await tv.wait('hello')
  const live = await socket(t, origin, '/tts/live', { protocols: ['mh-tts-v1', 'tts.' + ttsToken], speech: true })
  assert.equal(live.ws.protocol, 'mh-tts-v1')
  return { host, tv, ttsToken, live, room }
}
