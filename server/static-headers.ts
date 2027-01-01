export const csp = "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://lh3.googleusercontent.com; connect-src 'self' http: https: ws: wss:"
export const permissions = 'camera=(), microphone=(), geolocation=(), payment=()'
export const hsts = 'max-age=31536000; includeSubDomains'
export const privacyCsp = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; script-src https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com"

export function responseHeaders(set: (name: string, value: string) => void) {
  set('X-Content-Type-Options', 'nosniff')
  set('Referrer-Policy', 'no-referrer')
  set('X-Frame-Options', 'DENY')
}

const mime = new Map(
  Object.entries({
    '.txt': 'text/plain; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.glb': 'model/gltf-binary',
    '.mp3': 'audio/mpeg',
    '.bin': 'application/octet-stream',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.wasm': 'application/wasm',
  }),
)

export function staticType(path: string) {
  const extension = path.slice(path.lastIndexOf('.'))
  const type = mime.get(extension)
  if (
    !type ||
    (extension === '.glb' && !/^\/models\/showcase\/[a-z]+\.glb$/.test(path)) ||
    !path.startsWith('/') ||
    /[\\\0]/.test(path) ||
    path
      .slice(1)
      .split('/')
      .some((part) => !part || part.startsWith('.'))
  ) {
    return undefined
  }
  return type
}

export function staticCache(path: string) {
  if (path === '/build.json' || path === '/version.json') return 'no-store'
  const immutable = /^\/assets\/[^/]+-[\w-]{8,}\.\w+$/.test(path)
  return immutable ? 'public, max-age=31536000, immutable' : 'no-cache'
}

// One range, including the suffix and open-ended forms used by phone media clients.
export function byteRange(header: string, size: number) {
  const parts = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!parts || !(parts[1] || parts[2])) return
  const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]))
  const end = parts[1] && parts[2] ? Math.min(size - 1, Number(parts[2])) : size - 1
  return start > end ? null : { start, end }
}
