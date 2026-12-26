import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { Soundtrack, playlists, trackNames } from '../src/view/music.ts'

class Media {
  paused = true
  loop = true
  volume = 1
  preload = 'auto'
  ended = false
  error = false
  blocked = false
  urls: string[] = []
  onplaying?: () => void
  onended?: () => void
  onpause?: () => void
  onerror?: () => void
  getAttribute(name: string) {
    return name === 'src' ? this.urls.at(-1) : undefined
  }
  set src(url: string) {
    this.urls.push(url)
    this.ended = this.error = false
  }
  pause() {
    if (this.paused) return
    this.paused = true
    this.onpause?.()
  }
  async play() {
    if (this.blocked) throw Error('User gesture required')
    this.paused = false
    this.onplaying?.()
  }
  end() {
    this.ended = this.paused = true
    this.onended?.()
  }
  fail() {
    this.error = this.paused = true
    this.onerror?.()
  }
}
const fixture = () => {
  const media = new Media()
  const player = new Soundtrack(media as unknown as HTMLAudioElement)
  return { media, player }
}
test('all seven playlist entries resolve to local MP3s, with six compact stereo original/remix masters', () => {
  assert.deepEqual(playlists.lobby, [
    'milky-rollcall',
    'milky-lofi',
    'milky-jazz',
    'milky-chiptune',
    'milky-guofeng',
    'milky-edm',
  ])
  assert.deepEqual(playlists.battle, [
    'milky-guofeng',
    'milky-edm',
    'across-the-tea-gardens',
    'milky-chiptune',
  ])
  const catalog = new Set([...playlists.lobby, ...playlists.battle])
  assert.deepEqual([...catalog].sort(), Object.keys(trackNames).sort())
  for (const id of catalog) {
    assert(trackNames[id].length === 3 && trackNames[id].every(Boolean))
    const data = readFileSync('public/audio/' + id + '.mp3')
    if (!id.startsWith('milky-')) continue
    assert(data.length >= 350000 && data.length <= 650000)
    let pos = 0,
      seconds = 0
    while (pos < data.length) {
      assert.equal(data[pos], 255)
      assert.equal(data[pos + 1] & 254, 250)
      assert.equal(data[pos + 2] >>> 4, 8, id + ' at ' + pos)
      assert(data[pos + 3] >> 6 < 3, id)
      const rate = [44100, 48000, 32000][(data[pos + 2] >> 2) & 3]
      seconds += 1152 / rate
      pos += Math.floor((144 * 112000) / rate) + ((data[pos + 2] >> 1) & 1)
    }
    assert.equal(pos, data.length)
    assert(seconds >= 30 && seconds <= 60)
  }
})
test('first unlock plays roll call, same mode stays put, each mode rotates independently across matches', () => {
  const { media, player } = fixture()
  player.sync(0)
  player.select(false)
  assert.equal(media.urls.length, 0)
  assert.equal(media.preload, 'none')
  assert(!media.loop)
  player.sync(0.21)
  assert.deepEqual(player.current, { id: 'milky-rollcall', position: 1, count: 6, playing: true })
  player.select(false)
  player.sync(0.25)
  assert.equal(media.urls.length, 1)
  assert.equal(media.volume, 0.25)
  media.end()
  media.onended?.()
  assert.equal(player.current.id, 'milky-lofi')
  player.select(true)
  assert.equal(player.current.id, 'milky-guofeng')
  player.select(false)
  assert.equal(player.current.id, 'milky-jazz')
  player.select(true)
  assert.equal(player.current.id, 'milky-edm')
  media.end()
  assert.equal(player.current.id, 'across-the-tea-gardens')
  assert(media.volume > 0.38 && media.volume < 0.4)
  for (const id of ['milky-chiptune', ...playlists.battle]) {
    media.end()
    assert.equal(player.current.id, id)
    assert.equal(media.urls.at(-1), './audio/' + id + '.mp3')
  }
})
test('mute, hidden and skipped tracks do not force a restart, observer disconnects when Settings closes', () => {
  const { media, player } = fixture()
  const heard: string[] = []
  const close = player.observe(() => heard.push(player.current.id))
  player.sync(0.5)
  player.sync(0)
  player.sync(0.5)
  assert.equal(media.urls.length, 1)
  player.sync(0)
  player.next()
  assert(media.paused)
  assert.equal(heard.at(-1), 'milky-lofi')
  close()
  player.select(true)
  player.select(false)
  player.sync(0.5)
  assert.equal(player.current.id, 'milky-lofi')
  player.next()
  assert.equal(player.current.id, 'milky-jazz')
  assert.equal(heard.at(-1), 'milky-lofi')
})
test('a shared song can cross playlists seamlessly, a rejected unlock retries on the same element', async () => {
  const { media, player } = fixture()
  media.blocked = true
  player.sync(0.5)
  await Promise.resolve()
  assert(!player.current.playing)
  media.blocked = false
  player.sync(0.5)
  assert(player.current.playing)
  assert.equal(media.urls.length, 1)
  for (let i = 0; i < 4; i++) player.next()
  const loads = media.urls.length
  player.select(true)
  assert.equal(media.urls.length, loads)
  assert.equal(player.current.count, 4)
  player.select(false)
  assert.equal(player.current.id, 'milky-edm')
})
test('broken sources skip up to one rotation, then stop until explicit retry', () => {
  const { media, player } = fixture()
  player.sync(0.4)
  for (let i = 0; i < 12; i++) media.fail()
  assert.equal(media.urls.length, playlists.lobby.length)
  player.sync(0.5)
  assert.equal(media.urls.length, playlists.lobby.length)
  player.retry()
  assert.equal(media.urls.length, playlists.lobby.length + 1)
  player.sync(0)
  media.fail()
  assert.equal(media.urls.length, playlists.lobby.length + 1)
  player.sync(0.5)
  assert.equal(media.urls.length, playlists.lobby.length + 2)
  assert(player.current.playing)
})
