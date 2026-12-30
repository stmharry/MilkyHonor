// The test origin is HTTP loopback. Translate its host and cookie name at
// the Auth boundary so real session, account and socket checks run unchanged.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { WebSocket } from 'ws'
import { hostPolicy } from '../server/access.ts'
import { Auth } from '../server/auth.ts'
import { createHost } from '../server/http.ts'
import { Sessions } from '../server/sessions.ts'
import { SpeechCache } from '../server/tts.ts'
import { decodeReply, encodeCommand, expand } from '../src/net/protocol.ts'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'

const policy = hostPolicy({ MILKY_HOSTS: 'wallet.invalid' })
function local(req) {
  const host = '127.0.0.1:' + req.socket.localPort
  assert.equal(req.headers.host, host)
  if (req.headers.origin) {
    assert.equal(req.headers.origin, 'http://' + host)
    req.headers.origin = 'https://' + policy.primary
  }
  req.headers.host = policy.primary
  if (req.headers.cookie)
    req.headers.cookie = req.headers.cookie.replace(/\bwallet_test=/, '__Host-mh_session=')
  return req
}

class LocalAuth extends Auth {
  serve(req, res, online) {
    return super.serve(local(req), res, online)
  }
  socket(req) {
    return super.socket(local(req))
  }
}

export function signatureHost(dir) {
  const secret = randomUUID()
  const sessions = new Sessions(dir, secret)
  const auth = new LocalAuth(
    policy,
    {
      AUTH_DATA_DIR: dir,
      AUTH_SESSION_SECRET: secret,
      GOOGLE_CLIENT_ID: 'fixture',
      GOOGLE_CLIENT_SECRET: 'fixture',
    },
    () => assert.fail('Unexpected provider request'),
  )
  return {
    accounts: auth.accounts,
    async login(user) {
      assert.deepEqual(await auth.accounts.claimHandle(user.id, user.name), { handle: user.name })
      return { name: 'wallet_test', value: await sessions.issue(user) }
    },
    start: () =>
      createHost(
        resolve(process.env.DIST || 'dist'),
        (options) => new Game(options),
        new Set(itemList.map((item) => item.id)),
        new SpeechCache(async () => assert.fail('Unexpected speech request')),
        undefined,
        policy,
        auth,
      ),
  }
}

// Keep a second seat and TV on the real wire without two more GL contexts.
export async function connect(site, cookie) {
  const ws = new WebSocket(site.replace(/^http/, 'ws') + 'ws', {
    origin: new URL(site).origin,
    headers: cookie ? { cookie: cookie.name + '=' + cookie.value } : {},
    handshakeTimeout: 5000,
  })
  const client = {
    issues: [],
    close: () => ws.terminate(),
    send: (type, data) => ws.send(encodeCommand({ type, ...data })),
  }
  ws.on('error', (error) => client.issues.push(error.message))
  ws.on('message', (bytes, isBinary) => {
    try {
      const msg = decodeReply(isBinary ? bytes : bytes.toString())
      if (msg.type === 'error') client.issues.push(msg.code)
      if (msg.type === 'room' || msg.type === 'watch') client.room = msg.room
      if (msg.type === 'frame' || msg.type === 'broadcast') client.frame = msg.frame
      if (msg.type === 'delta' || msg.type === 'broadcast-delta')
        client.frame = expand(client.frame, msg.delta)
    } catch (error) {
      client.issues.push(error.message)
    }
  })
  await once(ws, 'open')
  return client
}
