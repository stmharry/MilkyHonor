/* Built with its own inventory so a mixed CDN rollout cannot replace a good offline copy. */
const inventory = __INVENTORY__
const scope = self.registration.scope
const prefix = 'milky-honor/' + scope + '/'
const name = prefix + inventory.revision + '-' + inventory.fingerprint
const target = (path) => new URL(path, scope).href
const accepted = new Set(inventory.assets.map((e) => target(e.path)))
const songs = new Map(inventory.assets.filter((a) => a.optional).map((a) => [target(a.path), a]))
const pending = new Map()
const index = target('index.html')
const directory = target('/lan')
// A game may stay open across a deployment and import its results or room
// bundle for the first time afterwards. Window IDs belong to a single
// document, so refreshing a tab automatically stops pinning its old files.
const tabs = 'milky-honor-tabs/' + scope
const tabKey = (id) => target('.client/' + encodeURIComponent(id))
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
  for (const key of activate ? await caches.keys() : stale)
    if (key.startsWith(prefix) && !held.has(key)) await caches.delete(key)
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
    await cache.put(target(clip.path), new Response(slice, { headers }))
    offset += clip.bytes
  }
}
async function complete(cache) {
  const stored = new Set((await cache.keys()).map((request) => request.url))
  return [...accepted].every((url) => songs.has(url) || stored.has(url)) &&
    [...stored].every((url) => accepted.has(url))
}
async function reusable(cache) {
  if (!(await complete(cache))) return false
  // A worker-only update or a return to a previous release can have the
  // same inventory. Do not trust the keys alone for an existing cache.
  for (const file of inventory.assets) {
    const response = await cache.match(target(file.path))
    if (!response && file.optional) continue
    if (!response) return false
    try {
      await verify(file, await response.arrayBuffer())
    } catch {
      if (file.optional) {
        await cache.delete(target(file.path))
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

// A cache is a source of candidate bytes, never proof of their identity.
// On an update, reuse only complete responses whose decoded body matches
// this worker's manifest. A miss or a damaged local copy falls back to HTTP.
async function verifiedAsset(file, address, previous) {
  if (previous && !file.path.endsWith('.html') && file.path !== 'version.json') {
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
  const response = await fetch(address + '?release=' + inventory.fingerprint, {
    cache: 'reload',
    credentials: 'same-origin',
  })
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
    const response = await fetch(address + '?release=' + inventory.fingerprint, {
      credentials: 'same-origin', cache: 'no-cache', signal,
    })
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
async function song(address) {
  const cache = await caches.open(name)
  const stored = await cache.match(address)
  if (stored) return stored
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
      for (const file of inventory.assets) {
        if (file.optional) continue
        if (file.path.startsWith('voices/') && file.path.endsWith('.mp3')) clips.push(file)
        else queue.push(file)
      }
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
          const address = target(file.path)
          const { response, bytes } = await verifiedAsset(file, address, previous[0])
          if (file.path === bank) await unpackVoices(cache, bytes, clips)
          await cache.put(address, response)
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
  else if (songs.has(address)) {
    try {
      saved = await song(address)
    } catch {
      return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})
    }
  } else saved = await (await caches.open(name)).match(address)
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
  else if (address === directory || address === target('build.json') || address === target('version.json')) {
    // Captive portals and offline browser contexts can still report online.
    // Never serve stale availability or a cached list of private room codes.
    event.respondWith(fetch(request).catch(() => new Response(null, { status: 204 })))
  } else if (accepted.has(address)) event.respondWith(read(request, address))
  else if (event.clientId && /^(assets|art|audio|portraits|voices|fonts)\//.test(address.slice(scope.length)))
    event.respondWith(previousAsset(request, event.clientId, address))
})
