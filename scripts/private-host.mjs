// Run the real image entrypoint with a temporary mount and no network or keys.
// Reuse a local copy of the runtime base. This check never contacts a registry.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const dockerfile = readFileSync('Dockerfile', 'utf8')
const [, image] = dockerfile.match(/^FROM (\S+) AS runtime$/m)
const entrypoint = JSON.parse(dockerfile.match(/^ENTRYPOINT (.+)$/m)[1])
assert.equal(entrypoint[0], 'sh')
const check = `
  const assert = require('node:assert/strict')
  const fs = require('node:fs')
  const user = fs.readFileSync('/etc/passwd', 'utf8').split('\\n').find(s => s.startsWith('node:')).split(':')
  assert.equal(process.getuid(), Number(user[2]))
  assert.equal(process.getgid(), Number(user[3]))
  assert.notEqual(process.getuid(), 0)
  const root = fs.statSync('/data')
  assert.equal(root.uid, process.getuid())
  assert.equal(root.gid, process.getgid())
  assert.equal(root.mode & 0o777, 0o700)
  const status = fs.readFileSync('/proc/self/status', 'utf8')
  for (const key of ['CapInh', 'CapEff', 'CapPrm', 'CapBnd', 'CapAmb'])
    assert.match(status, new RegExp('^' + key + ':\\\\s+0+$', 'm'))
  assert.match(status, /^NoNewPrivs:\\s+1$/m)
  assert.match(status, /^Groups:[ \\t]*$/m)
  fs.mkdirSync('/data/tts')
  fs.writeFileSync('/data/tts/temp', 'fixture')
  fs.renameSync('/data/tts/temp', '/data/tts/take.mp3')
  assert.equal(fs.statSync('/data/tts').mode & 0o777, 0o700)
  assert.equal(fs.statSync('/data/tts/take.mp3').mode & 0o777, 0o600)
  console.log('Host entrypoint passed for UID', process.getuid(), 'with no capabilities and private writable storage')
`
execFileSync('docker', [
  'run', '--rm', '--network=none', '--pull=never', '--cpus=1', '--memory=128m',
  '--tmpfs=/data:rw,nosuid,nodev,noexec,size=8m,mode=0755',
  '--entrypoint', entrypoint[0], image, ...entrypoint.slice(1), 'node', '-e', check,
], { stdio: 'inherit', timeout: 25_000 })
