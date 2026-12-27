import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, readdirSync, lstatSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { CURATED_VOICE_HEROES, VOICE_CUES, voiceURLs } from '../src/art/voices.ts'
import { endings, trackNames } from '../src/view/music.ts'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const hash = (file) =>
  createHash('sha256')
    .update(readFileSync('dist/' + file))
    .digest('hex')
const remotes = git('remote', 'get-url', '--push', '--all', 'origin').split('\n')
if (
  remotes.length !== 1 ||
  !/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)stmharry\/MilkyHonor(?:\.git)?$/.test(
    remotes[0],
  )
)
  throw Error('Unexpected deployment destination')
if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain'))
  throw Error('Release requires committed main')
const main = git('rev-parse', 'HEAD')
const { version } = JSON.parse(readFileSync('package.json'))
const build = JSON.parse(readFileSync('dist/build.json'))
if (version !== build.version || build.revision !== main || hash('sw.js') !== build.worker)
  throw Error('Run npm run build from the release commit')
const expectedAudio = new Set([
  'audio/sfx-sprite.mp3',
  'audio/sprite-manifest.json',
  ...[...Object.keys(trackNames), ...endings].map((name) => 'audio/' + name + '.mp3'),
  ...CURATED_VOICE_HEROES.flatMap((hero) => VOICE_CUES.flatMap((cue) => voiceURLs(hero, cue).map((url) => url.slice(2)))),
])
const allowed = new Set([
  '.nojekyll',
  'index.html',
  'play.html',
  'build.json',
  'version.json',
  'sw.js',
  'icon.svg',
  'manifest.webmanifest',
  'voices/bank.bin',
  'maskable-512.png',
  'app-192.png',
  'app-512.png',
])
for (const { path, sha256 } of build.assets) {
  if (
    !allowed.has(path) &&
    !expectedAudio.delete(path) &&
    !/^(assets\/[\w.-]+\.(?:css|js)|art\/(?:cloudrise|duel|classic|aram)\.webp|portraits\/[a-z]+\.webp|fonts\/[\w-]+\.(?:woff2|txt))$/.test(
      path,
    )
  )
    throw Error('Unexpected asset ' + path)
  if (hash(path) !== sha256) throw Error('Rebuild changed asset ' + path)
  allowed.add(path)
}
if (expectedAudio.size) throw Error('Missing audio ' + [...expectedAudio].join(', '))
for (const path of readdirSync('dist', { recursive: true })) {
  const stat = lstatSync('dist/' + path)
  if (stat.isSymbolicLink() || (!stat.isDirectory() && !allowed.has(path)))
    throw Error('Unexpected build entry ' + path)
}
const tag = 'v' + version
const remote = git('ls-remote', 'origin', 'refs/heads/main', 'refs/heads/gh-pages', 'refs/tags/' + tag)
if (!remote.includes(main + '\trefs/heads/main')) throw Error('Push main first')
if (remote.includes('refs/tags/' + tag)) throw Error('Already released ' + version)
const pages = remote
  .split('\n')
  .find((l) => l.endsWith('refs/heads/gh-pages'))
  ?.split('\t')[0]
if (pages) git('fetch', '--quiet', 'origin', 'gh-pages')
if (git('tag', '-l', tag) && git('rev-list', '-n', '1', tag) !== main)
  throw Error('Existing local tag for another commit')
const scratch = mkdtempSync(join(tmpdir(), 'milky-honor-release-'))
try {
  const env = {
    ...process.env,
    GIT_DIR: resolve(git('rev-parse', '--git-dir')),
    GIT_INDEX_FILE: join(scratch, 'index'),
    GIT_WORK_TREE: resolve('dist'),
  }
  const stage = (...args) => execFileSync('git', args, { encoding: 'utf8', env, cwd: resolve('dist') }).trim()
  stage('read-tree', '--empty')
  stage('add', '--all', '--force', '.')
  const commit = git(
    'commit-tree',
    stage('write-tree'),
    ...(pages ? ['-p', pages] : []),
    '-m',
    'Publish 奶蛙榮耀 ' + tag + ' · ' + main.slice(0, 10),
  )
  if (!git('tag', '-l', tag)) git('tag', '-a', tag, main, '-m', '奶蛙榮耀 ' + tag)
  git('push', '--atomic', 'origin', commit + ':refs/heads/gh-pages', 'refs/tags/' + tag)
  console.log('Published', tag, 'on gh-pages', commit, 'from main', main)
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
