import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { type TestContext } from 'node:test'
import { WebSocket } from 'ws'
import { createGameServer } from '../server/index.ts'
import { encodeCommand, decodeReply, type Command, type Reply } from '../src/net/protocol.ts'

// Exercise the real HTTP upgrade, round start and heartbeat without waiting
// on the wall clock. A paused WebGL tab can miss control frames during load.
async function stalled(t: TestContext) {
  t.mock.timers.enable({ apis: ['setInterval'] })
  let elapsed = 0
  const clock = performance.now.bind(performance)
  t.mock.method(performance, 'now', () => clock() + elapsed)
  const game = createGameServer()
  t.after(() => game.close())
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const address = game.server.address()
  assert(address && typeof address !== 'string')
  const ws = new WebSocket('ws://127.0.0.1:' + address.port + '/ws', { autoPong: false })
  await once(ws, 'open')
  const send = (msg: Command) => ws.send(encodeCommand(msg))
  const wait = (match: (r: Reply) => boolean) => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => done('Expected a room reply'), 4000)
    function done(error?: string) {
      clearTimeout(timer)
      ws.off('message', check)
      if (error) reject(Error(error))
      else resolve()
    }
    function check(data: Buffer, isBinary: boolean) {
      const r = decodeReply(isBinary ? data : data.toString())
      if (r.type === 'error') done(r.code)
      else if (match(r)) done()
    }
    ws.on('message', check)
  })
  send({ type: 'create', mode: 'classic', pick: { team: 0, name: 'A', hero: 'frog', lane: 'clash', spell: 'flash' } })
  await wait(r => r.type === 'room')
  send({ type: 'start' })
  await wait(r => r.type === 'frame')
  async function beat() {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)])
    const next = Promise.race([
      once(ws, 'ping', { signal }).then(() => 'ping'),
      once(ws, 'close', { signal }).then(() => 'closed'),
    ])
    elapsed += 10_000
    t.mock.timers.tick(10_000)
    return next.finally(() => controller.abort())
  }
  return { ws, send, wait, beat }
}

test('a seat survives slow initial rendering, then a normal pong and input end the startup allowance', async t => {
  const { ws, send, wait, beat } = await stalled(t)
  assert.equal(await beat(), 'ping')
  assert.equal(await beat(), 'ping')
  ws.pong()
  send({ type: 'input', seq: 1, input: { move: { x: 1, z: 0 } } })
  await wait(r => (r.type === 'delta' || r.type === 'frame') && r.ack === 1)
  assert.equal(await beat(), 'ping')
  assert.equal(await beat(), 'closed')
})

test('an unresponsive seat without any input still times out after the opening grace period', async t => {
  const { beat } = await stalled(t)
  for (let i = 0; i < 4; i++) assert.equal(await beat(), 'ping')
  assert.equal(await beat(), 'closed')
})
