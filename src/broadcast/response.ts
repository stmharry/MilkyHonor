/** Bound decoded transfer bytes before handing data to the JSON or audio decoder. */
export async function responseBytes(
  response: Response,
  mediaType: string,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (
    signal.aborted ||
    response.status !== 200 ||
    response.redirected ||
    type !== mediaType ||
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
    let bytes = new Uint8Array(Math.min(maxBytes, 8192))
    let size = 0
    while (true) {
      const { value, done } = await reader.read()
      if (signal.aborted) throw Error('Cancelled')
      if (done) break
      if (size + value.byteLength > maxBytes) throw Error('Response too large')
      if (size + value.byteLength > bytes.length) {
        const next = new Uint8Array(Math.min(maxBytes, Math.max(bytes.length * 2, size + value.byteLength)))
        next.set(bytes)
        bytes = next
      }
      bytes.set(value, size)
      size += value.byteLength
    }
    return bytes.subarray(0, size)
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}
