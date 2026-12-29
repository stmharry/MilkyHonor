/* Built with its own inventory so a mixed CDN rollout cannot replace a good offline copy. */
const inventory = __INVENTORY__
const scope = self.registration.scope
const prefix = 'milky-honor/' + scope + '/'
const release = inventory.revision + '-' + inventory.fingerprint
const name = prefix + release
const modelPrefix = 'milky-honor-models/' + scope + '/'
const modelCache = modelPrefix + release
const models = new Map()
// Build paths are literal filenames relative to the registration directory.
// Append only whole, unescaped segments so a key cannot change origin or scope.
const safePath = (path) =>
  typeof path === 'string' && path.split('/').every((part) => /^[\w-][\w.-]*$/.test(part))
const networkOnly = /^(?:lan|tts|history|leaderboard|ws|health|build\.json|version\.json|sw\.js)(?:\/|$)/
const accepted = new Map()
const songs = new Map()
for (const file of inventory.assets) {
  if (!safePath(file.path)) throw Error('Invalid offline asset path')
  if (networkOnly.test(file.path)) continue
  const address = scope + file.path
  // Keep large models out of install, reuse checks and optional song carryover.
  if (file.path.startsWith('models/') || /\.glb$/i.test(file.path)) {
    if (!/^models\/showcase\/[a-z]+\.glb$/.test(file.path) || file.optional !== true)
      throw Error('Invalid offline asset path')
    models.set(address, file)
    continue
  }
  accepted.set(address, file)
  if (file.optional) songs.set(address, file)
}
// The release marker is verified during installation but always read live.
const marker = inventory.assets.find((file) => file.path === 'version.json')
const pending = new Map()
const index = scope + 'index.html'
const directory = new URL('/lan', scope).href
// A game may stay open across a deployment and import its results or room
// bundle for the first time afterwards. Window IDs belong to a single
// document, so refreshing a tab automatically stops pinning its old files.
const tabs = 'milky-honor-tabs/' + scope
const tabKey = (id) => scope + '.client/' + encodeURIComponent(id)
async function prune(activate) {
  const pins = await caches.open(tabs)
  const records = await pins.keys()
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const live = new Set(windows.map((client) => tabKey(client.id)))
  const held = new Set([name])
  const stale = new Set()
  for (const record of records) {
    const key = await (await pins.match(record))?.text()
    if (live.has(record.url)) held.add(key)
    else {
      await pins.delete(record)
      if (key) stale.add(key)
    }
  }
  // Only activation may sweep all owned caches. On ordinary navigation a
  // newer release may still be installing in an unclaimed cache.
  for (const key of activate ? await caches.keys() : stale) {
    if (key.startsWith(prefix) && !held.has(key)) await caches.delete(key)
    if (activate && key.startsWith(modelPrefix) && key !== modelCache) await caches.delete(key)
  }
}
async function pin(id) {
  const pins = await caches.open(tabs)
  const key = tabKey(id)
  if (await pins.match(key)) return
  await pins.put(key, new Response(name))
  await prune(false)
}
async function previousAsset(request, id, address) {
  const pins = await caches.open(tabs)
  const key = await (await pins.match(tabKey(id)))?.text()
  if (key && key.startsWith(prefix) && key !== name) return read(request, address, key)
  return fetch(request)
}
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
    await cache.put(scope + clip.path, new Response(slice, { headers }))
    offset += clip.bytes
  }
}
async function complete(cache) {
  const stored = new Set((await cache.keys()).map((request) => request.url))
  return [...accepted.keys()].every((url) => songs.has(url) || stored.has(url)) &&
    [...stored].every((url) => accepted.has(url))
}
async function reusable(cache) {
  if (!(await complete(cache))) return false
  // A worker-only update or a return to a previous release can have the
  // same inventory. Do not trust the keys alone for an existing cache.
  for (const [address, file] of accepted) {
    const response = await cache.match(address)
    if (!response && file.optional) continue
    if (!response) return false
    try {
      await verify(file, await response.arrayBuffer())
    } catch {
      if (file.optional) {
        await cache.delete(address)
        continue
      }
      return false
    }
  }
  return true
}

// Carry over locally available songs before retiring a previous distribution.
// Optional audio must never turn a core install into a network or quota failure.
async function carrySongs(cache, previous) {
  if (!songs.size) return
  for (const [address, file] of songs) {
    for (const cacheName of previous) {
      try {
        const response = await caches.match(address, {cacheName})
        if (!response) continue
        const bytes = await response.arrayBuffer()
        await verify(file, bytes)
        await cache.put(address, recording(bytes))
        break
      } catch {
        // A song may have been remastered or its release removed meanwhile.
      }
    }
  }
}

function fetchAsset(address, cache, signal) {
  return fetch(address + '?release=' + inventory.fingerprint, {
    mode: 'same-origin',
    credentials: 'same-origin',
    redirect: 'error',
    cache,
    signal,
  })
}
function modelResponse(bytes) {
  return new Response(bytes, { headers: {
    'Content-Type': 'model/gltf-binary',
    'Content-Length': String(bytes.byteLength),
  } })
}
let modelWrites = Promise.resolve()
function storeModel(cache, address, bytes) {
  // Downloads run in parallel. Only eviction and insertion share a queue.
  // A blocked write must not prevent the next one or a verified online view.
  modelWrites = modelWrites.then(async () => {
    const oldest = await cache.keys()
    if (!oldest.some((entry) => entry.url === address))
      while (oldest.length >= 6) await cache.delete(oldest.shift())
    await cache.put(address, modelResponse(bytes))
  }).catch(() => {})
  return modelWrites
}
async function loadModel(address) {
  const file = models.get(address)
  const cache = await caches.open(modelCache).catch(() => null)
  const saved = await cache?.match(address).catch(() => null)
  if (saved) {
    try {
      if (saved.status !== 200 || saved.redirected) throw Error('Invalid cached model')
      const bytes = await saved.arrayBuffer()
      await verify(file, bytes)
      return bytes
    } catch {
      await cache.delete(address).catch(() => {})
    }
  }
  // A disconnected device may still report online. No cached copy and no
  // network is an ordinary absence of optional detail. Keep bad responses,
  // corrupt bytes and retired client requests on the error path.
  const response = await fetchAsset(address, 'no-store').catch(() => null)
  if (!response && !saved) return
  if (response?.status !== 200 || response.redirected) throw Error('Unavailable ' + file.path)
  const bytes = await response.arrayBuffer()
  await verify(file, bytes)
  if (cache) await storeModel(cache, address, bytes)
  return bytes
}
async function readModel(address, id) {
  try {
    // A tab pinned to retired code cannot verify a new model at the same URL.
    const pin = id && await (await caches.match(tabKey(id), { cacheName: tabs }))?.text()
    if (pin && pin !== name) throw Error('Stale model request')
    if (!pending.has(address))
      pending.set(address, loadModel(address).finally(() => pending.delete(address)))
    const bytes = await pending.get(address)
    return bytes
      ? modelResponse(bytes)
      : new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
// A cache is a source of candidate bytes, never proof of their identity.
// On an update, reuse only complete responses whose decoded body matches
// this worker's manifest. A miss or a damaged local copy falls back to HTTP.
async function verifiedAsset(file, address, previous) {
  if (previous && !file.path.endsWith('.html') && file !== marker) {
    try {
      const response = await caches.match(address, { cacheName: previous })
      if (response?.status === 200) {
        const bytes = await response.clone().arrayBuffer()
        await verify(file, bytes)
        return { response, bytes }
      }
    } catch {
      // The previous release may have different bytes at the same path.
    }
  }
  const response = await fetchAsset(address, file === marker ? 'no-store' : 'reload')
  if (response.status !== 200) throw Error('Unavailable ' + file.path)
  const bytes = await response.clone().arrayBuffer()
  await verify(file, bytes)
  return { response, bytes }
}
function recording(bytes) {
  return new Response(bytes, {headers: {
    'Content-Type': 'audio/mpeg',
    'Content-Length': String(bytes.byteLength),
    'Accept-Ranges': 'bytes',
  }})
}
async function downloadSong(cache,address) {
  // WebKit probes a couple of bytes first. Do a single full fetch without the
  // Range header and verify the recording before serving even that probe.
  const signal = AbortSignal.timeout(12000)
  const request = async () => {
    const response = await fetchAsset(address, 'no-cache', signal)
    if (response.status !== 200) throw Error('Song unavailable')
    return response.arrayBuffer()
  }
  const bytes = await request().catch(async (error) => {
    // The page's online event can beat the worker's network connection.
    // Retry a transport failure once, under the original deadline. Ranges
    // share this attempt. Bad status codes and digests never trigger it.
    if (error?.name !== 'TypeError' || signal.aborted || !self.navigator.onLine) throw error
    await new Promise((resolve) => setTimeout(resolve, 180))
    if (signal.aborted || !self.navigator.onLine) throw error
    return request()
  })
  await verify(songs.get(address),bytes)
  await cache.put(address,recording(bytes)).catch(()=>{})
  return bytes
}
async function repair(cache, address) {
  if (!songs.has(address)) {
    // Fetch and verify the full asset even when the first miss is a range.
    const { response } = await verifiedAsset(accepted.get(address), address)
    await cache.put(address, response.clone()).catch(() => {})
    return response
  }
  if (!pending.has(address))
    pending.set(address, downloadSong(cache,address).finally(() => pending.delete(address)))
  // Give each overlapping range its own readable body.
  return recording(await pending.get(address))
}
function installProgress(total) {
  const { version, fingerprint } = inventory
  let last = 0, time = 0
  // Serialize client lookups to preserve order, but never make installation
  // wait on a window or on the availability of the Clients API.
  let delivery = Promise.resolve()
  return (done) => {
    const now = Date.now()
    if (done && done < total && done - last < 5 && now - time < 150) return
    last = done
    time = now
    delivery = delivery.then(async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        try {
          if (client.url.startsWith(scope))
            client.postMessage({ type: 'offline-progress', version, fingerprint, done, total })
        } catch {
          // A tab may have closed since matchAll.
        }
      }
    }).catch(() => {})
  }
}
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      // A cached script from a different release must never be installed.
      const requested = new URL(self.location.href).searchParams.get('release')
      if (requested && requested !== inventory.fingerprint) throw Error('Stale service worker')
      const clips = []
      const queue = []
      for (const file of accepted.values()) {
        if (file.optional) continue
        if (file.path.startsWith('voices/') && file.path.endsWith('.mp3')) clips.push(file)
        else queue.push(file)
      }
      if (marker) queue.push(marker)
      if (clips.length && !queue.some((file) => file.path === bank)) throw Error('Missing voice bank')
      // Count the bank once, after all of its clips are verified and stored.
      const total = queue.length
      const progress = installProgress(total)
      let done = 0
      progress(0)
      // A failed install can leave part of this revision behind. Replacing
      // those records in place can lose other entries on a WebKit retry.
      // A verified release already in use by a tab must remain untouched.
      if (await caches.has(name)) {
        if (await reusable(await caches.open(name))) {
          progress(total)
          return self.skipWaiting()
        }
        await caches.delete(name)
      }
      const previous = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== name).reverse()
      const cache = await caches.open(name)
      async function preload() {
        while (queue.length) {
          const file = queue.shift()
          const address = scope + file.path
          const { response, bytes } = await verifiedAsset(file, address, previous[0])
          if (file.path === bank) await unpackVoices(cache, bytes, clips)
          if (file !== marker) await cache.put(address, response)
          if (++done < total) progress(done)
        }
      }
      // Drain the in-flight writes before deleting an unpublished cache.
      // Never claim a client until the full inventory is actually present.
      try {
        const results = await Promise.allSettled(
          Array.from({ length: 4 }, () =>
            preload().catch((error) => {
              queue.length = 0
              throw error
            }),
          ),
        )
        const failure = results.find((r) => r.status === 'rejected')
        if (failure) throw failure.reason
        if (!(await complete(cache))) throw Error('Incomplete offline cache')
        await carrySongs(cache, previous).catch(()=>{})
      } catch (error) {
        await caches.delete(name)
        throw error
      }
      progress(total)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await prune(true)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('message', (e) => {
  // The first menu can finish its GET before this worker controls it.
  // Recheck those bytes against our own inventory even on a trusted origin.
  if (e.data?.type === 'sculpt' && models.has(e.data.url) && e.source?.id) {
    const { url, bytes } = e.data
    const file = models.get(url)
    if (bytes instanceof ArrayBuffer && bytes.byteLength === file.bytes)
      e.waitUntil(verify(file, bytes)
        .then(() => caches.open(modelCache))
        .then((cache) => storeModel(cache, url, bytes)).catch(() => {}))
  }
  // Playback can precede the first install on a slow connection.
  if (e.data?.type === 'heard' && songs.has(e.data.url) && e.source?.id) {
    const {url,bytes} = e.data
    if (bytes instanceof ArrayBuffer && bytes.byteLength === songs.get(url).bytes)
      e.waitUntil(verify(songs.get(url),bytes)
        .then(()=>caches.open(name))
        .then(cache=>cache.put(url,recording(bytes))).catch(()=>{}))
  }
  if (
    e.data?.type === 'using' &&
    e.data.version === inventory.version &&
    (!e.data.fingerprint || e.data.fingerprint === inventory.fingerprint) &&
    accepted.has(e.data.entry) &&
    e.source?.id
  )
    e.waitUntil(pin(e.source.id))
  if (e.data === 'version')
    e.source?.postMessage({
      type: 'offline',
      version: inventory.version,
      revision: inventory.revision,
      fingerprint: inventory.fingerprint,
      activated: self.registration.active?.state === 'activated',
    })
})
async function read(request, address, previous) {
  let saved
  if (previous) saved = await caches.match(address, {cacheName:previous})
  else {
    const cache = await caches.open(name)
    saved = await cache.match(address)
    // Preserve the browser's navigation URL, query and redirect handling on a miss.
    if (!saved && request.mode !== 'navigate' && accepted.has(address)) {
      try {
        saved = await repair(cache, address)
      } catch {
        return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})
      }
    }
  }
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
  const address = request.url.split(/[?#]/, 1)[0]
  if (address === scope || address === index) event.respondWith(read(request, index))
  else if (address === directory || address === scope + 'build.json' || address === scope + 'version.json') {
    // Captive portals and offline browser contexts can still report online.
    // Never serve stale availability or a cached list of private room codes.
    event.respondWith(fetch(request).catch(() => new Response(null, { status: 204 })))
  } else if (models.has(request.url)) event.respondWith(readModel(request.url, event.clientId))
  else if (accepted.has(address)) event.respondWith(read(request, address))
  else if (event.clientId) {
    const path = address.slice(scope.length)
    if (/^(assets|art|audio|portraits|voices|fonts)\//.test(path) && safePath(path))
      event.respondWith(previousAsset(request, event.clientId, address))
  }
})
