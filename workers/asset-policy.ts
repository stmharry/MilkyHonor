import { hsts, permissions, responseHeaders, staticCache, staticType } from '../server/static-headers.ts'

// The entry documents need their CSP, release markers bypass validators, and
// the voice bank needs Worker range handling even on an uncached first read.
export const workerRoutes = [
  '/',
  '/index.html',
  '/play.html',
  '/sw.js',
  '/version.json',
  '/build.json',
  '/manifest.webmanifest',
  '/privacy',
  '/lan',
  '/health',
  '/ws',
  '/tts',
  '/tts/*',
  '/auth/*',
  '/api/*',
  '/history',
  '/leaderboard',
  '/voices/*',
]

export function securityHeaders(set: (key: string, value: string) => void) {
  responseHeaders(set)
  set('Permissions-Policy', permissions)
  set('Strict-Transport-Security', hsts)
}

// The Workers asset router combines headers from every matching rule. Give
// each file exactly one cache rule, including the unversioned PCM worklet.
export function assetHeaders(build: { assets: { path: string }[] }) {
  const lines = ['/*', '  ! Access-Control-Allow-Origin']
  securityHeaders((key, value) => lines.push('  ' + key + ': ' + value))
  const rules = new Map<string, string>()
  for (const { path } of build.assets) {
    const url = '/' + path
    if (workerRoutes.includes(url) || url.startsWith('/voices/')) continue
    const type = staticType(url)
    if (!type || !/^[\w./-]+$/.test(path)) throw Error('Invalid public asset ' + path)
    // Suffix rules cover directories that mix audio with metadata and fonts with licenses.
    const rule = url.replace(/^\/(art|portraits|models|audio|fonts)\/.+(\.\w+)$/, '/$1/*$2')
    const value = '  Cache-Control: ' + staticCache(url) + '\n  Content-Type: ' + type
    if (rules.has(rule) && rules.get(rule) !== value) throw Error('Conflicting asset policies for ' + rule)
    rules.set(rule, value)
  }
  if (rules.size + 1 > 100) throw Error('Too many Cloudflare header rules')
  for (const [rule, headers] of rules) lines.push(rule, headers)
  return lines.join('\n') + '\n'
}
