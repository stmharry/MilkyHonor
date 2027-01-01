export type CacheContext = Pick<ExecutionContext, 'waitUntil'>

// The shared DOM typings omit the Workers default cache.
declare const caches: { readonly default: Cache }

type Resource = `/lan/${string}` | '/history' | `/history/${string}` | '/leaderboard' | '/api/ranked/leaderboard'
const json = 'application/json; charset=utf-8'

function cacheable(response: Response) {
  return response.status === 200 && response.headers.get('Content-Type') === json && !response.headers.has('Set-Cookie')
}

// Call only for validated targets whose loader returns a public projection.
// Keep the host, but never include caller headers or arbitrary query strings.
export async function publicJson(
  ctx: CacheContext | undefined, origin: string, resource: Resource, load: () => Promise<Response>,
): Promise<Response> {
  if (!ctx || typeof caches === 'undefined') return load()
  const key = new Request(origin + '/__public/v1' + resource)
  try {
    const hit = await caches.default.match(key)
    if (hit && cacheable(hit)) {
      const body = await hit.arrayBuffer()
      if (body.byteLength) return new Response(body, {
        headers: { 'Content-Type': json, 'Content-Length': String(body.byteLength) },
      })
    }
  } catch {
    // An unavailable cache or interrupted read must not prevent a fresh lookup.
  }

  const response = await load()
  if (!cacheable(response)) return response
  // Store only the serialized bytes. CORS, Vary and no-store belong to the caller.
  const body = await response.arrayBuffer()
  try {
    const ttl = resource.startsWith('/lan/') ? 2 : 12
    const entry = new Response(body, { headers: { 'Content-Type': json, 'Cache-Control': 'public, max-age=' + ttl } })
    ctx.waitUntil(caches.default.put(key, entry).catch(() => {}))
  } catch {
    // Cache writes are best effort, including synchronous failures.
  }
  return new Response(body, response)
}
