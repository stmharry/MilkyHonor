/* Built with its own inventory so a mixed CDN rollout cannot replace a good offline copy. */
const inventory = __INVENTORY__
const scope = self.registration.scope
const prefix = 'milky-honor/' + scope + '/'
const name = prefix + inventory.revision + '-' + inventory.fingerprint
const target = (path) => new URL(path, scope).href
const accepted = new Set(inventory.assets.map((e) => target(e.path)))
const index = target('index.html')
const bank = 'voices/bank.bin'
async function verify(file, bytes) {
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  if (bytes.byteLength !== file.bytes || digest !== file.sha256)
    throw Error('Incomplete deployment ' + file.path)
}
async function unpackVoices(cache, bytes, clips) {
  if (clips.reduce((n, clip) => n + clip.bytes, 0) !== bytes.byteLength)
    throw Error('Unexpected voice bank length')
  let offset = 0
  for (const clip of clips) {
    const slice = new Uint8Array(bytes, offset, clip.bytes)
    await verify(clip, slice)
    const headers = {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(clip.bytes),
      'Accept-Ranges': 'bytes',
    }
    await cache.put(target(clip.path), new Response(slice, { headers }))
    offset += clip.bytes
  }
}
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      // A cached script from a different release must never be installed.
      const requested = new URL(self.location.href).searchParams.get('release')
      if (requested && requested !== inventory.fingerprint) throw Error('Stale service worker')
      const cache = await caches.open(name)
      const clips = []
      const queue = []
      for (const file of inventory.assets) {
        if (file.path.startsWith('voices/') && file.path.endsWith('.mp3')) clips.push(file)
        else queue.push(file)
      }
      if (clips.length && !queue.some((file) => file.path === bank)) throw Error('Missing voice bank')
      async function preload() {
        while (queue.length) {
          const file = queue.shift()
          const address = target(file.path)
          const response = await fetch(address + '?release=' + inventory.fingerprint, {
            cache: 'reload',
            credentials: 'same-origin',
          })
          if (!response.ok) throw Error('Unavailable ' + file.path)
          const bytes = await response.clone().arrayBuffer()
          await verify(file, bytes)
          if (file.path === bank) await unpackVoices(cache, bytes, clips)
          await cache.put(address, response)
        }
      }
      await Promise.all([preload(), preload(), preload(), preload()])
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== name) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('message', (e) => {
  if (e.data === 'version')
    e.source?.postMessage({ type: 'offline', version: inventory.version, revision: inventory.revision })
})
async function read(request, address) {
  const saved = await (await caches.open(name)).match(address)
  if (!saved) return fetch(request)
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '')
  if (!range || (!range[1] && !range[2])) return saved
  const bytes = await saved.arrayBuffer(),
    length = bytes.byteLength
  const first = range[1] ? +range[1] : Math.max(0, length - Number(range[2]))
  const last = range[1] && range[2] ? Math.min(length - 1, +range[2]) : length - 1
  const headers = new Headers({ 'Content-Type': saved.headers.get('Content-Type'), 'Accept-Ranges': 'bytes' })
  if (first > last) {
    headers.set('Content-Range', 'bytes */' + length)
    return new Response(null, { status: 416, headers })
  }
  headers.set('Content-Range', 'bytes ' + first + '-' + last + '/' + length)
  headers.set('Content-Length', String(last - first + 1))
  return new Response(bytes.slice(first, last + 1), { status: 206, headers })
}
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  const address = request.url.split('?')[0]
  if (address === scope || address === index) event.respondWith(read(request, index))
  else if (address === target('build.json')) {
    // Captive portals and offline browser contexts can still report online.
    // Metadata is optional and never served from the old release's inventory.
    event.respondWith(fetch(request).catch(() => new Response(null, { status: 204 })))
  } else if (accepted.has(address)) event.respondWith(read(request, address))
})
