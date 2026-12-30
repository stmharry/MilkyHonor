// A real round on the distributable host, stopped with SIGTERM. Never read
// personal history or inherit provider credentials from the invoking shell.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'

const home = await mkdtemp(join(tmpdir(), 'milky-private-host-'))
const timeout = AbortSignal.timeout(25 * 60_000)
const root = resolve(process.env.KIT || '.')
let instance
let origin
const read = async (path) => {
  const r = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(5000) })
  assert.equal(r.status, 200)
  assert.match(r.headers.get('cache-control'), /no-store/)
  return await r.json()
}
async function launch(memory = false) {
  instance = spawn(process.execPath, ['dist-server/server.mjs'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      HOME: home,
      USERPROFILE: home,
      HOST: '127.0.0.1',
      PORT: '0',
      QR: '0',
      TTS_CACHE_DIR: 'off',
      ...(memory ? { MILKY_HISTORY: 'off' } : {}),
    },
  })
  const input = createInterface({ input: instance.stdout })
  for await (const line of input) {
    const address = line.match(/http:\/\/127\.0\.0\.1:\d+\//)
    if (address) {
      origin = address[0]
      console.log('Private host ready', process.version, memory ? 'volatile' : 'disk')
      return
    }
  }
  throw Error('No private address from host')
}
async function stop() {
  if (!instance) return
  const p = instance
  instance = undefined
  if (p.exitCode === null) {
    const done = once(p, 'exit', { signal: AbortSignal.timeout(15000) })
    p.kill('SIGTERM')
    try {
      assert.deepEqual(await done, [0, null])
    } finally {
      if (p.exitCode === null) p.kill('SIGKILL')
    }
  } else assert.equal(p.exitCode, 0)
}
async function round() {
  const url = new URL('/ws', origin).href.replace(/^http/, 'ws')
  const seat = new WebSocket(url),
    tv = new WebSocket(url)
  seat.binaryType = tv.binaryType = 'arraybuffer'
  const send = (s, type, args = {}) => s.send(encodeCommand({ type, ...args }))
  const first = async (socket, type, args) => {
    const response = once(socket, 'message', { signal: timeout })
    send(socket, type, args)
    return decodeReply((await response)[0].data)
  }
  try {
    await Promise.all([once(seat, 'open', { signal: timeout }), once(tv, 'open', { signal: timeout })])
    const answer = await first(seat, 'create', {
      mode: 'duel',
      pick: { team: 0, lane: 'clash', hero: 'frog', spell: 'flash', name: '夏令營' },
    })
    assert.equal(answer.type, 'room')
    const setup = await first(tv, 'spectate', { code: answer.room.code, delay: 0 })
    assert.equal(setup.type, 'watch')
    let started = false
    const end = new Promise((resolve, reject) => {
      timeout.addEventListener('abort', () => reject(timeout.reason), { once: true })
      tv.onclose = () => reject(Error('TV disconnected early'))
      tv.onmessage = ({ data }) => {
        const m = decodeReply(data)
        if (m.type === 'error') return reject(Error(m.code))
        const frame = m.frame || m.delta
        if (!frame) return
        if (!started) {
          console.log('Watching the host simulate a full game after disconnect.')
          started = true
          seat.close()
        }
        if (frame.winner === 0 || frame.winner === 1) resolve(frame.time)
      }
    })
    send(seat, 'start')
    const seconds = await end
    assert(seconds > 10)
    const list = await read('/history')
    assert.equal(list.matches.length, 1)
    const match = await read('/history?id=' + list.matches[0].id)
    assert.equal(match.seconds, seconds)
    assert.equal(match.players.filter((x) => x.human).length, 1)
    assert.equal(match.players.find((x) => x.human).name, '夏令營')
    assert(match.gold.length > 1 && match.moments.length > 0)
    assert(!JSON.stringify(match).includes(answer.token))
    console.log('Completed', seconds, 'seconds,', match.moments.length, 'timeline moments.')
    return match
  } finally {
    seat.close()
    tv.close()
  }
}
try {
  await launch()
  assert.deepEqual((await read('/history')).matches, [])
  const match = await round()
  await stop()
  const file = join(home, '.local/share/milky-honor/matches.json')
  const bytes = await readFile(file, 'utf8')
  assert.deepEqual(JSON.parse(bytes), { version: 1, matches: [match] })
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600)
  await launch()
  assert.deepEqual(await read('/history?id=' + match.id), match)
  const board = await read('/leaderboard')
  if (match.endedAt >= board.since) assert.equal(board.players[0]?.name, '夏令營')
  await stop()
  await launch(true)
  assert.deepEqual((await read('/history')).matches, [])
  assert.deepEqual((await read('/leaderboard')).players, [])
  await stop()
  assert.equal(await readFile(file, 'utf8'), bytes)
  console.log('Packaged host restored the match and honoured memory-only isolation.')
} finally {
  await stop()
  await rm(home, { recursive: true, force: true })
}
