import { endpoint } from '../ui/lobby/address.ts'
import { isSavedMatch, isHistoryList, isPartyBoard } from './history-valid.ts'
import type { HistoryList, PartyBoard, SavedMatch } from './history.ts'

const maxBytes = 2 * 1024 * 1024
const timeout = 8000

async function readJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (
    signal.aborted ||
    response.status !== 200 ||
    response.redirected ||
    type !== 'application/json' ||
    !response.body ||
    Number(response.headers.get('content-length')) > maxBytes
  ) {
    void response.body?.cancel().catch(() => {})
    throw Error('Invalid response')
  }

  // Content-Length may be absent or describe compressed bytes. Count the
  // actual stream before decoding, including chunks that split a UTF-8 character.
  const reader = response.body.getReader()
  const cancel = () => void reader.cancel().catch(() => {})
  signal.addEventListener('abort', cancel)
  try {
    const bytes = new Uint8Array(maxBytes)
    let size = 0
    while (true) {
      const { value, done } = await reader.read()
      if (signal.aborted) throw Error('Cancelled')
      if (done) break
      if (size + value.byteLength > maxBytes) throw Error('Response too large')
      bytes.set(value, size)
      size += value.byteLength
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}

export class PartyApi {
  private readonly origin: string

  constructor(address: string) {
    const page = new URL(globalThis.location?.href ?? 'file:///')
    const socket = new URL(endpoint(page, address.trim() || null))
    socket.protocol = socket.protocol === 'wss:' ? 'https:' : 'http:'
    this.origin = socket.origin
  }

  board(signal: AbortSignal): Promise<PartyBoard> {
    return this.get('/leaderboard', signal, isPartyBoard)
  }

  list(signal: AbortSignal): Promise<HistoryList> {
    return this.get('/history', signal, isHistoryList)
  }

  async match(id: string, signal: AbortSignal): Promise<SavedMatch> {
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) throw Error('Invalid match ID')
    const match = await this.get('/history?id=' + id, signal, isSavedMatch)
    if (match.id !== id) throw Error('Unexpected match ID')
    return match
  }

  private async get<T>(path: string, signal: AbortSignal, valid: (value: unknown) => value is T): Promise<T> {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout(abort, timeout)
    signal.addEventListener('abort', abort)
    try {
      const cancelled = new Promise<never>((_, reject) => {
        controller.signal.onabort = () => reject(Error('Cancelled'))
      })
      const value = await Promise.race([readJson(this.origin + path, controller.signal), cancelled])
      if (controller.signal.aborted || !valid(value)) throw Error('Invalid response')
      return value
    } catch {
      // Network and JSON errors can include the host, URL or response text.
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
      throw Error('Party data unavailable')
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      controller.signal.onabort = null
    }
  }
}
