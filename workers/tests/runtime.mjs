import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Miniflare } from 'miniflare'

const path = fileURLToPath(new URL('../.cloudflare/output/v1/workers/', import.meta.url))
const migrations = fileURLToPath(new URL('../migrations/', import.meta.url))

// Use the actual four cf builds, including their compatibility flags, DO
// class metadata, service bindings, static asset directory and Opus binary.
// No proxy, dev registry, secrets or external provider access.
function built(name, fixtures) {
  const root = join(path, name)
  const config = JSON.parse(readFileSync(join(root, 'worker.config.json'), 'utf8'))
  const { mainModule, modules } = config.manifest
  modules[mainModule] = { type: 'esm' }
  for (const [filename, item] of Object.entries(modules)) {
    const binary = item.type === 'wasm'
    item.contents = readFileSync(join(root, 'bundle', filename), binary ? undefined : 'utf8')
  }
  config.manifest = { mainModule, modules }
  if (config.assets) {
    config.assets.directory = join(root, 'assets')
    config.assets.hasUserWorker = true
    config.env.STAGE.value = 'local'
    for (const [key, value] of Object.entries(fixtures)) config.env[key] = { type: 'text', value }
  }
  return { config, dev: { outboundService: { type: 'worker', worker: 'provider-fixture' } } }
}

export async function runtime({
  secrets = {},
  provider = 'export default { fetch() { return new Response(null, { status: 503 }) } }',
} = {}) {
  const workers = ['default', 'honor-of-naiwa-lobby', 'honor-of-naiwa-rooms-a', 'honor-of-naiwa-rooms-b'].map((name) =>
    built(name, secrets),
  )
  workers.push({
    config: {
      name: 'provider-fixture',
      compatibilityDate: '2026-12-01',
      manifest: { mainModule: 'fixture.js', modules: { 'fixture.js': { type: 'esm', contents: provider } } },
    },
  })
  const mf = new Miniflare({
    host: '127.0.0.1',
    cf: false,
    telemetry: { enabled: false },
    enableDevRegistry: false,
    workers,
  })
  try {
    const origin = (await mf.ready).origin
    const db = await mf.getD1Database('DB')
    for (const file of readdirSync(migrations)
      .filter((s) => s.endsWith('.sql'))
      .sort()) {
      const sql = readFileSync(join(migrations, file), 'utf8')
      await db.exec(sql.replace(/^--.*$/gm, '').replace(/\n/g, ' '))
    }
    const bucket = await mf.getR2Bucket('BUCKET')
    return { mf, db, bucket, origin }
  } catch (err) {
    await mf.dispose()
    throw err
  }
}
