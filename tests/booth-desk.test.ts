import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { onAir } from '../src/broadcast/desk-lines.ts'
import type { BoothStyle, Callout } from '../src/broadcast/types.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const {
  bindStyle,
  readBoothStyle,
  stylePicker,
}: typeof import('../src/broadcast/desk.ts') = require('../src/broadcast/desk.ts')
delete require.extensions['.css']

test('desk and live style menus share the localized game picker and selection', () => {
  const labels = {
    tw: ['自動', '均衡主播', '戰術分析', '冷面吐槽', '說書戲劇'],
    en: ['Auto', 'Balanced', 'Analyst', 'Deadpan', 'Storyteller'],
    cn: ['自动', '均衡主播', '战术分析', '冷面吐槽', '说书戏剧'],
  }
  for (const lang of ['tw', 'en', 'cn'] as const) {
    for (const attr of ['data-cast-style', 'data-bc-style'] as const) {
      const picker = stylePicker(lang, attr, 'analyst')
      assert.match(picker, /class="game-picker".*role="combobox"/)
      assert.ok(picker.includes(attr))
      assert.equal(picker.match(/role="option"/g)?.length, 5)
      assert.equal(picker.match(/aria-selected="true"/g)?.length, 1)
      assert.match(picker, /value="analyst"\s+aria-selected="true"/)
      for (const text of labels[lang]) assert.ok(picker.includes('>' + text + '<'))
    }
  }
})

test('style survives a new desk, rejects invalid values and works without storage', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  })
  assert.equal(readBoothStyle(), 'auto')
  const button = {} as HTMLButtonElement
  const received: BoothStyle[] = []
  bindStyle(button, (style) => received.push(style))
  const select = (value: string) => {
    button.value = value
    button.onchange!(new Event('change'))
  }
  for (const style of ['auto', 'balanced', 'analyst', 'deadpan', 'storyteller']) {
    select(style)
    assert.equal(received.at(-1), style)
    assert.equal(readBoothStyle(), style)
  }
  const [key] = data.keys()
  for (const invalid of ['__proto__', 'toString', 'unknown', '["balanced"]', '']) {
    data.set(key, invalid)
    assert.equal(readBoothStyle(), 'auto')
    select(invalid)
    assert.equal(data.get(key), invalid)
  }
  assert.equal(received.length, 5)
  Object.defineProperty(globalThis, 'localStorage', {
    get() {
      throw Error('blocked')
    },
  })
  assert.equal(readBoothStyle(), 'auto')
  select('deadpan')
  assert.equal(received.at(-1), 'deadpan')
})

const call: Callout = {
  id: 0,
  team: 0,
  time: 0,
  priority: 2,
  title: 'Tower',
  body: 'The tower falls.',
  turns: [
    { speaker: 'lead', text: 'Blue takes the tower!', mood: 'hype' },
    { speaker: 'cohost', text: 'Now the lane is open.', mood: 'calm' },
  ],
}
const lead = { id: 0, index: 0, speaker: 'lead' } as const
const reply = { id: 0, index: 1, speaker: 'cohost' } as const

test('a handoff follows the speaking call even with a newer ticker row', () => {
  const next: Callout = { ...call, id: 2, turns: undefined, spoken: 'Look mid!' }
  const calls = [call, next]
  const before = structuredClone(calls)
  for (const [lang, primary, second] of [
    ['tw', '主播', '賽評'],
    ['en', 'Play-by-Play', 'Analyst'],
    ['cn', '解说', '评述'],
  ] as const) {
    const first = onAir(lang, calls, lead)
    assert.equal(first?.badge, primary)
    assert.equal(first?.text, call.turns![0].text)
    const answer = onAir(lang, calls, reply, first)
    assert.equal(answer?.badge, second)
    assert.equal(answer?.text, call.turns![1].text)
    assert.equal(onAir(lang, calls, undefined, answer)?.text, next.spoken)
  }
  assert.deepEqual(calls, before)
})

test('a short reaction cannot displace the primary, and silence never rewinds a reply', () => {
  const first = onAir('en', [call], undefined)
  assert.equal(first?.speaker, 'lead')
  const reaction = onAir('en', [call], { ...lead, speaker: 'cohost' }, first)
  assert.equal(reaction?.text, first?.text)
  assert.equal(reaction?.speaker, first?.speaker)
  const answer = onAir('en', [call], reply, first)
  assert.equal(onAir('en', [call], undefined, answer), answer)
  assert.equal(onAir('en', [], reply, answer), undefined)
  const newRound = { ...call, turns: undefined, body: 'New match' }
  assert.equal(onAir('en', [newRound], undefined, answer)?.text, 'New match')
})
