// Live, opt-in network test. Uses the bundled host, never a browser-side key.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { decodeReply, encodeCommand } from '../src/net/protocol.ts'
import { browser } from './browser.mjs'

const language = process.env.TTS_LANG
const provider = process.env.TTS_PROVIDER
if (language && !['tw', 'cn', 'en'].includes(language)) throw Error('Invalid TTS_LANG')
if (provider && !['fish', 'edge'].includes(provider)) throw Error('Invalid TTS_PROVIDER')
const directions = {
  hype: ['五殺！這桌奶蛙請客！', '五杀！这桌奶蛙请客！', 'Five down! Milky Frog picks up the tab!'],
  shock: ['哇！奶貓只剩一滴血！', '哇！奶猫只剩一滴血！', 'Whoa! Milky Cat is on one health!'],
  tense: ['盯緊暴君，誰拿最後一下？', '盯紧暴君，谁拿最后一下？', 'Watch the Tyrant. Who gets the last hit?'],
  playful: [
    '奶豆買鞋啦，找誰報帳？',
    '奶豆买鞋啦，找谁报销？',
    'Milky Bean bought shoes. Who pays for those?',
  ],
  calm: ['先等下一波兵。', '先等下一波兵。', 'Let’s wait for the next wave.'],
  analytic: ['先清兵，再往河道走。', '先清兵，再往河道走。', 'Clear the wave, then move to the river.'],
  dry: ['帽子還站著。', '帽子还站着。', 'The hat is still standing.'],
  somber: ['這一塔，守得很辛苦。', '这座塔，守得很辛苦。', 'They held that tower for so long.'],
}
const pick = process.env.TTS_MOODS
const moods = pick === 'all' ? Object.keys(directions) : (pick?.split(',') ?? [undefined])
if (moods.some((m) => m !== undefined && !Object.hasOwn(directions, m))) throw Error('Invalid TTS_MOODS')
const local = !process.env.SITE
const host = local ? (await import('../dist-server/server.mjs')).createGameServer() : undefined
let chromium, socket
try {
  if (host) {
    host.server.listen(0, '127.0.0.1')
    await once(host.server, 'listening')
  }
  const url = new URL('/tts', process.env.SITE || 'http://127.0.0.1:' + host.server.address().port)
  chromium = await browser()
  const page = await chromium.newPage()
  const headers = { 'content-type': 'application/json', origin: process.env.ORIGIN || url.origin }
  const discovery = await fetch(new URL('/lan', url), { redirect: 'error', signal: AbortSignal.timeout(6500) })
  if (discovery.ok && (await discovery.json()).public === true) {
    const session = new URL('/ws', url)
    session.protocol = session.protocol === 'https:' ? 'wss:' : 'ws:'
    socket = new WebSocket(session, { origin: headers.origin })
    const [data, dataBinary] = await once(socket, 'message', { signal: AbortSignal.timeout(6500) })
    const hello = decodeReply(dataBinary ? data : data.toString())
    assert(hello.type === 'hello' && /^[A-Za-z0-9_-]{32}$/.test(hello.ttsToken), 'No TV session')
    const ready = once(socket, 'message', { signal: AbortSignal.timeout(6500) })
    socket.send(encodeCommand({ type: 'spectate', delay: 0 }))
    const [reply, replyBinary] = await ready
    assert.equal(decodeReply(replyBinary ? reply : reply.toString()).type, 'watch')
    headers['x-tts-token'] = hello.ttsToken
  }
  const post = (line) =>
    fetch(url, { method: 'POST', redirect: 'error', headers, body: JSON.stringify(line), signal: AbortSignal.timeout(6500) })
  for (const [lang, sample] of [
    ['tw', '一血！奶蛙率先拿下一分。'],
    ['cn', '双杀！奶豆冲进了野区。'],
    ['en', 'First blood. The tea is still warm.'],
  ]) {
    if (language && language !== lang) continue
    for (const mood of moods) {
      const text = mood ? directions[mood][['tw', 'cn', 'en'].indexOf(lang)] : sample
      const line = { lang, text, mood }
      const start = performance.now()
      const response = await post(line)
      assert.equal(response.status, 200, lang + ' speech HTTP ' + response.status)
      assert.equal(response.headers.get('content-type'), 'audio/mpeg')
      assert.equal(response.headers.get('access-control-allow-origin'), headers.origin)
      const voice = response.headers.get('x-voice')
      assert(/^(fish|edge):[a-f0-9]{24}$/.test(voice ?? ''), 'Unexpected speech provider or identity')
      const fish = voice.startsWith('fish:')
      if (provider) assert.equal(fish ? 'fish' : 'edge', provider)
      if (process.env.TTS_EXPECT_VOICE) assert(voice === process.env.TTS_EXPECT_VOICE, 'Unexpected voice')
      const audio = Buffer.from(await response.arrayBuffer())
      const end = performance.now()
      if (!fish) {
        assert.equal(audio.length % 144, 0)
        for (let i = 0; i < audio.length; i += 144)
          assert(
            audio[i] === 255 && (audio[i + 1] & 254) === 242 && (audio[i + 2] & 254) === 100,
            'Edge frame sync',
          )
      }
      const cached = await post(line)
      assert.equal(cached.status, 200)
      assert(cached.headers.get('x-voice') === voice, 'Repeat changed provider')
      assert(Buffer.from(await cached.arrayBuffer()).equals(audio), 'Repeat changed audio')
      const elapsed = performance.now() - end
      const seconds = await page.evaluate(async (str) => {
        const buf = Uint8Array.from(atob(str), (c) => c.charCodeAt(0))
        const context = new OfflineAudioContext(1, 1, 24000)
        const sound = await context.decodeAudioData(buf.buffer)
        const data = sound.getChannelData(0)
        if (!data.some((v) => Math.abs(v) > 0.01)) throw Error('Silent audio')
        return sound.duration
      }, audio.toString('base64'))
      assert(seconds > 0.3 && seconds < 15)
      console.log(
        lang,
        mood ?? 'legacy',
        voice,
        audio.length + ' bytes',
        seconds.toFixed(2) + 's decoded, request',
        Math.round(end - start) + 'ms, repeat',
        elapsed.toFixed(1) + 'ms',
      )
    }
  }
} finally {
  socket?.close()
  await chromium?.close()
  await host?.close()
}
