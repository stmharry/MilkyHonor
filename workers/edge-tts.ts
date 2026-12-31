import { Buffer } from 'node:buffer'

const maxClip = 512 * 1024
const maxHeader = 4096
const audio = {
  metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
  outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
}
const configuration =
  'Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n' +
  JSON.stringify({ context: { synthesis: { audio } } })

// Public Read Aloud client parameters shared by all installations of the LAN client.
async function endpoint() {
  const client = '6A5AA1D4EAFF4E9FB37E23D68491D6F4'
  const seconds = Math.floor(Date.now() / 1000) + 11644473600
  const ticks = (seconds - (seconds % 300)) * 10000000
  const url = new URL('https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1')
  url.searchParams.set('TrustedClientToken', client)
  url.searchParams.set('Sec-MS-GEC', await clientChecksum(ticks + client))
  url.searchParams.set('Sec-MS-GEC-Version', '2-143.0.3650.96')
  url.searchParams.set('ConnectionId', crypto.randomUUID())
  return url
}

type Prosody = { rate?: string | number; pitch?: string | number; volume?: string | number }

function ssml(voice: string, text: string, { pitch = '+0Hz', rate = 1, volume = 100 }: Prosody) {
  const locale =
    typeof voice === 'string' && /^([a-z]{2,3}-[A-Z]{2})-[A-Za-z][A-Za-z0-9]{0,47}Neural$/.exec(voice)
  if (
    !locale ||
    typeof text !== 'string' ||
    text.length > 480 ||
    [...text].length > 240 ||
    !text.trim() ||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\ufffe\uffff]/u.test(text)
  )
    throw Error('Invalid speech input')
  if (typeof pitch === 'number') pitch = (pitch >= 0 ? '+' : '') + pitch + 'Hz'
  const validPitch = typeof pitch === 'string' && /^[+-]?(?:\d{1,2}|100)(?:Hz|%)$/.test(pitch)
  const validRate =
    typeof rate === 'number'
      ? rate >= 0.5 && rate <= 2
      : typeof rate === 'string' && /^[+-]?(?:\d{1,2}|100)%$/.test(rate) && parseInt(rate, 10) >= -50
  const validVolume =
    typeof volume === 'number'
      ? volume >= 0 && volume <= 100
      : typeof volume === 'string' && /^[+-]?(?:\d{1,2}|100)%?$/.test(volume)
  if (!validPitch || !validRate || !validVolume) throw Error('Invalid speech prosody')
  const escaped = text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale[1]}">` +
    `<voice name="${voice}"><prosody pitch="${pitch}" rate="${rate}" volume="${volume}">` +
    escaped +
    '</prosody></voice></speak>'
  )
}

function headers(block: string, requestId: string) {
  if (block.length > maxHeader) throw Error()
  const fields = new Map<string, string>()
  for (const line of block.split('\r\n')) {
    const colon = line.indexOf(':')
    const key = line.slice(0, colon).toLowerCase()
    if (colon < 1 || !/^[a-z0-9-]+$/.test(key) || fields.has(key) || /[^\x20-\x7e]/.test(line)) throw Error()
    fields.set(key, line.slice(colon + 1).trim())
  }
  if (fields.get('x-requestid') !== requestId) throw Error()
  return fields
}

function collect(requestId: string) {
  const chunks: Buffer[] = []
  let messages = 0,
    wire = 0,
    size = 0
  let trailer = false
  return (data: unknown) => {
    if (typeof data !== 'string' && !(data instanceof ArrayBuffer)) throw Error()
    if (typeof data === 'string' && data.length > maxClip * 2) throw Error()
    wire += typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength
    if (++messages > 4096 || wire > maxClip * 2) throw Error()
    if (typeof data === 'string') {
      const end = data.indexOf('\r\n\r\n')
      if (end < 0) throw Error()
      const path = headers(data.slice(0, end), requestId).get('path')
      if (path === 'turn.start' || path === 'response' || path === 'audio.metadata') return
      // SpeechCache checks every MPEG header before storing the completed clip.
      if (path !== 'turn.end' || size < 288 || size % 144) throw Error()
      return Buffer.concat(chunks, size)
    }

    // A binary message starts with a big-endian byte count for the headers alone.
    const frame = Buffer.from(data)
    const length = frame.readUInt16BE(0)
    const offset = 2 + length
    if (trailer || length > maxHeader || offset > frame.length) throw Error()
    const block = frame.toString('latin1', 2, offset)
    if (!block.endsWith('\r\n')) throw Error()
    const fields = headers(block.slice(0, block.endsWith('\r\n\r\n') ? -4 : -2), requestId)
    const type = fields.get('content-type')
    if (fields.get('path') !== 'audio') throw Error()
    if (offset === frame.length) {
      if (type && type !== 'audio/mpeg') throw Error()
      trailer = true
      return
    }
    size += frame.length - offset
    if (type !== 'audio/mpeg' || size > maxClip) throw Error()
    chunks.push(frame.subarray(offset))
  }
}

// One request per upgrade. All buffers, listeners and I/O belong to this invocation.
export async function edgeVoice(
  voice: string,
  text: string,
  signal: AbortSignal,
  options: Prosody,
): Promise<Buffer> {
  const body = ssml(voice, text, options)
  const id = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex')
  const read = collect(id)
  return new Promise<Buffer>((resolve, reject) => {
    const controller = new AbortController()
    const timer = setTimeout(fail, 3500)
    let socket: WebSocket | undefined
    let done = false
    function finish(bytes?: Buffer) {
      if (done) return
      done = true
      clearTimeout(timer)
      signal.removeEventListener('abort', fail)
      socket?.removeEventListener('message', message)
      socket?.removeEventListener('close', fail)
      socket?.removeEventListener('error', fail)
      if (bytes) resolve(bytes)
      else reject(Error('Edge speech failed'))
      if (!socket) controller.abort()
      else {
        try {
          socket.close()
        } catch {
          /* Already disconnected. */
        }
      }
    }
    function fail() {
      finish()
    }
    function message(event: MessageEvent) {
      try {
        const bytes = read(event.data)
        if (bytes) finish(bytes)
      } catch {
        fail()
      }
    }
    async function open() {
      const url = await endpoint()
      if (done) return
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          Upgrade: 'websocket',
          Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
        },
      })
      const ws = response.webSocket
      if (!ws) {
        fail()
        await response.body?.cancel()
        return
      }
      socket = ws
      ws.binaryType = 'arraybuffer'
      ws.accept()
      if (done) return ws.close() // Upgrade raced with cancellation.
      if (response.status !== 101) return fail()
      ws.addEventListener('message', message)
      ws.addEventListener('close', fail)
      ws.addEventListener('error', fail)
      ws.send(configuration)
      if (!done) ws.send(`X-RequestId:${id}\r\nContent-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n${body}`)
    }
    if (signal.aborted) return fail()
    signal.addEventListener('abort', fail, { once: true })
    open().catch(fail)
  })
}

/*!
 * Read Aloud v2 checksum adapted from msedge-tts 2.1.1 (SecMsGec), MIT License
 * Copyright (c) 2023 Migushthe2nd
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
async function clientChecksum(ticksAndClient: string) {
  const input = Buffer.from('Copyright (C) Microsoft Corporation. All rights reserved.' + ticksAndClient)
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', input))
  const padded = Buffer.alloc(Math.ceil(input.length / 8) * 8)
  padded.set(input)
  const keys = [digest.readUInt32LE(0) | 1, digest.readUInt32LE(4) | 1]
  const swaps = [
    [0xef0569fb, 0x76f50f34, 0xc3efea97],
    [0xc31713db, 0x1881ce3c, 0x35bd1ec9],
  ]
  const mixes = [
    [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83],
    [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69],
  ]
  const swap = (x: number) => (x << 16) | (x >>> 16)
  let last = 0,
    sum = 0,
    mix = 0,
    mixSum = 0
  for (let i = 0; i < padded.length; i += 4) {
    const word = padded.readUInt32LE(i)
    const index = (i / 4) % 2
    const key = keys[index]
    const [a, b, c] = swaps[index]
    const product = Math.imul(swap(Math.imul(word, key) + Math.imul(swap(word), a)), b)
    last = Math.imul(swap(product), c) + product
    sum += last
    mix = Math.imul(mix + word, key)
    for (const multiplier of mixes[index]) mix = Math.imul(swap(mix), multiplier)
    mixSum += mix
  }
  const checksum = Buffer.alloc(8)
  checksum.writeInt32LE(last ^ mix)
  checksum.writeInt32LE(sum ^ mixSum, 4)
  return (checksum.toString('hex') + '-' + digest.toString('hex')).toUpperCase()
}
