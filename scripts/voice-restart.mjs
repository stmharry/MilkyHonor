// Opt-in check with one real provider call, then a new host process in which
// outgoing connections are disabled. Use a fictional name and a private cache.
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { fork } from 'node:child_process'
import { mkdtemp, realpath, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { Socket } from 'node:net'

const line = { lang: 'tw', text: '小飛的奶蛙，嘎嘎墜辣蝦！', mood: 'tense' }
if (process.send) {
  const replay = process.argv[2] === 'replay'
  let attempts = 0
  if (replay) {
    const blocked = () => {
      attempts++
      throw Error('Cached audio must not contact an upstream')
    }
    Socket.prototype.connect = blocked
    globalThis.fetch = blocked
  }
  const { createGameServer } = await import('../dist-server/server.mjs')
  const host = createGameServer()
  host.server.listen(0, '127.0.0.1')
  await once(host.server, 'listening')
  process.send({ port: host.server.address().port })
  process.on('disconnect', () => void host.close())
  process.on('message', () => {
    process.send({ attempts })
    // The parent owns IPC shutdown. Give it time to receive the counters.
  })
} else {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'milky-restart-'))
  async function take(mode) {
    const child = fork(new URL(import.meta.url), [mode], {
      env: { ...process.env, TTS_CACHE_DIR: dir },
      timeout: 15000,
    })
    const finished = once(child, 'exit')
    const reply = () =>
      Promise.race([
        once(child, 'message').then(([m]) => m),
        finished.then(() => {
          throw Error('Host stopped early')
        }),
      ])
    try {
      const { port } = await reply()
      const origin = 'http://127.0.0.1:' + port
      const start = performance.now()
      const response = await fetch(origin + '/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', origin },
        body: JSON.stringify(line),
        signal: AbortSignal.timeout(8000),
      })
      assert.equal(response.status, 200)
      const bytes = Buffer.from(await response.arrayBuffer())
      const elapsed = performance.now() - start
      const voice = response.headers.get('x-voice')
      const provider = voice.startsWith('fish:') ? 'fish' : 'edge'
      if (process.env.TTS_PROVIDER) assert.equal(provider, process.env.TTS_PROVIDER)
      const result = reply()
      child.send('done')
      const { attempts } = await result
      if (mode === 'replay') assert.equal(attempts, 0)
      console.log(mode, provider, bytes.length, 'bytes, localhost request', elapsed.toFixed(1), 'ms')
      return { voice, hash: createHash('sha256').update(bytes).digest('hex') }
    } finally {
      if (child.connected) child.disconnect()
      const [code, signal] = await finished
      assert.equal(code, 0, signal ?? 'Host failed to shut down cleanly')
    }
  }
  try {
    const clip = await take('first')
    const files = await readdir(dir)
    assert.equal(files.length, 1)
    assert.match(files[0], /^[a-f0-9]{64}\.mp3$/)
    const replay = await take('replay')
    assert.deepEqual(replay, clip)
    console.log('A new host replayed identical audio and X-Voice without any provider connections.')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
