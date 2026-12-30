import type { Readable } from 'node:stream'
import { maxSpeechBytes } from '../src/broadcast/voice-line.ts'

export { maxSpeechBytes }

/** A small raw UTF-8 document. A trickle of bytes does not restart the deadline. */
export function readSpeechBody(stream: Readable, deadlineMs = 5000): Promise<string | 400 | 408 | 413> {
  return readTextBody(stream, maxSpeechBytes, deadlineMs)
}

export function readTextBody(
  stream: Readable,
  limit: number,
  deadlineMs = 5000,
): Promise<string | 400 | 408 | 413> {
  return new Promise((resolve) => {
    const bytes = Buffer.alloc(limit)
    let length = 0
    const finish = (result: string | 400 | 408 | 413) => {
      clearTimeout(timer)
      stream.off('data', chunk)
      stream.off('end', done)
      stream.off('error', interrupted)
      stream.off('close', interrupted)
      resolve(result)
    }
    const chunk = (part: Buffer) => {
      if (part.length > bytes.length - length) return finish(413)
      length += part.copy(bytes, length)
    }
    const done = () => {
      try {
        finish(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)))
      } catch {
        finish(400)
      }
    }
    const interrupted = () => finish(400)
    const timer = setTimeout(() => finish(408), deadlineMs)
    stream.once('error', interrupted)
    stream.once('close', interrupted)
    stream.once('end', done)
    stream.on('data', chunk)
  })
}
