import { privacyHTML } from '../server/privacy.ts'
import {
  byteRange,
  csp,
  hsts,
  permissions,
  privacyCsp,
  responseHeaders,
  staticCache,
  staticType,
} from '../server/static-headers.ts'

export function secure(response: Response): Response {
  // Use the response itself as init to retain Workers' webSocket and cf fields.
  const result = new Response(response.body, response)
  const headers = result.headers
  responseHeaders((name, value) => headers.set(name, value))
  headers.set('Permissions-Policy', permissions)
  headers.set('Strict-Transport-Security', hsts)
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'no-cache')
  return result
}

const files = new Set([
  '/index.html',
  '/play.html',
  '/sw.js',
  '/version.json',
  '/build.json',
  '/manifest.webmanifest',
  '/app-192.png',
  '/app-512.png',
  '/maskable-512.png',
  '/google-g.svg',
])
const directories = /^\/(art|assets|audio|fonts|models|portraits|voices)\//

export async function serveAsset(request: Request, assets: Fetcher): Promise<Response> {
  const url = new URL(request.url)
  const { method } = request
  if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  if (url.pathname === '/privacy') {
    return new Response(method === 'HEAD' ? null : privacyHTML, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': privacyCsp },
    })
  }
  const missing = () => new Response(null, { status: 404 })
  if (/%2f/i.test(url.pathname)) return missing()
  let path: string
  try {
    path = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)
  } catch {
    return new Response(null, { status: 400 })
  }
  const type = staticType(path)
  if (!type || /[%?#\x00-\x1f\x7f]/.test(path) || !(files.has(path) || directories.test(path))) return missing()
  url.pathname = path
  url.search = ''
  const cache = staticCache(path)
  const headers = new Headers()
  for (const key of ['Range', 'If-Range', 'If-None-Match', 'If-Modified-Since', 'If-Match', 'If-Unmodified-Since']) {
    if (method === 'HEAD' && (key === 'Range' || key === 'If-Range')) continue
    if (cache === 'no-store' && key.startsWith('If-') && key !== 'If-Range') continue
    const value = request.headers.get(key)
    if (value !== null) headers.set(key, value)
  }
  const asset = await assets.fetch(new Request(url, { method, headers, redirect: 'manual' }))
  if (![200, 206, 304, 412, 416].includes(asset.status)) {
    await asset.body?.cancel()
    return asset.status >= 500 ? new Response(null, { status: asset.status }) : missing()
  }
  const result = new Response(method === 'HEAD' ? null : asset.body, asset)
  result.headers.delete('Access-Control-Allow-Origin')
  result.headers.set('Cache-Control', asset.ok || asset.status === 304 ? cache : 'no-cache')
  if (cache === 'no-store') result.headers.delete('ETag')
  if (asset.ok) result.headers.set('Content-Type', type)
  if (path.endsWith('.html')) result.headers.set('Content-Security-Policy', csp)
  result.headers.set('Accept-Ranges', 'bytes')
  // The assets binding can return 200 despite a valid Range. Buffer only
  // this fallback path, leaving ordinary requests and native 206s streaming.
  const range = headers.get('Range')
  if (method === 'GET' && range && !headers.has('If-Range') && asset.status === 200) {
    const data = await result.arrayBuffer()
    const slice = byteRange(range, data.byteLength)
    const metadata = result.headers
    metadata.delete('Content-Length')
    metadata.delete('Content-Encoding')
    if (slice === null) {
      metadata.set('Content-Range', 'bytes */' + data.byteLength)
      return new Response(null, { status: 416, headers: metadata })
    }
    if (slice) {
      metadata.set('Content-Range', `bytes ${slice.start}-${slice.end}/${data.byteLength}`)
      return new Response(data.slice(slice.start, slice.end + 1), { status: 206, headers: metadata })
    }
    return new Response(data, { headers: metadata })
  }
  return result
}
