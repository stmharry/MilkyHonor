import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import type { LadderRow } from '../src/progression.ts'
import type { LadderOptions } from '../src/ui/queue-contract.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { mountLadder }: typeof import('../src/ui/ladder.ts') = require('../src/ui/ladder.ts')
delete require.extensions['.css']

const first: LadderRow = { position: 1, name: 'Lily', avatar: 'frog', stars: 17, wins: 2, losses: 1, mvps: 2 }

function mount(load: LadderOptions['load'], lang: LadderOptions['lang'] = 'en') {
  const retry = { onclick: undefined as (() => Promise<void>) | undefined }
  const view = {
    innerHTML: '',
    removed: false,
    querySelector: () => retry,
    remove() {
      this.removed = true
    },
  }
  const host = {
    ownerDocument: { createElement: () => view },
    replaceChildren(child: unknown) {
      assert.equal(child, view)
    },
  }
  const dispose = mountLadder(host as unknown as HTMLElement, {
    lang,
    load,
    portrait: (hero) => `./${hero}.webp?x="a"&y=2`,
  })
  return { view, retry, dispose }
}

test('season standings keep the top 50 in server order and show the player beyond the cutoff', async () => {
  const top = Array.from({ length: 51 }, (_, i) => ({ ...first, position: i + 1, name: 'P' + (i + 1) }))
  const me = { ...first, position: 82, name: "O'Neil", avatar: 'soy' as const, stars: 32 }
  const { view } = mount(async () => ({ season: 1, top, me }))
  assert.match(view.innerHTML, /Loading leaderboard/)
  await Promise.resolve()
  const html = view.innerHTML
  assert.match(html, /Season 1 · Top 50/)
  assert.match(html, /Your rank <b>#82/)
  assert.match(html, /P1<.*P2<.*P50</s)
  assert.doesNotMatch(html, /P51/)
  assert.match(html, /Platinum <b>2★/)
  assert.match(html, /<td>66.7%<\/td><td>2<\/td>/)
  assert.match(html, /<tfoot>.*O&#39;Neil.*Supreme King <b>2★/s)
  assert.match(html, /src="\.\/soy.webp\?x=&quot;a&quot;&amp;y=2"/)
})

test('only the caller’s position is marked, even with duplicate names or unsafe input', async () => {
  const unsafe = ['private@example.org', '<img src=x>', 'ABC\u202eDEF']
  const top = [
    first,
    { ...first, position: 2 },
    ...unsafe.map((name, i) => ({ ...first, name, position: i + 3 })),
  ]
  const { view } = mount(async () => ({ season: 1, top, me: top[1] }))
  await Promise.resolve()
  assert.equal(view.innerHTML.match(/aria-current="true"/g)?.length, 1)
  assert.match(view.innerHTML, /aria-current="true">\s*<td>.*data-place="2"/)
  assert.doesNotMatch(view.innerHTML, /<tfoot>|private|src=x|ABC/)
})

test('empty and unranked messages follow the selected locale', async () => {
  for (const [lang, message, rank] of [
    ['tw', '本賽季還沒有人上榜', '尚未上榜'],
    ['en', 'No ranked games yet this season', 'Unranked'],
    ['cn', '本赛季还没有人上榜', '尚未上榜'],
  ] as const) {
    const { view } = mount(async () => ({ season: 1, top: [] }), lang)
    await Promise.resolve()
    assert.ok(view.innerHTML.includes(message))
    assert.ok(view.innerHTML.includes(rank))
  }
})

test('load failures offer a retry without leaking errors, and disposal ignores a late reply', async () => {
  let attempts = 0
  const { view, retry } = mount(async () => {
    if (!attempts++) throw new Error('internal')
    return { season: 1, top: [first] }
  })
  await Promise.resolve()
  assert.match(view.innerHTML, /Retry/)
  assert.doesNotMatch(view.innerHTML, /internal/)
  await retry.onclick!()
  assert.match(view.innerHTML, /Lily/)

  const tab = mount(async () => ({ season: 1, top: [first] }))
  tab.dispose()
  assert.ok(tab.view.removed)
  await Promise.resolve()
  assert.doesNotMatch(tab.view.innerHTML, /Lily/)
})
