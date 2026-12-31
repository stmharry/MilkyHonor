import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { check, hash, MigrationError } from './backup.mjs'

const database = '1be9bde9-a247-4553-90e0-07934d72035f'
const bucket = 'milky-assets'

// cf 1.4's D1 --body/--batch accept literal command line values. Limit the
// CLI to target discovery and send private bound parameters via HTTPS only.
function confirmDatabase(id, token) {
  const root = mkdtempSync(join(tmpdir(), 'milky-cf-'))
  const cli = resolve(import.meta.dirname, '../../node_modules/.bin/cf')
  const run = args => execFileSync(cli, args, {
    cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 30_000,
    env: { HOME: root, XDG_CONFIG_HOME: root, PATH: process.env.PATH, CI: '1',
      CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: token },
  })
  try {
    check(run(['--version']).trim() === '1.4.0')
    const result = JSON.parse(run(['d1', 'get', database]))
    check(result.uuid === database && result.name === 'milky-db')
  } catch {
    throw new MigrationError('cf 1.4.0 staging database check failed')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const hmac = (key, value) => createHmac('sha256', key).update(value).digest()

// R2's S3 API provides atomic If-None-Match create. Sign only these two
// methods on a fixed bucket, with validated ASCII keys and no query or URL
// credentials. Scope the operator's S3 key to milky-assets.
export function assets(id, env, request = fetch) {
  async function send(key, body) {
    check(/^(?:matches\/[0-9a-f]{32}\.json|tts\/[0-9a-f]{64}\.(?:mp3|opus))$/.test(key))
    const { R2_ACCESS_KEY_ID: access, R2_SECRET_ACCESS_KEY: secret, R2_SESSION_TOKEN: session } = env
    check(access && secret, 'Missing R2 credentials')
    const method = body ? 'PUT' : 'GET'
    const host = id + '.r2.cloudflarestorage.com'
    const path = '/' + bucket + '/' + key
    const time = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')
    const day = time.slice(0, 8)
    const scope = day + '/auto/s3/aws4_request'
    const headers = { host, 'x-amz-date': time, 'x-amz-content-sha256': hash(body ?? '') }
    if (session) headers['x-amz-security-token'] = session
    if (body) {
      headers['if-none-match'] = '*'
      headers['content-type'] = key.endsWith('.json') ? 'application/json' :
        key.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream'
    }
    const fields = Object.keys(headers).sort()
    const names = fields.join(';')
    const canonical = [method, path, '', fields.map(k => k + ':' + headers[k] + '\n').join(''),
      names, headers['x-amz-content-sha256']].join('\n')
    const sign = [day, 'auto', 's3', 'aws4_request'].reduce(hmac, 'AWS4' + secret)
    const signature = hmac(sign, ['AWS4-HMAC-SHA256', time, scope, hash(canonical)].join('\n')).toString('hex')
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${access}/${scope}, SignedHeaders=${names}, Signature=${signature}`
    return request('https://' + host + path, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(30_000) })
  }
  return {
    async get(key) {
      const result = await send(key)
      if (result.status === 404) return
      check(result.status === 200 && Number(result.headers.get('content-length')) <= 2_000_000, 'R2 read failed')
      return Buffer.from(await result.arrayBuffer())
    },
    async create(key, bytes) {
      const result = await send(key, bytes)
      check(result.ok || result.status === 412, 'R2 create failed')
      return result.ok
    },
  }
}

export function staging() {
  const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: token } = process.env
  check(/^[a-f0-9]{32}$/.test(id) && token, 'Missing Cloudflare credentials')
  confirmDatabase(id, token)
  const url = `https://api.cloudflare.com/client/v4/accounts/${id}/d1/database/${database}/query`
  const db = {
    async batch(batch) {
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify({ batch }),
      })
      check(response.ok, 'D1 request failed')
      const { success, result } = await response.json()
      check(success && Array.isArray(result) && result.length === batch.length &&
        result.every(row => row.success && Array.isArray(row.results)), 'D1 batch failed')
      return result.map(row => row.results)
    },
  }
  return { db, bucket: assets(id, process.env) }
}
