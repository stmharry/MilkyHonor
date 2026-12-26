// Live, opt-in network test. Uses the bundled host, never a browser-side key.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { browser } from './browser.mjs'

const language = process.env.TTS_LANG
const provider = process.env.TTS_PROVIDER
if (language && !['tw', 'cn', 'en'].includes(language)) throw Error('Invalid TTS_LANG')
if (provider && !['fish', 'edge'].includes(provider)) throw Error('Invalid TTS_PROVIDER')
const local = !process.env.SITE
const host = local ? (await import('../dist-server/server.mjs')).createGameServer() : undefined
let chromium
try {
  if (host) {
    host.server.listen(0, '127.0.0.1')
    await once(host.server, 'listening')
  }
  const url = new URL('/tts', process.env.SITE || 'http://127.0.0.1:' + host.server.address().port)
  chromium = await browser()
  const page = await chromium.newPage()
  const headers = { 'content-type': 'application/json', origin: process.env.ORIGIN || url.origin }
  const post = (line) =>
    fetch(url, { method: 'POST', headers, body: JSON.stringify(line), signal: AbortSignal.timeout(6500) })
  for (const [lang, text, voices] of [
    ['tw', '一血！奶蛙率先拿下一分。', ['zh-TW-YunJheNeural', 'zh-TW-HsiaoChenNeural']],
    ['cn', '双杀！奶豆冲进了野区。', ['zh-CN-YunjianNeural']],
    ['en', 'First blood. The tea is still warm.', ['en-US-GuyNeural']],
  ]) {
    if (language && language !== lang) continue
    const start = performance.now()
    const response = await post({ lang, text })
    assert.equal(response.status, 200, lang + ' speech HTTP ' + response.status)
    assert.equal(response.headers.get('content-type'), 'audio/mpeg')
    assert.equal(response.headers.get('access-control-allow-origin'), headers.origin)
    const voice = response.headers.get('x-voice')
    const fish = /^fish:[\w.-]{1,64}(?::[a-fA-F0-9]{8})?$/.test(voice ?? '')
    assert(fish || voices.includes(voice), 'Unexpected speech provider')
    if (provider) assert.equal(fish ? 'fish' : 'edge', provider)
    if (process.env.TTS_EXPECT_VOICE) assert(voice === process.env.TTS_EXPECT_VOICE, 'Unexpected voice')
    const audio = Buffer.from(await response.arrayBuffer())
    const end = performance.now()
    const cached = await post({ lang, text })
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
      voice,
      audio.length + ' bytes',
      seconds.toFixed(2) + 's decoded, request',
      Math.round(end - start) + 'ms, repeat',
      elapsed.toFixed(1) + 'ms',
    )
  }
} finally {
  await chromium?.close()
  await host?.close()
}
